import { z } from 'zod';

export const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'production', 'test'])
      .default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    DATABASE_URL: z.string().url(),
    JWT_SECRET: z.string().min(16),
    JWT_EXPIRES_IN: z.string().default('8h'),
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
      .default(2 * 1024 * 1024),
    UPLOAD_MAX_DOCUMENT_SIZE_BYTES: z.coerce
      .number()
      .int()
      .positive()
      .default(10 * 1024 * 1024),
  })
  .superRefine((env, ctx) => {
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
