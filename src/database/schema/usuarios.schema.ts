import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  check,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';

export const DEFAULT_USER_AVATAR_PLACEHOLDER =
  '/assets/images/avatar-placeholder.webp';

export const rolUsuarioEnum = pgEnum('rol_usuario', [
  'ADMIN',
  'BIBLIOTECARIO',
  'LECTOR',
]);

export const estadoCuentaEnum = pgEnum('estado_cuenta', [
  'PENDIENTE',
  'ACTIVO',
  'RECHAZADO',
  'SUSPENDIDO',
  'INACTIVO',
]);

export type RolUsuario = (typeof rolUsuarioEnum.enumValues)[number];
export type EstadoCuenta = (typeof estadoCuentaEnum.enumValues)[number];

export const usuarios = pgTable(
  'usuarios',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    matriculaOIdentificador: varchar('matricula_o_identificador', {
      length: 50,
    })
      .notNull()
      .unique(),
    nombre: varchar('nombre', { length: 100 }).notNull(),
    apellidos: varchar('apellidos', { length: 100 }).notNull(),
    email: varchar('email', { length: 150 }).notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    passwordActualizadoEn: timestamp('password_actualizado_en', {
      withTimezone: true,
    }),
    telefono: varchar('telefono', { length: 20 }),
    fotografiaUrl: text('fotografia_url'),
    carreraOArea: varchar('carrera_o_area', { length: 120 }),
    rol: rolUsuarioEnum('rol').notNull().default('LECTOR'),
    estado: estadoCuentaEnum('estado').notNull().default('PENDIENTE'),
    limiteLibros: integer('limite_libros').notNull().default(3),
    diasPrestamo: integer('dias_prestamo').notNull().default(14),
    aprobadoPorId: uuid('aprobado_por_id').references(
      (): AnyPgColumn => usuarios.id,
      { onDelete: 'set null' },
    ),
    fechaAprobacion: timestamp('fecha_aprobacion', { withTimezone: true }),
    motivoRechazoOSuspension: text('motivo_rechazo_o_suspension'),
    aceptoTerminos: boolean('acepto_terminos').notNull().default(false),
    fechaConsentimientoDatos: timestamp('fecha_consentimiento_datos', {
      withTimezone: true,
    }),
    ultimoAcceso: timestamp('ultimo_acceso', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check('chk_usuarios_limite_libros', sql`${table.limiteLibros} >= 0`),
    check('chk_usuarios_dias_prestamo', sql`${table.diasPrestamo} > 0`),
  ],
);

export const credencialesQr = pgTable('credenciales_qr', {
  id: uuid('id').defaultRandom().primaryKey(),
  usuarioId: uuid('usuario_id')
    .notNull()
    .unique()
    .references(() => usuarios.id, { onDelete: 'cascade' }),
  qrTokenHash: text('qr_token_hash').notNull().unique(),
  estaActiva: boolean('esta_activa').notNull().default(true),
  fechaEmision: timestamp('fecha_emision', { withTimezone: true })
    .notNull()
    .defaultNow(),
  fechaExpiracion: timestamp('fecha_expiracion', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const tokensRecuperacionPassword = pgTable(
  'tokens_recuperacion_password',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    usuarioId: uuid('usuario_id')
      .notNull()
      .references(() => usuarios.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiraEn: timestamp('expira_en', { withTimezone: true }).notNull(),
    usadoEn: timestamp('usado_en', { withTimezone: true }),
    ipSolicitud: varchar('ip_solicitud', { length: 45 }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
);

export const usuariosRelations = relations(usuarios, ({ one, many }) => ({
  credencialQr: one(credencialesQr, {
    fields: [usuarios.id],
    references: [credencialesQr.usuarioId],
  }),
  tokensRecuperacionPassword: many(tokensRecuperacionPassword),
  aprobadoPor: one(usuarios, {
    fields: [usuarios.aprobadoPorId],
    references: [usuarios.id],
    relationName: 'usuario_aprobador',
  }),
}));

export const credencialesQrRelations = relations(credencialesQr, ({ one }) => ({
  usuario: one(usuarios, {
    fields: [credencialesQr.usuarioId],
    references: [usuarios.id],
  }),
}));

export const tokensRecuperacionPasswordRelations = relations(
  tokensRecuperacionPassword,
  ({ one }) => ({
    usuario: one(usuarios, {
      fields: [tokensRecuperacionPassword.usuarioId],
      references: [usuarios.id],
    }),
  }),
);

export type UsuarioRecord = typeof usuarios.$inferSelect;
export type NuevoUsuarioRecord = typeof usuarios.$inferInsert;
export type CredencialQrRecord = typeof credencialesQr.$inferSelect;
export type NuevaCredencialQrRecord = typeof credencialesQr.$inferInsert;
export type TokenRecuperacionPasswordRecord =
  typeof tokensRecuperacionPassword.$inferSelect;
export type NuevoTokenRecuperacionPasswordRecord =
  typeof tokensRecuperacionPassword.$inferInsert;
export type UsuarioPublicoRecord = Omit<
  UsuarioRecord,
  'passwordHash' | 'passwordActualizadoEn'
>;
