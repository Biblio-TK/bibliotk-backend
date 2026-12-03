import { applyDecorators, SetMetadata } from '@nestjs/common';
import { ApiForbiddenResponse, ApiHeader } from '@nestjs/swagger';
import { MFA_PROOF_OPENAPI_HEADER, type AccionMfa } from '../mfa.constants';

export const REQUIRE_MFA_KEY = 'requireMfaAccion';

/**
 * Marca un endpoint como acción delicada que exige prueba step-up de MFA
 * (encabezado `X-MFA-Proof`, obtenido en `POST /auth/mfa/step-up`).
 * Requiere que `MfaGuard` esté activo en el controlador o método.
 */
export const RequireMfa = (accion: AccionMfa) =>
  applyDecorators(
    SetMetadata(REQUIRE_MFA_KEY, accion),
    ApiHeader({
      name: MFA_PROOF_OPENAPI_HEADER,
      required: false,
      description: `Prueba MFA de un solo uso para la acción ${accion}. Obligatoria para personal con MFA.`,
    }),
    ApiForbiddenResponse({
      description:
        'Sin privilegios, o falta/es inválida la prueba MFA (code MFA_REQUIRED).',
    }),
  );
