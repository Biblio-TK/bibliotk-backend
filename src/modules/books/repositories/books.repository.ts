import { Inject, Injectable } from '@nestjs/common';
import {
  and,
  asc,
  desc,
  eq,
  exists,
  ilike,
  ne,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import {
  DRIZZLE_DB,
  type DrizzleDatabase,
} from '../../../database/database.provider';
import {
  autores,
  categorias,
  DEFAULT_BOOK_COVER_PLACEHOLDER,
  ejemplares,
  libros,
  librosAutores,
  type EjemplarRecord,
  type EstadoEjemplar,
  type FormatoMaterial,
  type LibroRecord,
  type NuevoEjemplarRecord,
  type TipoAdquisicion,
} from '../../../database/schema/books.schema';
import { logsSistema } from '../../../database/schema/multas-auditoria.schema';
import type { ContextoAuditoriaRequest } from '../../auditoria/interfaces/auditoria.interface';
import type { InventoryQueryDto } from '../dto/inventory-query.dto';

export interface CreateBookMetadataInput {
  isbn: string | null;
  titulo: string;
  subtitulo?: string | null;
  autor: string;
  editorial: string | null;
  categoria: string | null;
  anioPublicacion: number | null;
  edicion?: string | null;
  idioma?: string | null;
  numeroPaginas?: number | null;
  descripcion?: string | null;
  portadaUrl: string | null;
  formato?: FormatoMaterial;
  urlRecursoDigital?: string | null;
  costoEstimado?: string | null;
  extraidoDeApi?: boolean;
}

export interface CopyLocationInput {
  signaturaTopografica: string;
  pasillo: string;
  estante: string;
  nivelRepisa: string | null;
}

export interface CreateCopiesBatchInput {
  codigosInventario: string[];
  signaturaTopografica: string;
  pasillo: string;
  estante: string;
  nivelRepisa?: string | null;
  ubicaciones?: CopyLocationInput[];
  adquisicion: TipoAdquisicion;
  costoEstimado?: string | null;
  donadorOProveedor?: string | null;
  observacionesCondicion: string | null;
}

export interface CreateBookWithCopiesTxInput {
  book: CreateBookMetadataInput;
  copiesBatch: CreateCopiesBatchInput;
  auditoria?: ContextoAuditoriaRequest;
}

export interface BookSummaryRecord {
  id: string;
  isbn: string | null;
  titulo: string;
  subtitulo: string | null;
  autor: string;
  editorial: string | null;
  anioPublicacion: number | null;
  edicion: string | null;
  idioma: string | null;
  numeroPaginas: number | null;
  descripcion: string | null;
  portadaUrl: string;
  formato: FormatoMaterial;
  urlRecursoDigital: string | null;
  categoriaId: number | null;
  categoria: string | null;
  costoEstimado: string | null;
  extraidoDeApi: boolean;
  registradoPorId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreatedBookBatchResult {
  book: BookSummaryRecord;
  copies: EjemplarRecord[];
  reusedExistingBook: boolean;
}

export interface InventoryBookItem extends BookSummaryRecord {
  totalCopies: number;
  availableCopies: number;
  loanedCopies: number;
  unavailableCopies: number;
}

export interface UpdateCopyStatusChanges {
  estado?: EstadoEjemplar;
  signaturaTopografica?: string;
  pasillo?: string;
  estante?: string;
  nivelRepisa?: string | null;
  observacionesCondicion?: string | null;
}

export interface UpdateBookMetadataChanges {
  isbn?: string | null;
  titulo?: string;
  subtitulo?: string | null;
  autor?: string;
  editorial?: string | null;
  anioPublicacion?: number | null;
  edicion?: string | null;
  idioma?: string | null;
  numeroPaginas?: number | null;
  descripcion?: string | null;
  portadaUrl?: string | null;
  formato?: FormatoMaterial;
  urlRecursoDigital?: string | null;
  categoria?: string | null;
  costoEstimado?: string | null;
}

export interface PhysicalLocationItem {
  pasillo: string;
  estante: string;
  nivelRepisa: string | null;
  totalEjemplares: number;
}

export interface BookLocationsResult {
  pasillos: string[];
  estantes: string[];
  estantesPorPasillo: Record<string, string[]>;
  niveles: string[];
  ubicaciones: PhysicalLocationItem[];
}

export interface RetireBookResult {
  book: BookSummaryRecord;
  ejemplaresDadosDeBaja: number;
}

import {
  escaparPatronLike,
  normalizarIsbnBusqueda,
  sqlIsbnNormalizado,
  sqlTextoNormalizado,
  tokenizarBusqueda,
} from '../../../database/utils/sql-search.util';

/**
 * Construye el predicado SQL de búsqueda de inventario.
 * Tolera acentos, múltiples tokens (`AND`), ISBN sin guiones y código de barras de ejemplar.
 */
export function construirCondicionBusquedaInventario(
  terminoBusqueda: string,
): SQL | undefined {
  const tokens = tokenizarBusqueda(terminoBusqueda);
  if (tokens.length === 0) {
    return undefined;
  }

  const condicionesPorToken: SQL[] = tokens.map((token) => {
    const patron = `%${escaparPatronLike(token)}%`;
    return sql`(
      ${sqlTextoNormalizado(libros.titulo)} LIKE ${patron} ESCAPE '\\'
      OR ${sqlTextoNormalizado(libros.subtitulo)} LIKE ${patron} ESCAPE '\\'
      OR ${sqlTextoNormalizado(libros.editorial)} LIKE ${patron} ESCAPE '\\'
      OR ${sqlIsbnNormalizado(libros.isbn)} LIKE ${patron} ESCAPE '\\'
      OR EXISTS (
        SELECT 1
        FROM ${librosAutores}
        INNER JOIN ${autores} ON ${librosAutores.autorId} = ${autores.id}
        WHERE ${librosAutores.libroId} = ${libros.id}
          AND ${sqlTextoNormalizado(autores.nombreCompleto)} LIKE ${patron} ESCAPE '\\'
      )
      OR EXISTS (
        SELECT 1
        FROM ${categorias}
        WHERE ${categorias.id} = ${libros.categoriaId}
          AND ${sqlTextoNormalizado(categorias.nombre)} LIKE ${patron} ESCAPE '\\'
      )
      OR EXISTS (
        SELECT 1
        FROM ${ejemplares}
        WHERE ${ejemplares.libroId} = ${libros.id}
          AND (
            ${sqlTextoNormalizado(ejemplares.codigoInventario)} LIKE ${patron} ESCAPE '\\'
            OR ${sqlIsbnNormalizado(ejemplares.codigoInventario)} LIKE ${patron} ESCAPE '\\'
          )
      )
    )`;
  });

  const condicionTokens =
    condicionesPorToken.length === 1
      ? condicionesPorToken[0]
      : and(...condicionesPorToken);

  const codigoLimpio = normalizarIsbnBusqueda(terminoBusqueda);
  if (codigoLimpio.length > 0) {
    const patronCodigo = `%${escaparPatronLike(codigoLimpio)}%`;
    return or(
      condicionTokens,
      sql`${sqlIsbnNormalizado(libros.isbn)} LIKE ${patronCodigo} ESCAPE '\\'`,
      sql`EXISTS (
        SELECT 1
        FROM ${ejemplares}
        WHERE ${ejemplares.libroId} = ${libros.id}
          AND ${sqlIsbnNormalizado(ejemplares.codigoInventario)} LIKE ${patronCodigo} ESCAPE '\\'
      )`,
    );
  }

  return condicionTokens;
}

@Injectable()
export class BooksRepository {
  constructor(@Inject(DRIZZLE_DB) private readonly db: DrizzleDatabase) {}

  async findByIsbn(isbn: string): Promise<BookSummaryRecord | undefined> {
    const [row] = await this.db
      .select({
        id: libros.id,
        isbn: libros.isbn,
        titulo: libros.titulo,
        subtitulo: libros.subtitulo,
        autor: sql<string>`COALESCE(STRING_AGG(DISTINCT ${autores.nombreCompleto}, ', '), 'Autor Desconocido')`,
        editorial: libros.editorial,
        anioPublicacion: libros.anioPublicacion,
        edicion: libros.edicion,
        idioma: libros.idioma,
        numeroPaginas: libros.numeroPaginas,
        descripcion: libros.descripcion,
        portadaUrl: sql<string>`COALESCE(${libros.portadaUrl}, ${DEFAULT_BOOK_COVER_PLACEHOLDER})`,
        formato: libros.formato,
        urlRecursoDigital: libros.urlRecursoDigital,
        categoriaId: libros.categoriaId,
        categoria: categorias.nombre,
        costoEstimado: libros.costoEstimado,
        extraidoDeApi: libros.extraidoDeApi,
        registradoPorId: libros.registradoPorId,
        createdAt: libros.createdAt,
        updatedAt: libros.updatedAt,
      })
      .from(libros)
      .leftJoin(categorias, eq(libros.categoriaId, categorias.id))
      .leftJoin(librosAutores, eq(librosAutores.libroId, libros.id))
      .leftJoin(autores, eq(librosAutores.autorId, autores.id))
      .where(eq(libros.isbn, isbn))
      .groupBy(libros.id, categorias.nombre)
      .limit(1);

    return row;
  }

  async findById(id: string): Promise<LibroRecord | undefined> {
    const [book] = await this.db
      .select()
      .from(libros)
      .where(eq(libros.id, id))
      .limit(1);

    return book;
  }

  async findSummaryById(id: string): Promise<BookSummaryRecord | undefined> {
    const [row] = await this.db
      .select({
        id: libros.id,
        isbn: libros.isbn,
        titulo: libros.titulo,
        subtitulo: libros.subtitulo,
        autor: sql<string>`COALESCE(STRING_AGG(DISTINCT ${autores.nombreCompleto}, ', '), 'Autor Desconocido')`,
        editorial: libros.editorial,
        anioPublicacion: libros.anioPublicacion,
        edicion: libros.edicion,
        idioma: libros.idioma,
        numeroPaginas: libros.numeroPaginas,
        descripcion: libros.descripcion,
        portadaUrl: sql<string>`COALESCE(${libros.portadaUrl}, ${DEFAULT_BOOK_COVER_PLACEHOLDER})`,
        formato: libros.formato,
        urlRecursoDigital: libros.urlRecursoDigital,
        categoriaId: libros.categoriaId,
        categoria: categorias.nombre,
        costoEstimado: libros.costoEstimado,
        extraidoDeApi: libros.extraidoDeApi,
        registradoPorId: libros.registradoPorId,
        createdAt: libros.createdAt,
        updatedAt: libros.updatedAt,
      })
      .from(libros)
      .leftJoin(categorias, eq(libros.categoriaId, categorias.id))
      .leftJoin(librosAutores, eq(librosAutores.libroId, libros.id))
      .leftJoin(autores, eq(librosAutores.autorId, autores.id))
      .where(eq(libros.id, id))
      .groupBy(libros.id, categorias.nombre)
      .limit(1);

    return row;
  }

  async findCopiesByBookId(bookId: string): Promise<EjemplarRecord[]> {
    return this.db
      .select()
      .from(ejemplares)
      .where(eq(ejemplares.libroId, bookId))
      .orderBy(asc(ejemplares.codigoInventario), desc(ejemplares.createdAt));
  }

  async findCopyById(copyId: string): Promise<EjemplarRecord | undefined> {
    const [copy] = await this.db
      .select()
      .from(ejemplares)
      .where(eq(ejemplares.id, copyId))
      .limit(1);

    return copy;
  }

  async createBookAndCopiesTransaction(
    input: CreateBookWithCopiesTxInput,
  ): Promise<CreatedBookBatchResult> {
    return this.db.transaction(async (tx) => {
      let targetBook: LibroRecord | undefined;
      let reusedExistingBook = false;
      let categoriaId: number | null = null;
      let resolvedCategoria: string | null = input.book.categoria;

      if (input.book.categoria && input.book.categoria.trim().length > 0) {
        const cleanCategory = input.book.categoria.trim().slice(0, 80);
        const [existingCat] = await tx
          .select()
          .from(categorias)
          .where(sql`LOWER(${categorias.nombre}) = LOWER(${cleanCategory})`)
          .limit(1);

        if (existingCat) {
          categoriaId = existingCat.id;
          resolvedCategoria = existingCat.nombre;
        } else {
          const [createdCat] = await tx
            .insert(categorias)
            .values({ nombre: cleanCategory })
            .returning();
          categoriaId = createdCat.id;
          resolvedCategoria = createdCat.nombre;
        }
      }

      if (input.book.isbn) {
        const [existing] = await tx
          .select()
          .from(libros)
          .where(eq(libros.isbn, input.book.isbn))
          .limit(1);

        if (existing) {
          targetBook = existing;
          reusedExistingBook = true;

          if (
            input.book.costoEstimado !== undefined &&
            input.book.costoEstimado !== null &&
            input.book.costoEstimado !== existing.costoEstimado
          ) {
            const [updatedExisting] = await tx
              .update(libros)
              .set({
                costoEstimado: input.book.costoEstimado,
                updatedAt: new Date(),
              })
              .where(eq(libros.id, existing.id))
              .returning();
            if (updatedExisting) {
              targetBook = updatedExisting;
            }
          }
        }
      }

      const resolvedCoverUrl =
        input.book.portadaUrl && input.book.portadaUrl.trim().length > 0
          ? input.book.portadaUrl.trim()
          : DEFAULT_BOOK_COVER_PLACEHOLDER;

      const registradoPorId = input.auditoria?.usuarioId ?? null;

      if (!targetBook) {
        const [createdBook] = await tx
          .insert(libros)
          .values({
            isbn: input.book.isbn,
            titulo: input.book.titulo,
            subtitulo: input.book.subtitulo ?? null,
            editorial: input.book.editorial,
            anioPublicacion: input.book.anioPublicacion,
            edicion: input.book.edicion ?? null,
            idioma: input.book.idioma ?? 'Español',
            numeroPaginas: input.book.numeroPaginas ?? null,
            descripcion: input.book.descripcion ?? null,
            portadaUrl: resolvedCoverUrl,
            formato: input.book.formato ?? 'FISICO',
            urlRecursoDigital: input.book.urlRecursoDigital ?? null,
            categoriaId,
            costoEstimado: input.book.costoEstimado ?? null,
            extraidoDeApi: input.book.extraidoDeApi ?? false,
            registradoPorId,
          })
          .returning();

        targetBook = createdBook;

        const authorNames = input.book.autor
          .split(',')
          .map((name) => name.trim())
          .filter((name) => name.length > 0);

        for (let idx = 0; idx < authorNames.length; idx += 1) {
          const authorName = authorNames[idx].slice(0, 150);
          let [existingAuthor] = await tx
            .select()
            .from(autores)
            .where(sql`LOWER(${autores.nombreCompleto}) = LOWER(${authorName})`)
            .limit(1);

          if (!existingAuthor) {
            const [createdAuthor] = await tx
              .insert(autores)
              .values({ nombreCompleto: authorName })
              .returning();
            existingAuthor = createdAuthor;
          }

          await tx
            .insert(librosAutores)
            .values({
              libroId: targetBook.id,
              autorId: existingAuthor.id,
              esAutorPrincipal: idx === 0,
            })
            .onConflictDoNothing();
        }
      }

      const resolvedCostoEstimado =
        input.book.costoEstimado ??
        targetBook.costoEstimado ??
        input.copiesBatch.costoEstimado ??
        null;

      const copiesPayload: NuevoEjemplarRecord[] =
        input.copiesBatch.codigosInventario.map((codigoInventario, idx) => {
          const ubicacion = input.copiesBatch.ubicaciones?.[idx];
          return {
            libroId: targetBook.id,
            codigoInventario,
            signaturaTopografica:
              ubicacion?.signaturaTopografica ??
              input.copiesBatch.signaturaTopografica,
            pasillo: ubicacion?.pasillo ?? input.copiesBatch.pasillo,
            estante: ubicacion?.estante ?? input.copiesBatch.estante,
            nivelRepisa:
              ubicacion !== undefined
                ? ubicacion.nivelRepisa
                : (input.copiesBatch.nivelRepisa ?? null),
            adquisicion: input.copiesBatch.adquisicion,
            costoEstimado: resolvedCostoEstimado,
            donadorOProveedor: input.copiesBatch.donadorOProveedor ?? null,
            estado: 'DISPONIBLE',
            observacionesCondicion: input.copiesBatch.observacionesCondicion,
            registradoPorId,
          };
        });

      const insertedCopies = await tx
        .insert(ejemplares)
        .values(copiesPayload)
        .returning();

      await tx.insert(logsSistema).values({
        usuarioId: registradoPorId,
        rolEnMomento: input.auditoria?.rolEnMomento ?? null,
        nivel: 'INFO',
        modulo: 'INVENTARIO',
        accion: reusedExistingBook
          ? 'AGREGAR_EJEMPLARES_LIBRO'
          : 'ALTA_LIBRO_INVENTARIO',
        entidadAfectada: 'libros',
        entidadId: targetBook.id,
        datosAnteriores: null,
        datosNuevos: {
          libroId: targetBook.id,
          isbn: targetBook.isbn,
          titulo: targetBook.titulo,
          reusedExistingBook,
          registradoPorId,
          cantidadEjemplares: insertedCopies.length,
          codigosInventario: insertedCopies.map((c) => c.codigoInventario),
        },
        detallesAdicionales: reusedExistingBook
          ? `Registro de ${insertedCopies.length} ejemplar(es) adicional(es) para "${targetBook.titulo}".`
          : `Alta de ficha bibliográfica "${targetBook.titulo}" con ${insertedCopies.length} ejemplar(es) en inventario.`,
        direccionIp: input.auditoria?.direccionIp ?? null,
        userAgent: input.auditoria?.userAgent ?? null,
      });

      return {
        book: {
          id: targetBook.id,
          isbn: targetBook.isbn,
          titulo: targetBook.titulo,
          subtitulo: targetBook.subtitulo,
          autor: input.book.autor,
          editorial: targetBook.editorial,
          anioPublicacion: targetBook.anioPublicacion,
          edicion: targetBook.edicion,
          idioma: targetBook.idioma,
          numeroPaginas: targetBook.numeroPaginas,
          descripcion: targetBook.descripcion,
          portadaUrl: targetBook.portadaUrl ?? DEFAULT_BOOK_COVER_PLACEHOLDER,
          formato: targetBook.formato,
          urlRecursoDigital: targetBook.urlRecursoDigital,
          categoriaId: targetBook.categoriaId,
          categoria: resolvedCategoria,
          costoEstimado: targetBook.costoEstimado,
          extraidoDeApi: targetBook.extraidoDeApi,
          registradoPorId: targetBook.registradoPorId,
          createdAt: targetBook.createdAt,
          updatedAt: targetBook.updatedAt,
        },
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
      const searchCondition = construirCondicionBusquedaInventario(
        query.search,
      );
      if (searchCondition) {
        conditions.push(searchCondition);
      }
    }

    if (query.categoria && query.categoria.trim().length > 0) {
      conditions.push(
        exists(
          this.db
            .select({ id: categorias.id })
            .from(categorias)
            .where(
              and(
                eq(categorias.id, libros.categoriaId),
                ilike(categorias.nombre, `%${query.categoria.trim()}%`),
              ),
            ),
        ),
      );
    }

    if (query.formato) {
      conditions.push(eq(libros.formato, query.formato));
    }

    if (query.adquisicion) {
      conditions.push(
        exists(
          this.db
            .select({ id: ejemplares.id })
            .from(ejemplares)
            .where(
              and(
                eq(ejemplares.libroId, libros.id),
                eq(ejemplares.adquisicion, query.adquisicion),
              ),
            ),
        ),
      );
    }

    if (query.estado) {
      conditions.push(
        exists(
          this.db
            .select({ id: ejemplares.id })
            .from(ejemplares)
            .where(
              and(
                eq(ejemplares.libroId, libros.id),
                eq(ejemplares.estado, query.estado),
              ),
            ),
        ),
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [countRow] = await this.db
      .select({
        count: sql<number>`CAST(COUNT(DISTINCT ${libros.id}) AS INTEGER)`,
      })
      .from(libros)
      .where(whereClause);

    const totalItems = Number(countRow?.count ?? 0);

    const rows = await this.db
      .select({
        id: libros.id,
        isbn: libros.isbn,
        titulo: libros.titulo,
        subtitulo: libros.subtitulo,
        autor: sql<string>`COALESCE((SELECT STRING_AGG(a.nombre_completo, ', ') FROM libros_autores la JOIN autores a ON a.id = la.autor_id WHERE la.libro_id = ${libros.id}), 'Autor Desconocido')`,
        editorial: libros.editorial,
        anioPublicacion: libros.anioPublicacion,
        edicion: libros.edicion,
        idioma: libros.idioma,
        numeroPaginas: libros.numeroPaginas,
        descripcion: libros.descripcion,
        portadaUrl: sql<string>`COALESCE(${libros.portadaUrl}, ${DEFAULT_BOOK_COVER_PLACEHOLDER})`,
        formato: libros.formato,
        urlRecursoDigital: libros.urlRecursoDigital,
        categoriaId: libros.categoriaId,
        categoria: categorias.nombre,
        costoEstimado: libros.costoEstimado,
        extraidoDeApi: libros.extraidoDeApi,
        registradoPorId: libros.registradoPorId,
        createdAt: libros.createdAt,
        updatedAt: libros.updatedAt,
        totalCopies: sql<number>`CAST(COUNT(${ejemplares.id}) AS INTEGER)`,
        availableCopies: sql<number>`CAST(COUNT(CASE WHEN ${ejemplares.estado} = 'DISPONIBLE' THEN 1 END) AS INTEGER)`,
        loanedCopies: sql<number>`CAST(COUNT(CASE WHEN ${ejemplares.estado} = 'PRESTADO' THEN 1 END) AS INTEGER)`,
        unavailableCopies: sql<number>`CAST(COUNT(CASE WHEN ${ejemplares.estado} IN ('SOLO_SALA', 'EN_REPARACION', 'EXTRAVIADO', 'BAJA') THEN 1 END) AS INTEGER)`,
      })
      .from(libros)
      .leftJoin(categorias, eq(libros.categoriaId, categorias.id))
      .leftJoin(ejemplares, eq(ejemplares.libroId, libros.id))
      .where(whereClause)
      .groupBy(libros.id, categorias.nombre)
      .orderBy(desc(libros.createdAt))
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
    auditoria?: ContextoAuditoriaRequest,
  ): Promise<EjemplarRecord | undefined> {
    return this.db.transaction(async (tx) => {
      const [ejemplarAnterior] = await tx
        .select()
        .from(ejemplares)
        .where(eq(ejemplares.id, copyId))
        .limit(1);

      if (!ejemplarAnterior) {
        return undefined;
      }

      const updatePayload: Partial<NuevoEjemplarRecord> = {
        updatedAt: new Date(),
      };

      if (changes.estado !== undefined) {
        updatePayload.estado = changes.estado;
      }
      if (changes.signaturaTopografica !== undefined) {
        updatePayload.signaturaTopografica = changes.signaturaTopografica;
      }
      if (changes.pasillo !== undefined) {
        updatePayload.pasillo = changes.pasillo;
      }
      if (changes.estante !== undefined) {
        updatePayload.estante = changes.estante;
      }
      if (changes.nivelRepisa !== undefined) {
        updatePayload.nivelRepisa = changes.nivelRepisa;
      }
      if (changes.observacionesCondicion !== undefined) {
        updatePayload.observacionesCondicion = changes.observacionesCondicion;
      }

      const [updatedCopy] = await tx
        .update(ejemplares)
        .set(updatePayload)
        .where(eq(ejemplares.id, copyId))
        .returning();

      if (!updatedCopy) {
        return undefined;
      }

      const esIncidenciaCritica =
        updatedCopy.estado === 'BAJA' || updatedCopy.estado === 'EXTRAVIADO';
      const accion =
        updatedCopy.estado === 'BAJA'
          ? 'BAJA_EJEMPLAR'
          : updatedCopy.estado === 'EXTRAVIADO'
            ? 'EXTRAVIO_EJEMPLAR'
            : 'ACTUALIZAR_EJEMPLAR';

      await tx.insert(logsSistema).values({
        usuarioId: auditoria?.usuarioId ?? null,
        rolEnMomento: auditoria?.rolEnMomento ?? null,
        nivel: esIncidenciaCritica ? 'WARNING' : 'INFO',
        modulo: 'INVENTARIO',
        accion,
        entidadAfectada: 'ejemplares',
        entidadId: updatedCopy.id,
        datosAnteriores: {
          codigoInventario: ejemplarAnterior.codigoInventario,
          estado: ejemplarAnterior.estado,
          signaturaTopografica: ejemplarAnterior.signaturaTopografica,
          pasillo: ejemplarAnterior.pasillo,
          estante: ejemplarAnterior.estante,
          nivelRepisa: ejemplarAnterior.nivelRepisa,
          observacionesCondicion: ejemplarAnterior.observacionesCondicion,
        },
        datosNuevos: {
          codigoInventario: updatedCopy.codigoInventario,
          estado: updatedCopy.estado,
          signaturaTopografica: updatedCopy.signaturaTopografica,
          pasillo: updatedCopy.pasillo,
          estante: updatedCopy.estante,
          nivelRepisa: updatedCopy.nivelRepisa,
          observacionesCondicion: updatedCopy.observacionesCondicion,
        },
        detallesAdicionales: `Ejemplar ${updatedCopy.codigoInventario} actualizado (${ejemplarAnterior.estado} -> ${updatedCopy.estado}).`,
        direccionIp: auditoria?.direccionIp ?? null,
        userAgent: auditoria?.userAgent ?? null,
      });

      return updatedCopy;
    });
  }

  async updateBookMetadataTransaction(
    bookId: string,
    changes: UpdateBookMetadataChanges,
    auditoria?: ContextoAuditoriaRequest,
  ): Promise<BookSummaryRecord | undefined> {
    return this.db.transaction(async (tx) => {
      const [bookBefore] = await tx
        .select({
          id: libros.id,
          isbn: libros.isbn,
          titulo: libros.titulo,
          subtitulo: libros.subtitulo,
          autor: sql<string>`COALESCE(STRING_AGG(DISTINCT ${autores.nombreCompleto}, ', '), 'Autor Desconocido')`,
          editorial: libros.editorial,
          anioPublicacion: libros.anioPublicacion,
          edicion: libros.edicion,
          idioma: libros.idioma,
          numeroPaginas: libros.numeroPaginas,
          descripcion: libros.descripcion,
          portadaUrl: sql<string>`COALESCE(${libros.portadaUrl}, ${DEFAULT_BOOK_COVER_PLACEHOLDER})`,
          formato: libros.formato,
          urlRecursoDigital: libros.urlRecursoDigital,
          categoriaId: libros.categoriaId,
          categoria: categorias.nombre,
          costoEstimado: libros.costoEstimado,
          extraidoDeApi: libros.extraidoDeApi,
          registradoPorId: libros.registradoPorId,
          createdAt: libros.createdAt,
          updatedAt: libros.updatedAt,
        })
        .from(libros)
        .leftJoin(categorias, eq(libros.categoriaId, categorias.id))
        .leftJoin(librosAutores, eq(librosAutores.libroId, libros.id))
        .leftJoin(autores, eq(librosAutores.autorId, autores.id))
        .where(eq(libros.id, bookId))
        .groupBy(libros.id, categorias.nombre)
        .limit(1);

      if (!bookBefore) {
        return undefined;
      }

      let resolvedCategoriaId: number | null | undefined;
      let resolvedCategoriaNombre = bookBefore.categoria;

      if (changes.categoria !== undefined) {
        if (
          changes.categoria === null ||
          changes.categoria.trim().length === 0
        ) {
          resolvedCategoriaId = null;
          resolvedCategoriaNombre = null;
        } else {
          const cleanCategory = changes.categoria.trim().slice(0, 80);
          const [existingCat] = await tx
            .select()
            .from(categorias)
            .where(sql`LOWER(${categorias.nombre}) = LOWER(${cleanCategory})`)
            .limit(1);

          if (existingCat) {
            resolvedCategoriaId = existingCat.id;
            resolvedCategoriaNombre = existingCat.nombre;
          } else {
            const [createdCat] = await tx
              .insert(categorias)
              .values({ nombre: cleanCategory })
              .returning();
            resolvedCategoriaId = createdCat.id;
            resolvedCategoriaNombre = createdCat.nombre;
          }
        }
      }

      const updatePayload: Partial<typeof libros.$inferInsert> = {
        updatedAt: new Date(),
      };

      if (changes.isbn !== undefined) {
        updatePayload.isbn = changes.isbn;
      }
      if (changes.titulo !== undefined) {
        updatePayload.titulo = changes.titulo;
      }
      if (changes.subtitulo !== undefined) {
        updatePayload.subtitulo = changes.subtitulo;
      }
      if (changes.editorial !== undefined) {
        updatePayload.editorial = changes.editorial;
      }
      if (changes.anioPublicacion !== undefined) {
        updatePayload.anioPublicacion = changes.anioPublicacion;
      }
      if (changes.edicion !== undefined) {
        updatePayload.edicion = changes.edicion;
      }
      if (changes.idioma !== undefined) {
        updatePayload.idioma = changes.idioma;
      }
      if (changes.numeroPaginas !== undefined) {
        updatePayload.numeroPaginas = changes.numeroPaginas;
      }
      if (changes.descripcion !== undefined) {
        updatePayload.descripcion = changes.descripcion;
      }
      if (changes.portadaUrl !== undefined) {
        updatePayload.portadaUrl =
          changes.portadaUrl && changes.portadaUrl.trim().length > 0
            ? changes.portadaUrl.trim()
            : DEFAULT_BOOK_COVER_PLACEHOLDER;
      }
      if (changes.formato !== undefined) {
        updatePayload.formato = changes.formato;
      }
      if (changes.urlRecursoDigital !== undefined) {
        updatePayload.urlRecursoDigital = changes.urlRecursoDigital;
      }
      if (resolvedCategoriaId !== undefined) {
        updatePayload.categoriaId = resolvedCategoriaId;
      }
      if (changes.costoEstimado !== undefined) {
        updatePayload.costoEstimado = changes.costoEstimado;
      }

      const [updatedBook] = await tx
        .update(libros)
        .set(updatePayload)
        .where(eq(libros.id, bookId))
        .returning();

      let resolvedAutor = bookBefore.autor;

      if (changes.autor !== undefined) {
        const authorNames = changes.autor
          .split(',')
          .map((name) => name.trim())
          .filter((name) => name.length > 0);

        await tx.delete(librosAutores).where(eq(librosAutores.libroId, bookId));

        const linkedAuthors: string[] = [];
        for (let idx = 0; idx < authorNames.length; idx += 1) {
          const authorName = authorNames[idx].slice(0, 150);
          let [existingAuthor] = await tx
            .select()
            .from(autores)
            .where(sql`LOWER(${autores.nombreCompleto}) = LOWER(${authorName})`)
            .limit(1);

          if (!existingAuthor) {
            const [createdAuthor] = await tx
              .insert(autores)
              .values({ nombreCompleto: authorName })
              .returning();
            existingAuthor = createdAuthor;
          }

          await tx
            .insert(librosAutores)
            .values({
              libroId: bookId,
              autorId: existingAuthor.id,
              esAutorPrincipal: idx === 0,
            })
            .onConflictDoNothing();

          linkedAuthors.push(existingAuthor.nombreCompleto);
        }

        resolvedAutor =
          linkedAuthors.length > 0
            ? linkedAuthors.join(', ')
            : 'Autor Desconocido';
      }

      const summaryAfter: BookSummaryRecord = {
        ...updatedBook,
        autor: resolvedAutor,
        categoria: resolvedCategoriaNombre,
        portadaUrl: updatedBook.portadaUrl ?? DEFAULT_BOOK_COVER_PLACEHOLDER,
      };

      await tx.insert(logsSistema).values({
        usuarioId: auditoria?.usuarioId ?? null,
        rolEnMomento: auditoria?.rolEnMomento ?? null,
        nivel: 'INFO',
        modulo: 'INVENTARIO',
        accion: 'ACTUALIZAR_LIBRO',
        entidadAfectada: 'libros',
        entidadId: bookId,
        datosAnteriores: {
          isbn: bookBefore.isbn,
          titulo: bookBefore.titulo,
          subtitulo: bookBefore.subtitulo,
          autor: bookBefore.autor,
          editorial: bookBefore.editorial,
          anioPublicacion: bookBefore.anioPublicacion,
          edicion: bookBefore.edicion,
          idioma: bookBefore.idioma,
          numeroPaginas: bookBefore.numeroPaginas,
          descripcion: bookBefore.descripcion,
          portadaUrl: bookBefore.portadaUrl,
          formato: bookBefore.formato,
          urlRecursoDigital: bookBefore.urlRecursoDigital,
          categoria: bookBefore.categoria,
          costoEstimado: bookBefore.costoEstimado,
        },
        datosNuevos: {
          isbn: summaryAfter.isbn,
          titulo: summaryAfter.titulo,
          subtitulo: summaryAfter.subtitulo,
          autor: summaryAfter.autor,
          editorial: summaryAfter.editorial,
          anioPublicacion: summaryAfter.anioPublicacion,
          edicion: summaryAfter.edicion,
          idioma: summaryAfter.idioma,
          numeroPaginas: summaryAfter.numeroPaginas,
          descripcion: summaryAfter.descripcion,
          portadaUrl: summaryAfter.portadaUrl,
          formato: summaryAfter.formato,
          urlRecursoDigital: summaryAfter.urlRecursoDigital,
          categoria: summaryAfter.categoria,
          costoEstimado: summaryAfter.costoEstimado,
        },
        detallesAdicionales: `Ficha bibliográfica "${summaryAfter.titulo}" actualizada.`,
        direccionIp: auditoria?.direccionIp ?? null,
        userAgent: auditoria?.userAgent ?? null,
      });

      return summaryAfter;
    });
  }

  async retireBookCopiesTransaction(
    bookId: string,
    auditoria?: ContextoAuditoriaRequest,
  ): Promise<
    | { status: 'NOT_FOUND' }
    | { status: 'HAS_LOANED_COPIES'; loanedCount: number }
    | { status: 'OK'; result: RetireBookResult }
  > {
    return this.db.transaction(async (tx) => {
      const [bookSummary] = await tx
        .select({
          id: libros.id,
          isbn: libros.isbn,
          titulo: libros.titulo,
          subtitulo: libros.subtitulo,
          autor: sql<string>`COALESCE(STRING_AGG(DISTINCT ${autores.nombreCompleto}, ', '), 'Autor Desconocido')`,
          editorial: libros.editorial,
          anioPublicacion: libros.anioPublicacion,
          edicion: libros.edicion,
          idioma: libros.idioma,
          numeroPaginas: libros.numeroPaginas,
          descripcion: libros.descripcion,
          portadaUrl: sql<string>`COALESCE(${libros.portadaUrl}, ${DEFAULT_BOOK_COVER_PLACEHOLDER})`,
          formato: libros.formato,
          urlRecursoDigital: libros.urlRecursoDigital,
          categoriaId: libros.categoriaId,
          categoria: categorias.nombre,
          costoEstimado: libros.costoEstimado,
          extraidoDeApi: libros.extraidoDeApi,
          registradoPorId: libros.registradoPorId,
          createdAt: libros.createdAt,
          updatedAt: libros.updatedAt,
        })
        .from(libros)
        .leftJoin(categorias, eq(libros.categoriaId, categorias.id))
        .leftJoin(librosAutores, eq(librosAutores.libroId, libros.id))
        .leftJoin(autores, eq(librosAutores.autorId, autores.id))
        .where(eq(libros.id, bookId))
        .groupBy(libros.id, categorias.nombre)
        .limit(1);

      if (!bookSummary) {
        return { status: 'NOT_FOUND' as const };
      }

      const [loanedRow] = await tx
        .select({
          count: sql<number>`CAST(COUNT(${ejemplares.id}) AS INTEGER)`,
        })
        .from(ejemplares)
        .where(
          and(
            eq(ejemplares.libroId, bookId),
            eq(ejemplares.estado, 'PRESTADO'),
          ),
        );

      const loanedCount = Number(loanedRow?.count ?? 0);
      if (loanedCount > 0) {
        return { status: 'HAS_LOANED_COPIES' as const, loanedCount };
      }

      const retiredCopies = await tx
        .update(ejemplares)
        .set({
          estado: 'BAJA',
          updatedAt: new Date(),
        })
        .where(
          and(eq(ejemplares.libroId, bookId), ne(ejemplares.estado, 'BAJA')),
        )
        .returning({
          id: ejemplares.id,
          codigoInventario: ejemplares.codigoInventario,
        });

      await tx.insert(logsSistema).values({
        usuarioId: auditoria?.usuarioId ?? null,
        rolEnMomento: auditoria?.rolEnMomento ?? null,
        nivel: 'WARNING',
        modulo: 'INVENTARIO',
        accion: 'BAJA_LIBRO',
        entidadAfectada: 'libros',
        entidadId: bookId,
        datosAnteriores: {
          libroId: bookId,
          titulo: bookSummary.titulo,
          isbn: bookSummary.isbn,
        },
        datosNuevos: {
          libroId: bookId,
          ejemplaresDadosDeBaja: retiredCopies.length,
          codigosInventario: retiredCopies.map((c) => c.codigoInventario),
        },
        detallesAdicionales: `Baja lógica del título "${bookSummary.titulo}": ${retiredCopies.length} ejemplar(es) pasado(s) a estado BAJA.`,
        direccionIp: auditoria?.direccionIp ?? null,
        userAgent: auditoria?.userAgent ?? null,
      });

      return {
        status: 'OK' as const,
        result: {
          book: bookSummary,
          ejemplaresDadosDeBaja: retiredCopies.length,
        },
      };
    });
  }

  /**
   * Obtiene todas las ubicaciones físicas distintas (pasillo, estante, nivelRepisa)
   * y sus agrupaciones en una sola consulta SQL.
   */
  async findDistinctLocations(): Promise<BookLocationsResult> {
    const pasilloExpr = sql<string>`TRIM(${ejemplares.pasillo})`;
    const estanteExpr = sql<string>`TRIM(${ejemplares.estante})`;
    const nivelExpr = sql<
      string | null
    >`NULLIF(TRIM(COALESCE(${ejemplares.nivelRepisa}, '')), '')`;

    const rows = await this.db
      .select({
        pasillo: pasilloExpr,
        estante: estanteExpr,
        nivelRepisa: nivelExpr,
        totalEjemplares: sql<number>`CAST(COUNT(*) AS INTEGER)`,
      })
      .from(ejemplares)
      .where(and(sql`${pasilloExpr} <> ''`, sql`${estanteExpr} <> ''`))
      .groupBy(pasilloExpr, estanteExpr, nivelExpr)
      .orderBy(
        asc(pasilloExpr),
        asc(estanteExpr),
        sql`${nivelExpr} ASC NULLS LAST`,
      );

    const pasillosSet = new Set<string>();
    const estantesSet = new Set<string>();
    const nivelesSet = new Set<string>();
    const estantesPorPasilloMap = new Map<string, Set<string>>();

    const ubicaciones: PhysicalLocationItem[] = rows.map((row) => {
      pasillosSet.add(row.pasillo);
      estantesSet.add(row.estante);
      if (row.nivelRepisa) {
        nivelesSet.add(row.nivelRepisa);
      }

      let estantesDelPasillo = estantesPorPasilloMap.get(row.pasillo);
      if (!estantesDelPasillo) {
        estantesDelPasillo = new Set<string>();
        estantesPorPasilloMap.set(row.pasillo, estantesDelPasillo);
      }
      estantesDelPasillo.add(row.estante);

      return {
        pasillo: row.pasillo,
        estante: row.estante,
        nivelRepisa: row.nivelRepisa ?? null,
        totalEjemplares: Number(row.totalEjemplares ?? 0),
      };
    });

    const estantesPorPasillo: Record<string, string[]> = {};
    for (const [pasillo, estantes] of estantesPorPasilloMap.entries()) {
      estantesPorPasillo[pasillo] = Array.from(estantes).sort((a, b) =>
        a.localeCompare(b, 'es'),
      );
    }

    return {
      pasillos: Array.from(pasillosSet).sort((a, b) =>
        a.localeCompare(b, 'es'),
      ),
      estantes: Array.from(estantesSet).sort((a, b) =>
        a.localeCompare(b, 'es'),
      ),
      estantesPorPasillo,
      niveles: Array.from(nivelesSet).sort((a, b) => a.localeCompare(b, 'es')),
      ubicaciones,
    };
  }
}
