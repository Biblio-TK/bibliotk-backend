import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../../auth/interfaces/jwt-payload.interface';
import { assertPropietarioORPersonal } from '../../auth/utils/assert-propietario.util';
import {
  DEFAULT_BOOK_COVER_PLACEHOLDER,
  type EstadoEjemplar,
} from '../../database/schema/books.schema';
import type { MetadatosForensesRequest } from '../auditoria/utils/contexto-auditoria.util';
import type { CrearPrestamoDto } from './dto/crear-prestamo.dto';
import type { FiltroPrestamosDto } from './dto/filtro-prestamos.dto';
import type {
  EstatusVigenciaPrestamo,
  KpisCirculacionDto,
  MultaGeneradaResumenDto,
  PaginatedPrestamosResponseDto,
  PanelLectorPrestamosDto,
  PrestamoDetalladoDto,
  PreviewEjemplarPrestamoDto,
  ResultadoDevolucionDto,
} from './dto/prestamos-response.dto';
import type {
  RegistrarDevolucionDto,
  RegistrarDevolucionPorEjemplarDto,
} from './dto/registrar-devolucion.dto';
import {
  PrestamosRepository,
  type MultaCrearInput,
  type PrestamoDetalladoRow,
} from './repositories/prestamos.repository';

const MS_PER_DAY = 1000 * 60 * 60 * 24;
const DIAS_ALERTA_POR_VENCER = 3;

@Injectable()
export class PrestamosService {
  constructor(private readonly prestamosRepository: PrestamosRepository) {}

  async registrarPrestamo(
    dto: CrearPrestamoDto,
    actor: AuthenticatedUser,
    meta?: MetadatosForensesRequest,
  ): Promise<PrestamoDetalladoDto> {
    await this.prestamosRepository.marcarPrestamosVencidos();

    if (dto.idTransaccionLocal) {
      const transaccionExistente =
        await this.prestamosRepository.findByIdTransaccionLocal(
          dto.idTransaccionLocal,
        );
      if (transaccionExistente) {
        throw new ConflictException(
          'La transacción local offline indicada ya fue sincronizada previamente.',
        );
      }
    }

    const usuarioResuelto =
      await this.prestamosRepository.findUsuarioByIdentifier(
        dto.identificadorUsuario,
      );

    if (!usuarioResuelto) {
      throw new NotFoundException(
        'No se encontró ningún lector con el código QR, matrícula o identificador proporcionado.',
      );
    }

    const { usuario, credencialQr, resueltoPorQr } = usuarioResuelto;

    if (actor.rol === 'LECTOR') {
      throw new ForbiddenException(
        'Los lectores no pueden registrar préstamos directos; deben crear una solicitud de autopréstamo para autorización en mostrador.',
      );
    }

    if (usuario.estado !== 'ACTIVO') {
      throw new ForbiddenException(
        `La cuenta del lector no se encuentra activa (estado actual: ${usuario.estado}).`,
      );
    }

    const now = new Date();
    const fechaPrestamo = this.resolverFechaEvento(
      dto.timestampEventoLocal,
      now,
    );

    if (resueltoPorQr) {
      if (!credencialQr || !credencialQr.estaActiva) {
        throw new ForbiddenException(
          'La credencial digital QR escaneada se encuentra deshabilitada o revocada.',
        );
      }
      if (
        credencialQr.fechaExpiracion &&
        credencialQr.fechaExpiracion.getTime() < fechaPrestamo.getTime()
      ) {
        throw new ForbiddenException(
          'La credencial digital QR escaneada ha expirado.',
        );
      }
    }

    const [estadoCirculacion, parametros, ejemplarResuelto] = await Promise.all(
      [
        this.prestamosRepository.getEstadoCirculacionUsuario(usuario.id),
        this.prestamosRepository.getConfiguracionParametros(),
        this.prestamosRepository.findEjemplarByIdentifier(
          dto.identificadorEjemplar,
        ),
      ],
    );

    if (estadoCirculacion.multasPendientesCount > 0) {
      throw new ForbiddenException(
        `El lector presenta ${estadoCirculacion.multasPendientesCount} multa(s) pendiente(s) de pago ($${estadoCirculacion.montoMultasPendientes.toFixed(2)} MXN) y no puede solicitar préstamos.`,
      );
    }

    if (estadoCirculacion.prestamosVencidosCount > 0) {
      throw new ForbiddenException(
        'El lector tiene préstamos vencidos pendientes de devolución.',
      );
    }

    const cupoMaximo =
      usuario.limiteLibros > 0
        ? usuario.limiteLibros
        : parametros.maxLibrosDefault;

    if (estadoCirculacion.prestamosVigentesCount >= cupoMaximo) {
      throw new ConflictException(
        `El lector ha alcanzado su límite máximo de ${cupoMaximo} libro(s) en préstamo simultáneo.`,
      );
    }

    if (!ejemplarResuelto) {
      throw new NotFoundException(
        'No se encontró ningún ejemplar o libro con el código de barras, ISBN o identificador proporcionado.',
      );
    }

    const { ejemplar, libro, autor } = ejemplarResuelto;

    if (ejemplar.estado !== 'DISPONIBLE') {
      throw new ConflictException(
        `El ejemplar "${ejemplar.codigoInventario}" no se encuentra disponible para préstamo (estado actual: ${ejemplar.estado}).`,
      );
    }

    const diasPrestamo =
      usuario.diasPrestamo > 0
        ? usuario.diasPrestamo
        : parametros.diasPrestamoDefault;

    const fechaLimite = new Date(
      fechaPrestamo.getTime() + diasPrestamo * MS_PER_DAY,
    );
    const creadoOffline = dto.creadoOffline ?? false;

    const prestamoCreado =
      await this.prestamosRepository.crearPrestamoEnTransaccion({
        usuarioId: usuario.id,
        ejemplarId: ejemplar.id,
        bibliotecarioSalidaId: actor.id,
        actorId: actor.id,
        actorRol: actor.rol,
        fechaPrestamo,
        fechaLimite,
        creadoOffline,
        idTransaccionLocal: dto.idTransaccionLocal ?? null,
        fechaSincronizacion: creadoOffline ? now : null,
        direccionIp: meta?.direccionIp ?? null,
        userAgent: meta?.userAgent ?? null,
      });

    return this.mapToPrestamoDetalladoDto(
      {
        prestamo: prestamoCreado,
        lector: usuario,
        ejemplar: {
          ...ejemplar,
          estado: 'PRESTADO',
        },
        libro,
        autor,
      },
      parametros.maxRenovaciones,
    );
  }

