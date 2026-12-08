import { Transform } from 'class-transformer';
import { IsEmail, MaxLength } from 'class-validator';

export class SolicitarRecuperacionPasswordDto {
  /**
   * Correo electrónico registrado de la cuenta a recuperar.
   * @example lector@universidad.edu.mx
   */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail({}, { message: 'Debe proporcionar un correo electrónico válido.' })
  @MaxLength(150, {
    message: 'El correo electrónico no puede exceder 150 caracteres.',
  })
  email!: string;
}

export class PasswordResetMessageResponseDto {
  /**
   * Mensaje descriptivo del resultado de la solicitud o restablecimiento.
   */
  message!: string;
}
