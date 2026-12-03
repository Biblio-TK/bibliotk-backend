import {
  bigint,
  boolean,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { usuarios } from './usuarios.schema';

/**
 * Espejo Drizzle de `V5__add_mfa.sql` (bibliotk-infra). El esquema real lo
 * gestiona Flyway; cualquier cambio debe hacerse allí con una nueva migración.
 */
export const mfaCredenciales = pgTable('mfa_credenciales', {
  id: uuid('id').defaultRandom().primaryKey(),
  usuarioId: uuid('usuario_id')
    .notNull()
    .unique()
    .references(() => usuarios.id, { onDelete: 'cascade' }),
  secretoCifrado: text('secreto_cifrado').notNull(),
  habilitado: boolean('habilitado').notNull().default(false),
  ultimoPasoTotp: bigint('ultimo_paso_totp', { mode: 'number' }),
  intentosFallidos: integer('intentos_fallidos').notNull().default(0),
  bloqueadoHasta: timestamp('bloqueado_hasta', { withTimezone: true }),
  fechaActivacion: timestamp('fecha_activacion', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const mfaCodigosRespaldo = pgTable('mfa_codigos_respaldo', {
  id: uuid('id').defaultRandom().primaryKey(),
  usuarioId: uuid('usuario_id')
    .notNull()
    .references(() => usuarios.id, { onDelete: 'cascade' }),
  codigoHash: text('codigo_hash').notNull(),
  usadoEn: timestamp('usado_en', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const mfaPruebasConsumidas = pgTable(
  'mfa_pruebas_consumidas',
  {
    jti: uuid('jti').primaryKey(),
    usuarioId: uuid('usuario_id')
      .notNull()
      .references(() => usuarios.id, { onDelete: 'cascade' }),
    expiraEn: timestamp('expira_en', { withTimezone: true }).notNull(),
  },
  (table) => [index('idx_mfa_pruebas_expira_en').on(table.expiraEn)],
);

export type MfaCredencialRecord = typeof mfaCredenciales.$inferSelect;
export type MfaCodigoRespaldoRecord = typeof mfaCodigosRespaldo.$inferSelect;
