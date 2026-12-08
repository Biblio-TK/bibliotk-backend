import { EventEmitter } from 'node:events';
import type { NextFunction, Request, Response } from 'express';
import { HttpLoggingMiddleware, rutaParaLog } from './http-logging.middleware';
import type { JsonLogWriter } from './json-log.writer';
import type { MetricsService } from './metrics.service';
import { resolverRequestId } from './request-id.util';

type RegistroLog = [string, string, Record<string, unknown>];

type ResponseFalsa = EventEmitter & {
  statusCode: number;
  locals: Record<string, unknown>;
  setHeader: jest.Mock;
};

describe('HttpLoggingMiddleware', () => {
  let metrics: { registrarPeticion: jest.Mock };
  let logWriter: { write: jest.Mock<void, RegistroLog> };
  let middleware: HttpLoggingMiddleware;

  const crearRespuesta = (): ResponseFalsa =>
    Object.assign(new EventEmitter(), {
      statusCode: 200,
      locals: {},
      setHeader: jest.fn(),
    });

  beforeEach(() => {
    metrics = { registrarPeticion: jest.fn() };
    logWriter = { write: jest.fn<void, RegistroLog>() };
    middleware = new HttpLoggingMiddleware(
      metrics as unknown as MetricsService,
      logWriter as unknown as JsonLogWriter,
    );
  });

  it('registra una línea por petición con los campos esperados', () => {
    const req = {
      method: 'GET',
      headers: {},
      originalUrl: '/catalogo/libros?busqueda=clean',
      url: '/catalogo/libros?busqueda=clean',
      route: { path: '/catalogo/libros' },
      user: { id: 'usuario-1' },
      ip: '10.0.0.1',
    } as unknown as Request;
    const res = crearRespuesta();
    const next: NextFunction = jest.fn();

    middleware.use(req, res as unknown as Response, next);
    res.statusCode = 200;
    res.emit('finish');

    expect(next).toHaveBeenCalledTimes(1);
    expect(logWriter.write).toHaveBeenCalledTimes(1);
    const [nivel, contexto, registro] = logWriter.write.mock.calls[0];
    expect(nivel).toBe('info');
    expect(contexto).toBe('HTTP');
    expect(registro).toMatchObject({
      method: 'GET',
      path: '/catalogo/libros',
      status: 200,
      userId: 'usuario-1',
      ip: '10.0.0.1',
    });
    expect(typeof registro.ms).toBe('number');
    expect(registro.requestId).toBe(res.locals.requestId);
    expect(res.setHeader).toHaveBeenCalledWith(
      'X-Request-Id',
      registro.requestId,
    );
    expect(metrics.registrarPeticion).toHaveBeenCalledWith(
      200,
      expect.any(Number),
    );
  });

  it('usa nivel warn para 4xx y error para 5xx, con userId null si no hay sesión', () => {
    const req = {
      method: 'POST',
      headers: {},
      originalUrl: '/auth/login',
      url: '/auth/login',
    } as unknown as Request;

    const res401 = crearRespuesta();
    middleware.use(req, res401 as unknown as Response, jest.fn());
    res401.statusCode = 401;
    res401.emit('finish');

    const res500 = crearRespuesta();
    middleware.use(req, res500 as unknown as Response, jest.fn());
    res500.statusCode = 500;
    res500.emit('finish');

    expect(logWriter.write.mock.calls[0][0]).toBe('warn');
    expect(logWriter.write.mock.calls[0][2]).toMatchObject({
      status: 401,
      userId: null,
    });
    expect(logWriter.write.mock.calls[1][0]).toBe('error');
  });

  it('no escribe cuerpo, query string ni cabeceras en el log', () => {
    const req = {
      method: 'POST',
      headers: { authorization: 'Bearer eyJhbGciOi.secreto.firma' },
      body: { password: 'MiPasswordSecreta#1' },
      originalUrl: '/auth/login?token=abc',
      url: '/auth/login?token=abc',
    } as unknown as Request;
    const res = crearRespuesta();

    middleware.use(req, res as unknown as Response, jest.fn());
    res.emit('finish');

    const linea = JSON.stringify(logWriter.write.mock.calls[0][2]);
    expect(linea).not.toContain('MiPasswordSecreta');
    expect(linea).not.toContain('eyJhbGciOi');
    expect(linea).not.toContain('token=abc');
  });
});

describe('rutaParaLog', () => {
  it('prefiere el patrón de la ruta para no registrar tokens de la URL', () => {
    const req = {
      route: { path: '/usuarios/qr/:token' },
      originalUrl: '/usuarios/qr/token-secreto',
    } as unknown as Request;

    expect(rutaParaLog(req)).toBe('/usuarios/qr/:token');
  });

  it('usa la ruta real sin query string cuando no hay ruta registrada', () => {
    const req = {
      originalUrl: '/no-existe?x=1',
      url: '/no-existe?x=1',
    } as unknown as Request;

    expect(rutaParaLog(req)).toBe('/no-existe');
  });
});

describe('resolverRequestId', () => {
  it('reutiliza un X-Request-Id seguro', () => {
    expect(resolverRequestId('nginx-req-12345678')).toBe('nginx-req-12345678');
  });

  it('genera uno nuevo si el entrante es inseguro o falta', () => {
    const generado = resolverRequestId('{"inyeccion":true}\n');

    expect(generado).toMatch(/^[0-9a-f-]{36}$/);
    expect(resolverRequestId(undefined)).toMatch(/^[0-9a-f-]{36}$/);
  });
});
