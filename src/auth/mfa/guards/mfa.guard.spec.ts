import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { MfaGuard } from './mfa.guard';
import type { MfaService } from '../mfa.service';

describe('MfaGuard', () => {
  const consumir = jest.fn();
  const mfaService = {
    consumirPruebaStepUp: consumir,
  } as unknown as MfaService;

  const ctx = (
    accion: string | undefined,
    req: Record<string, unknown>,
  ): ExecutionContext => {
    const reflector = new Reflector();
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(accion);
    guard = new MfaGuard(reflector, mfaService);
    return {
      getHandler: () => undefined,
      getClass: () => undefined,
      switchToHttp: () => ({ getRequest: () => req }),
    } as unknown as ExecutionContext;
  };
  let guard: MfaGuard;

  beforeEach(() => consumir.mockReset().mockResolvedValue(undefined));

  it('deja pasar endpoints sin @RequireMfa', async () => {
    const c = ctx(undefined, { user: { id: 'u', rol: 'ADMIN' }, headers: {} });
    await expect(guard.canActivate(c)).resolves.toBe(true);
    expect(consumir).not.toHaveBeenCalled();
  });

  it('delega la validación con header, acción, recurso y metadatos', async () => {
    const c = ctx('MULTA_CONDONAR', {
      user: { id: 'u', rol: 'BIBLIOTECARIO' },
      headers: { 'x-mfa-proof': 'tok', 'user-agent': 'JestAgent' },
      params: { id: 'm-1' },
      ip: '127.0.0.1',
    });
    await expect(guard.canActivate(c)).resolves.toBe(true);
    expect(consumir).toHaveBeenCalledWith(
      'tok',
      { id: 'u', rol: 'BIBLIOTECARIO' },
      'MULTA_CONDONAR',
      'm-1',
      { ip: '127.0.0.1', userAgent: 'JestAgent' },
    );
  });

  it('propaga el rechazo del servicio incluyendo MFA_NOT_CONFIGURED', async () => {
    consumir.mockRejectedValueOnce(new Error('MFA_REQUIRED'));
    const c = ctx('LIBRO_BAJA', {
      user: { id: 'u', rol: 'ADMIN' },
      headers: {},
      params: {},
    });
    await expect(guard.canActivate(c)).rejects.toThrow('MFA_REQUIRED');

    consumir.mockRejectedValueOnce(
      new ForbiddenException({
        statusCode: 403,
        code: 'MFA_NOT_CONFIGURED',
        message: 'Debes configurar MFA.',
      }),
    );
    await expect(guard.canActivate(c)).rejects.toMatchObject({
      response: { statusCode: 403, code: 'MFA_NOT_CONFIGURED' },
    });
  });
});
