import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  date,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { usuarios } from './usuarios.schema';

export const DEFAULT_BOOK_COVER_PLACEHOLDER = '/images/book-placeholder.svg';

export const tipoAdquisicionEnum = pgEnum('tipo_adquisicion', [
  'COMPRA',
  'DONACION',
  'OTRO',
]);

export const formatoMaterialEnum = pgEnum('formato_material', [
  'FISICO',
  'DIGITAL',
]);

export const estadoEjemplarEnum = pgEnum('estado_ejemplar', [
  'DISPONIBLE',
  'PRESTADO',
  'SOLO_SALA',
  'EN_REPARACION',
  'EXTRAVIADO',
  'BAJA',
]);

export type TipoAdquisicion = (typeof tipoAdquisicionEnum.enumValues)[number];
export type FormatoMaterial = (typeof formatoMaterialEnum.enumValues)[number];
export type EstadoEjemplar = (typeof estadoEjemplarEnum.enumValues)[number];

export const categorias = pgTable(
  'categorias',
  {
    id: serial('id').primaryKey(),
    nombre: varchar('nombre', { length: 80 }).notNull().unique(),
    descripcion: text('descripcion'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('idx_categorias_nombre_trgm').using(
      'gin',
      table.nombre.op('gin_trgm_ops'),
    ),
  ],
);

export const autores = pgTable(
  'autores',
  {
    id: serial('id').primaryKey(),
    nombreCompleto: varchar('nombre_completo', { length: 150 }).notNull(),
    biografia: text('biografia'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('idx_autores_nombre_trgm').using(
      'gin',
      table.nombreCompleto.op('gin_trgm_ops'),
    ),
  ],
);

export const libros = pgTable(
  'libros',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    isbn: varchar('isbn', { length: 20 }).unique(),
    titulo: varchar('titulo', { length: 255 }).notNull(),
    subtitulo: varchar('subtitulo', { length: 255 }),
    editorial: varchar('editorial', { length: 120 }),
    anioPublicacion: integer('anio_publicacion'),
    edicion: varchar('edicion', { length: 50 }),
    idioma: varchar('idioma', { length: 40 }).default('Español'),
    numeroPaginas: integer('numero_paginas'),
    descripcion: text('descripcion'),
    portadaUrl: text('portada_url'),
    formato: formatoMaterialEnum('formato').notNull().default('FISICO'),
    urlRecursoDigital: text('url_recurso_digital'),
    categoriaId: integer('categoria_id').references(() => categorias.id, {
      onDelete: 'set null',
    }),
    costoEstimado: numeric('costo_estimado', { precision: 10, scale: 2 }),
    extraidoDeApi: boolean('extraido_de_api').notNull().default(false),
    registradoPorId: uuid('registrado_por_id').references(() => usuarios.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('idx_libros_isbn').on(table.isbn),
    index('idx_libros_categoria').on(table.categoriaId),
    index('idx_libros_categoria_formato').on(table.categoriaId, table.formato),
    index('idx_libros_titulo_trgm').using(
      'gin',
      table.titulo.op('gin_trgm_ops'),
    ),
    index('idx_libros_subtitulo_trgm').using(
      'gin',
      table.subtitulo.op('gin_trgm_ops'),
    ),
    index('idx_libros_isbn_trgm').using('gin', table.isbn.op('gin_trgm_ops')),
    index('idx_libros_editorial_trgm').using(
      'gin',
      table.editorial.op('gin_trgm_ops'),
    ),
  ],
);

export const librosAutores = pgTable(
  'libros_autores',
  {
    libroId: uuid('libro_id')
      .notNull()
      .references(() => libros.id, { onDelete: 'cascade' }),
    autorId: integer('autor_id')
      .notNull()
      .references(() => autores.id, { onDelete: 'cascade' }),
    esAutorPrincipal: boolean('es_autor_principal').notNull().default(true),
  },
  (table) => [
    primaryKey({
      name: 'pk_libros_autores',
      columns: [table.libroId, table.autorId],
    }),
    index('idx_libros_autores_autor_id').on(table.autorId, table.libroId),
  ],
);

export const ejemplares = pgTable(
  'ejemplares',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    libroId: uuid('libro_id')
      .notNull()
      .references(() => libros.id, { onDelete: 'cascade' }),
    codigoInventario: varchar('codigo_inventario', { length: 60 })
      .notNull()
      .unique(),
    signaturaTopografica: varchar('signatura_topografica', {
      length: 60,
    }).notNull(),
    pasillo: varchar('pasillo', { length: 30 }).notNull(),
    estante: varchar('estante', { length: 30 }).notNull(),
    nivelRepisa: varchar('nivel_repisa', { length: 30 }),
    adquisicion: tipoAdquisicionEnum('adquisicion').notNull().default('COMPRA'),
    fechaAdquisicion: date('fecha_adquisicion').notNull().defaultNow(),
    costoEstimado: numeric('costo_estimado', { precision: 10, scale: 2 }),
    donadorOProveedor: varchar('donador_o_proveedor', { length: 150 }),
    estado: estadoEjemplarEnum('estado').notNull().default('DISPONIBLE'),
    observacionesCondicion: text('observaciones_condicion'),
    registradoPorId: uuid('registrado_por_id').references(() => usuarios.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('idx_ejemplares_libro_estado').on(table.libroId, table.estado),
    index('idx_ejemplares_ubicacion').on(table.pasillo, table.estante),
    index('idx_ejemplares_disponibles_libro')
      .on(table.libroId)
      .where(sql`${table.estado} = 'DISPONIBLE'`),
  ],
);

export const categoriasRelations = relations(categorias, ({ many }) => ({
  libros: many(libros),
}));

export const autoresRelations = relations(autores, ({ many }) => ({
  librosAutores: many(librosAutores),
}));

export const librosRelations = relations(libros, ({ one, many }) => ({
  categoria: one(categorias, {
    fields: [libros.categoriaId],
    references: [categorias.id],
  }),
  librosAutores: many(librosAutores),
  ejemplares: many(ejemplares),
}));

export const librosAutoresRelations = relations(librosAutores, ({ one }) => ({
  libro: one(libros, {
    fields: [librosAutores.libroId],
    references: [libros.id],
  }),
  autor: one(autores, {
    fields: [librosAutores.autorId],
    references: [autores.id],
  }),
}));

export const ejemplaresRelations = relations(ejemplares, ({ one }) => ({
  libro: one(libros, {
    fields: [ejemplares.libroId],
    references: [libros.id],
  }),
}));

export type CategoriaRecord = typeof categorias.$inferSelect;
export type NuevaCategoriaRecord = typeof categorias.$inferInsert;
export type AutorRecord = typeof autores.$inferSelect;
export type NuevoAutorRecord = typeof autores.$inferInsert;
export type LibroRecord = typeof libros.$inferSelect;
export type NuevoLibroRecord = typeof libros.$inferInsert;
export type LibroAutorRecord = typeof librosAutores.$inferSelect;
export type NuevoLibroAutorRecord = typeof librosAutores.$inferInsert;
export type EjemplarRecord = typeof ejemplares.$inferSelect;
export type NuevoEjemplarRecord = typeof ejemplares.$inferInsert;
