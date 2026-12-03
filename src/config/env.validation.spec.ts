import { validate } from './env.validation';

describe('env.validation', () => {
  const baseEnv: Record<string, unknown> = {
    DATABASE_URL: 'postgresql://user:password@localhost:5432/bibliotk',
    JWT_SECRET: 'super-secret-jwt-key-123456',
  };

  const validMfaKey = Buffer.alloc(32, 7).toString('base64');

  it('debe exigir MFA_ENCRYPTION_KEY de 32 bytes en producción', () => {
    const prodEnv = {
      ...baseEnv,
      NODE_ENV: 'production',
      RECAPTCHA_SECRET_KEY: 'prod-recaptcha-secret-key',
    };

    expect(() => validate(prodEnv)).toThrow(/MFA_ENCRYPTION_KEY/);
    expect(() => validate({ ...prodEnv, MFA_ENCRYPTION_KEY: 'corta' })).toThrow(
      /MFA_ENCRYPTION_KEY/,
    );
    expect(
      validate({ ...prodEnv, MFA_ENCRYPTION_KEY: validMfaKey }).MFA_ENFORCED,
    ).toBe(false);
  });

  it('debe fallar en NODE_ENV=production si RECAPTCHA_SECRET_KEY falta o está vacía', () => {
    expect(() =>
      validate({
        ...baseEnv,
        NODE_ENV: 'production',
      }),
    ).toThrow(/RECAPTCHA_SECRET_KEY/);

    expect(() =>
      validate({
        ...baseEnv,
        NODE_ENV: 'production',
        RECAPTCHA_SECRET_KEY: '   ',
      }),
    ).toThrow(/RECAPTCHA_SECRET_KEY/);
  });

  it('debe validar correctamente en NODE_ENV=production cuando RECAPTCHA_SECRET_KEY está configurada', () => {
    const env = validate({
      ...baseEnv,
      NODE_ENV: 'production',
      RECAPTCHA_SECRET_KEY: 'prod-recaptcha-secret-key',
      MFA_ENCRYPTION_KEY: validMfaKey,
    });

    expect(env.RECAPTCHA_SECRET_KEY).toBe('prod-recaptcha-secret-key');
    expect(env.RECAPTCHA_VERIFY_URL).toBe(
      'https://www.google.com/recaptcha/api/siteverify',
    );
  });

  it('debe permitir omitir RECAPTCHA_SECRET_KEY en development y test con valores por defecto', () => {
    const devEnv = validate({
      ...baseEnv,
      NODE_ENV: 'development',
    });
    const testEnv = validate({
      ...baseEnv,
      NODE_ENV: 'test',
    });

    expect(devEnv.RECAPTCHA_SECRET_KEY).toBe('');
    expect(devEnv.RECAPTCHA_VERIFY_URL).toBe(
      'https://www.google.com/recaptcha/api/siteverify',
    );
    expect(testEnv.RECAPTCHA_SECRET_KEY).toBe('');
    expect(testEnv.RECAPTCHA_VERIFY_URL).toBe(
      'https://www.google.com/recaptcha/api/siteverify',
    );
  });
});