  async registrarDevolucionPorId(
    prestamoId: string,
    dto: RegistrarDevolucionDto,
    actor: AuthenticatedUser,
    meta?: MetadatosForensesRequest,
  ): Promise<ResultadoDevolucionDto> {
    const row = await this.prestamosRepository.findDetailedById(prestamoId);

    if (!row) {
      throw new NotFoundException(
        `No se encontró un préstamo con el identificador ${prestamoId}.`,
      );
    }

    return this.procesarDevolucionPrestamo(row, dto, actor, meta);
  }

  async registrarDevolucionPorEjemplar(
    dto: RegistrarDevolucionPorEjemplarDto,
    actor: AuthenticatedUser,
    meta?: MetadatosForensesRequest,
  ): Promise<ResultadoDevolucionDto> {
    const rows =
      await this.prestamosRepository.findPrestamosVigentesByEjemplarIdentifier(
        dto.identificadorEjemplar,
      );

    if (rows.length === 0) {
      throw new NotFoundException(
        `No se encontró ningún préstamo activo o vencido asociado al ejemplar "${dto.identificadorEjemplar}".`,
      );
    }

    if (rows.length > 1) {
      throw new ConflictException(
        `Existen múltiples préstamos vigentes para "${dto.identificadorEjemplar}". Escanee el código de inventario específico del ejemplar físico.`,
      );
    }

    return this.procesarDevolucionPrestamo(rows[0], dto, actor, meta);
  }

