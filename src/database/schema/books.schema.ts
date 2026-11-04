import { relations } from 'drizzle-orm';
import {
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

export const DEFAULT_BOOK_COVER_PLACEHOLDER =
  '/assets/images/book-placeholder.webp';

export const tipoAdquisicionEnum = pgEnum('tipo_adquisicion', [
  'PURCHASE',
  'DONATION',
]);

export const estadoFisicoCopiaEnum = pgEnum('estado_fisico_copia', [
  'NEW',
  'GOOD',
  'FAIR',
  'DAMAGED',
]);

export const estadoDisponibilidadCopiaEnum = pgEnum(
  'estado_disponibilidad_copia',
  ['AVAILABLE', 'LOANED', 'MAINTENANCE', 'LOST', 'RETIRED'],
);

export type TipoAdquisicion = (typeof tipoAdquisicionEnum.enumValues)[number];
export type EstadoFisicoCopia =
  (typeof estadoFisicoCopiaEnum.enumValues)[number];
export type EstadoDisponibilidadCopia =
  (typeof estadoDisponibilidadCopiaEnum.enumValues)[number];

export const books = pgTable('books', {
  id: uuid('id').defaultRandom().primaryKey(),
  isbn: varchar('isbn', { length: 20 }).unique(),
  titulo: varchar('titulo', { length: 255 }).notNull(),
  autor: varchar('autor', { length: 255 }).notNull(),
  editorial: varchar('editorial', { length: 150 }),
  genero: varchar('genero', { length: 100 }),
  anioPublicacion: integer('anio_publicacion'),
  portadaUrl: text('portada_url')
    .notNull()
    .default(DEFAULT_BOOK_COVER_PLACEHOLDER),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const bookCopies = pgTable('book_copies', {
  id: uuid('id').defaultRandom().primaryKey(),
  bookId: uuid('book_id')
    .notNull()
    .references(() => books.id, { onDelete: 'cascade' }),
  codigoInterno: varchar('codigo_interno', { length: 30 }).notNull().unique(),
  tipoAdquisicion: tipoAdquisicionEnum('tipo_adquisicion')
    .notNull()
    .default('PURCHASE'),
  estadoFisico: estadoFisicoCopiaEnum('estado_fisico')
    .notNull()
    .default('GOOD'),
  estadoDisponibilidad: estadoDisponibilidadCopiaEnum('estado_disponibilidad')
    .notNull()
    .default('AVAILABLE'),
  ubicacionPasillo: varchar('ubicacion_pasillo', { length: 50 }).notNull(),
  ubicacionEstante: varchar('ubicacion_estante', { length: 50 }).notNull(),
  notasAdministrativas: text('notas_administrativas'),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const booksRelations = relations(books, ({ many }) => ({
  copies: many(bookCopies),
}));

export const bookCopiesRelations = relations(bookCopies, ({ one }) => ({
  book: one(books, {
    fields: [bookCopies.bookId],
    references: [books.id],
  }),
}));

export type BookRecord = typeof books.$inferSelect;
export type NewBookRecord = typeof books.$inferInsert;
export type BookCopyRecord = typeof bookCopies.$inferSelect;
export type NewBookCopyRecord = typeof bookCopies.$inferInsert;
