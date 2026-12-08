import type { RolUsuario } from '../../database/schema';

/** Roles que deben contar con MFA (cuando `MFA_ENFORCED=true` o ya enrolados). */
export const ROLES_CON_MFA: readonly RolUsuario[] = ['ADMIN', 'BIBLIOTECARIO'];

/** Acciones delicadas protegidas con verificación step-up. */
export const ACCIONES_MFA = [
  'MULTA_CONDONAR',
  'MULTA_PAGO_EFECTIVO',
  'MULTA_SANCION_MATERIAL',
  'MULTA_CONFIG',
  'LIBRO_BAJA',
  'EJEMPLAR_ESTADO',
  'USUARIO_BAJA',
  'USUARIO_DICTAMINAR',
  'USUARIO_CREDENCIAL_REGENERAR',
  'PERSONAL_CREAR',
  'PERSONAL_EDITAR',
  'PERSONAL_BAJA',
  'MFA_RESET_USUARIO',
  'MFA_CODIGOS_RESPALDO',
  'SESION_REVOCAR',
  'USUARIO_SESIONES_REVOCAR',
  'PREGUNTA_SEGURIDAD_CONFIGURAR',
] as const;

export type AccionMfa = (typeof ACCIONES_MFA)[number];

/** Ámbito (`scope`) de los JWT emitidos durante el flujo MFA. */
export type MfaScope = 'access' | 'mfa_login' | 'mfa_setup' | 'step_up';

export const MFA_PROOF_HEADER = 'x-mfa-proof';
export const MFA_PROOF_OPENAPI_HEADER = 'X-MFA-Proof';
export const MFA_LOGIN_TOKEN_TTL_SECONDS = 300;
export const CANTIDAD_CODIGOS_RESPALDO = 10;
