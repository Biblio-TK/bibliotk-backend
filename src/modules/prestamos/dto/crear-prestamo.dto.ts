import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class CrearPrestamoDto {
  /**
   * Token QR escaneado, matrícula/identificador o UUID del lector.
   * @example '20260001'
   */
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  identificadorUsuario!: string;

  /**
   * Código de inventario del ejemplar físico, código ISBN o UUID del ejemplar.
   * @example 'BTK-2026-CC0001'
   */
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  identificadorEjemplar!: string;

  /**
   * Indica si el préstamo se capturó originalmente en modo offline en IndexedDB (RF-18).
   * @example false
   */
  @IsOptional()
  @IsBoolean()
  creadoOffline?: boolean;

  /**
   * UUID único generado localmente durante el modo offline para prevenir duplicados al sincronizar.
   * @example '550e8400-e29b-41d4-a716-446655440000'
   */
  @IsOptional()
  @IsUUID()
  idTransaccionLocal?: string;
}
