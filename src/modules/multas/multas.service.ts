import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
  UnauthorizedException,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { randomInt } from 'node:crypto';
import { assertPropietarioORPersonal } from '../../auth/utils/assert-propietario.util';
import type {
  ConfiguracionSistemaRecord,
  TipoDatoConfiguracion,
} from '../../database/schema/multas-auditoria.schema';
import type { ContextoAuditoriaRequest } from '../auditoria/interfaces/auditoria.interface';
import {
  CLAVES_CONFIGURACION_PERMITIDAS,
  LIMITES_CONFIGURACION,
  type ActualizarConfiguracionDto,
  type ClaveConfiguracionPermitida,
  type ParametroConfiguracionDto,
} from './dto/actualizar-configuracion.dto';
import type { CondonarMultaDto } from './dto/condonar-multa.dto';
import type { CrearMultaMaterialDto } from './dto/crear-multa-material.dto';
import type {
  FiltroMultasDto,
  MultaDetalladaDto,
  PaginatedMultasResponseDto,
  ResultadoSincronizacionRetrasosDto,
  ResumenAdeudosUsuarioDto,
} from './dto/filtro-multas.dto';
import type { PagarMultaEfectivoDto } from './dto/pagar-multa-efectivo.dto';
import {
  MultasRepository,
  type CalculoRetrasoPrestamoItem,
  type MultaDetalladaRow,
} from './repositories/multas.repository';

const MS_PER_DAY = 86_400_000;
const TARIFA_MULTA_DIARIA_DEFAULT = 15.0;

@Injectable()
export class MultasService implements OnApplicationBootstrap {
  private readonly logger = new Logger(MultasService.name);
  private sincronizacionEnCurso: Promise<ResultadoSincronizacionRetrasosDto> | null =
    null;

  constructor(private readonly multasRepository: MultasRepository) {}

  onApplicationBootstrap(): void {
    void this.sincronizarRetrasos().catch((error: unknown) => {
      const msg =
        error instanceof Error
          ? error.message
          : 'Error desconocido al sincronizar retrasos al iniciar';
      this.logger.error(
        `No se pudo completar el barrido inicial de retrasos: ${msg}`,
      );
    });
  }

  /**
   * Tarea programada diaria a medianoche para detectar préstamos vencidos y actualizar multas por retraso.
   */
  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
  async ejecutarCronRetrasosMedianoche(): Promise<ResultadoSincronizacionRetrasosDto> {
    this.logger.log(
      'Iniciando cálculo automático diario de retrasos y multas...',
    );
    return this.sincronizarRetrasos();
  }

  /**
   * Detecta préstamos vencidos y calcula sus multas por retraso usando la tarifa configurada,
   * garantizando ejecución única ante disparos simultáneos.
   */
  async sincronizarRetrasos(
    contexto?: ContextoAuditoriaRequest,
  ): Promise<ResultadoSincronizacionRetrasosDto> {
    if (this.sincronizacionEnCurso) {
      this.logger.warn(
        'Ya existe una sincronización de retrasos en ejecución; reutilizando el proceso activo.',
      );
      return this.sincronizacionEnCurso;
    }

    const ejecucion = this.ejecutarSincronizacionRetrasos(contexto).finally(
      () => {
        this.sincronizacionEnCurso = null;
      },
    );

    this.sincronizacionEnCurso = ejecucion;
    return ejecucion;
  }

  private async ejecutarSincronizacionRetrasos(
    contexto?: ContextoAuditoriaRequest,
  ): Promise<ResultadoSincronizacionRetrasosDto> {
    const ahora = new Date();
    const tarifaDiaria = await this.obtenerMontoMultaDiaria();
    const prestamosVencidos =
      await this.multasRepository.findPrestamosVencidosSinDevolver(ahora);

    const itemsCalculados: CalculoRetrasoPrestamoItem[] = prestamosVencidos.map(
      (prestamo) => {
        const diffMs = ahora.getTime() - prestamo.fechaLimite.getTime();
        const diasRetraso = Math.max(1, Math.ceil(diffMs / MS_PER_DAY));
        const monto = (diasRetraso * tarifaDiaria).toFixed(2);

        return {
          prestamoId: prestamo.id,
          usuarioId: prestamo.usuarioId,
          estabaActivo: prestamo.estado === 'ACTIVO',
          diasRetraso,
          monto,
        };
      },
    );

    const resultadoTx =
      await this.multasRepository.sincronizarRetrasosEnTransaccion(
        itemsCalculados,
        tarifaDiaria,
        ahora,
        contexto,
      );

    return {
      fechaEjecucion: ahora.toISOString(),
      tarifaDiariaAplicada: tarifaDiaria,
      prestamosVencidosProcesados: itemsCalculados.length,
      prestamosMarcadosVencidos: resultadoTx.prestamosMarcadosVencidos,
      multasCreadas: resultadoTx.multasCreadas,
      multasActualizadas: resultadoTx.multasActualizadas,
    };
  }

