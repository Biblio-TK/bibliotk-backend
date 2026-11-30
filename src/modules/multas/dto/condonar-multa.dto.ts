import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

export class CondonarMultaDto {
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
