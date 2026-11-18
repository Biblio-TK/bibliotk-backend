import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { LogSistemaRecord } from '../../database/schema';
import type {
  FiltroLogsAuditoriaDto,
  LogAuditoriaDetalleDto,
  PaginatedLogsAuditoriaResponseDto,
} from './dto/filtro-logs-auditoria.dto';
import type { CrearLogSistemaInterface } from './interfaces/auditoria.interface';
import {
  AuditoriaRepository,
  type LogAuditoriaConOperadorRow,
} from './repositories/auditoria.repository';

const SENSITIVE_KEYS_SET = new Set<string>([
  'password',
  'password_hash',
  'passwordhash',
  'qr_token_hash',
  'qrtokenhash',
  'token',
  'accesstoken',
  'access_token',
  'refreshtoken',
  'refresh_token',
  'secret',
  'jwt_secret',
  'jwtsecret',
  'authorization',
  'cookie',
  'database_url',
  'databaseurl',
]);

const REDACTED_MASK = '[REDACTED]';

@Injectable()
export class AuditoriaService {
  constructor(private readonly auditoriaRepository: AuditoriaRepository) {}

  /**
   * Registra un evento en logs_sistema ocultando antes cualquier dato sensible.
   */
  async registrarLog(
    payload: CrearLogSistemaInterface,
  ): Promise<LogSistemaRecord> {
    const datosAnterioresSanitizados = this.sanitizarPayload(
      payload.datosAnteriores ?? null,
    );
    const datosNuevosSanitizados = this.sanitizarPayload(
      payload.datosNuevos ?? null,
    );

    return this.auditoriaRepository.registrarLog({
      usuarioId: payload.usuarioId ?? null,
      rolEnMomento: payload.rolEnMomento ?? null,
      nivel: payload.nivel ?? 'INFO',
      modulo: payload.modulo.trim().toUpperCase().slice(0, 50),
      accion: payload.accion.trim().toUpperCase().slice(0, 100),
      entidadAfectada: payload.entidadAfectada
        ? payload.entidadAfectada.trim().slice(0, 50)
        : null,
      entidadId: payload.entidadId ?? null,
      datosAnteriores: datosAnterioresSanitizados,
      datosNuevos: datosNuevosSanitizados,
      detallesAdicionales: payload.detallesAdicionales ?? null,
      direccionIp: payload.direccionIp
        ? payload.direccionIp.trim().slice(0, 45)
        : null,
      userAgent: payload.userAgent ?? null,
    });
  }

  /**
   * Consulta paginada de la bitácora de auditoría con filtros dinámicos para el Administrador.
   */
  async consultarBitacora(
    filtro: FiltroLogsAuditoriaDto,
  ): Promise<PaginatedLogsAuditoriaResponseDto> {
    if (filtro.fechaDesde && filtro.fechaHasta) {
      const desde = new Date(filtro.fechaDesde);
      const hasta = new Date(filtro.fechaHasta);
      if (desde.getTime() > hasta.getTime()) {
        throw new BadRequestException(
          'La fecha inicial (fechaDesde) no puede ser posterior a la fecha final (fechaHasta).',
        );
      }
    }

    const page = filtro.page ?? 1;
    const limit = filtro.limit ?? 20;

    const { items, totalItems } =
      await this.auditoriaRepository.findPaginated(filtro);
    const totalPages = totalItems > 0 ? Math.ceil(totalItems / limit) : 0;

    return {
      items: items.map((row) => this.mapToDetalleDto(row)),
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
   * Obtiene el detalle completo de un evento específico en la bitácora por su ID secuencial (BIGINT).
   */
  async obtenerDetalleLog(id: number): Promise<LogAuditoriaDetalleDto> {
    const row = await this.auditoriaRepository.findById(id);

    if (!row) {
      throw new NotFoundException(
        `No se encontró ningún registro de auditoría con el identificador #${id}.`,
      );
    }

    return this.mapToDetalleDto(row);
  }

  /**
   * Función pura recursiva que clona un objeto y reemplaza por '[REDACTED]' cualquier clave sensible.
   */
  private sanitizarPayload(
    datos: Record<string, unknown> | null,
  ): Record<string, unknown> | null {
    if (!datos || typeof datos !== 'object' || Array.isArray(datos)) {
      return null;
    }

    return this.sanitizarObjetoRecursivo(datos);
  }

  private sanitizarObjetoRecursivo(
    source: Record<string, unknown>,
  ): Record<string, unknown> {
    const resultado: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(source)) {
      const normalizedKey = key.trim().toLowerCase();

      if (SENSITIVE_KEYS_SET.has(normalizedKey)) {
        resultado[key] = REDACTED_MASK;
        continue;
      }

      if (value instanceof Date) {
        resultado[key] = value.toISOString();
      } else if (Array.isArray(value)) {
        resultado[key] = value.map((item: unknown) => {
          if (item && typeof item === 'object' && !Array.isArray(item)) {
            return this.sanitizarObjetoRecursivo(
              item as Record<string, unknown>,
            );
          }
          return item;
        });
      } else if (value && typeof value === 'object') {
        resultado[key] = this.sanitizarObjetoRecursivo(
          value as Record<string, unknown>,
        );
      } else {
        resultado[key] = value;
      }
    }

    return resultado;
  }

  private mapToDetalleDto(
    row: LogAuditoriaConOperadorRow,
  ): LogAuditoriaDetalleDto {
    const { log, operador } = row;

    return {
      id: Number(log.id),
      usuarioId: log.usuarioId,
      rolEnMomento: log.rolEnMomento,
      nivel: log.nivel,
      modulo: log.modulo,
      accion: log.accion,
      entidadAfectada: log.entidadAfectada,
      entidadId: log.entidadId,
      datosAnteriores: this.sanitizarPayload(log.datosAnteriores),
      datosNuevos: this.sanitizarPayload(log.datosNuevos),
      detallesAdicionales: log.detallesAdicionales,
      direccionIp: log.direccionIp,
      userAgent: log.userAgent,
      createdAt: log.createdAt.toISOString(),
      operador: operador
        ? {
            id: operador.id,
            nombre: operador.nombre,
            apellidos: operador.apellidos,
            nombreCompleto: `${operador.nombre} ${operador.apellidos}`.trim(),
            matriculaOIdentificador: operador.matriculaOIdentificador,
            email: operador.email,
            rol: operador.rol,
          }
        : null,
    };
  }
}
