import { UserProfileDto } from './user-profile.dto';

export class LoginResponseDto {
  /**
   * Token de acceso JWT firmado para autenticación Bearer. Ausente cuando el
   * login requiere un segundo factor (`mfaRequired`) o enrolamiento (`mfaSetupRequired`).
   * @example 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...'
   */
  accessToken?: string;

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
   * Perfil del usuario autenticado. Ausente mientras el login no esté completo.
   */
  user?: UserProfileDto;

  /**
   * `true` si debe completarse el login en `POST /auth/mfa/login` con `mfaToken`.
   * @example true
   */
  mfaRequired?: boolean;

  /**
   * `true` si el usuario debe enrolar MFA con `POST /auth/mfa/setup` y `activate` usando `mfaToken`.
   * @example true
   */
  mfaSetupRequired?: boolean;

  /**
   * Token temporal (5 min) válido solo para los endpoints `/auth/mfa/*` del flujo de login.
   * @example 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...'
   */
  mfaToken?: string;
}
