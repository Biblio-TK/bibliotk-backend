import { SetMetadata } from '@nestjs/common';
import type { MfaScope } from '../mfa.constants';

export const MFA_SCOPES_KEY = 'mfaScopes';

/** Define los `scope` de JWT aceptados por un endpoint del flujo MFA. */
export const MfaScopes = (...scopes: MfaScope[]) =>
  SetMetadata(MFA_SCOPES_KEY, scopes);
