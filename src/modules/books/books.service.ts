import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import {
  DEFAULT_BOOK_COVER_PLACEHOLDER,
  type EjemplarRecord,
} from '../../database/schema/books.schema';
import type { ContextoAuditoriaRequest } from '../auditoria/interfaces/auditoria.interface';
import type { CreateBookInventoryDto } from './dto/create-book-inventory.dto';
import type { InventoryQueryDto } from './dto/inventory-query.dto';
import type { UpdateBookDto } from './dto/update-book.dto';
import type { UpdateCopyStatusDto } from './dto/update-copy-status.dto';
import type { IsbnLookupResult } from './interfaces/external-isbn.interface';
import { IsbnMetadataProvider } from './providers/isbn-metadata.provider';
import {
  BooksRepository,
  type BookLocationsResult,
  type BookSummaryRecord,
  type CopyLocationInput,
  type CreatedBookBatchResult,
  type InventoryBookItem,
  type RetireBookResult,
  type UpdateBookMetadataChanges,
  type UpdateCopyStatusChanges,
} from './repositories/books.repository';
import { getIsbnLookupCandidates, normalizeIsbn } from './utils/isbn.util';

export interface PaginationMetadata {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
}

export interface PaginatedInventoryResponse {
  data: InventoryBookItem[];
  meta: PaginationMetadata;
}

const INTERNAL_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const INTERNAL_CODE_SUFFIX_LENGTH = 6;

@Injectable()
export class BooksService {
  constructor(
    private readonly booksRepository: BooksRepository,
    private readonly isbnMetadataProvider: IsbnMetadataProvider,
  ) {}

  async lookupByIsbn(rawIsbn: string): Promise<IsbnLookupResult> {
    const isbn = this.normalizeIsbn(rawIsbn);
    const isbnCandidates = getIsbnLookupCandidates(isbn);

    for (const candidate of isbnCandidates) {
      const localBook = await this.booksRepository.findByIsbn(candidate);
      if (localBook) {
        return {
          found: true,
          source: 'LOCAL_DB',
          isbn,
          existingBookId: localBook.id,
          metadata: {
            isbn: localBook.isbn ?? isbn,
            titulo: localBook.titulo,
            subtitulo: localBook.subtitulo,
            autor: localBook.autor,
            editorial: localBook.editorial,
            categoria: localBook.categoria,
            anioPublicacion: localBook.anioPublicacion,
            idioma: localBook.idioma,
            numeroPaginas: localBook.numeroPaginas,
            descripcion: localBook.descripcion,
            portadaUrl: localBook.portadaUrl,
            costoEstimado: localBook.costoEstimado,
          },
        };
      }
    }

    const externalResult = await this.isbnMetadataProvider.fetchByIsbn(isbn);
    if (externalResult) {
      return {
        found: true,
        source: externalResult.source,
        isbn,
        existingBookId: null,
        metadata: externalResult.metadata,
      };
    }

    return {
      found: false,
      source: 'NONE',
      isbn,
      existingBookId: null,
      metadata: null,
    };
  }