  private async procesarDevolucionPrestamo(
    row: PrestamoDetalladoRow,
    dto: RegistrarDevolucionDto,
    actor: AuthenticatedUser,
    meta?: MetadatosForensesRequest,
  ): Promise<ResultadoDevolucionDto> {
    if (row.prestamo.estado === 'DEVUELTO') {
      throw new ConflictException(
        'Este préstamo ya fue devuelto y procesado anteriormente.',
      );
    }

    if (
      dto.devueltoConDanos &&
      (!dto.notasDevolucion || dto.notasDevolucion.trim().length === 0)
    ) {
      throw new BadRequestException(
        'Es obligatorio registrar las notas de devolución detallando el daño físico detectado en el ejemplar.',
      );
    }

    if (
      !dto.devueltoConDanos &&
      dto.montoMultaDano !== undefined &&
      dto.montoMultaDano > 0
    ) {
      throw new BadRequestException(
        'No se puede asignar un monto de multa por daño cuando devueltoConDanos es false.',
      );
    }

    const parametros =
      await this.prestamosRepository.getConfiguracionParametros();

    const now = new Date();
    const fechaDevolucionReal = this.resolverFechaEvento(
      dto.timestampEventoLocal,
      now,
    );
    const diffMs =
      fechaDevolucionReal.getTime() - row.prestamo.fechaLimite.getTime();
    const diasRetraso = diffMs > 0 ? Math.ceil(diffMs / MS_PER_DAY) : 0;

    const multasACrear: MultaCrearInput[] = [];

    if (diasRetraso > 0 && parametros.montoMultaDiaria > 0) {
      const montoRetraso = Number(
        (diasRetraso * parametros.montoMultaDiaria).toFixed(2),
      );
      multasACrear.push({
        motivo: 'RETRASO',
        diasRetraso,
        monto: montoRetraso.toFixed(2),
      });
    }

    if (
      dto.devueltoConDanos &&
      dto.montoMultaDano !== undefined &&
      dto.montoMultaDano > 0
    ) {
      multasACrear.push({
        motivo: 'DANO_MATERIAL',
        diasRetraso: 0,
        monto: dto.montoMultaDano.toFixed(2),
      });
    }

    const estadoEjemplarDestino: EstadoEjemplar =
      dto.estadoEjemplarDestino ??
      (dto.devueltoConDanos ? 'EN_REPARACION' : 'DISPONIBLE');

    const { prestamo: prestamoActualizado, multasGeneradas } =
      await this.prestamosRepository.devolverPrestamoEnTransaccion({
        prestamoId: row.prestamo.id,
        ejemplarId: row.ejemplar.id,
        usuarioId: row.lector.id,
        bibliotecarioRecepcionId: actor.id,
        actorRol: actor.rol,
        fechaDevolucionReal,
        devueltoConDanos: dto.devueltoConDanos,
        notasDevolucion: dto.notasDevolucion ?? null,
        estadoEjemplarDestino,
        multasACrear,
        creadoOffline: dto.creadoOffline ?? false,
        direccionIp: meta?.direccionIp ?? null,
        userAgent: meta?.userAgent ?? null,
      });

    const prestamoDto = this.mapToPrestamoDetalladoDto(
      {
        prestamo: prestamoActualizado,
        lector: row.lector,
        ejemplar: {
          ...row.ejemplar,
          estado: estadoEjemplarDestino,
        },
        libro: row.libro,
        autor: row.autor,
      },
      parametros.maxRenovaciones,
    );

    const multasResumen: MultaGeneradaResumenDto[] = multasGeneradas.map(
      (m) => ({
        id: m.id,
        motivo: m.motivo,
        diasRetraso: m.diasRetraso,
        monto: Number(m.monto),
        estado: m.estado,
      }),
    );

    return {
      prestamo: prestamoDto,
      multasGeneradas: multasResumen,
      mensajeResumen: this.buildMensajeDevolucion(
        estadoEjemplarDestino,
        diasRetraso,
        dto.devueltoConDanos,
        multasResumen,
      ),
    };
  }

