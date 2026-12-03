import { Logger } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { validate } from '../config/env.validation';
import * as schema from './schema';
import {
  logsSistema,
  mfaCodigosRespaldo,
  mfaCredenciales,
  usuarios,
} from './schema';

/**
 * Recuperación de último recurso: elimina el MFA de un usuario por matrícula
 * o email. Uso: `npm run mfa:reset -- <matricula|email>`.
 */
async function main(): Promise<void> {
  const logger = new Logger('MfaReset');
  const identificador = process.argv[2]?.trim();
  if (!identificador) {
    throw new Error('Uso: npm run mfa:reset -- <matricula|email>');
  }

  const env = validate(process.env);
  const pool = new Pool({ connectionString: env.DATABASE_URL });
  const db = drizzle(pool, { schema });

  try {
    const [usuario] = await db
      .select({
        id: usuarios.id,
        rol: usuarios.rol,
        matricula: usuarios.matriculaOIdentificador,
      })
      .from(usuarios)
      .where(
        sql`LOWER(${usuarios.email}) = LOWER(${identificador}) OR LOWER(${usuarios.matriculaOIdentificador}) = LOWER(${identificador})`,
      )
      .limit(1);

    if (!usuario) {
      throw new Error(`Usuario no encontrado: ${identificador}`);
    }

    await db.transaction(async (tx) => {
      await tx
        .delete(mfaCodigosRespaldo)
        .where(eq(mfaCodigosRespaldo.usuarioId, usuario.id));
      await tx
        .delete(mfaCredenciales)
        .where(eq(mfaCredenciales.usuarioId, usuario.id));
      await tx.insert(logsSistema).values({
        usuarioId: usuario.id,
        rolEnMomento: usuario.rol,
        nivel: 'CRITICO',
        modulo: 'MFA',
        accion: 'MFA_RESET_CLI',
        entidadAfectada: 'usuarios',
        entidadId: usuario.id,
        detallesAdicionales: `MFA reiniciado por CLI para ${usuario.matricula}.`,
      });
    });

    logger.log(`MFA reiniciado para ${usuario.matricula}.`);
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  new Logger('MfaReset').error(
    error instanceof Error ? error.message : String(error),
  );
  process.exit(1);
});
