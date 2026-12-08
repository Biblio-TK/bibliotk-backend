import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsISO8601,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';
import type { EstadoEjemplar } from '../../../database/schema/books.schema';

export const ESTADOS_EJEMPLAR_DEVOLUCION = [
  'DISPONIBLE',
  'EN_REPARACION',
  'EXTRAVIADO',
  'BAJA',
] as const;

export type EstadoEjemplarDevolucion =
  (typeof ESTADOS_EJEMPLAR_DEVOLUCION)[number] & EstadoEjemplar;

export class PrestamoIdParamDto {
  /**
   * Identificador único UUID del préstamo.
   * @example '550e8400-e29b-41d4-a716-446655440000'
   */
  @IsUUID()
  id!: string;
}

export class RegistrarDevolucionDto {
  /**
   * Resultado de la inspección física obligatoria al recibir el ejemplar en mostrador (RF-09).
   * @example false
   */
  @IsBoolean()
  devueltoConDanos!: boolean;

  /**
   * Observaciones del bibliotecario sobre la condición física o incidentes en la devolución.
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
   * Estado físico destino para el ejemplar tras su recepción (por defecto DISPONIBLE o EN_REPARACION si presenta daños).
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

  /**
   * Indica si la devolución se capturó originalmente en modo offline en IndexedDB (RF-18..20).
   * @example false
   */
  @IsOptional()
  @IsBoolean()
  creadoOffline?: boolean;

  /**
   * UUID único generado localmente durante el modo offline para trazabilidad e idempotencia.
   * @example '550e8400-e29b-41d4-a716-446655440000'
   */
  @IsOptional()
  @IsUUID()
  idTransaccionLocal?: string;

  /**
   * Marca de tiempo ISO 8601 en la que se recibió el material originalmente en la terminal offline.
   * @example '2026-11-29T18:30:00.000Z'
   */
  @IsOptional()
  @IsISO8601()
  timestampEventoLocal?: string;
}

export class RegistrarDevolucionPorEjemplarDto extends RegistrarDevolucionDto {
  /**
   * Código de inventario, UUID del ejemplar físico o código ISBN escaneado en mostrador.
   * @example 'BTK-2026-CC0001'
   */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({
    message: 'El identificador del ejemplar debe ser una cadena de texto.',
  })
  @IsNotEmpty({
    message: 'El identificador del ejemplar es obligatorio.',
  })
  @MaxLength(100)
  identificadorEjemplar!: string;
}
