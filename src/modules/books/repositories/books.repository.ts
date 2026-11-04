import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, exists, ilike, or, sql, type SQL } from 'drizzle-orm';
import {
  DRIZZLE_DB,
  type DrizzleDatabase,
} from '../../../database/database.provider';
import {
  bookCopies,
  books,
  DEFAULT_BOOK_COVER_PLACEHOLDER,
  type BookCopyRecord,
  type BookRecord,
  type EstadoDisponibilidadCopia,
  type EstadoFisicoCopia,
  type NewBookCopyRecord,
  type TipoAdquisicion,
} from '../../../database/schema/books.schema';
import type { InventoryQueryDto } from '../dto/inventory-query.dto';

export interface CreateBookMetadataInput {
  isbn: string | null;
  titulo: string;
  autor: string;
  editorial: string | null;
  genero: string | null;
  anioPublicacion: number | null;
  portadaUrl: string | null;
}

export interface CreateCopiesBatchInput {
  codigosInternos: string[];
  tipoAdquisicion: TipoAdquisicion;
  ubicacionPasillo: string;
  ubicacionEstante: string;
  estadoFisico: EstadoFisicoCopia;
  notasAdministrativas: string | null;
}

export interface CreateBookWithCopiesTxInput {
  book: CreateBookMetadataInput;
  copiesBatch: CreateCopiesBatchInput;
}

export interface CreatedBookBatchResult {
  book: BookRecord;
  copies: BookCopyRecord[];
  reusedExistingBook: boolean;
}

export interface InventoryBookItem {
  id: string;
  isbn: string | null;
  titulo: string;
  autor: string;
  editorial: string | null;
  genero: string | null;
  anioPublicacion: number | null;
  portadaUrl: string;
  createdAt: Date;
  updatedAt: Date;
  totalCopies: number;
  availableCopies: number;
  loanedCopies: number;
  unavailableCopies: number;
}

export interface UpdateCopyStatusChanges {
  estadoFisico?: EstadoFisicoCopia;
  estadoDisponibilidad?: EstadoDisponibilidadCopia;
  ubicacionPasillo?: string;
  ubicacionEstante?: string;
  notasAdministrativas?: string | null;
}

@Injectable()
export class BooksRepository {
  constructor(@Inject(DRIZZLE_DB) private readonly db: DrizzleDatabase) {}

  async findByIsbn(isbn: string): Promise<BookRecord | undefined> {
    const [book] = await this.db
      .select()
      .from(books)
      .where(eq(books.isbn, isbn))
      .limit(1);

    return book;
  }

  async findById(id: string): Promise<BookRecord | undefined> {
    const [book] = await this.db
      .select()
      .from(books)
      .where(eq(books.id, id))
      .limit(1);

    return book;
  }

  async findCopyById(copyId: string): Promise<BookCopyRecord | undefined> {
    const [copy] = await this.db
      .select()
      .from(bookCopies)
      .where(eq(bookCopies.id, copyId))
      .limit(1);

    return copy;
  }

  async createBookAndCopiesTransaction(
    input: CreateBookWithCopiesTxInput,
  ): Promise<CreatedBookBatchResult> {
    return this.db.transaction(async (tx) => {
      let targetBook: BookRecord | undefined;
      let reusedExistingBook = false;

      if (input.book.isbn) {
        const [existing] = await tx
          .select()
          .from(books)
          .where(eq(books.isbn, input.book.isbn))
          .limit(1);

        if (existing) {
          targetBook = existing;
          reusedExistingBook = true;
        }
      }

      if (!targetBook) {
        const resolvedCoverUrl =
          input.book.portadaUrl && input.book.portadaUrl.trim().length > 0
            ? input.book.portadaUrl.trim()
            : DEFAULT_BOOK_COVER_PLACEHOLDER;

        const [createdBook] = await tx
          .insert(books)
          .values({
            isbn: input.book.isbn,
            titulo: input.book.titulo,
            autor: input.book.autor,
            editorial: input.book.editorial,
            genero: input.book.genero,
            anioPublicacion: input.book.anioPublicacion,
            portadaUrl: resolvedCoverUrl,
          })
          .returning();

        targetBook = createdBook;
      }

      const copiesPayload: NewBookCopyRecord[] =
        input.copiesBatch.codigosInternos.map((codigoInterno) => ({
          bookId: targetBook.id,
          codigoInterno,
          tipoAdquisicion: input.copiesBatch.tipoAdquisicion,
          estadoFisico: input.copiesBatch.estadoFisico,
          estadoDisponibilidad: 'AVAILABLE',
          ubicacionPasillo: input.copiesBatch.ubicacionPasillo,
          ubicacionEstante: input.copiesBatch.ubicacionEstante,
          notasAdministrativas: input.copiesBatch.notasAdministrativas,
        }));

      const insertedCopies = await tx
        .insert(bookCopies)
        .values(copiesPayload)
        .returning();

      return {
        book: targetBook,
        copies: insertedCopies,
        reusedExistingBook,
      };
    });
  }

