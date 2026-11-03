import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import {
  DEFAULT_BOOK_COVER_PLACEHOLDER,
  type BookCopyRecord,
  type BookRecord,
} from '../../database/schema/books.schema';
import { BooksService } from './books.service';
import type { CreateBookInventoryDto } from './dto/create-book-inventory.dto';
import { IsbnMetadataProvider } from './providers/isbn-metadata.provider';
import { BooksRepository } from './repositories/books.repository';

describe('BooksService', () => {
  let service: BooksService;
  let booksRepository: jest.Mocked<
    Pick<
      BooksRepository,
      | 'findByIsbn'
      | 'createBookAndCopiesTransaction'
      | 'findPaginatedInventory'
      | 'updateCopyStatus'
    >
  >;
  let isbnMetadataProvider: jest.Mocked<
    Pick<IsbnMetadataProvider, 'fetchByIsbn'>
  >;

  const mockBookRecord: BookRecord = {
    id: '550e8400-e29b-41d4-a716-446655440000',
    isbn: '9780132350884',
    titulo: 'Clean Code',
    autor: 'Robert C. Martin',
    editorial: 'Prentice Hall',
    genero: 'Ingeniería de Software',
    anioPublicacion: 2008,
    portadaUrl: 'https://covers.openlibrary.org/b/isbn/9780132350884-L.jpg',
    createdAt: new Date('2026-11-03T12:00:00.000Z'),
    updatedAt: new Date('2026-11-03T12:00:00.000Z'),
  };

  const mockCopyRecord: BookCopyRecord = {
    id: '660e8400-e29b-41d4-a716-446655440001',
    bookId: mockBookRecord.id,
    codigoInterno: 'BTK-2026-AB12CD',
    tipoAdquisicion: 'PURCHASE',
    estadoFisico: 'NEW',
    estadoDisponibilidad: 'AVAILABLE',
    ubicacionPasillo: 'Pasillo A-2',
    ubicacionEstante: 'Estante 4',
    notasAdministrativas: null,
    createdAt: new Date('2026-11-03T12:00:00.000Z'),
    updatedAt: new Date('2026-11-03T12:00:00.000Z'),
  };

  beforeEach(async () => {
    booksRepository = {
      findByIsbn: jest.fn(),
      createBookAndCopiesTransaction: jest.fn(),
      findPaginatedInventory: jest.fn(),
      updateCopyStatus: jest.fn(),
    };

    isbnMetadataProvider = {
      fetchByIsbn: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BooksService,
        { provide: BooksRepository, useValue: booksRepository },
        { provide: IsbnMetadataProvider, useValue: isbnMetadataProvider },
      ],
    }).compile();

    service = module.get<BooksService>(BooksService);
  });

  describe('lookupByIsbn', () => {
    it('debe retornar source LOCAL_DB si el ISBN ya existe localmente', async () => {
      booksRepository.findByIsbn.mockResolvedValue(mockBookRecord);

      const result = await service.lookupByIsbn('978-0-13-235088-4');

      expect(booksRepository.findByIsbn).toHaveBeenCalledWith('9780132350884');
      expect(isbnMetadataProvider.fetchByIsbn).not.toHaveBeenCalled();
      expect(result).toEqual({
        found: true,
        source: 'LOCAL_DB',
        isbn: '9780132350884',
        existingBookId: mockBookRecord.id,
        metadata: {
          isbn: '9780132350884',
          titulo: mockBookRecord.titulo,
          autor: mockBookRecord.autor,
          editorial: mockBookRecord.editorial,
          genero: mockBookRecord.genero,
          anioPublicacion: mockBookRecord.anioPublicacion,
          portadaUrl: mockBookRecord.portadaUrl,
        },
      });
    });

    it('debe retornar metadatos externos cuando no existe en base de datos local', async () => {
      booksRepository.findByIsbn.mockResolvedValue(undefined);
      isbnMetadataProvider.fetchByIsbn.mockResolvedValue({
        source: 'GOOGLE_BOOKS',
        metadata: {
          isbn: '9780132350884',
          titulo: 'Clean Code',
          autor: 'Robert C. Martin',
          editorial: 'Prentice Hall',
          genero: 'Computers',
          anioPublicacion: 2008,
          portadaUrl: 'https://example.com/cover.jpg',
        },
      });

      const result = await service.lookupByIsbn('9780132350884');

      expect(result.found).toBe(true);
      expect(result.source).toBe('GOOGLE_BOOKS');
      expect(result.existingBookId).toBeNull();
    });

    it('debe retornar found: false y source: NONE sin lanzar error 500 cuando las APIs fallan o no encuentran el ISBN', async () => {
      booksRepository.findByIsbn.mockResolvedValue(undefined);
      isbnMetadataProvider.fetchByIsbn.mockResolvedValue(null);

      const result = await service.lookupByIsbn('9780000000000');

      expect(result).toEqual({
        found: false,
        source: 'NONE',
        isbn: '9780000000000',
        existingBookId: null,
        metadata: null,
      });
    });
  });

  describe('createInventoryBatch', () => {
    it('debe asignar placeholder de portada y generar N códigos internos únicos BTK-2026-XXXXXX', async () => {
      const dto: CreateBookInventoryDto = {
        isbn: null,
        titulo: 'Donación Histórica Regional',
        autor: 'Archivo Municipal',
        editorial: null,
        genero: 'Historia',
        anioPublicacion: 1985,
        portadaUrl: null,
        tipoAdquisicion: 'DONATION',
        ubicacionPasillo: 'Pasillo H-1',
        ubicacionEstante: 'Estante 1',
        estadoFisico: 'GOOD',
        cantidadCopias: 3,
        notasAdministrativas: 'Donación sin código de barras',
      };

      booksRepository.createBookAndCopiesTransaction.mockResolvedValue({
        book: {
          ...mockBookRecord,
          isbn: null,
          portadaUrl: DEFAULT_BOOK_COVER_PLACEHOLDER,
        },
        copies: [mockCopyRecord, mockCopyRecord, mockCopyRecord],
        reusedExistingBook: false,
      });

      const result = await service.createInventoryBatch(dto);

      expect(result.reusedExistingBook).toBe(false);
      expect(
        booksRepository.createBookAndCopiesTransaction,
      ).toHaveBeenCalledTimes(1);

      const txCallArg =
        booksRepository.createBookAndCopiesTransaction.mock.calls[0]?.[0];
      expect(txCallArg?.book.portadaUrl).toBe(DEFAULT_BOOK_COVER_PLACEHOLDER);
      expect(txCallArg?.copiesBatch.codigosInternos).toHaveLength(3);
      for (const code of txCallArg?.copiesBatch.codigosInternos ?? []) {
        expect(code).toMatch(/^BTK-2026-[A-Z0-9]{6}$/);
      }
    });
  });

  describe('updateCopyStatus', () => {
    it('debe lanzar BadRequestException si no se envía ningún campo para actualizar', async () => {
      await expect(
        service.updateCopyStatus(mockCopyRecord.id, {}),
      ).rejects.toThrow(BadRequestException);
    });

    it('debe lanzar NotFoundException si el id del ejemplar no existe', async () => {
      booksRepository.updateCopyStatus.mockResolvedValue(undefined);

      await expect(
        service.updateCopyStatus(mockCopyRecord.id, {
          estadoDisponibilidad: 'MAINTENANCE',
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
