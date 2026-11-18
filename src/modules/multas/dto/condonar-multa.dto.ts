import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CondonarMultaDto {
  /**
   * ID del administrador o bibliotecario que autoriza la condonación.
   * @example '660e8400-e29b-41d4-a716-446655440001'
   */
  @IsOptional()
  @IsUUID()
  gestionadaPorId?: string;

  /**
   * Motivo de la condonación (mínimo 10 caracteres).
   * @example 'Condonación autorizada por justificante médico oficial.'
   */
  @IsString()
  @IsNotEmpty()
  @MinLength(10)
  @MaxLength(500)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  justificacionCondonacion!: string;
}