  async findPaginatedInventory(
    query: InventoryQueryDto,
  ): Promise<{ items: InventoryBookItem[]; totalItems: number }> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const offset = (page - 1) * limit;

    const conditions: SQL[] = [];

    if (query.search && query.search.trim().length > 0) {
      const pattern = `%${query.search.trim()}%`;
      const searchCondition = or(
        ilike(books.titulo, pattern),
        ilike(books.autor, pattern),
        ilike(books.editorial, pattern),
        ilike(books.isbn, pattern),
      );
      if (searchCondition) {
        conditions.push(searchCondition);
      }
    }

    if (query.genero && query.genero.trim().length > 0) {
      conditions.push(ilike(books.genero, `%${query.genero.trim()}%`));
    }

    if (query.tipoAdquisicion) {
      conditions.push(
        exists(
          this.db
            .select({ id: bookCopies.id })
            .from(bookCopies)
            .where(
              and(
                eq(bookCopies.bookId, books.id),
                eq(bookCopies.tipoAdquisicion, query.tipoAdquisicion),
              ),
            ),
        ),
      );
    }

    if (query.estadoDisponibilidad) {
      conditions.push(
        exists(
          this.db
            .select({ id: bookCopies.id })
            .from(bookCopies)
            .where(
              and(
                eq(bookCopies.bookId, books.id),
                eq(bookCopies.estadoDisponibilidad, query.estadoDisponibilidad),
              ),
            ),
        ),
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [countRow] = await this.db
      .select({
        count: sql<number>`CAST(COUNT(DISTINCT ${books.id}) AS INTEGER)`,
      })
      .from(books)
      .where(whereClause);

    const totalItems = Number(countRow?.count ?? 0);

    const rows = await this.db
      .select({
        id: books.id,
        isbn: books.isbn,
        titulo: books.titulo,
        autor: books.autor,
        editorial: books.editorial,
        genero: books.genero,
        anioPublicacion: books.anioPublicacion,
        portadaUrl: books.portadaUrl,
        createdAt: books.createdAt,
        updatedAt: books.updatedAt,
        totalCopies: sql<number>`CAST(COUNT(${bookCopies.id}) AS INTEGER)`,
        availableCopies: sql<number>`CAST(COUNT(CASE WHEN ${bookCopies.estadoDisponibilidad} = 'AVAILABLE' THEN 1 END) AS INTEGER)`,
        loanedCopies: sql<number>`CAST(COUNT(CASE WHEN ${bookCopies.estadoDisponibilidad} = 'LOANED' THEN 1 END) AS INTEGER)`,
        unavailableCopies: sql<number>`CAST(COUNT(CASE WHEN ${bookCopies.estadoDisponibilidad} IN ('MAINTENANCE', 'LOST', 'RETIRED') THEN 1 END) AS INTEGER)`,
      })
      .from(books)
      .leftJoin(bookCopies, eq(bookCopies.bookId, books.id))
      .where(whereClause)
      .groupBy(books.id)
      .orderBy(desc(books.createdAt))
      .limit(limit)
      .offset(offset);

    const items: InventoryBookItem[] = rows.map((row) => ({
      ...row,
      totalCopies: Number(row.totalCopies ?? 0),
      availableCopies: Number(row.availableCopies ?? 0),
      loanedCopies: Number(row.loanedCopies ?? 0),
      unavailableCopies: Number(row.unavailableCopies ?? 0),
    }));

    return {
      items,
      totalItems,
    };
  }

  async updateCopyStatus(
    copyId: string,
    changes: UpdateCopyStatusChanges,
  ): Promise<BookCopyRecord | undefined> {
    const [updatedCopy] = await this.db
      .update(bookCopies)
      .set({
        ...changes,
        updatedAt: new Date(),
      })
      .where(eq(bookCopies.id, copyId))
      .returning();

    return updatedCopy;
  }
}