  /**
   * Registra una sanción por daño físico o extravío de material.
   */
  async registrarSancionMaterial(
    dto: CrearMultaMaterialDto,
    contexto?: ContextoAuditoriaRequest,
  ): Promise<MultaDetalladaDto> {
    const registro = await this.multasRepository.findPrestamoConEjemplar(
      dto.prestamoId,
    );

    if (!registro) {
      throw new NotFoundException(
        `No se encontró ningún préstamo con el identificador ${dto.prestamoId}.`,
      );
    }

    const { prestamo, ejemplar, libro } = registro;
    let montoNumerico = dto.monto;

    if (montoNumerico === undefined || montoNumerico === null) {
      const costoReferencia =
        libro?.costoEstimado ?? ejemplar.costoEstimado ?? null;
      if (dto.motivo === 'PERDIDA_MATERIAL' && costoReferencia) {
        const costoParseado = Number(costoReferencia);
        if (Number.isFinite(costoParseado) && costoParseado > 0) {
          montoNumerico = costoParseado;
        }
      }
    }

    if (
      montoNumerico === undefined ||
      montoNumerico === null ||
      !Number.isFinite(montoNumerico) ||
      montoNumerico <= 0
    ) {
      throw new BadRequestException(
        dto.motivo === 'PERDIDA_MATERIAL'
          ? 'El libro/ejemplar no cuenta con un costo_estimado registrado; debe especificar el monto de reposición para la multa por pérdida de material.'
          : 'Es obligatorio especificar un monto mayor a 0 para registrar una sanción por daño al material.',
      );
    }

    const gestionadaPorId = contexto?.usuarioId ?? null;

    if (!gestionadaPorId) {
      throw new UnauthorizedException(
        'Se requiere una sesión autenticada para registrar una sanción material.',
      );
    }

    const multaCreada =
      await this.multasRepository.registrarSancionMaterialEnTransaccion({
        prestamo,
        ejemplar,
        motivo: dto.motivo,
        monto: montoNumerico.toFixed(2),
        gestionadaPorId,
        rolOperador: contexto?.rolEnMomento ?? null,
        detallesAdicionales: dto.detallesAdicionales ?? null,
        direccionIp: contexto?.direccionIp ?? null,
        userAgent: contexto?.userAgent ?? null,
      });

    return this.obtenerMultaDetalladaPorId(multaCreada.id);
  }

  /**
   * Registra el pago en efectivo de una multa pendiente.
   */
  async pagarMultaEfectivo(
    multaId: string,
    dto: PagarMultaEfectivoDto,
    contexto?: ContextoAuditoriaRequest,
  ): Promise<MultaDetalladaDto> {
    const multaExistente = await this.multasRepository.findMultaById(multaId);

    if (!multaExistente) {
      throw new NotFoundException(
        `No se encontró ninguna multa con el identificador ${multaId}.`,
      );
    }

    if (multaExistente.estado !== 'PENDIENTE') {
      throw new ConflictException(
        `La multa ${multaId} no puede liquidarse porque ya se encuentra en estado ${multaExistente.estado}.`,
      );
    }

    const gestionadaPorId = contexto?.usuarioId ?? null;

    if (!gestionadaPorId) {
      throw new UnauthorizedException(
        'Se requiere una sesión autenticada para registrar el pago en efectivo de una multa.',
      );
    }

    const folioReciboEfectivo =
      dto.folioReciboEfectivo && dto.folioReciboEfectivo.length > 0
        ? dto.folioReciboEfectivo
        : this.generarFolioReciboEfectivo();

    await this.multasRepository.pagarMultaEfectivoEnTransaccion({
      multaAnterior: multaExistente,
      gestionadaPorId,
      rolOperador: contexto?.rolEnMomento ?? null,
      folioReciboEfectivo,
      direccionIp: contexto?.direccionIp ?? null,
      userAgent: contexto?.userAgent ?? null,
    });

    return this.obtenerMultaDetalladaPorId(multaId);
  }