  async createInventoryBatch(
    dto: CreateBookInventoryDto,
    auditoria?: ContextoAuditoriaRequest,
  ): Promise<CreatedBookBatchResult> {
    const normalizedIsbn = dto.isbn ? this.normalizeIsbn(dto.isbn) : null;
    const resolvedPortadaUrl =
      dto.portadaUrl && dto.portadaUrl.trim().length > 0
        ? dto.portadaUrl.trim()
        : DEFAULT_BOOK_COVER_PLACEHOLDER;

    const codigosInventario = this.generateUniqueInternalCodes(
      dto.cantidadCopias,
    );

    const signaturaBase = dto.signaturaTopografica?.trim() ?? '';
    const pasilloBase = dto.pasillo?.trim() ?? '';
    const estanteBase = dto.estante?.trim() ?? '';
    const nivelBase = dto.nivelRepisa?.trim() ?? null;

    let ubicacionesResueltas: CopyLocationInput[] | undefined;

    if (dto.ubicacionesEjemplares && dto.ubicacionesEjemplares.length > 0) {
      if (dto.ubicacionesEjemplares.length !== dto.cantidadCopias) {
        throw new BadRequestException(
          'La cantidad de elementos en ubicacionesEjemplares debe coincidir exactamente con cantidadCopias.',
        );
      }

      ubicacionesResueltas = dto.ubicacionesEjemplares.map((item, idx) => {
        const signatura = item.signaturaTopografica?.trim() || signaturaBase;
        const pasillo = item.pasillo?.trim();
        const estante = item.estante?.trim();

        if (!pasillo || !estante || !signatura) {
          throw new BadRequestException(
            `La ubicación del ejemplar #${idx + 1} requiere pasillo, estante y signatura topográfica válidos.`,
          );
        }

        return {
          pasillo,
          estante,
          nivelRepisa: item.nivelRepisa?.trim() || nivelBase || null,
          signaturaTopografica: signatura,
        };
      });
    } else if (!pasilloBase || !estanteBase || !signaturaBase) {
      throw new BadRequestException(
        'Debe proporcionar pasillo, estante y signatura topográfica válidos.',
      );
    }

    const primeraUbicacion = ubicacionesResueltas?.[0];

    try {
      return await this.booksRepository.createBookAndCopiesTransaction({
        book: {
          isbn: normalizedIsbn,
          titulo: dto.titulo.trim(),
          subtitulo: dto.subtitulo?.trim() ?? null,
          autor: dto.autor.trim(),
          editorial: dto.editorial?.trim() ?? null,
          categoria: dto.categoria?.trim() ?? null,
          anioPublicacion: dto.anioPublicacion ?? null,
          edicion: dto.edicion?.trim() ?? null,
          idioma: dto.idioma?.trim() ?? 'Español',
          numeroPaginas: dto.numeroPaginas ?? null,
          descripcion: dto.descripcion?.trim() ?? null,
          portadaUrl: resolvedPortadaUrl,
          formato: dto.formato ?? 'FISICO',
          urlRecursoDigital: dto.urlRecursoDigital?.trim() ?? null,
          costoEstimado: dto.costoEstimado ?? null,
          extraidoDeApi: dto.extraidoDeApi ?? false,
        },
        copiesBatch: {
          codigosInventario,
          signaturaTopografica:
            primeraUbicacion?.signaturaTopografica ?? signaturaBase,
          pasillo: primeraUbicacion?.pasillo ?? pasilloBase,
          estante: primeraUbicacion?.estante ?? estanteBase,
          nivelRepisa: primeraUbicacion
            ? primeraUbicacion.nivelRepisa
            : nivelBase,
          ubicaciones: ubicacionesResueltas,
          adquisicion: dto.adquisicion,
          costoEstimado: dto.costoEstimado ?? null,
          donadorOProveedor: dto.donadorOProveedor?.trim() ?? null,
          observacionesCondicion: dto.observacionesCondicion?.trim() ?? null,
        },
        auditoria,
      });
    } catch (error: unknown) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException(
          'Conflicto de unicidad al registrar el libro o sus códigos internos de ejemplar.',
        );
      }

