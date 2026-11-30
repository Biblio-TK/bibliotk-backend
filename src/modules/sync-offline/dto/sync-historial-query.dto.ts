import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  TIPOS_OPERACION_SYNC_OFFLINE,
  type TipoOperacionSyncOffline,
} from '../../../database/schema';

export class FiltroHistorialSyncDto {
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
   * Filtrar por tipo de operación (`PRESTAMO` o `DEVOLUCION`).
   * @example 'PRESTAMO'
   */
  @IsOptional()
  @IsIn(TIPOS_OPERACION_SYNC_OFFLINE)
  tipoOperacion?: TipoOperacionSyncOffline;

  /**
   * Filtrar por resultado de sincronización (`true` exitosas, `false` con conflicto).
   * @example true
   */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (value === 'true') return true;
    if (value === 'false') return false;
    return value;
  })
  @IsBoolean()
  sincronizadoExitosamente?: boolean;

  /**
   * Filtrar por nombre o identificador parcial de la terminal origen.
   * @example 'MOSTRADOR-PWA-01'
   */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  terminalOrigen?: string;

  /**
   * Filtrar por UUID del bibliotecario o administrador que ejecutó la sincronización.
   * @example '11111111-1111-4111-8111-111111111111'
   */
  @IsOptional()
  @IsUUID()
  bibliotecarioId?: string;

  /**
   * Fecha inicial (ISO 8601) sobre la fecha de sincronización (`createdAt`).
   * @example '2026-11-01T00:00:00.000Z'
   */
  @IsOptional()
  @IsISO8601()
  fechaDesde?: string;

  /**
   * Fecha final (ISO 8601) sobre la fecha de sincronización (`createdAt`).
   * @example '2026-11-30T23:59:59.999Z'
   */
  @IsOptional()
  @IsISO8601()
  fechaHasta?: string;
}
