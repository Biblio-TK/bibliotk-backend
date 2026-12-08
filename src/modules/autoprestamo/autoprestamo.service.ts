import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { AuthenticatedUser } from '../../auth/interfaces/jwt-payload.interface';
import { assertPropietarioORPersonal } from '../../auth/utils/assert-propietario.util';
import { DEFAULT_BOOK_COVER_PLACEHOLDER } from '../../database/schema/books.schema';
import type { MetadatosForensesRequest } from '../auditoria/utils/contexto-auditoria.util';
import { PrestamosService } from '../prestamos/prestamos.service';
import { PrestamosRepository } from '../prestamos/repositories/prestamos.repository';
import type {
  AutorizarSolicitudAutoprestamoDto,
  CancelarSolicitudAutoprestamoDto,
} from './dto/autorizar-solicitud-autoprestamo.dto';
import type {
  EjemplarSolicitudAutoprestamoDto,
  ListaSolicitudesAutoprestamoResponseDto,
  ResultadoAutorizacionAutoprestamoDto,
  SolicitudAutoprestamoDetalladaDto,
} from './dto/autoprestamo-response.dto';
import type { CrearSolicitudAutoprestamoDto } from './dto/crear-solicitud-autoprestamo.dto';
import type { FiltroSolicitudesAutoprestamoDto } from './dto/filtro-solicitudes-autoprestamo.dto';
import {
  AutoprestamoRepository,
  type SolicitudAutoprestamoDetalladaRow,
} from './repositories/autoprestamo.repository';

export const TTL_SOLICITUD_AUTOPRESTAMO_MINUTOS = 30;
const MS_PER_DAY = 1000 * 60 * 60 * 24;
const MS_PER_MINUTE = 1000 * 60;

@Injectable()
export class AutoprestamoService {
  constructor(
    private readonly autoprestamoRepository: AutoprestamoRepository,
    private readonly prestamosRepository: PrestamosRepository,
    private readonly prestamosService: PrestamosService,
  ) {}

