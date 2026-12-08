import { validate } from './env.validation';

describe('env.validation', () => {
  const baseEnv: Record<string, unknown> = {
    DATABASE_URL: 'postgresql://user:password@localhost:5432/bibliotk',
    JWT_SECRET: 'super-secret-jwt-key-123456',
  };

  const validMfaKey = Buffer.alloc(32, 7).toString('base64');

  const baseProdEnv: Record<string, unknown> = {
    ...baseEnv,
    NODE_ENV: 'production',
    RECAPTCHA_SECRET_KEY: 'prod-recaptcha-secret-key',
    MFA_ENCRYPTION_KEY: validMfaKey,
    SMTP_HOST: 'smtp.bibliotk.edu.mx',
    FRONTEND_URL: 'https://biblioteca.utt.edu.mx',
  };

  it('debe exigir MFA_ENCRYPTION_KEY de 32 bytes en producción', () => {
    const prodEnv = {
      ...baseProdEnv,
      MFA_ENCRYPTION_KEY: '',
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
        ...baseProdEnv,
        RECAPTCHA_SECRET_KEY: '',
      }),
    ).toThrow(/RECAPTCHA_SECRET_KEY/);

    expect(() =>
      validate({
        ...baseProdEnv,
        RECAPTCHA_SECRET_KEY: '   ',
      }),
    ).toThrow(/RECAPTCHA_SECRET_KEY/);
  });

  it('debe validar correctamente en NODE_ENV=production cuando las variables obligatorias están configuradas', () => {
    const env = validate(baseProdEnv);

    expect(env.RECAPTCHA_SECRET_KEY).toBe('prod-recaptcha-secret-key');
    expect(env.RECAPTCHA_VERIFY_URL).toBe(
      'https://www.google.com/recaptcha/api/siteverify',
    );
    expect(env.SMTP_HOST).toBe('smtp.bibliotk.edu.mx');
    expect(env.FRONTEND_URL).toBe('https://biblioteca.utt.edu.mx');
  });

  it('debe fallar en NODE_ENV=production si SMTP_HOST o FRONTEND_URL faltan o son inválidas', () => {
    expect(() =>
      validate({
        ...baseProdEnv,
        SMTP_HOST: '',
      }),
    ).toThrow(/SMTP_HOST/);

    expect(() =>
      validate({
        ...baseProdEnv,
        FRONTEND_URL: '',
      }),
    ).toThrow(/FRONTEND_URL/);

    expect(() =>
      validate({
        ...baseProdEnv,
        FRONTEND_URL: 'ftp://invalida.example.com',
      }),
    ).toThrow(/FRONTEND_URL/);
  });

  it('debe permitir omitir RECAPTCHA_SECRET_KEY, SMTP_HOST y FRONTEND_URL en development y test con valores por defecto', () => {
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
    expect(devEnv.SMTP_HOST).toBe('');
    expect(devEnv.SMTP_PORT).toBe(1025);
    expect(devEnv.SMTP_SECURE).toBe(false);
    expect(devEnv.SMTP_FROM).toBe('Biblio-TK <no-reply@bibliotk.local>');
    expect(devEnv.FRONTEND_URL).toBe('');
    expect(devEnv.PASSWORD_RESET_TTL_MINUTES).toBe(30);
    expect(testEnv.RECAPTCHA_SECRET_KEY).toBe('');
    expect(testEnv.RECAPTCHA_VERIFY_URL).toBe(
      'https://www.google.com/recaptcha/api/siteverify',
    );
    expect(testEnv.SMTP_HOST).toBe('');
  });
});