  async renovarPrestamo(
    prestamoId: string,
    actor: AuthenticatedUser,
    meta?: MetadatosForensesRequest,
  ): Promise<PrestamoDetalladoDto> {
    const row = await this.prestamosRepository.findDetailedById(prestamoId);

    if (!row) {
      throw new NotFoundException(
        `No se encontró un préstamo con el identificador ${prestamoId}.`,
      );
    }

    assertPropietarioORPersonal(
      actor,
      row.prestamo.usuarioId,
      'No cuenta con permisos para renovar el préstamo de otro lector.',
    );

    if (row.prestamo.estado !== 'ACTIVO') {
      throw new ConflictException(
        `Únicamente se pueden renovar préstamos en estado ACTIVO (estado actual: ${row.prestamo.estado}).`,
      );
    }

    const now = new Date();
    if (row.prestamo.fechaLimite.getTime() < now.getTime()) {
      throw new ConflictException(
        'No es posible renovar un préstamo cuya fecha límite de entrega ya ha vencido.',
      );
    }

    const [parametros, estadoCirculacion] = await Promise.all([
      this.prestamosRepository.getConfiguracionParametros(),
      this.prestamosRepository.getEstadoCirculacionUsuario(
        row.prestamo.usuarioId,
      ),
    ]);

    if (estadoCirculacion.multasPendientesCount > 0) {
      throw new ForbiddenException(
        'No es posible renovar préstamos mientras el lector tenga multas pendientes de liquidación.',
      );
    }

    if (row.prestamo.renovacionesUsadas >= parametros.maxRenovaciones) {
      throw new ConflictException(
        `Se ha alcanzado el límite máximo permitido de ${parametros.maxRenovaciones} renovación(es) para este préstamo.`,
      );
    }

    const fechaHabilitacion = new Date(
      row.prestamo.fechaLimite.getTime() - DIAS_ALERTA_POR_VENCER * MS_PER_DAY,
    );
    if (now.getTime() < fechaHabilitacion.getTime()) {
      throw new ConflictException({
        statusCode: 409,
        error: 'Conflict',
        code: 'RENOVACION_FUERA_DE_VENTANA',
        fechaHabilitacionRenovacion: fechaHabilitacion.toISOString(),
        message: `La renovación solo se habilita dentro de los últimos ${DIAS_ALERTA_POR_VENCER} días previos al vencimiento (disponible a partir del ${this.formatearFechaCorta(fechaHabilitacion)}).`,
      });
    }

    const diasExtension =
      row.lector.diasPrestamo > 0
        ? row.lector.diasPrestamo
        : parametros.diasPrestamoDefault;

    const nuevaFechaLimite = new Date(
      row.prestamo.fechaLimite.getTime() + diasExtension * MS_PER_DAY,
    );
    const nuevasRenovacionesUsadas = row.prestamo.renovacionesUsadas + 1;

    const prestamoRenovado =
      await this.prestamosRepository.renovarPrestamoEnTransaccion({
        prestamoId: row.prestamo.id,
        actorId: actor.id,
        actorRol: actor.rol,
        nuevaFechaLimite,
        nuevasRenovacionesUsadas,
        direccionIp: meta?.direccionIp ?? null,
        userAgent: meta?.userAgent ?? null,
      });

    return this.mapToPrestamoDetalladoDto(
      {
        ...row,
        prestamo: prestamoRenovado,
      },
      parametros.maxRenovaciones,
    );
  }

  async listarPrestamos(
    filtro: FiltroPrestamosDto,
  ): Promise<PaginatedPrestamosResponseDto> {
    const page = filtro.page ?? 1;
    const limit = filtro.limit ?? 10;

    const [{ items, totalItems }, parametros] = await Promise.all([
      this.prestamosRepository.findPaginated(filtro),
      this.prestamosRepository.getConfiguracionParametros(),
    ]);

    const totalPages = totalItems > 0 ? Math.ceil(totalItems / limit) : 0;

    return {
      items: items.map((row) =>
        this.mapToPrestamoDetalladoDto(row, parametros.maxRenovaciones),
      ),
      meta: {
        page,
        limit,
        totalItems,
        totalPages,
        hasPreviousPage: page > 1,
        hasNextPage: page < totalPages,
      },
    };
  }

