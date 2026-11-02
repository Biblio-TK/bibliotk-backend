import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

export class LoginDto {
  /**
   * Correo electrónico institucional o matrícula/identificador del usuario.
   * @example 'admin@bibliotk.utt.edu.mx'
   */
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  identifier!: string;

  /**
   * Contraseña del usuario.
   * @example 'AdminBiblio2026!'
   */
  @IsString()
  @IsNotEmpty()
  @MinLength(6)
  @MaxLength(128)
  password!: string;
}
