import { randomUUID } from 'node:crypto';
import type { Response } from 'express';

export const REQUEST_ID_HEADER = 'X-Request-Id';

const REQUEST_ID_VALIDO = /^[A-Za-z0-9._-]{8,64}$/;

/**
 * Reutiliza el `X-Request-Id` entrante (p. ej. el que asigna Nginx) solo si es
 * un identificador seguro; en cualquier otro caso genera un UUID nuevo para no
 * permitir inyección de contenido arbitrario en los logs.
 */
export function resolverRequestId(cabecera: unknown): string {
  const valor: unknown = Array.isArray(cabecera)
    ? (cabecera as unknown[])[0]
    : cabecera;

  if (typeof valor === 'string' && REQUEST_ID_VALIDO.test(valor)) {
    return valor;
  }

  return randomUUID();
}

/**
 * Obtiene el identificador de la petición asignado por `HttpLoggingMiddleware`.
 */
export function obtenerRequestId(res: Response): string | undefined {
  const locals = res.locals as { requestId?: unknown } | undefined;
  return typeof locals?.requestId === 'string' ? locals.requestId : undefined;
}
