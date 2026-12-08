import { z } from 'zod';

export const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'production', 'test'])
      .default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    /**
     * Formato de los logs de Nest: `json` (una línea JSON por evento, para
     * `docker compose logs backend | jq`) o `pretty` (texto con colores).
     * Si no se define: `json` en producción y `pretty` en los demás entornos.
     */
    LOG_FORMAT: z.enum(['json', 'pretty']).optional(),
    DATABASE_URL: z.string().url(),
    JWT_SECRET: z.string().min(16),
    JWT_EXPIRES_IN: z.string().default('8h'),
    /**
     * Si es `true`, ADMIN y BIBLIOTECARIO deben enrolar y usar MFA (TOTP).
     * Aun en `false`, quien ya tenga MFA habilitado debe usarlo.
     */
    MFA_ENFORCED: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
    /**
     * Clave AES-256 (32 bytes en base64) para cifrar secretos TOTP.
     * Obligatoria en producción; en otros entornos se deriva de `JWT_SECRET`.
     */
    MFA_ENCRYPTION_KEY: z.string().trim().default(''),
    MFA_ISSUER: z.string().trim().min(1).default('Biblio-TK'),
    MFA_STEPUP_TTL_SECONDS: z.coerce.number().int().positive().default(300),
    MFA_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),
    MFA_LOCK_MINUTES: z.coerce.number().int().positive().default(15),
    CORS_ORIGIN: z.string().default('http://localhost:4200'),
    GOOGLE_BOOKS_API_URL: z
      .string()
      .url()
      .default('https://www.googleapis.com/books/v1/volumes'),
    OPEN_LIBRARY_API_URL: z
      .string()
      .url()
      .default('https://openlibrary.org/api/books'),
    CROSSREF_API_URL: z
      .string()
      .url()
      .default('https://api.crossref.org/works'),
    EXTERNAL_API_TIMEOUT_MS: z.coerce.number().int().positive().default(4000),
    /**
     * Clave secreta de servidor de Google reCAPTCHA para verificar tokens en `siteverify`.
     * Es obligatoria cuando `NODE_ENV=production`.
     */
    RECAPTCHA_SECRET_KEY: z.string().trim().default(''),
    /**
     * URL del endpoint de verificación de Google reCAPTCHA (`siteverify`).
     */
    RECAPTCHA_VERIFY_URL: z
      .string()
      .url()
      .default('https://www.google.com/recaptcha/api/siteverify'),
    S3_ENDPOINT: z.string().url().default('http://localhost:9000'),
    S3_REGION: z.string().min(1).default('us-east-1'),
    S3_BUCKET: z.string().min(1).default('bibliotk-uploads'),
    S3_ACCESS_KEY: z.string().min(1).default('bibliotk'),
    S3_SECRET_KEY: z.string().min(1).default('bibliotk123456'),
    S3_FORCE_PATH_STYLE: z
      .enum(['true', 'false'])
      .default('true')
      .transform((value) => value === 'true'),
    UPLOADS_PUBLIC_PREFIX: z.string().min(1).default('/uploads'),
    UPLOAD_MAX_FILE_SIZE_BYTES: z.coerce
      .number()
      .int()
      .positive()
      .default(5 * 1024 * 1024),
    UPLOAD_MAX_DOCUMENT_SIZE_BYTES: z.coerce
      .number()
      .int()
      .positive()
      .default(10 * 1024 * 1024),
    /**
     * Configuración SMTP para envío de correos (recuperación de contraseña).
     * `SMTP_HOST` y `FRONTEND_URL` son obligatorias cuando `NODE_ENV=production`.
     */
    SMTP_HOST: z.string().trim().default(''),
    SMTP_PORT: z.coerce.number().int().positive().max(65535).default(1025),
    SMTP_SECURE: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
    SMTP_USER: z.string().trim().default(''),
    SMTP_PASS: z.string().default(''),
    SMTP_FROM: z
      .string()
      .trim()
      .min(1)
      .default('Biblio-TK <no-reply@bibliotk.local>'),
    FRONTEND_URL: z.string().trim().default(''),
    PASSWORD_RESET_TTL_MINUTES: z.coerce
      .number()
      .int()
      .min(5)
      .max(1440)
      .default(30),
  })
  .superRefine((env, ctx) => {
    const keyLength =
      env.MFA_ENCRYPTION_KEY.length > 0
        ? Buffer.from(env.MFA_ENCRYPTION_KEY, 'base64').length
        : 0;
    if (
      (env.NODE_ENV === 'production' || env.MFA_ENCRYPTION_KEY.length > 0) &&
      keyLength !== 32
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['MFA_ENCRYPTION_KEY'],
        message:
          'MFA_ENCRYPTION_KEY debe ser una clave de 32 bytes en base64 (openssl rand -base64 32); es obligatoria en producción.',
      });
    }
    if (
      env.NODE_ENV === 'production' &&
      env.RECAPTCHA_SECRET_KEY.length === 0
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['RECAPTCHA_SECRET_KEY'],
        message:
          'RECAPTCHA_SECRET_KEY es obligatoria cuando NODE_ENV=production.',
      });
    }
    if (env.NODE_ENV === 'production' && env.SMTP_HOST.length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['SMTP_HOST'],
        message: 'SMTP_HOST es obligatoria cuando NODE_ENV=production.',
      });
    }
    if (env.NODE_ENV === 'production' && env.FRONTEND_URL.length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['FRONTEND_URL'],
        message: 'FRONTEND_URL es obligatoria cuando NODE_ENV=production.',
      });
    }
    if (env.FRONTEND_URL.length > 0) {
      let isValidHttpUrl = false;
      try {
        const parsed = new URL(env.FRONTEND_URL);
        isValidHttpUrl =
          parsed.protocol === 'http:' || parsed.protocol === 'https:';
      } catch {
        isValidHttpUrl = false;
      }
      if (!isValidHttpUrl) {
        ctx.addIssue({
          code: 'custom',
          path: ['FRONTEND_URL'],
          message: 'FRONTEND_URL debe ser una URL http o https válida.',
        });
      }
    }
  });

export type Env = z.infer<typeof envSchema>;

export function validate(config: Record<string, unknown>): Env {
  const result = envSchema.safeParse(config);

  if (!result.success) {
    throw new Error(
      `Environment validation failed: ${JSON.stringify(result.error.format(), null, 2)}`,
    );
  }

  return result.data;
}
