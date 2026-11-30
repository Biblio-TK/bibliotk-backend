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
          subtitulo: localBook.subtitulo,
          autor: localBook.autor,
          editorial: localBook.editorial,
          categoria: localBook.categoria,
          anioPublicacion: localBook.anioPublicacion,
          idioma: localBook.idioma,
          numeroPaginas: localBook.numeroPaginas,
          descripcion: localBook.descripcion,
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
          extraidoDeApi: dto.extraidoDeApi ?? false,
        },
        copiesBatch: {
          codigosInventario,
          signaturaTopografica: dto.signaturaTopografica.trim(),
          pasillo: dto.pasillo.trim(),
          estante: dto.estante.trim(),
          nivelRepisa: dto.nivelRepisa?.trim() ?? null,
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
