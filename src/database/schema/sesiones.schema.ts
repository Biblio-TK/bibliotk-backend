import { relations } from 'drizzle-orm';
import {
  index,
  inet,
  pgTable,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { usuarios } from './usuarios.schema';

/**
 * Espejo Drizzle de `V10__sesiones_usuario.sql` (bibliotk-infra). El esquema
 * real lo gestiona Flyway; cualquier cambio debe hacerse allí con una nueva
 * migración.
 */
export const sesionesUsuario = pgTable(
  'sesiones_usuario',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    usuarioId: uuid('usuario_id')
      .notNull()
      .references(() => usuarios.id, { onDelete: 'cascade' }),
    jti: uuid('jti').notNull().unique(),
    userAgent: varchar('user_agent', { length: 512 }),
    ip: inet('ip'),
    dispositivo: varchar('dispositivo', { length: 120 }),
    creadaEn: timestamp('creada_en', { withTimezone: true })
      .notNull()
      .defaultNow(),
    ultimaActividadEn: timestamp('ultima_actividad_en', { withTimezone: true })
      .notNull()
      .defaultNow(),
    expiraEn: timestamp('expira_en', { withTimezone: true }).notNull(),
    revocadaEn: timestamp('revocada_en', { withTimezone: true }),
    revocadaPor: uuid('revocada_por').references(() => usuarios.id, {
      onDelete: 'set null',
    }),
  },
  (table) => [index('idx_sesiones_usuario_expira_en').on(table.expiraEn)],
);

export const sesionesUsuarioRelations = relations(
  sesionesUsuario,
  ({ one }) => ({
    usuario: one(usuarios, {
      fields: [sesionesUsuario.usuarioId],
      references: [usuarios.id],
    }),
  }),
);

export type SesionUsuarioRecord = typeof sesionesUsuario.$inferSelect;
export type NuevaSesionUsuarioRecord = typeof sesionesUsuario.$inferInsert;
