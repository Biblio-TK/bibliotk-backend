import { UserProfileDto } from './user-profile.dto';

export class LoginResponseDto {
  /**
   * Token de acceso JWT firmado para autenticación Bearer.
   * @example 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...'
   */
  accessToken!: string;

  /**
   * Esquema de autenticación HTTP requerido en el encabezado Authorization.
   * @example 'Bearer'
   */
  tokenType!: string;

  /**
   * Tiempo de vigencia del token expresado en segundos.
   * @example 28800
   */
  expiresIn!: number;

  /**
   * Perfil del usuario autenticado.
   */
  user!: UserProfileDto;
}