  /**
   * Condona una multa pendiente guardando la justificación en auditoría.
   */
  async condonarMulta(
    multaId: string,
    dto: CondonarMultaDto,
    contexto?: ContextoAuditoriaRequest,
  ): Promise<MultaDetalladaDto> {
    const multaExistente = await this.multasRepository.findMultaById(multaId);

    if (!multaExistente) {
      throw new NotFoundException(
        `No se encontró ninguna multa con el identificador ${multaId}.`,
      );
    }

    if (multaExistente.estado !== 'PENDIENTE') {
      throw new ConflictException(
        `La multa ${multaId} no puede condonarse porque ya fue procesada con estado ${multaExistente.estado}.`,
      );
    }

    const gestionadaPorId = contexto?.usuarioId ?? null;

    if (!gestionadaPorId) {
      throw new UnauthorizedException(
        'Se requiere una sesión autenticada para autorizar la condonación de una multa.',
      );
    }

    await this.multasRepository.condonarMultaEnTransaccion({
      multaAnterior: multaExistente,
      gestionadaPorId,
      rolOperador: contexto?.rolEnMomento ?? null,
      justificacionCondonacion: dto.justificacionCondonacion,
      direccionIp: contexto?.direccionIp ?? null,
      userAgent: contexto?.userAgent ?? null,
    });

    return this.obtenerMultaDetalladaPorId(multaId);
  }

