import { z } from 'zod';

export const envSchema = z.object({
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
  EXTERNAL_API_TIMEOUT_MS: z.coerce.number().int().positive().default(4000),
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
