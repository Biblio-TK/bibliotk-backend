import {
  type ArgumentsHost,
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { HttpAdapterHost } from '@nestjs/core';
import {
  HttpExceptionFilter,
  MENSAJE_ERROR_INTERNO,
} from './http-exception.filter';
import type { JsonLogWriter } from './json-log.writer';

describe('HttpExceptionFilter', () => {
  let reply: jest.Mock;
  let logWriter: { write: jest.Mock };
  let filtro: HttpExceptionFilter;
  let res: { locals: Record<string, unknown>; headersSent: boolean };

  const crearHost = (): ArgumentsHost =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({
          method: 'GET',
          originalUrl: '/libros/inventario',
          url: '/libros/inventario',
          route: { path: '/libros/inventario' },
        }),
        getResponse: () => res,
      }),
    }) as unknown as ArgumentsHost;

  beforeEach(() => {
    reply = jest.fn();
    logWriter = { write: jest.fn() };
    res = { locals: { requestId: 'req-test-0001' }, headersSent: false };
    filtro = new HttpExceptionFilter(
      { httpAdapter: { reply } } as unknown as HttpAdapterHost,
      logWriter as unknown as JsonLogWriter,
    );
  });

  it('responde los 4xx igual que Nest y no los registra como error', () => {
    const excepcion = new BadRequestException(['isbn debe ser válido']);

    filtro.catch(excepcion, crearHost());

    expect(reply).toHaveBeenCalledWith(res, excepcion.getResponse(), 400);
    expect(logWriter.write).not.toHaveBeenCalled();
  });

  it('registra el stack de un error desconocido y responde 500 sin stack', () => {
    const error = new Error('fallo de conexión con detalle interno');

    filtro.catch(error, crearHost());

    expect(logWriter.write).toHaveBeenCalledWith(
      'error',
      'ExceptionFilter',
      expect.objectContaining({
        requestId: 'req-test-0001',
        status: 500,
        error: 'Error',
        message: 'fallo de conexión con detalle interno',
        stack: error.stack,
        path: '/libros/inventario',
      }),
    );

    const [, cuerpo, status] = reply.mock.calls[0] as [
      unknown,
      Record<string, unknown>,
      number,
    ];
    expect(status).toBe(500);
    expect(cuerpo).toEqual({
      statusCode: 500,
      message: MENSAJE_ERROR_INTERNO,
      requestId: 'req-test-0001',
    });
    expect(JSON.stringify(cuerpo)).not.toContain('detalle interno');
    expect(JSON.stringify(cuerpo)).not.toContain('at ');
  });

  it('conserva el cuerpo de un HttpException 5xx y le agrega el requestId', () => {
    const excepcion = new ServiceUnavailableException({
      status: 'error',
      database: 'down',
    });

    filtro.catch(excepcion, crearHost());

    expect(logWriter.write).toHaveBeenCalledTimes(1);
    expect(reply).toHaveBeenCalledWith(
      res,
      { status: 'error', database: 'down', requestId: 'req-test-0001' },
      503,
    );
  });

  it('solo registra si la respuesta ya fue enviada', () => {
    res.headersSent = true;

    filtro.catch(new Error('tarde'), crearHost());

    expect(logWriter.write).toHaveBeenCalledTimes(1);
    expect(reply).not.toHaveBeenCalled();
  });
});
