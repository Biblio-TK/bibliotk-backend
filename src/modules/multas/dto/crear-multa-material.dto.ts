import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';

export const MOTIVOS_SANCION_MATERIAL = [
  'DANO_MATERIAL',
  'PERDIDA_MATERIAL',
] as const;

export type MotivoSancionMaterial = (typeof MOTIVOS_SANCION_MATERIAL)[number];

export class CrearMultaMaterialDto {
  /**
   * ID del préstamo asociado al incidente.
   * @example '550e8400-e29b-41d4-a716-446655440000'
   */
  @IsUUID()
  @IsNotEmpty()
  prestamoId!: string;

  /**
   * Motivo de la sanción ('DANO_MATERIAL' o 'PERDIDA_MATERIAL').
   * @example 'DANO_MATERIAL'
   */
  @IsIn(MOTIVOS_SANCION_MATERIAL)
  motivo!: MotivoSancionMaterial;

  /**
   * Monto a cobrar en MXN (opcional si es pérdida y el ejemplar tiene costo estimado).
   * @example 250.00
   */
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  monto?: number;

  /**
   * ID del bibliotecario o administrador que registra la multa.
   * @example '660e8400-e29b-41d4-a716-446655440001'
   */
  @IsOptional()
  @IsUUID()
  gestionadaPorId?: string;

  /**
   * Descripción del daño o del extravío del ejemplar.
   * @example 'Páginas desprendidas y humedad en la cubierta trasera.'
   */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  detallesAdicionales?: string;
}
