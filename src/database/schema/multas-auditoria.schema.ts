import { relations, sql } from 'drizzle-orm';
import {
  bigserial,
  check,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { estadoEjemplarEnum, type EstadoEjemplar } from './books.schema';
import {
  estadoPrestamoEnum,
  prestamos,
  type EstadoPrestamo,
} from './circulacion.schema';
import { rolUsuarioEnum, usuarios, type RolUsuario } from './usuarios.schema';

export {
  estadoEjemplarEnum,
  estadoPrestamoEnum,
  rolUsuarioEnum,
  type EstadoEjemplar,
  type EstadoPrestamo,
  type RolUsuario,
};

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

export const nivelLogEnum = pgEnum('nivel_log', [
  'INFO',
  'WARNING',
  'CRITICO',
  'SEGURIDAD',
  'SYNC_OFFLINE',
]);

export type MotivoMulta = (typeof motivoMultaEnum.enumValues)[number];
export type EstadoMulta = (typeof estadoMultaEnum.enumValues)[number];
export type NivelLog = (typeof nivelLogEnum.enumValues)[number];

export const TIPOS_DATO_CONFIGURACION = [
  'STRING',
  'NUMBER',
  'BOOLEAN',
  'JSON',
] as const;

export type TipoDatoConfiguracion = (typeof TIPOS_DATO_CONFIGURACION)[number];

export const multas = pgTable(
  'multas',
  {
    id: uuid('id').defaultRandom().primaryKey().notNull(),
    prestamoId: uuid('prestamo_id')
      .notNull()
      .references(() => prestamos.id, { onDelete: 'restrict' }),
    usuarioId: uuid('usuario_id')
      .notNull()
      .references(() => usuarios.id, { onDelete: 'restrict' }),
    motivo: motivoMultaEnum('motivo').default('RETRASO').notNull(),
    diasRetraso: integer('dias_retraso').default(0).notNull(),
    monto: numeric('monto', { precision: 10, scale: 2 }).notNull(),
    estado: estadoMultaEnum('estado').default('PENDIENTE').notNull(),
    gestionadaPorId: uuid('gestionada_por_id').references(() => usuarios.id, {
      onDelete: 'set null',
    }),
    folioReciboEfectivo: varchar('folio_recibo_efectivo', { length: 50 }),
    justificacionCondonacion: text('justificacion_condonacion'),
    fechaResolucion: timestamp('fecha_resolucion', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check('chk_multas_dias_retraso', sql`${table.diasRetraso} >= 0`),
    check('chk_multas_monto', sql`${table.monto} >= 0`),
  ],
);

export const logsSistema = pgTable('logs_sistema', {
  id: bigserial('id', { mode: 'number' }).primaryKey().notNull(),
  usuarioId: uuid('usuario_id').references(() => usuarios.id, {
    onDelete: 'set null',
  }),
  rolEnMomento: rolUsuarioEnum('rol_en_momento'),
  nivel: nivelLogEnum('nivel').default('INFO').notNull(),
  modulo: varchar('modulo', { length: 50 }).notNull(),
  accion: varchar('accion', { length: 100 }).notNull(),
  entidadAfectada: varchar('entidad_afectada', { length: 50 }),
  entidadId: uuid('entidad_id'),
  datosAnteriores: jsonb('datos_anteriores').$type<Record<
    string,
    unknown
  > | null>(),
  datosNuevos: jsonb('datos_nuevos').$type<Record<string, unknown> | null>(),
  detallesAdicionales: text('detalles_adicionales'),
  direccionIp: varchar('direccion_ip', { length: 45 }),
  userAgent: text('user_agent'),
  createdAt: timestamp('created_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const configuracionSistema = pgTable(
  'configuracion_sistema',
  {
    clave: varchar('clave', { length: 60 }).primaryKey().notNull(),
    valor: varchar('valor', { length: 255 }).notNull(),
    tipoDato: varchar('tipo_dato', { length: 20 }).default('NUMBER').notNull(),
    descripcion: text('descripcion').notNull(),
    actualizadoPorId: uuid('actualizado_por_id').references(() => usuarios.id, {
      onDelete: 'set null',
    }),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check(
      'chk_config_tipo_dato',
      sql`${table.tipoDato} IN ('STRING', 'NUMBER', 'BOOLEAN', 'JSON')`,
    ),
  ],
);

export const multasRelations = relations(multas, ({ one }) => ({
  prestamo: one(prestamos, {
    fields: [multas.prestamoId],
    references: [prestamos.id],
  }),
  usuario: one(usuarios, {
    fields: [multas.usuarioId],
    references: [usuarios.id],
    relationName: 'multa_lector',
  }),
  gestionadaPor: one(usuarios, {
    fields: [multas.gestionadaPorId],
    references: [usuarios.id],
    relationName: 'multa_operador',
  }),
}));

export const logsSistemaRelations = relations(logsSistema, ({ one }) => ({
  usuario: one(usuarios, {
    fields: [logsSistema.usuarioId],
    references: [usuarios.id],
  }),
}));

export const configuracionSistemaRelations = relations(
  configuracionSistema,
  ({ one }) => ({
    actualizadoPor: one(usuarios, {
      fields: [configuracionSistema.actualizadoPorId],
      references: [usuarios.id],
    }),
  }),
);

export type MultaRecord = typeof multas.$inferSelect;
export type NuevaMultaRecord = typeof multas.$inferInsert;
export type LogSistemaRecord = typeof logsSistema.$inferSelect;
export type NuevoLogRecord = typeof logsSistema.$inferInsert;
export type ConfiguracionSistemaRecord =
  typeof configuracionSistema.$inferSelect;
export type NuevaConfiguracionSistemaRecord =
  typeof configuracionSistema.$inferInsert;
