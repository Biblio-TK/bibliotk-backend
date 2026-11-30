import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDefined,
  IsIn,
  IsISO8601,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  TIPOS_OPERACION_SYNC_OFFLINE,
  type TipoOperacionSyncOffline,
} from '../../../database/schema';
import {
  ESTADOS_EJEMPLAR_DEVOLUCION,
  type EstadoEjemplarDevolucion,
} from '../../prestamos/dto/registrar-devolucion.dto';

export class SyncOperacionPayloadDto {
  /**
   * Token QR escaneado, matrícula o UUID del lector (requerido para `PRESTAMO`).
   * @example '20260001'
   */
  @IsOptional()
  @IsString()
  @MaxLength(150)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  identificadorUsuario?: string;

  /**
   * Código de inventario, ISBN o UUID del ejemplar físico (requerido para `PRESTAMO` y opcional para `DEVOLUCION`).
   * @example 'BTK-2026-CC0001'
   */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  identificadorEjemplar?: string;

  /**
   * Identificador UUID de un préstamo existente en línea (para `DEVOLUCION`).
   * @example '66666666-6666-4666-8666-666666666666'
   */
  @IsOptional()
  @IsUUID()
  prestamoId?: string;

  /**
   * UUID local (`idTransaccionLocal`) de un préstamo creado offline cuando la devolución ocurrió antes de sincronizarlo.
   * @example '550e8400-e29b-41d4-a716-446655440000'
   */
  @IsOptional()
  @IsUUID()
  prestamoIdTransaccionLocal?: string;

  /**
   * Resultado de la inspección física al recibir el ejemplar (para `DEVOLUCION`).
   * @example false
   */
  @IsOptional()
  @IsBoolean()
  devueltoConDanos?: boolean;

  /**
   * Observaciones sobre la condición física o incidentes en la devolución.
   * @example 'Ejemplar entregado en óptimas condiciones.'
   */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  notasDevolucion?: string;

  /**
   * Estado físico destino para el ejemplar tras su recepción (`DISPONIBLE`, `EN_REPARACION`, `EXTRAVIADO` o `BAJA`).
   * @example 'DISPONIBLE'
   */
  @IsOptional()
  @IsIn(ESTADOS_EJEMPLAR_DEVOLUCION)
  estadoEjemplarDestino?: EstadoEjemplarDevolucion;

  /**
   * Monto económico en MXN a cobrar por concepto de daño al material, si aplica.
   * @example 0
   */
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  montoMultaDano?: number;
}

export class SyncOperacionItemDto {
  /**
   * UUID único generado localmente en IndexedDB para idempotencia de la operación.
   * @example '550e8400-e29b-41d4-a716-446655440000'
   */
  @IsUUID()
  idTransaccionLocal!: string;

  /**
   * Tipo de operación capturada offline (`PRESTAMO` o `DEVOLUCION`).
   * @example 'PRESTAMO'
   */
  @IsIn(TIPOS_OPERACION_SYNC_OFFLINE)
  tipoOperacion!: TipoOperacionSyncOffline;

  /**
   * Marca de tiempo ISO 8601 en la que ocurrió la operación en la terminal local (usada para ordenar cronológicamente).
   * @example '2026-11-29T18:30:00.000Z'
   */
  @IsISO8601()
  timestampEventoLocal!: string;

  /**
   * Identificador de la terminal o dispositivo PWA origen de esta operación (sobrescribe al del lote si se indica).
   * @example 'MOSTRADOR-PWA-01'
   */
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  terminalOrigen?: string;

  /**
   * Datos de la operación de préstamo o devolución capturados offline.
   */
  @IsDefined()
  @ValidateNested()
  @Type(() => SyncOperacionPayloadDto)
  payload!: SyncOperacionPayloadDto;
}

export class SyncBatchDto {
  /**
   * Identificador de la terminal o dispositivo PWA que envía el lote de sincronización.
   * @example 'MOSTRADOR-PWA-01'
   */
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  terminalOrigen?: string;

  /**
   * Arreglo de operaciones capturadas offline (entre 1 y 100 operaciones por lote).
   */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => SyncOperacionItemDto)
  operaciones!: SyncOperacionItemDto[];
}
