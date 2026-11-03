import {
  bigserial,
  boolean,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';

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

export const nivelLogEnum = pgEnum('nivel_log', [
  'INFO',
  'WARNING',
  'CRITICO',
  'SEGURIDAD',
  'SYNC_OFFLINE',
]);

export type RolUsuario = (typeof rolUsuarioEnum.enumValues)[number];
export type EstadoCuenta = (typeof estadoCuentaEnum.enumValues)[number];
export type NivelLog = (typeof nivelLogEnum.enumValues)[number];

export const usuarios = pgTable('usuarios', {
  id: uuid('id').defaultRandom().primaryKey(),
  matriculaOIdentificador: varchar('matricula_o_identificador', { length: 50 })
    .notNull()
    .unique(),
  nombre: varchar('nombre', { length: 100 }).notNull(),
  apellidos: varchar('apellidos', { length: 100 }).notNull(),
  email: varchar('email', { length: 150 }).notNull().unique(),
  passwordHash: text('password_hash').notNull(),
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
  ultimoAcceso: timestamp('ultimo_acceso', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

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

export type UsuarioRecord = typeof usuarios.$inferSelect;
export type NuevoUsuarioRecord = typeof usuarios.$inferInsert;
export type NuevoLogRecord = typeof logsSistema.$inferInsert;

export * from './schema/books.schema';
