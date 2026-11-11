import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { ejemplares } from './books.schema';
import { usuarios } from './usuarios.schema';

export const estadoPrestamoEnum = pgEnum('estado_prestamo', [
  'ACTIVO',
  'DEVUELTO',
  'VENCIDO',
  'PERDIDO',
]);

export const motivoMultaEnum = pgEnum('motivo_multa', [
  'RETRASO',
  'DANO_MATERIAL',
  'PERDIDA_MATERIAL',
]);

export const estadoMultaEnum = pgEnum('estado_multa', [
  'PENDIENTE',
  'PAGADA_EFECTIVO',
  'CONDONADA',
]);

export type EstadoPrestamo = (typeof estadoPrestamoEnum.enumValues)[number];
export type MotivoMulta = (typeof motivoMultaEnum.enumValues)[number];
export type EstadoMulta = (typeof estadoMultaEnum.enumValues)[number];

export const prestamos = pgTable('prestamos', {
  id: uuid('id').defaultRandom().primaryKey(),
  usuarioId: uuid('usuario_id')
    .notNull()
    .references(() => usuarios.id, { onDelete: 'restrict' }),
  ejemplarId: uuid('ejemplar_id')
    .notNull()
    .references(() => ejemplares.id, { onDelete: 'restrict' }),
  bibliotecarioSalidaId: uuid('bibliotecario_salida_id').references(
    () => usuarios.id,
    { onDelete: 'set null' },
  ),
  bibliotecarioRecepcionId: uuid('bibliotecario_recepcion_id').references(
    () => usuarios.id,
    { onDelete: 'set null' },
  ),
  fechaPrestamo: timestamp('fecha_prestamo', { withTimezone: true })
    .notNull()
    .defaultNow(),
  fechaLimite: timestamp('fecha_limite', { withTimezone: true }).notNull(),
  fechaDevolucionReal: timestamp('fecha_devolucion_real', {
    withTimezone: true,
  }),
  renovacionesUsadas: integer('renovaciones_usadas').notNull().default(0),
  estado: estadoPrestamoEnum('estado').notNull().default('ACTIVO'),
  devueltoConDanos: boolean('devuelto_con_danos').notNull().default(false),
  notasDevolucion: text('notas_devolucion'),
  creadoOffline: boolean('creado_offline').notNull().default(false),
  idTransaccionLocal: uuid('id_transaccion_local'),
  fechaSincronizacion: timestamp('fecha_sincronizacion', {
    withTimezone: true,
  }),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const multas = pgTable('multas', {
  id: uuid('id').defaultRandom().primaryKey(),
  prestamoId: uuid('prestamo_id')
    .notNull()
    .references(() => prestamos.id, { onDelete: 'restrict' }),
  usuarioId: uuid('usuario_id')
    .notNull()
    .references(() => usuarios.id, { onDelete: 'restrict' }),
  motivo: motivoMultaEnum('motivo').notNull().default('RETRASO'),
  diasRetraso: integer('dias_retraso').notNull().default(0),
  monto: numeric('monto', { precision: 10, scale: 2 }).notNull(),
  estado: estadoMultaEnum('estado').notNull().default('PENDIENTE'),
  gestionadaPorId: uuid('gestionada_por_id').references(() => usuarios.id, {
    onDelete: 'set null',
  }),
  folioReciboEfectivo: text('folio_recibo_efectivo'),
  justificacionCondonacion: text('justificacion_condonacion'),
  fechaResolucion: timestamp('fecha_resolucion', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const configuracionSistema = pgTable('configuracion_sistema', {
  clave: varchar('clave', { length: 60 }).primaryKey(),
  valor: varchar('valor', { length: 255 }).notNull(),
  tipoDato: varchar('tipo_dato', { length: 20 }).notNull().default('NUMBER'),
  descripcion: text('descripcion').notNull(),
  actualizadoPorId: uuid('actualizado_por_id').references(() => usuarios.id, {
    onDelete: 'set null',
  }),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const prestamosRelations = relations(prestamos, ({ one, many }) => ({
  usuario: one(usuarios, {
    fields: [prestamos.usuarioId],
    references: [usuarios.id],
    relationName: 'prestamo_lector',
  }),
  ejemplar: one(ejemplares, {
    fields: [prestamos.ejemplarId],
    references: [ejemplares.id],
  }),
  bibliotecarioSalida: one(usuarios, {
    fields: [prestamos.bibliotecarioSalidaId],
    references: [usuarios.id],
    relationName: 'prestamo_bibliotecario_salida',
  }),
  bibliotecarioRecepcion: one(usuarios, {
    fields: [prestamos.bibliotecarioRecepcionId],
    references: [usuarios.id],
    relationName: 'prestamo_bibliotecario_recepcion',
  }),
  multas: many(multas),
}));

export const multasRelations = relations(multas, ({ one }) => ({
  prestamo: one(prestamos, {
    fields: [multas.prestamoId],
    references: [prestamos.id],
  }),
  usuario: one(usuarios, {
    fields: [multas.usuarioId],
    references: [usuarios.id],
  }),
}));

export type PrestamoRecord = typeof prestamos.$inferSelect;
export type NuevoPrestamoRecord = typeof prestamos.$inferInsert;
export type MultaRecord = typeof multas.$inferSelect;
export type NuevaMultaRecord = typeof multas.$inferInsert;
export type ConfiguracionSistemaRecord =
  typeof configuracionSistema.$inferSelect;