  async obtenerPanelLector(
    usuarioId: string,
  ): Promise<PanelLectorPrestamosDto> {
    const [rows, estadoCirculacion, parametros, limiteLibrosUsuario] =
      await Promise.all([
        this.prestamosRepository.findPrestamosByUsuario(usuarioId),
        this.prestamosRepository.getEstadoCirculacionUsuario(usuarioId),
        this.prestamosRepository.getConfiguracionParametros(),
        this.prestamosRepository.findLimiteLibrosUsuario(usuarioId),
      ]);

    const mapped = rows.map((row) =>
      this.mapToPrestamoDetalladoDto(row, parametros.maxRenovaciones),
    );

    const prestamosActivos = mapped.filter(
      (p) => p.estado === 'ACTIVO' || p.estado === 'VENCIDO',
    );
    const historialLectura = mapped.filter((p) => p.estado === 'DEVUELTO');

    const proximosAVencerCount = prestamosActivos.filter(
      (p) => p.estatusVigencia === 'POR_VENCER',
    ).length;
    const vencidosCount = prestamosActivos.filter(
      (p) => p.estatusVigencia === 'VENCIDO',
    ).length;

    const limiteConfiguradoUsuario =
      limiteLibrosUsuario ??
      (rows.length > 0 ? rows[0].lector.limiteLibros : undefined);

    const cupoMaximo =
      limiteConfiguradoUsuario !== undefined && limiteConfiguradoUsuario >= 0
        ? limiteConfiguradoUsuario
        : parametros.maxLibrosDefault;

    return {
      cupoMaximo,
      prestamosActivosCount: prestamosActivos.length,
      proximosAVencerCount,
      vencidosCount,
      multasPendientesTotal: estadoCirculacion.montoMultasPendientes,
      prestamosActivos,
      historialLectura,
    };
  }

  async obtenerKpis(): Promise<KpisCirculacionDto> {
    return this.prestamosRepository.findKpisCirculacion();
  }

  async previsualizarEjemplar(
    codigo: string,
  ): Promise<PreviewEjemplarPrestamoDto> {
    const codigoNormalizado = codigo.trim();
    if (!codigoNormalizado) {
      throw new BadRequestException(
        'Debe proporcionar un código de inventario o ISBN para consultar la vista previa.',
      );
    }

    const ejemplarResuelto =
      await this.prestamosRepository.findEjemplarByIdentifier(
        codigoNormalizado,
      );

    if (!ejemplarResuelto) {
      throw new NotFoundException(
        'No se encontró ningún ejemplar o libro con el código de inventario o ISBN proporcionado.',
      );
    }

    const { ejemplar, libro, autor, autores } = ejemplarResuelto;

    if (ejemplar.estado !== 'DISPONIBLE') {
      throw new ConflictException(
        this.buildMensajeEjemplarNoDisponible(
          ejemplar.codigoInventario,
          ejemplar.estado,
        ),
      );
    }

    const autoresNormalizados =
      autores && autores.length > 0
        ? autores
        : autor
            .split(',')
            .map((nombre) => nombre.trim())
            .filter((nombre) => nombre.length > 0);

    return {
      ejemplarId: ejemplar.id,
      libroId: libro.id,
      titulo: libro.titulo,
      autores:
        autoresNormalizados.length > 0
          ? autoresNormalizados
          : ['Autor Desconocido'],
      isbn: libro.isbn,
      portadaUrl: libro.portadaUrl ?? DEFAULT_BOOK_COVER_PLACEHOLDER,
      codigoInventario: ejemplar.codigoInventario,
      signaturaTopografica: ejemplar.signaturaTopografica,
      pasillo: ejemplar.pasillo,
      estante: ejemplar.estante,
      nivelRepisa: ejemplar.nivelRepisa,
      estado: ejemplar.estado,
      disponibleParaPrestamo: true,
    };
  }

  private buildMensajeEjemplarNoDisponible(
    codigoInventario: string,
    estado: EstadoEjemplar,
  ): string {
    switch (estado) {
      case 'PRESTADO':
        return `El ejemplar "${codigoInventario}" se encuentra actualmente prestado y no está disponible para autopréstamo.`;
      case 'SOLO_SALA':
        return `El ejemplar "${codigoInventario}" es únicamente de consulta en sala (SOLO_SALA) y no está disponible para préstamo a domicilio.`;
      case 'EN_REPARACION':
        return `El ejemplar "${codigoInventario}" se encuentra en reparación (EN_REPARACION) y no está disponible para préstamo.`;
      case 'EXTRAVIADO':
        return `El ejemplar "${codigoInventario}" está reportado como extraviado (EXTRAVIADO) y no está disponible para préstamo.`;
      case 'BAJA':
        return `El ejemplar "${codigoInventario}" fue dado de baja del inventario (BAJA) y no está disponible para préstamo.`;
      default:
        return `El ejemplar "${codigoInventario}" no se encuentra disponible para préstamo a domicilio (estado actual: ${estado}).`;
    }
  }

