import { Transform, Type } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  nivelLogEnum,
  rolUsuarioEnum,
  type NivelLog,
  type RolUsuario,
} from '../../../database/schema/multas-auditoria.schema';

export class LogIdParamDto {
  /**
   * ID numérico del registro de auditoría.
   * @example 1
   */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  id!: number;
}

export class FiltroLogsAuditoriaDto {
  /**
   * Número de página (inicia en 1).
   * @example 1
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  /**
   * Cantidad de registros por página (máximo 100).
   * @example 20
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  /**
   * Módulo donde ocurrió la acción (AUTH, INVENTARIO, PRESTAMOS, MULTAS, USUARIOS).
   * @example 'MULTAS'
   */
  @IsOptional()
  @IsString()
  @MaxLength(50)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  modulo?: string;

  /**
   * Nivel de importancia del evento.
   * @example 'INFO'
   */
  @IsOptional()
  @IsIn(nivelLogEnum.enumValues)
  nivel?: NivelLog;

  /**
   * ID del usuario que realizó la acción.
   * @example '550e8400-e29b-41d4-a716-446655440000'
   */
  @IsOptional()
  @IsUUID()
  usuarioId?: string;

  /**
   * Tabla o entidad afectada.
   * @example 'multas'
   */
  @IsOptional()
  @IsString()
  @MaxLength(50)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  entidadAfectada?: string;

  /**
   * Nombre de la acción realizada.
   * @example 'PAGAR_MULTA_EFECTIVO'
   */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  accion?: string;

  /**
   * Fecha inicial de búsqueda (ISO 8601).
   * @example '2026-01-01T00:00:00.000Z'
   */
  @IsOptional()
  @IsDateString()
  fechaDesde?: string;

  /**
   * Fecha final de búsqueda (ISO 8601).
   * @example '2026-12-31T23:59:59.999Z'
   */
  @IsOptional()
  @IsDateString()
  fechaHasta?: string;
}

export class OperadorAuditoriaResumenDto {
  /**
   * ID del usuario operador.
   * @example '550e8400-e29b-41d4-a716-446655440000'
   */
  id!: string;

  /**
   * Nombre del operador.
   * @example 'Laura'
   */
  nombre!: string;

  /**
   * Apellidos del operador.
   * @example 'Méndez Ríos'
   */
  apellidos!: string;

  /**
   * Nombre completo del operador.
   * @example 'Laura Méndez Ríos'
   */
  nombreCompleto!: string;

  /**
   * Matrícula o identificador del operador.
   * @example 'BIB-2026-001'
   */
  matriculaOIdentificador!: string;

  /**
   * Correo electrónico del operador.
   * @example 'biblio@bibliotk.utt.edu.mx'
   */
  email!: string;

  /**
   * Rol del usuario.
   * @example 'BIBLIOTECARIO'
   */
  @IsIn(rolUsuarioEnum.enumValues)
  rol!: RolUsuario;
}

export class LogAuditoriaDetalleDto {
  /**
   * ID numérico del evento.
   * @example 42
   */
  id!: number;

  /**
   * ID del usuario que ejecutó la acción.
   * @example '550e8400-e29b-41d4-a716-446655440000'
   */
  usuarioId!: string | null;

  /**
   * Rol del usuario al momento de la acción.
   * @example 'BIBLIOTECARIO'
   */
  rolEnMomento!: RolUsuario | null;

  /**
   * Nivel del evento.
   * @example 'INFO'
   */
  nivel!: NivelLog;

  /**
   * Módulo del sistema.
   * @example 'MULTAS'
   */
  modulo!: string;

  /**
   * Acción registrada.
   * @example 'PAGAR_MULTA_EFECTIVO'
   */
  accion!: string;

  /**
   * Tabla o entidad afectada.
   * @example 'multas'
   */
  entidadAfectada!: string | null;

  /**
   * ID del registro afectado.
   * @example '770e8400-e29b-41d4-a716-446655440002'
   */
  entidadId!: string | null;

  /**
   * Datos del registro antes del cambio.
   * @example { "estado": "PENDIENTE", "monto": "45.00" }
   */
  datosAnteriores!: Record<string, unknown> | null;

  /**
   * Datos del registro después del cambio.
   * @example { "estado": "PAGADA_EFECTIVO", "folioReciboEfectivo": "EFEC-2026-000123" }
   */
  datosNuevos!: Record<string, unknown> | null;

  /**
   * Descripción adicional del evento.
   * @example 'Liquidación de multa en efectivo en mostrador.'
   */
  detallesAdicionales!: string | null;

  /**
   * Dirección IP de origen.
   * @example '192.168.1.25'
   */
  direccionIp!: string | null;

  /**
   * Navegador o cliente desde donde se envió la petición.
   * @example 'Mozilla/5.0'
   */
  userAgent!: string | null;

  /**
   * Fecha y hora del evento.
   * @example '2026-11-17T22:15:00.000Z'
   */
  createdAt!: string;

  /**
   * Datos del usuario que realizó la acción.
   */
  operador!: OperadorAuditoriaResumenDto | null;
}

export class MetadatosPaginacionAuditoriaDto {
  /**
   * Página actual.
   * @example 1
   */
  page!: number;

  /**
   * Registros por página.
   * @example 20
   */
  limit!: number;

  /**
   * Total de registros encontrados.
   * @example 125
   */
  totalItems!: number;

  /**
   * Total de páginas.
   * @example 7
   */
  totalPages!: number;

  /**
   * Indica si hay página anterior.
   * @example false
   */
  hasPreviousPage!: boolean;

  /**
   * Indica si hay página siguiente.
   * @example true
   */
  hasNextPage!: boolean;
}

export class PaginatedLogsAuditoriaResponseDto {
  /**
   * Lista de registros de auditoría de la página actual.
   */
  items!: LogAuditoriaDetalleDto[];

  /**
   * Información de paginación.
   */
  meta!: MetadatosPaginacionAuditoriaDto;
}
