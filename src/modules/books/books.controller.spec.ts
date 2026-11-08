import { Test, type TestingModule } from '@nestjs/testing';
import type { EjemplarRecord } from '../../database/schema/books.schema';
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
    const mockCopy: EjemplarRecord = {
      id: '660e8400-e29b-41d4-a716-446655440001',
      libroId: '550e8400-e29b-41d4-a716-446655440000',
      codigoInventario: 'BTK-2026-AB12CD',
      signaturaTopografica: 'QA76.73.C153 M37',
      pasillo: 'Pasillo A-2',
      estante: 'Estante 4',
      nivelRepisa: null,
      adquisicion: 'COMPRA',
      fechaAdquisicion: '2026-11-03',
      costoEstimado: null,
      donadorOProveedor: null,
      estado: 'EN_REPARACION',
      observacionesCondicion: 'Revisión de lomo',
      registradoPorId: null,
      createdAt: new Date('2026-11-03T12:00:00.000Z'),
      updatedAt: new Date('2026-11-03T12:00:00.000Z'),
    };
    booksService.updateCopyStatus.mockResolvedValue(mockCopy);

    const result = await controller.updateCopyStatus(
      { id: mockCopy.id },
      { estado: 'EN_REPARACION' },
    );

    expect(result).toEqual(mockCopy);
    expect(booksService.updateCopyStatus).toHaveBeenCalledWith(mockCopy.id, {
      estado: 'EN_REPARACION',
    });
  });
});
