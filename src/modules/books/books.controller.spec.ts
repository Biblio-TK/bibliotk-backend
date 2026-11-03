import { Test, type TestingModule } from '@nestjs/testing';
import type { BookCopyRecord } from '../../database/schema/books.schema';
import { BooksController } from './books.controller';
import { BooksService } from './books.service';
import type { IsbnLookupResult } from './interfaces/external-isbn.interface';

describe('BooksController', () => {
  let controller: BooksController;
  let booksService: jest.Mocked<
    Pick<
      BooksService,
      | 'lookupByIsbn'
      | 'createInventoryBatch'
      | 'getInventory'
      | 'updateCopyStatus'
    >
  >;

  beforeEach(async () => {
    booksService = {
      lookupByIsbn: jest.fn(),
      createInventoryBatch: jest.fn(),
      getInventory: jest.fn(),
      updateCopyStatus: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [BooksController],
      providers: [{ provide: BooksService, useValue: booksService }],
    }).compile();

    controller = module.get<BooksController>(BooksController);
  });

  it('debe delegar lookupByIsbn() en BooksService', async () => {
    const mockLookup: IsbnLookupResult = {
      found: false,
      source: 'NONE',
      isbn: '9780132350884',
      existingBookId: null,
      metadata: null,
    };
    booksService.lookupByIsbn.mockResolvedValue(mockLookup);

    const result = await controller.lookupByIsbn({ isbn: '9780132350884' });

    expect(result).toEqual(mockLookup);
    expect(booksService.lookupByIsbn).toHaveBeenCalledWith('9780132350884');
  });

  it('debe delegar updateCopyStatus() en BooksService', async () => {
    const mockCopy: BookCopyRecord = {
      id: '660e8400-e29b-41d4-a716-446655440001',
      bookId: '550e8400-e29b-41d4-a716-446655440000',
      codigoInterno: 'BTK-2026-AB12CD',
      tipoAdquisicion: 'PURCHASE',
      estadoFisico: 'FAIR',
      estadoDisponibilidad: 'MAINTENANCE',
      ubicacionPasillo: 'Pasillo A-2',
      ubicacionEstante: 'Estante 4',
      notasAdministrativas: 'Revisión de lomo',
      createdAt: new Date('2026-11-03T12:00:00.000Z'),
      updatedAt: new Date('2026-11-03T12:00:00.000Z'),
    };
    booksService.updateCopyStatus.mockResolvedValue(mockCopy);

    const result = await controller.updateCopyStatus(
      { id: mockCopy.id },
      { estadoDisponibilidad: 'MAINTENANCE', estadoFisico: 'FAIR' },
    );

    expect(result).toEqual(mockCopy);
    expect(booksService.updateCopyStatus).toHaveBeenCalledWith(mockCopy.id, {
      estadoDisponibilidad: 'MAINTENANCE',
      estadoFisico: 'FAIR',
    });
  });
});
