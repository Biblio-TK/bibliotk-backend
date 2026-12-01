import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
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

export const prestamos = pgTable(
  'prestamos',
  {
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
    idTransaccionLocal: uuid('id_transaccion_local').unique(),
    fechaSincronizacion: timestamp('fecha_sincronizacion', {
      withTimezone: true,
    }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('idx_unico_ejemplar_prestado')
      .on(table.ejemplarId)
      .where(sql`${table.estado} IN ('ACTIVO', 'VENCIDO')`),
    index('idx_prestamos_usuario_estado').on(table.usuarioId, table.estado),
    index('idx_prestamos_fecha_limite')
      .on(table.fechaLimite)
      .where(sql`${table.estado} = 'ACTIVO'`),
    check(
      'chk_prestamos_renovaciones_usadas',
      sql`${table.renovacionesUsadas} >= 0`,
    ),
    check(
      'chk_fechas_prestamo',
      sql`${table.fechaLimite} >= ${table.fechaPrestamo}`,
    ),
  ],
);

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

export const TIPOS_OPERACION_SYNC_OFFLINE = ['PRESTAMO', 'DEVOLUCION'] as const;

export type TipoOperacionSyncOffline =
  (typeof TIPOS_OPERACION_SYNC_OFFLINE)[number];

export const colaSincronizacionOffline = pgTable(
  'cola_sincronizacion_offline',
  {
    id: uuid('id').defaultRandom().primaryKey().notNull(),
    idTransaccionLocal: uuid('id_transaccion_local').unique().notNull(),
    terminalOrigen: varchar('terminal_origen', { length: 100 }).notNull(),
    bibliotecarioId: uuid('bibliotecario_id').references(() => usuarios.id, {
      onDelete: 'set null',
    }),
    tipoOperacion: varchar('tipo_operacion', { length: 50 })
      .$type<TipoOperacionSyncOffline>()
      .notNull(),
    payloadDatos: jsonb('payload_datos')
      .$type<Record<string, unknown>>()
      .notNull(),
    timestampEventoLocal: timestamp('timestamp_evento_local', {
      withTimezone: true,
    }).notNull(),
    sincronizadoExitosamente: boolean('sincronizado_exitosamente')
      .notNull()
      .default(true),
    mensajeErrorConflicto: text('mensaje_error_conflicto'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      'chk_cola_sync_tipo_operacion',
      sql`${table.tipoOperacion} IN ('PRESTAMO', 'DEVOLUCION')`,
    ),
  ],
);

export const colaSincronizacionOfflineRelations = relations(
  colaSincronizacionOffline,
  ({ one }) => ({
    bibliotecario: one(usuarios, {
      fields: [colaSincronizacionOffline.bibliotecarioId],
      references: [usuarios.id],
    }),
  }),
);

export type ColaSincronizacionOfflineRecord =
  typeof colaSincronizacionOffline.$inferSelect;
export type NuevaColaSincronizacionOfflineRecord =
  typeof colaSincronizacionOffline.$inferInsert;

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
