import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import type { Request, Response } from 'express';
import { JsonLogWriter } from './json-log.writer';
import { rutaParaLog } from './http-logging.middleware';
import { obtenerRequestId } from './request-id.util';

export const MENSAJE_ERROR_INTERNO = 'Error interno del servidor.';

/**
 * Filtro global de excepciones.
 *
 * - 4xx: responde exactamente igual que el filtro por defecto de Nest.
 * - 5xx: registra en los logs el `requestId`, el nombre, el mensaje y el stack
 *   del error, y responde al cliente sin stack ni detalles internos, incluyendo
 *   el `requestId` para poder rastrear el incidente.
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  constructor(
    private readonly adapterHost: HttpAdapterHost,
    private readonly logWriter: JsonLogWriter,
  ) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request>();
    const res = ctx.getResponse<Response>();
    const { httpAdapter } = this.adapterHost;

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    if (status < 500) {
      httpAdapter.reply(res, cuerpoHttpException(exception), status);
      return;
    }

    const requestId = obtenerRequestId(res) ?? null;
    const error = exception instanceof Error ? exception : undefined;

    this.logWriter.write('error', 'ExceptionFilter', {
      requestId,
      method: req.method,
      path: rutaParaLog(req),
      status,
      error: error?.name ?? typeof exception,
      message: error?.message ?? String(exception),
      stack: error?.stack ?? null,
    });

    if (res.headersSent) {
      return;
    }

    const cuerpo =
      exception instanceof HttpException
        ? { ...cuerpoHttpException(exception), requestId }
        : { statusCode: status, message: MENSAJE_ERROR_INTERNO, requestId };

    httpAdapter.reply(res, cuerpo, status);
  }
}

function cuerpoHttpException(exception: unknown): Record<string, unknown> {
  if (!(exception instanceof HttpException)) {
    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: MENSAJE_ERROR_INTERNO,
    };
  }

  const respuesta = exception.getResponse();

  if (typeof respuesta === 'object' && respuesta !== null) {
    return respuesta as Record<string, unknown>;
  }

  return { statusCode: exception.getStatus(), message: respuesta };
}