  async crearSolicitud(
    dto: CrearSolicitudAutoprestamoDto,
    actor: AuthenticatedUser,
    meta?: MetadatosForensesRequest,
  ): Promise<SolicitudAutoprestamoDetalladaDto> {
    if (actor.rol !== 'LECTOR') {
      throw new ForbiddenException(
        'Solo los lectores pueden generar solicitudes de autopréstamo.',
      );
    }

    await this.prestamosRepository.marcarPrestamosVencidos();
    await this.autoprestamoRepository.expirarSolicitudesVencidas();

    const usuarioResuelto =
      await this.prestamosRepository.findUsuarioByIdentifier(actor.id);

    if (!usuarioResuelto) {
      throw new NotFoundException('No se encontró la cuenta del lector.');
    }

    const { usuario, credencialQr } = usuarioResuelto;

    if (usuario.estado !== 'ACTIVO') {
      throw new ForbiddenException(
        `Tu cuenta no se encuentra activa (estado actual: ${usuario.estado}).`,
      );
    }

    if (credencialQr) {
      if (!credencialQr.estaActiva) {
        throw new ForbiddenException(
          'Tu credencial digital QR se encuentra deshabilitada o revocada.',
        );
      }
      if (
        credencialQr.fechaExpiracion &&
        credencialQr.fechaExpiracion.getTime() < Date.now()
      ) {
        throw new ForbiddenException('Tu credencial digital QR ha expirado.');
      }
    }

    const [estadoCirculacion, parametros] = await Promise.all([
      this.prestamosRepository.getEstadoCirculacionUsuario(usuario.id),
      this.prestamosRepository.getConfiguracionParametros(),
    ]);

    if (estadoCirculacion.multasPendientesCount > 0) {
      throw new ForbiddenException(
        `Presentas ${estadoCirculacion.multasPendientesCount} multa(s) pendiente(s) de pago ($${estadoCirculacion.montoMultasPendientes.toFixed(2)} MXN) y no puedes solicitar autopréstamos.`,
      );
    }

    if (estadoCirculacion.prestamosVencidosCount > 0) {
      throw new ForbiddenException(
        'Tienes préstamos vencidos pendientes de devolución.',
      );
    }

    const ejemplaresResueltos = await Promise.all(
      dto.ejemplares.map((identificador) =>
        this.prestamosRepository.findEjemplarByIdentifier(identificador),
      ),
    );

    const ejemplaresUnicos = new Map<
      string,
      NonNullable<(typeof ejemplaresResueltos)[number]>
    >();

    for (let idx = 0; idx < ejemplaresResueltos.length; idx += 1) {
      const resuelto = ejemplaresResueltos[idx];
      const identificador = dto.ejemplares[idx];

      if (!resuelto) {
        throw new NotFoundException(
          `No se encontró ningún ejemplar disponible con el identificador "${identificador}".`,
        );
      }

      if (resuelto.ejemplar.estado !== 'DISPONIBLE') {
        throw new ConflictException(
          `El ejemplar "${resuelto.ejemplar.codigoInventario}" no está disponible (estado actual: ${resuelto.ejemplar.estado}).`,
        );
      }

      ejemplaresUnicos.set(resuelto.ejemplar.id, resuelto);
    }

    const ejemplarIds = Array.from(ejemplaresUnicos.keys());
    const cupoMaximo =
      usuario.limiteLibros > 0
        ? usuario.limiteLibros
        : parametros.maxLibrosDefault;
    const cupoDisponible = Math.max(
      0,
      cupoMaximo - estadoCirculacion.prestamosVigentesCount,
    );

    if (ejemplarIds.length > cupoDisponible) {
      throw new ConflictException(
        `El número de ejemplares solicitados (${ejemplarIds.length}) supera tu cupo disponible (${cupoDisponible} de ${cupoMaximo}).`,
      );
    }

    const ahora = new Date();
    const expiraEn = new Date(
      ahora.getTime() + TTL_SOLICITUD_AUTOPRESTAMO_MINUTOS * MS_PER_MINUTE,
    );
    const folio = this.generarFolio();

    const solicitudCreada =
      await this.autoprestamoRepository.crearSolicitudEnTransaccion({
        folio,
        usuarioId: usuario.id,
        expiraEn,
        ejemplarIds,
        actorRol: actor.rol,
        notas: dto.notas ?? null,
        direccionIp: meta?.direccionIp ?? null,
        userAgent: meta?.userAgent ?? null,
      });

    const detallada =
      await this.autoprestamoRepository.findSolicitudDetalladaById(
        solicitudCreada.id,
      );

    if (!detallada) {
      throw new NotFoundException(
        'No fue posible recuperar la solicitud de autopréstamo recién creada.',
      );
    }

    return this.mapToSolicitudDto(detallada);
  }

  async listarPendientes(
    filtro: FiltroSolicitudesAutoprestamoDto,
  ): Promise<ListaSolicitudesAutoprestamoResponseDto> {
    const rows =
      await this.autoprestamoRepository.findSolicitudesPendientes(filtro);
    const items = rows.map((row) => this.mapToSolicitudDto(row));
    return {
      items,
      total: items.length,
    };
  }

  async listarMisSolicitudes(
    actor: AuthenticatedUser,
  ): Promise<ListaSolicitudesAutoprestamoResponseDto> {
    const rows = await this.autoprestamoRepository.findSolicitudesByUsuario(
      actor.id,
    );
    const items = rows.map((row) => this.mapToSolicitudDto(row));
    return {
      items,
      total: items.length,
    };
  }

