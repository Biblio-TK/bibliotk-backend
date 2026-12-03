import { type ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { MfaScope } from '../mfa.constants';
import type { MfaService } from '../mfa.service';
import { MfaTokenGuard } from './mfa-token.guard';

describe('MfaTokenGuard', () => {
  const verificarToken = jest.fn();
  const mfaService = {
    verificarToken,
  } as unknown as MfaService;

  let reflector: Reflector;
  let guard: MfaTokenGuard;

  const createContext = (
    scopes: MfaScope[] | undefined,
    request: Record<string, unknown>,
  ): ExecutionContext => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(scopes);
    return {
      getHandler: () => undefined,
      getClass: () => undefined,
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
  };

  beforeEach(() => {
    verificarToken.mockReset();
    reflector = new Reflector();
    guard = new MfaTokenGuard(reflector, mfaService);
  });

  it('rechaza si falta el encabezado Authorization o no es Bearer', async () => {
    await expect(
      guard.canActivate(createContext(['mfa_login'], { headers: {} })),
    ).rejects.toThrow(UnauthorizedException);

    await expect(
      guard.canActivate(
        createContext(['mfa_login'], {
          headers: { authorization: 'Basic abc' },
        }),
      ),
    ).rejects.toThrow(UnauthorizedException);

    expect(verificarToken).not.toHaveBeenCalled();
  });

  it('verifica el token contra los scopes permitidos y asigna request.user', async () => {
    verificarToken.mockResolvedValue({
      sub: 'user-1',
      email: 'bib@bibliotk.utt.edu.mx',
      matricula: 'BIB-0001',
      rol: 'BIBLIOTECARIO',
      scope: 'mfa_setup',
    });

    const req: Record<string, unknown> = {
      headers: { authorization: 'Bearer mfa-temp-token' },
    };

    const result = await guard.canActivate(
      createContext(['mfa_setup', 'access'], req),
    );

    expect(result).toBe(true);
    expect(verificarToken).toHaveBeenCalledWith('mfa-temp-token', [
      'mfa_setup',
      'access',
    ]);
    expect(req.user).toEqual({
      id: 'user-1',
      email: 'bib@bibliotk.utt.edu.mx',
      matriculaOIdentificador: 'BIB-0001',
      rol: 'BIBLIOTECARIO',
    });
  });

  it('propaga el error si verificarToken rechaza el scope o firma', async () => {
    verificarToken.mockRejectedValue(
      new UnauthorizedException('Token inválido'),
    );

    await expect(
      guard.canActivate(
        createContext(['mfa_login'], {
          headers: { authorization: 'Bearer bad-token' },
        }),
      ),
    ).rejects.toThrow(UnauthorizedException);
  });
});