  /**
   * Obtiene el listado paginado de multas con datos del lector, préstamo, ejemplar y libro.
   */
  async listarMultas(
    filtro: FiltroMultasDto,
  ): Promise<PaginatedMultasResponseDto> {
    const page = filtro.page ?? 1;
    const limit = filtro.limit ?? 10;

    const { items, totalItems } =
      await this.multasRepository.findPaginated(filtro);
    const totalPages = totalItems > 0 ? Math.ceil(totalItems / limit) : 0;

    return {
      items: items.map((row) => this.mapToMultaDetalladaDto(row)),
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

  /**
   * Consulta las multas de un lector específico, su monto total pendiente y si presenta bloqueo por adeudo.
   */
  async obtenerAdeudosPorUsuario(
    usuarioId: string,
    contexto?: ContextoAuditoriaRequest,
  ): Promise<ResumenAdeudosUsuarioDto> {
    const actor =
      contexto?.usuarioId && contexto?.rolEnMomento
        ? { id: contexto.usuarioId, rol: contexto.rolEnMomento }
        : undefined;
    assertPropietarioORPersonal(
      actor,
      usuarioId,
      'Un lector únicamente puede consultar su propio estado de cuenta de multas.',
    );

    const existe = await this.multasRepository.existeUsuario(usuarioId);
    if (!existe) {
      throw new NotFoundException(
        `No se encontró ningún usuario lector con el identificador ${usuarioId}.`,
      );
    }

    const rows = await this.multasRepository.findMultasByUsuario(usuarioId);
    const multasDto = rows.map((row) => this.mapToMultaDetalladaDto(row));

    const multasPendientes = multasDto.filter((m) => m.estado === 'PENDIENTE');
    const montoTotalPendiente = Number(
      multasPendientes.reduce((acc, m) => acc + m.monto, 0).toFixed(2),
    );

    return {
      usuarioId,
      multasPendientesCount: multasPendientes.length,
      montoTotalPendiente,
      tieneBloqueoPorAdeudo: multasPendientes.length > 0,
      multas: multasDto,
    };
  }

  /**
   * Lista los parámetros operativos de negocio permitidos en public.configuracion_sistema.
   */
  async listarConfiguracion(): Promise<ParametroConfiguracionDto[]> {
    const rows = await this.multasRepository.listarConfiguracionesPermitidas(
      CLAVES_CONFIGURACION_PERMITIDAS,
    );

    return rows.map((row) => this.mapToParametroConfiguracionDto(row));
  }

  /**
   * Actualiza en caliente un parámetro de negocio en public.configuracion_sistema validando lista blanca y tipo_dato.
   */
  async actualizarConfiguracion(
    clave: string,
    dto: ActualizarConfiguracionDto,
    contexto?: ContextoAuditoriaRequest,
  ): Promise<ParametroConfiguracionDto> {
    const claveNormalizada = clave.trim().toUpperCase();

    if (!this.esClaveConfiguracionPermitida(claveNormalizada)) {
      throw new BadRequestException(
        `La clave '${claveNormalizada}' no está permitida. Solo se pueden modificar parámetros de reglas de negocio de la biblioteca.`,
      );
    }

    const parametroActual =
      await this.multasRepository.obtenerParametroConfiguracion(
        claveNormalizada,
      );

    if (!parametroActual) {
      throw new NotFoundException(
        `No existe el parámetro de configuración '${claveNormalizada}' en configuracion_sistema.`,
      );
    }

    this.validarValorSegunTipoDato(
      claveNormalizada,
      dto.valor,
      parametroActual.tipoDato as TipoDatoConfiguracion,
    );

    const actualizadoPorId = contexto?.usuarioId ?? null;

    if (!actualizadoPorId) {
      throw new UnauthorizedException(
        'Se requiere una sesión autenticada para modificar la configuración del sistema.',
      );
    }

    const actualizado =
      await this.multasRepository.actualizarConfiguracionEnTransaccion({
        parametroAnterior: parametroActual,
        nuevoValor: dto.valor,
        actualizadoPorId,
        rolOperador: contexto?.rolEnMomento ?? null,
        direccionIp: contexto?.direccionIp ?? null,
        userAgent: contexto?.userAgent ?? null,
      });

    return this.mapToParametroConfiguracionDto(actualizado);
  }

  private async obtenerMontoMultaDiaria(): Promise<number> {
    const registro =
      await this.multasRepository.obtenerParametroConfiguracion(
        'MONTO_MULTA_DIARIA',
      );

    if (!registro) {
      return TARIFA_MULTA_DIARIA_DEFAULT;
    }

    const valorConvertido = this.convertirValorConfiguracion(
      registro.valor,
      registro.tipoDato as TipoDatoConfiguracion,
    );

    if (typeof valorConvertido === 'number' && valorConvertido >= 0) {
      return valorConvertido;
    }

    return TARIFA_MULTA_DIARIA_DEFAULT;
  }

  private convertirValorConfiguracion(
    valor: string,
    tipoDato: TipoDatoConfiguracion,
  ): string | number | boolean | Record<string, unknown> | null {
    switch (tipoDato) {
      case 'NUMBER': {
        const parsed = Number(valor);
        return Number.isFinite(parsed) ? parsed : null;
      }
      case 'BOOLEAN': {
        const normalized = valor.trim().toLowerCase();
        if (normalized === 'true' || normalized === '1') return true;
        if (normalized === 'false' || normalized === '0') return false;
        return null;
      }
      case 'JSON': {
        try {
          const parsed: unknown = JSON.parse(valor);
          return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
            ? (parsed as Record<string, unknown>)
            : null;
        } catch {
          return null;
        }
      }
      case 'STRING':
      default:
        return valor;
    }
  }

  private esClaveConfiguracionPermitida(
    clave: string,
  ): clave is ClaveConfiguracionPermitida {
    return (CLAVES_CONFIGURACION_PERMITIDAS as readonly string[]).includes(
      clave,
    );
  }

  private validarValorSegunTipoDato(
    clave: ClaveConfiguracionPermitida,
    valor: string,
    tipoDato: TipoDatoConfiguracion,
  ): void {
    switch (tipoDato) {
      case 'NUMBER': {
        const limite = LIMITES_CONFIGURACION[clave];
        const valorLimpio = valor.trim();
        const parsed = Number(valorLimpio);

        if (limite.entero) {
          if (
            !/^\d+$/.test(valorLimpio) ||
            !Number.isSafeInteger(parsed) ||
            parsed < limite.min ||
            (limite.max !== null && parsed > limite.max)
          ) {
            throw new BadRequestException(
              limite.max !== null
                ? `${clave} debe ser un entero entre ${limite.min} y ${limite.max}.`
                : `${clave} debe ser un entero mayor o igual a ${limite.min}.`,
            );
          }
          break;
        }

        const patronDecimal = new RegExp(
          `^\\d+(?:\\.\\d{1,${limite.maxDecimales}})?$`,
        );
        if (
          !patronDecimal.test(valorLimpio) ||
          !Number.isFinite(parsed) ||
          parsed < limite.min ||
          (limite.max !== null && parsed > limite.max)
        ) {
          throw new BadRequestException(
            limite.max !== null
              ? `${clave} debe ser un monto entre ${limite.min} y ${limite.max} con máximo ${limite.maxDecimales} decimales.`
              : `${clave} debe ser un valor numérico mayor o igual a ${limite.min}.`,
          );
        }
        break;
      }
      case 'BOOLEAN': {
        const normalized = valor.trim().toLowerCase();
        if (normalized !== 'true' && normalized !== 'false') {
          throw new BadRequestException(
            `El parámetro '${clave}' requiere un valor booleano 'true' o 'false' (tipo_dato: BOOLEAN).`,
          );
        }
        break;
      }
      case 'JSON': {
        try {
          const parsed: unknown = JSON.parse(valor);
          if (!parsed || typeof parsed !== 'object') {
            throw new Error('JSON no es objeto');
          }
        } catch {
          throw new BadRequestException(
            `El parámetro '${clave}' requiere una cadena JSON válida (tipo_dato: JSON).`,
          );
        }
        break;
      }
      case 'STRING':
      default: {
        if (valor.trim().length === 0) {
          throw new BadRequestException(
            `El parámetro '${clave}' no puede estar vacío (tipo_dato: STRING).`,
          );
        }
        break;
      }
    }
  }

  private generarFolioReciboEfectivo(): string {
    const anio = new Date().getFullYear();
    const consecutivoAleatorio = randomInt(100000, 999999);
    return `EFEC-${anio}-${consecutivoAleatorio}`;
  }

  private async obtenerMultaDetalladaPorId(
    multaId: string,
  ): Promise<MultaDetalladaDto> {
    const row = await this.multasRepository.findMultaDetalladaById(multaId);
    if (!row) {
      throw new InternalServerErrorException(
        `No fue posible recuperar el detalle de la multa ${multaId} tras su procesamiento.`,
      );
    }
    return this.mapToMultaDetalladaDto(row);
  }

  private mapToMultaDetalladaDto(row: MultaDetalladaRow): MultaDetalladaDto {
    const { multa, lector, prestamo, material } = row;

    return {
      id: multa.id,
      prestamoId: multa.prestamoId,
      usuarioId: multa.usuarioId,
      motivo: multa.motivo,
      diasRetraso: multa.diasRetraso,
      monto: Number(multa.monto),
      estado: multa.estado,
      gestionadaPorId: multa.gestionadaPorId,
      folioReciboEfectivo: multa.folioReciboEfectivo,
      justificacionCondonacion: multa.justificacionCondonacion,
      fechaResolucion: multa.fechaResolucion
        ? multa.fechaResolucion.toISOString()
        : null,
      createdAt: multa.createdAt.toISOString(),
      updatedAt: multa.updatedAt.toISOString(),
      lector: {
        id: lector.id,
        nombre: lector.nombre,
        apellidos: lector.apellidos,
        nombreCompleto: `${lector.nombre} ${lector.apellidos}`.trim(),
        matriculaOIdentificador: lector.matriculaOIdentificador,
        email: lector.email,
      },
      prestamo: {
        id: prestamo.id,
        estado: prestamo.estado,
        fechaPrestamo: prestamo.fechaPrestamo.toISOString(),
        fechaLimite: prestamo.fechaLimite.toISOString(),
        fechaDevolucionReal: prestamo.fechaDevolucionReal
          ? prestamo.fechaDevolucionReal.toISOString()
          : null,
      },
      material: {
        ejemplarId: material.ejemplarId,
        codigoInventario: material.codigoInventario,
        signaturaTopografica: material.signaturaTopografica,
        libroId: material.libroId,
        titulo: material.titulo,
        isbn: material.isbn,
      },
    };
  }

  private mapToParametroConfiguracionDto(
    row: ConfiguracionSistemaRecord,
  ): ParametroConfiguracionDto {
    return {
      clave: row.clave,
      valor: row.valor,
      tipoDato: row.tipoDato as TipoDatoConfiguracion,
      descripcion: row.descripcion,
      actualizadoPorId: row.actualizadoPorId,
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
