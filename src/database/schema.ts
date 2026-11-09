import {
  bigserial,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { rolUsuarioEnum, usuarios } from './schema/usuarios.schema';

export const nivelLogEnum = pgEnum('nivel_log', [
  'INFO',
  'WARNING',
  'CRITICO',
  'SEGURIDAD',
  'SYNC_OFFLINE',
]);

export type NivelLog = (typeof nivelLogEnum.enumValues)[number];

export const logsSistema = pgTable('logs_sistema', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  usuarioId: uuid('usuario_id').references(() => usuarios.id, {
    onDelete: 'set null',
  }),
  rolEnMomento: rolUsuarioEnum('rol_en_momento'),
  nivel: nivelLogEnum('nivel').notNull().default('INFO'),
  modulo: varchar('modulo', { length: 50 }).notNull(),
  accion: varchar('accion', { length: 100 }).notNull(),
  entidadAfectada: varchar('entidad_afectada', { length: 50 }),
  entidadId: uuid('entidad_id'),
  datosAnteriores: jsonb('datos_anteriores'),
  datosNuevos: jsonb('datos_nuevos'),
  detallesAdicionales: text('detalles_adicionales'),
  direccionIp: varchar('direccion_ip', { length: 45 }),
  userAgent: text('user_agent'),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export type LogSistemaRecord = typeof logsSistema.$inferSelect;
export type NuevoLogRecord = typeof logsSistema.$inferInsert;

export * from './schema/usuarios.schema';
export * from './schema/books.schema';
export * from './schema/circulacion.schema';
