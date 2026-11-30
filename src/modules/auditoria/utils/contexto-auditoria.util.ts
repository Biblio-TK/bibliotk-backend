import type { Request } from 'express';
import type { AuthenticatedUser } from '../../../auth/interfaces/jwt-payload.interface';
import type { ContextoAuditoriaRequest } from '../interfaces/auditoria.interface';

export interface MetadatosForensesRequest {
  direccionIp: string | null;
  userAgent: string | null;
}

/**
 * Extrae de forma segura la dirección IP real (truncada a 45 caracteres) y el User-Agent del Request HTTP.
 */
export function extraerMetadatosForenses(
  req?: Request,
): MetadatosForensesRequest {
  const forwardedHeader = req?.headers['x-forwarded-for'];
  let direccionIp: string | null = null;

  if (typeof forwardedHeader === 'string' && forwardedHeader.length > 0) {
    direccionIp = forwardedHeader.split(',')[0]?.trim().slice(0, 45) ?? null;
  } else if (Array.isArray(forwardedHeader) && forwardedHeader.length > 0) {
    direccionIp = forwardedHeader[0]?.trim().slice(0, 45) ?? null;
  } else if (typeof req?.ip === 'string' && req.ip.length > 0) {
    direccionIp = req.ip.slice(0, 45);
  }

  const uaHeader = req?.headers['user-agent'];
  const userAgent =
    typeof uaHeader === 'string' && uaHeader.trim().length > 0
      ? uaHeader.trim()
      : null;

  return {
    direccionIp,
    userAgent,
  };
}

/**
 * Combina la identidad del usuario autenticado con los metadatos forenses (IP y User-Agent) de la solicitud.
 */
export function extraerContextoAuditoria(
  req?: Request,
  actor?: AuthenticatedUser,
): ContextoAuditoriaRequest {
  const { direccionIp, userAgent } = extraerMetadatosForenses(req);

  return {
    usuarioId: actor?.id ?? null,
    rolEnMomento: actor?.rol ?? null,
    direccionIp,
    userAgent,
  };
}
