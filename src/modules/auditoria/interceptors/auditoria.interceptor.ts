import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { Observable, tap } from 'rxjs';
import type { AuthenticatedUser } from '../../../auth/interfaces/jwt-payload.interface';
import { AuditoriaService } from '../auditoria.service';
import { AUDITAR_ACCION_KEY } from '../decorators/auditar-accion.decorator';
import type { AuditMetadata } from '../interfaces/auditoria.interface';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type RequestConUsuario = Request & {
  user?: AuthenticatedUser;
};

@Injectable()
export class AuditoriaInterceptor implements NestInterceptor {
  private readonly logger = new Logger(AuditoriaInterceptor.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly auditoriaService: AuditoriaService,
  ) {}

  intercept(
    context: ExecutionContext,
    next: CallHandler<unknown>,
  ): Observable<unknown> {
    const metadata = this.reflector.getAllAndOverride<
      AuditMetadata | undefined
    >(AUDITAR_ACCION_KEY, [context.getHandler(), context.getClass()]);

    if (!metadata) {
      return next.handle();
    }

    const request = context.switchToHttp().getRequest<RequestConUsuario>();
    const usuario = request.user;
    const direccionIp = this.extraerDireccionIp(request);
    const userAgent = this.extraerUserAgent(request);
    const datosEntrada = this.convertirARecord(request.body);

    return next.handle().pipe(
      tap((respuesta: unknown) => {
        const datosRespuesta = this.convertirARecord(respuesta);
        const entidadId = this.extraerEntidadId(request, datosRespuesta);

        void this.auditoriaService
          .registrarLog({
            usuarioId: usuario?.id ?? null,
            rolEnMomento: usuario?.rol ?? null,
            nivel: metadata.nivel ?? 'INFO',
            modulo: metadata.modulo,
            accion: metadata.accion,
            entidadAfectada: metadata.entidadAfectada ?? null,
            entidadId,
            datosAnteriores: datosEntrada,
            datosNuevos: datosRespuesta,
            detallesAdicionales:
              metadata.detallesAdicionales ??
              `Operación ${metadata.accion} completada en ${request.method} ${request.originalUrl}.`,
            direccionIp,
            userAgent,
          })
          .catch((error: unknown) => {
            const mensaje =
              error instanceof Error
                ? error.message
                : 'Error desconocido al registrar auditoría';
            this.logger.warn(
              `No se pudo persistir el evento de auditoría automática (${metadata.modulo}:${metadata.accion}): ${mensaje}`,
            );
          });
      }),
    );
  }

  private extraerDireccionIp(request: Request): string | null {
    const forwardedHeader = request.headers['x-forwarded-for'];
    if (typeof forwardedHeader === 'string' && forwardedHeader.length > 0) {
      const firstIp = forwardedHeader.split(',')[0]?.trim();
      if (firstIp) {
        return firstIp.slice(0, 45);
      }
    }
    if (Array.isArray(forwardedHeader) && forwardedHeader.length > 0) {
      const firstIp = forwardedHeader[0]?.trim();
      if (firstIp) {
        return firstIp.slice(0, 45);
      }
    }
    if (typeof request.ip === 'string' && request.ip.length > 0) {
      return request.ip.slice(0, 45);
    }
    return null;
  }

  private extraerUserAgent(request: Request): string | null {
    const uaHeader = request.headers['user-agent'];
    return typeof uaHeader === 'string' && uaHeader.trim().length > 0
      ? uaHeader.trim()
      : null;
  }

  private extraerEntidadId(
    request: Request,
    datosRespuesta: Record<string, unknown> | null,
  ): string | null {
    const paramId = request.params?.['id'];
    if (typeof paramId === 'string' && UUID_PATTERN.test(paramId)) {
      return paramId;
    }

    if (datosRespuesta && typeof datosRespuesta['id'] === 'string') {
      const responseId = datosRespuesta['id'];
      if (UUID_PATTERN.test(responseId)) {
        return responseId;
      }
    }

    return null;
  }

  private convertirARecord(valor: unknown): Record<string, unknown> | null {
    if (!valor || typeof valor !== 'object' || Array.isArray(valor)) {
      return null;
    }
    return valor as Record<string, unknown>;
  }
}
