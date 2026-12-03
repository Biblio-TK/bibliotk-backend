import type { RolUsuario } from '../../database/schema';
import type { MfaScope } from '../mfa/mfa.constants';

export interface JwtPayload {
  sub: string;
  email: string;
  matricula: string;
  rol: RolUsuario;
  /** Ámbito del token. Ausente en tokens legados (equivale a `access`). */
  scope?: MfaScope;
  /** Métodos de autenticación usados (`pwd`, `otp`). */
  amr?: string[];
  /** Acción autorizada (solo `step_up`). */
  accion?: string;
  /** Recurso autorizado (solo `step_up`). */
  recursoId?: string;
  jti?: string;
  iat?: number;
  exp?: number;
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  matriculaOIdentificador: string;
  rol: RolUsuario;
}
