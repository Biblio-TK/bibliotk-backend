import { S3Client } from '@aws-sdk/client-s3';
import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { eq, ilike } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { validate, type Env } from '../config/env.validation';
import { normalizeExternalCoverUrlForProvider } from '../modules/books/utils/cover-url.util';
import { StorageService } from '../modules/storage/storage.service';
import * as schema from './schema';
import { DEFAULT_BOOK_COVER_PLACEHOLDER, libros } from './schema';

/**
 * Migra las portadas de libros con URL externa (`http://` o `https://`) hacia MinIO (`/uploads/portadas/...`)
 * o asigna el placeholder por defecto cuando la descarga falla.
 * Uso: `npm run portadas:migrar` o `npm run portadas:migrar -- --dry-run`.
 */
async function main(): Promise<void> {
  const logger = new Logger('MigrateExternalCovers');
  const dryRun = process.argv.includes('--dry-run');

  const env = validate(process.env);
  const pool = new Pool({ connectionString: env.DATABASE_URL });
  const db = drizzle(pool, { schema });

  const s3Client = new S3Client({
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION,
    forcePathStyle: env.S3_FORCE_PATH_STYLE,
    credentials: {
      accessKeyId: env.S3_ACCESS_KEY,
      secretAccessKey: env.S3_SECRET_KEY,
    },
  });

  const configAdapter = {
    get: <K extends keyof Env>(key: K): Env[K] => env[key],
  } as ConfigService<Env, true>;

  const storageService = new StorageService(s3Client, configAdapter);

  try {
    const candidatos = await db
      .select({
        id: libros.id,
        titulo: libros.titulo,
        portadaUrl: libros.portadaUrl,
      })
      .from(libros)
      .where(ilike(libros.portadaUrl, 'http%'));

    logger.log(
      `Se encontraron ${candidatos.length} libro(s) con portadaUrl externa${dryRun ? ' (modo --dry-run)' : ''}.`,
    );

    let migradas = 0;
    let placeholder = 0;

    for (const libro of candidatos) {
      const normalizedUrl = normalizeExternalCoverUrlForProvider(
        libro.portadaUrl,
      );

      if (dryRun) {
        logger.log(
          `[dry-run] Libro ${libro.id} ("${libro.titulo}"): ${libro.portadaUrl} -> ${normalizedUrl ?? DEFAULT_BOOK_COVER_PLACEHOLDER}`,
        );
        continue;
      }

      let nuevaUrl = DEFAULT_BOOK_COVER_PLACEHOLDER;
      if (normalizedUrl) {
        try {
          const uploaded =
            await storageService.uploadExternalCover(normalizedUrl);
          nuevaUrl = uploaded.url;
          migradas += 1;
        } catch (error: unknown) {
          const detail =
            error instanceof Error ? error.message : 'Error desconocido';
          logger.warn(
            `No se pudo migrar portada de libro ${libro.id} ("${libro.titulo}") desde "${normalizedUrl}"; se asignará placeholder: ${detail}`,
          );
          placeholder += 1;
        }
      } else {
        placeholder += 1;
      }

      await db
        .update(libros)
        .set({
          portadaUrl: nuevaUrl,
          updatedAt: new Date(),
        })
        .where(eq(libros.id, libro.id));
    }

    logger.log(
      `Proceso finalizado. Total: ${candidatos.length}, migradas a MinIO: ${migradas}, con placeholder: ${placeholder}.`,
    );
  } finally {
    s3Client.destroy();
    await pool.end();
  }
}

main().catch((error: unknown) => {
  new Logger('MigrateExternalCovers').error(
    error instanceof Error ? error.message : String(error),
  );
  process.exit(1);
});
