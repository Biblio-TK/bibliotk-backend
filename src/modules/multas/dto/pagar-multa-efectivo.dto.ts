import { Transform } from 'class-transformer';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class MultaIdParamDto {
  /**
   * ID de la multa.
   * @example '550e8400-e29b-41d4-a716-446655440000'
   */
  @IsUUID()
  id!: string;
}

export class PagarMultaEfectivoDto {
  /**
   * ID del bibliotecario o administrador que recibe el pago.
   * @example '660e8400-e29b-41d4-a716-446655440001'
   */
  @IsOptional()
  @IsUUID()
  gestionadaPorId?: string;

  /**
   * Folio del recibo de pago en efectivo (se genera automáticamente si no se envía).
   * @example 'EFEC-2026-000145'
   */
  @IsOptional()
  @IsString()
  @MaxLength(50)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  folioReciboEfectivo?: string;
}