  async autorizarSolicitud(
    solicitudId: string,
    dto: AutorizarSolicitudAutoprestamoDto,
    actor: AuthenticatedUser,
    meta?: MetadatosForensesRequest,
  ): Promise<ResultadoAutorizacionAutoprestamoDto> {
    if (actor.rol !== 'ADMIN' && actor.rol !== 'BIBLIOTECARIO') {
      throw new ForbiddenException(
        'Solo el personal de biblioteca puede autorizar solicitudes de autopréstamo.',
      );
    }

    await this.prestamosRepository.marcarPrestamosVencidos();
    await this.autoprestamoRepository.expirarSolicitudesVencidas();

    const solicitudRow =
      await this.autoprestamoRepository.findSolicitudDetalladaById(solicitudId);

    if (!solicitudRow) {
      throw new NotFoundException(
        `No se encontró una solicitud de autopréstamo con el identificador ${solicitudId}.`,
      );
    }

    const { solicitud, lector, ejemplares } = solicitudRow;

    if (solicitud.estado !== 'PENDIENTE') {
      throw new ConflictException(
        `La solicitud ${solicitud.folio} no puede autorizarse porque su estado actual es ${solicitud.estado}.`,
      );
    }

    const ahora = new Date();
    if (solicitud.expiraEn.getTime() < ahora.getTime()) {
      throw new ConflictException(
        `La solicitud ${solicitud.folio} ha expirado y no puede autorizarse.`,
      );
    }

    const ejemplaresPorId = new Map(
      ejemplares.map((item) => [item.ejemplar.id, item]),
    );

    let ejemplarIdsConfirmados: string[];
    if (dto.ejemplarIds !== undefined) {
      const unicos = Array.from(new Set(dto.ejemplarIds));
      for (const idSolicitado of unicos) {
        if (!ejemplaresPorId.has(idSolicitado)) {
          throw new BadRequestException(
            `El ejemplar ${idSolicitado} no forma parte de la solicitud ${solicitud.folio}.`,
          );
        }
      }
      ejemplarIdsConfirmados = unicos;
    } else {
      ejemplarIdsConfirmados = ejemplares.map((item) => item.ejemplar.id);
    }

    if (ejemplarIdsConfirmados.length === 0) {
      throw new BadRequestException(
        'La solicitud no contiene ejemplares válidos para autorizar.',
      );
    }

    if (lector.estado !== 'ACTIVO') {
      throw new ForbiddenException(
        `La cuenta del lector ya no está activa (estado actual: ${lector.estado}).`,
      );
    }

    const [estadoCirculacion, parametros] = await Promise.all([
      this.prestamosRepository.getEstadoCirculacionUsuario(lector.id),
      this.prestamosRepository.getConfiguracionParametros(),
    ]);

    if (estadoCirculacion.multasPendientesCount > 0) {
      throw new ForbiddenException(
        `El lector presenta ${estadoCirculacion.multasPendientesCount} multa(s) pendiente(s) de pago.`,
      );
    }

    if (estadoCirculacion.prestamosVencidosCount > 0) {
      throw new ForbiddenException(
        'El lector tiene préstamos vencidos pendientes de devolución.',
      );
    }

    const cupoMaximo =
      lector.limiteLibros > 0
        ? lector.limiteLibros
        : parametros.maxLibrosDefault;

    if (
      estadoCirculacion.prestamosVigentesCount + ejemplarIdsConfirmados.length >
      cupoMaximo
    ) {
      throw new ConflictException(
        `Autorizar ${ejemplarIdsConfirmados.length} ejemplar(es) excede el cupo máximo actual del lector (${estadoCirculacion.prestamosVigentesCount}/${cupoMaximo}).`,
      );
    }

    const diasPrestamo =
      lector.diasPrestamo > 0
        ? lector.diasPrestamo
        : parametros.diasPrestamoDefault;
    const fechaLimite = new Date(ahora.getTime() + diasPrestamo * MS_PER_DAY);

    const resultadoTx =
      await this.autoprestamoRepository.autorizarSolicitudEnTransaccion({
        solicitudId,
        bibliotecarioId: actor.id,
        actorRol: actor.rol,
        ejemplarIds: ejemplarIdsConfirmados,
        fechaPrestamo: ahora,
        fechaLimite,
        direccionIp: meta?.direccionIp ?? null,
        userAgent: meta?.userAgent ?? null,
      });

    const solicitudActualizadaRow =
      await this.autoprestamoRepository.findSolicitudDetalladaById(solicitudId);

    const solicitudDto = solicitudActualizadaRow
      ? this.mapToSolicitudDto(solicitudActualizadaRow)
      : this.mapToSolicitudDto({
          solicitud: resultadoTx.solicitud,
          lector,
          ejemplares,
        });

    const prestamosDto = resultadoTx.prestamosCreados.map((prestamo) => {
      const item = ejemplaresPorId.get(prestamo.ejemplarId);
      if (!item) {
        throw new NotFoundException(
          `No fue posible hidratar el ejemplar ${prestamo.ejemplarId} del préstamo generado.`,
        );
      }

      return this.prestamosService.construirPrestamoDetalladoDto(
        {
          prestamo,
          lector,
          ejemplar: {
            ...item.ejemplar,
            estado: 'PRESTADO',
          },
          libro: item.libro,
          autor: item.autor,
        },
        parametros.maxRenovaciones,
      );
    });

    return {
      solicitud: solicitudDto,
      prestamos: prestamosDto,
    };
  }

