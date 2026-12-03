import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.validation';
import { RecaptchaService } from './recaptcha.service';

function createConfigServiceMock(
  overrides: Partial<Env> = {},
): ConfigService<Env, true> {
  const values: Record<string, unknown> = {
    NODE_ENV: 'production',
    RECAPTCHA_SECRET_KEY: 'test-recaptcha-secret-key',
    RECAPTCHA_VERIFY_URL: 'https://www.google.com/recaptcha/api/siteverify',
    EXTERNAL_API_TIMEOUT_MS: 4000,
    ...overrides,
  };

  return {
    get: jest.fn((key: keyof Env) => values[key]),
  } as unknown as ConfigService<Env, true>;
}

describe('RecaptchaService', () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('debe validar exitosamente un token válido contra la API de Google reCAPTCHA', async () => {
    const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue({ success: true }),
    } as unknown as Response);

    const service = new RecaptchaService(createConfigServiceMock());

    await expect(
      service.verifyToken('valid-token-123', '203.0.113.10'),
    ).resolves.toBeUndefined();

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('https://www.google.com/recaptcha/api/siteverify');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toEqual({
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    });
    expect(init?.signal).toBeInstanceOf(AbortSignal);

    expect(typeof init?.body).toBe('string');
    const bodyParams = new URLSearchParams(
      typeof init?.body === 'string' ? init.body : '',
    );
    expect(bodyParams.get('secret')).toBe('test-recaptcha-secret-key');
    expect(bodyParams.get('response')).toBe('valid-token-123');
    expect(bodyParams.get('remoteip')).toBe('203.0.113.10');
  });

  it('debe lanzar ForbiddenException con mensaje en español cuando Google rechaza el token', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue({
        success: false,
        'error-codes': ['invalid-input-response'],
      }),
    } as unknown as Response);

    const service = new RecaptchaService(createConfigServiceMock());

    await expect(service.verifyToken('invalid-token')).rejects.toThrow(
      new ForbiddenException(
        'La verificación anti-bot (reCAPTCHA) falló o el token no es válido. Intente nuevamente.',
      ),
    );
  });

  it('debe lanzar ForbiddenException indicando expiración cuando Google responde timeout-or-duplicate', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue({
        success: false,
        'error-codes': ['timeout-or-duplicate'],
      }),
    } as unknown as Response);

    const service = new RecaptchaService(createConfigServiceMock());

    await expect(service.verifyToken('expired-token')).rejects.toThrow(
      new ForbiddenException(
        'La verificación anti-bot (reCAPTCHA) ha expirado o ya fue utilizada. Por favor, complete el desafío nuevamente.',
      ),
    );
  });

  it('debe rechazar con ForbiddenException en producción si ocurre una caída de red', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockRejectedValueOnce(new Error('ECONNREFUSED network down'));

    const service = new RecaptchaService(createConfigServiceMock());

    await expect(service.verifyToken('token-network-error')).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('debe abortar por timeout usando AbortController y lanzar ForbiddenException', async () => {
    jest.useFakeTimers();

    const fetchSpy = jest.spyOn(global, 'fetch').mockImplementationOnce(
      (_input: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const abortError = new Error('The operation was aborted');
            abortError.name = 'AbortError';
            reject(abortError);
          });
        }),
    );

    const service = new RecaptchaService(
      createConfigServiceMock({ EXTERNAL_API_TIMEOUT_MS: 2500 }),
    );

    const verificationPromise = service.verifyToken('slow-token');
    const assertionPromise =
      expect(verificationPromise).rejects.toThrow(ForbiddenException);

    await jest.advanceTimersByTimeAsync(2500);
    await assertionPromise;

    expect(fetchSpy.mock.calls[0][1]?.signal?.aborted).toBe(true);
  });

  it('debe lanzar ForbiddenException si Google responde un estado HTTP no exitoso o JSON inesperado', async () => {
    const fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce({
        ok: false,
        status: 503,
      } as unknown as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: jest.fn().mockResolvedValue({ unexpected: true }),
      } as unknown as Response);

    const service = new RecaptchaService(createConfigServiceMock());

    await expect(service.verifyToken('token-http-503')).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.verifyToken('token-bad-json')).rejects.toThrow(
      ForbiddenException,
    );
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('debe lanzar ForbiddenException sin llamar a fetch si RECAPTCHA_SECRET_KEY está vacía en producción o desarrollo', async () => {
    const fetchSpy = jest.spyOn(global, 'fetch');

    const prodService = new RecaptchaService(
      createConfigServiceMock({
        NODE_ENV: 'production',
        RECAPTCHA_SECRET_KEY: '',
      }),
    );
    const devService = new RecaptchaService(
      createConfigServiceMock({
        NODE_ENV: 'development',
        RECAPTCHA_SECRET_KEY: '   ',
      }),
    );

    await expect(prodService.verifyToken('token-1')).rejects.toThrow(
      ForbiddenException,
    );
    await expect(devService.verifyToken('token-2')).rejects.toThrow(
      ForbiddenException,
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('debe aplicar bypass controlado únicamente cuando NODE_ENV=test y rechazar tokens vacíos', async () => {
    const fetchSpy = jest.spyOn(global, 'fetch');
    const testService = new RecaptchaService(
      createConfigServiceMock({
        NODE_ENV: 'test',
        RECAPTCHA_SECRET_KEY: '',
      }),
    );

    await expect(
      testService.verifyToken('e2e-recaptcha-token'),
    ).resolves.toBeUndefined();
    expect(fetchSpy).not.toHaveBeenCalled();

    await expect(testService.verifyToken('   ')).rejects.toThrow(
      BadRequestException,
    );
  });
});
