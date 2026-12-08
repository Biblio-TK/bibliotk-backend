import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import type { AuthenticatedUser } from '../../auth/interfaces/jwt-payload.interface';
import { JsonLogWriter, type NivelLog } from './json-log.writer';
import { MetricsService } from './metrics.service';
import { REQUEST_ID_HEADER, resolverRequestId } from './request-id.util';

/**
 * Registra una línea JSON por petición HTTP (method, path, status, ms, userId,
 * requestId) y alimenta las métricas de `/health/metrics`.
 *
 * Es un middleware y no un interceptor porque los interceptores de Nest se
 * ejecutan después de los guards: un interceptor no vería los 401, 403 y 429
 * que responden `JwtAuthGuard`, `RolesGuard` y `ThrottlerGuard`, que son
 * justamente las señales de seguridad que interesa registrar.
 *
 * Nunca registra cuerpo, query string ni cabeceras, así que contraseñas,
 * tokens JWT y tokens de recuperación no llegan a los logs.
 */
@Injectable()
export class HttpLoggingMiddleware implements NestMiddleware {
  constructor(
    private readonly metrics: MetricsService,
    private readonly logWriter: JsonLogWriter,
  ) {}

  use(req: Request, res: Response, next: NextFunction): void {
    const inicio = process.hrtime.bigint();
    const requestId = resolverRequestId(req.headers['x-request-id']);

    (res.locals as { requestId?: string }).requestId = requestId;
    res.setHeader(REQUEST_ID_HEADER, requestId);

    res.on('finish', () => {
      const duracionMs = Number(process.hrtime.bigint() - inicio) / 1_000_000;
      const status = res.statusCode;
      const usuario = req.user as AuthenticatedUser | undefined;

      this.metrics.registrarPeticion(status, duracionMs);
      this.logWriter.write(nivelPorStatus(status), 'HTTP', {
        requestId,
        method: req.method,
        path: rutaParaLog(req),
        status,
        ms: Math.round(duracionMs * 10) / 10,
        userId: usuario?.id ?? null,
        ip: req.ip ?? null,
      });
    });

    next();
  }
}

function nivelPorStatus(status: number): NivelLog {
  if (status >= 500) {
    return 'error';
  }
  if (status >= 400) {
    return 'warn';
  }
  return 'info';
}

/**
 * Usa el patrón de la ruta de Nest (`/usuarios/qr/:token`) cuando existe para
 * no escribir en los logs tokens que viajan como parámetro de ruta; para rutas
 * inexistentes usa la ruta real sin query string.
 */
export function rutaParaLog(req: Request): string {
  const patron = (req.route as { path?: unknown } | undefined)?.path;

  if (typeof patron === 'string') {
    return patron;
  }

  return (req.originalUrl ?? req.url).split('?')[0];
}
