import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { ejemplares } from './books.schema';
import {
  configuracionSistema,
  estadoMultaEnum,
  motivoMultaEnum,
  multas,
  multasRelations,
  type ConfiguracionSistemaRecord,
  type EstadoMulta,
  type MotivoMulta,
  type MultaRecord,
  type NuevaConfiguracionSistemaRecord,
  type NuevaMultaRecord,
} from './multas-auditoria.schema';
import { usuarios } from './usuarios.schema';

export const estadoPrestamoEnum = pgEnum('estado_prestamo', [
  'ACTIVO',
  'DEVUELTO',
  'VENCIDO',
  'PERDIDO',
]);

export type EstadoPrestamo = (typeof estadoPrestamoEnum.enumValues)[number];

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

export type PrestamoRecord = typeof prestamos.$inferSelect;
export type NuevoPrestamoRecord = typeof prestamos.$inferInsert;

export {
  configuracionSistema,
  estadoMultaEnum,
  motivoMultaEnum,
  multas,
  multasRelations,
  type ConfiguracionSistemaRecord,
  type EstadoMulta,
  type MotivoMulta,
  type MultaRecord,
  type NuevaConfiguracionSistemaRecord,
  type NuevaMultaRecord,
};
