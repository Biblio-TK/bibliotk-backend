import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { IsStrongUsuarioPassword } from '../../modules/usuarios/dto/usuario-validators.decorator';

export class RestablecerPasswordDto {
  /**
   * Token de recuperación de un solo uso recibido por correo electrónico.
   * @example 9b2c1a0f8e7d6c5b4a3f2e1d0c9b8a7f6e5d4c3b2a1f0e9d8c7b6a5f4e3d2c1b
   */
  @IsString({ message: 'El token de recuperación debe ser una cadena válida.' })
  @IsNotEmpty({ message: 'El token de recuperación es obligatorio.' })
  @MaxLength(256, {
    message: 'El token de recuperación excede la longitud máxima permitida.',
  })
  token!: string;

  /**
   * Nueva contraseña de acceso (mínimo 8 caracteres, 1 mayúscula, 1 minúscula, 1 número y 1 carácter especial).
   * @example NuevaClave#2026
   */
  @IsStrongUsuarioPassword()
  nuevaPassword!: string;
}