  async obtenerPrestamoPorId(
    prestamoId: string,
    actor: AuthenticatedUser,
  ): Promise<PrestamoDetalladoDto> {
    const [row, parametros] = await Promise.all([
      this.prestamosRepository.findDetailedById(prestamoId),
      this.prestamosRepository.getConfiguracionParametros(),
    ]);

    if (!row) {
      throw new NotFoundException(
        `No se encontró un préstamo con el identificador ${prestamoId}.`,
      );
    }

    assertPropietarioORPersonal(
      actor,
      row.prestamo.usuarioId,
      'No tiene permisos para consultar el detalle de un préstamo ajeno.',
    );

    return this.mapToPrestamoDetalladoDto(row, parametros.maxRenovaciones);
  }

  private mapToPrestamoDetalladoDto(
    row: PrestamoDetalladoRow,
    maxRenovaciones: number,
  ): PrestamoDetalladoDto {
    const { prestamo, lector, ejemplar, libro, autor } = row;
    const fechaReferencia = prestamo.fechaDevolucionReal ?? new Date();
    const diffMs = prestamo.fechaLimite.getTime() - fechaReferencia.getTime();

    const diasRestantes =
      prestamo.estado === 'DEVUELTO' || diffMs <= 0
        ? 0
        : Math.ceil(diffMs / MS_PER_DAY);

    const diasRetraso =
      diffMs < 0 ? Math.ceil(Math.abs(diffMs) / MS_PER_DAY) : 0;

    let estatusVigencia: EstatusVigenciaPrestamo = 'EN_TIEMPO';
    if (prestamo.estado === 'DEVUELTO') {
      estatusVigencia = 'DEVUELTO';
    } else if (prestamo.estado === 'VENCIDO' || diffMs < 0) {
      estatusVigencia = 'VENCIDO';
    } else if (diasRestantes <= DIAS_ALERTA_POR_VENCER) {
      estatusVigencia = 'POR_VENCER';
    }

    const renovacionesDisponibles =
      prestamo.estado === 'ACTIVO' && estatusVigencia !== 'VENCIDO'
        ? Math.max(0, maxRenovaciones - prestamo.renovacionesUsadas)
        : 0;

    const fechaHabilitacion = new Date(
      prestamo.fechaLimite.getTime() - DIAS_ALERTA_POR_VENCER * MS_PER_DAY,
    );

    let puedeRenovarse = false;
    let fechaHabilitacionRenovacion: string | null = null;
    let motivoNoRenovable: string | null = null;

    if (estatusVigencia === 'VENCIDO') {
      motivoNoRenovable =
        'El préstamo se encuentra vencido y no puede renovarse.';
    } else if (prestamo.estado !== 'ACTIVO') {
      motivoNoRenovable = 'El préstamo ya fue finalizado y no puede renovarse.';
    } else if (renovacionesDisponibles <= 0) {
      motivoNoRenovable =
        maxRenovaciones <= 1
          ? 'Ya utilizaste tu única renovación permitida para este préstamo.'
          : `Ya alcanzaste el límite máximo de ${maxRenovaciones} renovaciones para este préstamo.`;
    } else if (estatusVigencia !== 'POR_VENCER') {
      fechaHabilitacionRenovacion = fechaHabilitacion.toISOString();
      motivoNoRenovable = `Disponible a partir del ${this.formatearFechaCorta(fechaHabilitacion)} (últimos ${DIAS_ALERTA_POR_VENCER} días previos al vencimiento).`;
    } else {
      puedeRenovarse = true;
      fechaHabilitacionRenovacion = fechaHabilitacion.toISOString();
      motivoNoRenovable = null;
    }

    return {
      id: prestamo.id,
      estado: prestamo.estado,
      estatusVigencia,
      fechaPrestamo: prestamo.fechaPrestamo.toISOString(),
      fechaLimite: prestamo.fechaLimite.toISOString(),
      fechaDevolucionReal: prestamo.fechaDevolucionReal
        ? prestamo.fechaDevolucionReal.toISOString()
        : null,
      diasRestantes,
      diasRetraso,
      renovacionesUsadas: prestamo.renovacionesUsadas,
      renovacionesDisponibles,
      puedeRenovarse,
      fechaHabilitacionRenovacion,
      motivoNoRenovable,
      devueltoConDanos: prestamo.devueltoConDanos,
      notasDevolucion: prestamo.notasDevolucion,
      creadoOffline: prestamo.creadoOffline,
      bibliotecarioSalidaId: prestamo.bibliotecarioSalidaId,
      bibliotecarioRecepcionId: prestamo.bibliotecarioRecepcionId,
      lector: {
        id: lector.id,
        matriculaOIdentificador: lector.matriculaOIdentificador,
        nombreCompleto: `${lector.nombre} ${lector.apellidos}`.trim(),
        email: lector.email,
        carreraOArea: lector.carreraOArea,
      },
      ejemplar: {
        id: ejemplar.id,
        codigoInventario: ejemplar.codigoInventario,
        signaturaTopografica: ejemplar.signaturaTopografica,
        pasillo: ejemplar.pasillo,
        estante: ejemplar.estante,
        estado: ejemplar.estado,
        libroId: libro.id,
        titulo: libro.titulo,
        autor,
        isbn: libro.isbn,
        portadaUrl: libro.portadaUrl ?? DEFAULT_BOOK_COVER_PLACEHOLDER,
      },
    };
  }

