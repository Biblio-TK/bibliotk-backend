import { desc, relations } from 'drizzle-orm';
import {
  boolean,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { ejemplares } from './books.schema';
import { prestamos } from './circulacion.schema';
import { usuarios } from './usuarios.schema';

export const estadoSolicitudAutoprestamoEnum = pgEnum(
  'estado_solicitud_autoprestamo',
  ['PENDIENTE', 'AUTORIZADA', 'CANCELADA', 'EXPIRADA'],
);

export type EstadoSolicitudAutoprestamo =
  (typeof estadoSolicitudAutoprestamoEnum.enumValues)[number];

export const solicitudesAutoprestamo = pgTable(
  'solicitudes_autoprestamo',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    folio: varchar('folio', { length: 32 }).notNull().unique(),
    usuarioId: uuid('usuario_id')
      .notNull()
      .references(() => usuarios.id, { onDelete: 'restrict' }),
    bibliotecarioAutorizadorId: uuid('bibliotecario_autorizador_id').references(
      () => usuarios.id,
      { onDelete: 'set null' },
    ),
    estado: estadoSolicitudAutoprestamoEnum('estado')
      .notNull()
      .default('PENDIENTE'),
    expiraEn: timestamp('expira_en', { withTimezone: true }).notNull(),
    autorizadaEn: timestamp('autorizada_en', { withTimezone: true }),
    canceladaEn: timestamp('cancelada_en', { withTimezone: true }),
    motivoCancelacion: text('motivo_cancelacion'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('idx_solicitudes_autoprestamo_estado_expira').on(
      table.estado,
      table.expiraEn,
    ),
    index('idx_solicitudes_autoprestamo_usuario_estado').on(
      table.usuarioId,
      table.estado,
    ),
    index('idx_solicitudes_autoprestamo_created_at').on(desc(table.createdAt)),
  ],
);

export const solicitudesAutoprestamoEjemplares = pgTable(
  'solicitudes_autoprestamo_ejemplares',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    solicitudId: uuid('solicitud_id')
      .notNull()
      .references(() => solicitudesAutoprestamo.id, { onDelete: 'cascade' }),
    ejemplarId: uuid('ejemplar_id')
      .notNull()
      .references(() => ejemplares.id, { onDelete: 'restrict' }),
    autorizado: boolean('autorizado').notNull().default(false),
    prestamoId: uuid('prestamo_id').references(() => prestamos.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_solicitud_autoprestamo_ejemplar').on(
      table.solicitudId,
      table.ejemplarId,
    ),
    index('idx_solicitudes_autoprestamo_ejemplares_solicitud').on(
      table.solicitudId,
    ),
    index('idx_solicitudes_autoprestamo_ejemplares_ejemplar').on(
      table.ejemplarId,
    ),
  ],
);

export const solicitudesAutoprestamoRelations = relations(
  solicitudesAutoprestamo,
  ({ one, many }) => ({
    usuario: one(usuarios, {
      fields: [solicitudesAutoprestamo.usuarioId],
      references: [usuarios.id],
      relationName: 'solicitud_autoprestamo_lector',
    }),
    bibliotecarioAutorizador: one(usuarios, {
      fields: [solicitudesAutoprestamo.bibliotecarioAutorizadorId],
      references: [usuarios.id],
      relationName: 'solicitud_autoprestamo_autorizador',
    }),
    ejemplares: many(solicitudesAutoprestamoEjemplares),
  }),
);

export const solicitudesAutoprestamoEjemplaresRelations = relations(
  solicitudesAutoprestamoEjemplares,
  ({ one }) => ({
    solicitud: one(solicitudesAutoprestamo, {
      fields: [solicitudesAutoprestamoEjemplares.solicitudId],
      references: [solicitudesAutoprestamo.id],
    }),
    ejemplar: one(ejemplares, {
      fields: [solicitudesAutoprestamoEjemplares.ejemplarId],
      references: [ejemplares.id],
    }),
    prestamo: one(prestamos, {
      fields: [solicitudesAutoprestamoEjemplares.prestamoId],
      references: [prestamos.id],
    }),
  }),
);

export type SolicitudAutoprestamoRecord =
  typeof solicitudesAutoprestamo.$inferSelect;
export type NuevaSolicitudAutoprestamoRecord =
  typeof solicitudesAutoprestamo.$inferInsert;
export type SolicitudAutoprestamoEjemplarRecord =
  typeof solicitudesAutoprestamoEjemplares.$inferSelect;
export type NuevoSolicitudAutoprestamoEjemplarRecord =
  typeof solicitudesAutoprestamoEjemplares.$inferInsert;