      throw new InternalServerErrorException(
        'No fue posible completar la transacción de alta en el inventario.',
      );
    }
  }

  async getInventory(
    query: InventoryQueryDto,
  ): Promise<PaginatedInventoryResponse> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;

    const { items, totalItems } =
      await this.booksRepository.findPaginatedInventory({
        ...query,
        page,
        limit,
      });

    const totalPages = totalItems > 0 ? Math.ceil(totalItems / limit) : 0;

    return {
      data: items,
      meta: {
        page,
        limit,
        totalItems,
        totalPages,
      },
    };
  }

  /**
   * Consulta en una sola operación las ubicaciones físicas registradas en el inventario.
   */
  async getLocations(): Promise<BookLocationsResult> {
    return this.booksRepository.findDistinctLocations();
  }

  async updateCopyStatus(
    copyId: string,
    dto: UpdateCopyStatusDto,
    auditoria?: ContextoAuditoriaRequest,
  ): Promise<EjemplarRecord> {
    const changes: UpdateCopyStatusChanges = {};

    if (dto.estado !== undefined) {
      changes.estado = dto.estado;
    }
    if (dto.signaturaTopografica !== undefined) {
      changes.signaturaTopografica = dto.signaturaTopografica;
    }
    if (dto.pasillo !== undefined) {
      changes.pasillo = dto.pasillo;
    }
    if (dto.estante !== undefined) {
      changes.estante = dto.estante;
    }
    if (dto.nivelRepisa !== undefined) {
      changes.nivelRepisa = dto.nivelRepisa;
    }
    if (dto.observacionesCondicion !== undefined) {
      changes.observacionesCondicion = dto.observacionesCondicion;
    }

    if (Object.keys(changes).length === 0) {
      throw new BadRequestException(
        'Debe proporcionar al menos un campo para actualizar el ejemplar físico.',
      );
    }

    const updatedCopy = await this.booksRepository.updateCopyStatus(
      copyId,
      changes,
      auditoria,
    );

    if (!updatedCopy) {
      throw new NotFoundException(
        `No se encontró el ejemplar físico con identificador ${copyId}.`,
      );
    }

    return updatedCopy;
  }

  async getBookCopies(
    bookId: string,
  ): Promise<{ book: BookSummaryRecord; copies: EjemplarRecord[] }> {
    const book = await this.booksRepository.findSummaryById(bookId);

    if (!book) {
      throw new NotFoundException(
        `No se encontró el libro con identificador ${bookId}.`,
      );
    }

    const copies = await this.booksRepository.findCopiesByBookId(bookId);
    return { book, copies };
  }

  async updateBook(
    bookId: string,
    dto: UpdateBookDto,
    auditoria?: ContextoAuditoriaRequest,
  ): Promise<BookSummaryRecord> {
    const changes: UpdateBookMetadataChanges = {};

    if (dto.isbn !== undefined) {
      changes.isbn = dto.isbn ? this.normalizeIsbn(dto.isbn) : null;
    }
    if (dto.titulo !== undefined) {
      changes.titulo = dto.titulo.trim();
    }
    if (dto.subtitulo !== undefined) {
      changes.subtitulo = dto.subtitulo?.trim() ?? null;
    }
    if (dto.autor !== undefined) {
      changes.autor = dto.autor.trim();
    }
    if (dto.editorial !== undefined) {
      changes.editorial = dto.editorial?.trim() ?? null;
    }
    if (dto.anioPublicacion !== undefined) {
      changes.anioPublicacion = dto.anioPublicacion;
    }
    if (dto.edicion !== undefined) {
      changes.edicion = dto.edicion?.trim() ?? null;
    }
    if (dto.idioma !== undefined) {
      changes.idioma = dto.idioma?.trim() ?? null;
    }
    if (dto.numeroPaginas !== undefined) {
      changes.numeroPaginas = dto.numeroPaginas;
    }
    if (dto.descripcion !== undefined) {
      changes.descripcion = dto.descripcion?.trim() ?? null;
    }
    if (dto.portadaUrl !== undefined) {
      changes.portadaUrl = dto.portadaUrl?.trim() ?? null;
    }
    if (dto.formato !== undefined) {
      changes.formato = dto.formato;
    }
    if (dto.urlRecursoDigital !== undefined) {
      changes.urlRecursoDigital = dto.urlRecursoDigital?.trim() ?? null;
    }
    if (dto.categoria !== undefined) {
      changes.categoria = dto.categoria?.trim() ?? null;
    }
    if (dto.costoEstimado !== undefined) {
      changes.costoEstimado = dto.costoEstimado;
    }

    if (Object.keys(changes).length === 0) {
      throw new BadRequestException(
        'Debe proporcionar al menos un campo para actualizar la ficha bibliográfica.',
      );
    }

    try {
      const updated = await this.booksRepository.updateBookMetadataTransaction(
        bookId,
        changes,
        auditoria,
      );

      if (!updated) {
        throw new NotFoundException(
          `No se encontró el libro con identificador ${bookId}.`,
        );
      }

      return updated;
    } catch (error: unknown) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }

      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException(
          'El código ISBN proporcionado ya se encuentra asignado a otro libro.',
        );
      }

      throw new InternalServerErrorException(
        'No fue posible actualizar la ficha bibliográfica.',
      );
    }
  }

  async retireBook(
    bookId: string,
    auditoria?: ContextoAuditoriaRequest,
  ): Promise<RetireBookResult> {
    const outcome = await this.booksRepository.retireBookCopiesTransaction(
      bookId,
      auditoria,
    );

    if (outcome.status === 'NOT_FOUND') {
      throw new NotFoundException(
        `No se encontró el libro con identificador ${bookId}.`,
      );
    }

    if (outcome.status === 'HAS_LOANED_COPIES') {
      throw new ConflictException(
        `No es posible dar de baja el libro porque tiene ${outcome.loanedCount} ejemplar(es) actualmente en préstamo.`,
      );
    }

    return outcome.result;
  }

  private normalizeIsbn(rawIsbn: string): string {
    return normalizeIsbn(rawIsbn);
  }

  private generateUniqueInternalCodes(quantity: number): string[] {
    const codes = new Set<string>();

    while (codes.size < quantity) {
      codes.add(this.generateSingleInternalCode());
    }

    return Array.from(codes);
  }

  private generateSingleInternalCode(): string {
    const bytes = randomBytes(INTERNAL_CODE_SUFFIX_LENGTH);
    let suffix = '';

    for (let index = 0; index < INTERNAL_CODE_SUFFIX_LENGTH; index += 1) {
      const charIndex = bytes[index] % INTERNAL_CODE_ALPHABET.length;
      suffix += INTERNAL_CODE_ALPHABET[charIndex];
    }

    const currentYear = new Date().getFullYear();
    return `BTK-${currentYear}-${suffix}`;
  }

  private isUniqueConstraintError(error: unknown): boolean {
    if (typeof error !== 'object' || error === null) {
      return false;
    }

    const record = error as Record<string, unknown>;
    if (record.code === '23505') {
      return true;
    }
    const cause = record.cause;
    if (typeof cause === 'object' && cause !== null) {
      return (cause as Record<string, unknown>).code === '23505';
    }
    return false;
  }
}