  private buildMensajeDevolucion(
    estadoEjemplarDestino: EstadoEjemplar,
    diasRetraso: number,
    devueltoConDanos: boolean,
    multasGeneradas: MultaGeneradaResumenDto[],
  ): string {
    const partes: string[] = [];

    if (diasRetraso > 0) {
      partes.push(
        `Devolución registrada con ${diasRetraso} día(s) de retraso.`,
      );
    } else {
      partes.push('Devolución registrada en tiempo.');
    }

    if (devueltoConDanos) {
      partes.push(
        `Se reportaron daños físicos y el ejemplar pasó a estado ${estadoEjemplarDestino}.`,
      );
      const tieneMultaDano = multasGeneradas.some(
        (m) => m.motivo === 'DANO_MATERIAL',
      );
      if (!tieneMultaDano) {
        partes.push(
          'Advertencia: se registraron daños físicos sin monto de multa asociado; registre la sanción correspondiente si aplica cargo económico.',
        );
      }
    } else {
      partes.push(
        `Inspección física aprobada; el ejemplar quedó en estado ${estadoEjemplarDestino}.`,
      );
    }

    if (multasGeneradas.length > 0) {
      const montoTotal = multasGeneradas.reduce((acc, m) => acc + m.monto, 0);
      partes.push(
        `Se generaron ${multasGeneradas.length} multa(s) por un total de $${montoTotal.toFixed(2)} MXN.`,
      );
    }

    return partes.join(' ');
  }

  async obtenerPrestamoIdPorTransaccionLocal(
    idTransaccionLocal: string,
  ): Promise<string | null> {
    const existing =
      await this.prestamosRepository.findByIdTransaccionLocal(
        idTransaccionLocal,
      );
    return existing?.id ?? null;
  }

  /**
   * Expone el mapeador tipado de préstamos detallados para reutilización en módulos de circulación.
   */
  construirPrestamoDetalladoDto(
    row: PrestamoDetalladoRow,
    maxRenovaciones: number,
  ): PrestamoDetalladoDto {
    return this.mapToPrestamoDetalladoDto(row, maxRenovaciones);
  }

  private resolverFechaEvento(
    timestampEventoLocal: string | undefined,
    fallback: Date,
  ): Date {
    if (!timestampEventoLocal) {
      return fallback;
    }

    const parsed = new Date(timestampEventoLocal);
    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException(
        'La fecha del evento local (timestampEventoLocal) no es válida.',
      );
    }

    return parsed;
  }

  private formatearFechaCorta(fecha: Date): string {
    const dia = String(fecha.getUTCDate()).padStart(2, '0');
    const mes = String(fecha.getUTCMonth() + 1).padStart(2, '0');
    const anio = fecha.getUTCFullYear();
    return `${dia}/${mes}/${anio}`;
  }
}
