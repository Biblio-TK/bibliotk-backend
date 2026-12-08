import {
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { usuarios } from './usuarios.schema';

/**
 * Espejo Drizzle de `V11__preguntas_seguridad.sql` (bibliotk-infra). El
 * esquema real lo gestiona Flyway; cualquier cambio debe hacerse allí con una
 * nueva migración. La BD exige que `respuesta_hash` sea un hash bcrypt.
 */
export const preguntasSeguridadUsuario = pgTable(
  'preguntas_seguridad_usuario',
  {
    usuarioId: uuid('usuario_id')
      .primaryKey()
      .references(() => usuarios.id, { onDelete: 'cascade' }),
    pregunta: varchar('pregunta', { length: 200 }).notNull(),
    respuestaHash: text('respuesta_hash').notNull(),
    intentosFallidos: integer('intentos_fallidos').notNull().default(0),
    bloqueadaHasta: timestamp('bloqueada_hasta', { withTimezone: true }),
    actualizadaEn: timestamp('actualizada_en', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
);

export type PreguntaSeguridadRecord =
  typeof preguntasSeguridadUsuario.$inferSelect;
