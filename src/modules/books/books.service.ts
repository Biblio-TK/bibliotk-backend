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
  type BookCopyRecord,
} from '../../database/schema/books.schema';
import type { CreateBookInventoryDto } from './dto/create-book-inventory.dto';
import type { InventoryQueryDto } from './dto/inventory-query.dto';
import type { UpdateCopyStatusDto } from './dto/update-copy-status.dto';
import type { IsbnLookupResult } from './interfaces/external-isbn.interface';
import { IsbnMetadataProvider } from './providers/isbn-metadata.provider';
import {
  BooksRepository,
  type CreatedBookBatchResult,
  type InventoryBookItem,
  type UpdateCopyStatusChanges,
} from './repositories/books.repository';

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
const INTERNAL_CODE_YEAR = 2026;
const INTERNAL_CODE_SUFFIX_LENGTH = 6;

@Injectable()
export class BooksService {
  constructor(
    private readonly booksRepository: BooksRepository,
    private readonly isbnMetadataProvider: IsbnMetadataProvider,
  ) {}

  async lookupByIsbn(rawIsbn: string): Promise<IsbnLookupResult> {
    const isbn = this.normalizeIsbn(rawIsbn);

    const localBook = await this.booksRepository.findByIsbn(isbn);
    if (localBook) {
      return {
        found: true,
        source: 'LOCAL_DB',
        isbn,
        existingBookId: localBook.id,
        metadata: {
          isbn: localBook.isbn ?? isbn,
          titulo: localBook.titulo,
          autor: localBook.autor,
          editorial: localBook.editorial,
          genero: localBook.genero,
          anioPublicacion: localBook.anioPublicacion,
          portadaUrl: localBook.portadaUrl,
        },
      };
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
  ): Promise<CreatedBookBatchResult> {
    const normalizedIsbn = dto.isbn ? this.normalizeIsbn(dto.isbn) : null;
    const resolvedPortadaUrl =
      dto.portadaUrl && dto.portadaUrl.trim().length > 0
        ? dto.portadaUrl.trim()
        : DEFAULT_BOOK_COVER_PLACEHOLDER;

    const codigosInternos = this.generateUniqueInternalCodes(
      dto.cantidadCopias,
    );

    try {
      return await this.booksRepository.createBookAndCopiesTransaction({
        book: {
          isbn: normalizedIsbn,
          titulo: dto.titulo.trim(),
          autor: dto.autor.trim(),
          editorial: dto.editorial?.trim() ?? null,
          genero: dto.genero?.trim() ?? null,
          anioPublicacion: dto.anioPublicacion ?? null,
          portadaUrl: resolvedPortadaUrl,
        },
        copiesBatch: {
          codigosInternos,
          tipoAdquisicion: dto.tipoAdquisicion,
          ubicacionPasillo: dto.ubicacionPasillo.trim(),
          ubicacionEstante: dto.ubicacionEstante.trim(),
          estadoFisico: dto.estadoFisico,
          notasAdministrativas: dto.notasAdministrativas?.trim() ?? null,
        },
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

  async updateCopyStatus(
    copyId: string,
    dto: UpdateCopyStatusDto,
  ): Promise<BookCopyRecord> {
    const changes: UpdateCopyStatusChanges = {};

    if (dto.estadoFisico !== undefined) {
      changes.estadoFisico = dto.estadoFisico;
    }
    if (dto.estadoDisponibilidad !== undefined) {
      changes.estadoDisponibilidad = dto.estadoDisponibilidad;
    }
    if (dto.ubicacionPasillo !== undefined) {
      changes.ubicacionPasillo = dto.ubicacionPasillo;
    }
    if (dto.ubicacionEstante !== undefined) {
      changes.ubicacionEstante = dto.ubicacionEstante;
    }
    if (dto.notasAdministrativas !== undefined) {
      changes.notasAdministrativas = dto.notasAdministrativas;
    }

    if (Object.keys(changes).length === 0) {
      throw new BadRequestException(
        'Debe proporcionar al menos un campo para actualizar el ejemplar físico.',
      );
    }

    const updatedCopy = await this.booksRepository.updateCopyStatus(
      copyId,
      changes,
    );

    if (!updatedCopy) {
      throw new NotFoundException(
        `No se encontró el ejemplar físico con identificador ${copyId}.`,
      );
    }

    return updatedCopy;
  }

  private normalizeIsbn(rawIsbn: string): string {
    return rawIsbn.replace(/[-\s]/g, '').trim().toUpperCase();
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

    return `BTK-${INTERNAL_CODE_YEAR}-${suffix}`;
  }

  private isUniqueConstraintError(error: unknown): boolean {
    if (typeof error !== 'object' || error === null) {
      return false;
    }

    const record = error as Record<string, unknown>;
    return record.code === '23505';
  }
}