  async cancelarSolicitud(
    solicitudId: string,
    dto: CancelarSolicitudAutoprestamoDto,
    actor: AuthenticatedUser,
    meta?: MetadatosForensesRequest,
  ): Promise<SolicitudAutoprestamoDetalladaDto> {
    await this.autoprestamoRepository.expirarSolicitudesVencidas();

    const solicitudRow =
      await this.autoprestamoRepository.findSolicitudDetalladaById(solicitudId);

    if (!solicitudRow) {
      throw new NotFoundException(
        `No se encontró una solicitud de autopréstamo con el identificador ${solicitudId}.`,
      );
    }

    assertPropietarioORPersonal(
      actor,
      solicitudRow.solicitud.usuarioId,
      'No tienes permisos para cancelar una solicitud de otro lector.',
    );

    if (solicitudRow.solicitud.estado !== 'PENDIENTE') {
      throw new ConflictException(
        `La solicitud ${solicitudRow.solicitud.folio} no puede cancelarse porque su estado actual es ${solicitudRow.solicitud.estado}.`,
      );
    }

    await this.autoprestamoRepository.cancelarSolicitudEnTransaccion({
      solicitudId,
      actorId: actor.id,
      actorRol: actor.rol,
      motivo: dto.motivo ?? null,
      direccionIp: meta?.direccionIp ?? null,
      userAgent: meta?.userAgent ?? null,
    });

    const actualizadaRow =
      await this.autoprestamoRepository.findSolicitudDetalladaById(solicitudId);

    return this.mapToSolicitudDto(actualizadaRow ?? solicitudRow);
  }

  private generarFolio(): string {
    return `AP-${randomBytes(4).toString('hex').toUpperCase()}`;
  }

  private mapToSolicitudDto(
    row: SolicitudAutoprestamoDetalladaRow,
  ): SolicitudAutoprestamoDetalladaDto {
    const { solicitud, lector, ejemplares } = row;

    return {
      id: solicitud.id,
      folio: solicitud.folio,
      estado: solicitud.estado,
      expiraEn: solicitud.expiraEn.toISOString(),
      createdAt: solicitud.createdAt.toISOString(),
      autorizadaEn: solicitud.autorizadaEn
        ? solicitud.autorizadaEn.toISOString()
        : null,
      canceladaEn: solicitud.canceladaEn
        ? solicitud.canceladaEn.toISOString()
        : null,
      motivoCancelacion: solicitud.motivoCancelacion,
      bibliotecarioAutorizadorId: solicitud.bibliotecarioAutorizadorId,
      lector: {
        id: lector.id,
        matriculaOIdentificador: lector.matriculaOIdentificador,
        nombreCompleto: `${lector.nombre} ${lector.apellidos}`.trim(),
        email: lector.email,
        carreraOArea: lector.carreraOArea,
      },
      ejemplares: ejemplares.map((item): EjemplarSolicitudAutoprestamoDto => ({
        id: item.detalle.id,
        ejemplarId: item.ejemplar.id,
        codigoInventario: item.ejemplar.codigoInventario,
        signaturaTopografica: item.ejemplar.signaturaTopografica,
        pasillo: item.ejemplar.pasillo,
        estante: item.ejemplar.estante,
        estadoEjemplar: item.ejemplar.estado,
        libroId: item.libro.id,
        titulo: item.libro.titulo,
        autor: item.autor,
        isbn: item.libro.isbn,
        portadaUrl: item.libro.portadaUrl ?? DEFAULT_BOOK_COVER_PLACEHOLDER,
        autorizado: item.detalle.autorizado,
        prestamoId: item.detalle.prestamoId,
      })),
    };
  }
}
