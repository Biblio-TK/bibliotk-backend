import { BadRequestException, Logger, NotFoundException } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import {
  DEFAULT_BOOK_COVER_PLACEHOLDER,
  type EjemplarRecord,
} from '../../database/schema/books.schema';
import { StorageService } from '../storage/storage.service';
import { BooksService } from './books.service';
import type { CreateBookInventoryDto } from './dto/create-book-inventory.dto';
import { IsbnMetadataProvider } from './providers/isbn-metadata.provider';
import {
  BooksRepository,
  type BookSummaryRecord,
} from './repositories/books.repository';

describe('BooksService', () => {
  let service: BooksService;
  let booksRepository: jest.Mocked<
    Pick<
      BooksRepository,
      | 'findByIsbn'
      | 'findSummaryById'
      | 'findCopiesByBookId'
      | 'createBookAndCopiesTransaction'
      | 'findPaginatedInventory'
      | 'findDistinctLocations'
      | 'updateCopyStatus'
      | 'updateBookMetadataTransaction'
      | 'retireBookCopiesTransaction'
    >
  >;
  let isbnMetadataProvider: jest.Mocked<
    Pick<IsbnMetadataProvider, 'fetchByIsbn'>
  >;
  let storageService: jest.Mocked<
    Pick<StorageService, 'uploadExternalCover' | 'deleteFileByUrl'>
  >;

  const mockBookRecord: BookSummaryRecord = {
    id: '550e8400-e29b-41d4-a716-446655440000',
    isbn: '9780132350884',
    titulo: 'Clean Code',
    subtitulo: 'A Handbook of Agile Software Craftsmanship',
    autor: 'Robert C. Martin',
    editorial: 'Prentice Hall',
    anioPublicacion: 2008,
    edicion: '1ra Edición',
    idioma: 'Inglés',
    numeroPaginas: 464,
    descripcion: 'Manual de código limpio',
    portadaUrl: 'https://covers.openlibrary.org/b/isbn/9780132350884-L.jpg',
    formato: 'FISICO',
    urlRecursoDigital: null,
    categoriaId: 1,
    categoria: 'Tecnología',
    costoEstimado: '450.00',
    extraidoDeApi: true,
    registradoPorId: null,
    createdAt: new Date('2026-11-03T12:00:00.000Z'),
    updatedAt: new Date('2026-11-03T12:00:00.000Z'),
  };

  const mockCopyRecord: EjemplarRecord = {
    id: '660e8400-e29b-41d4-a716-446655440001',
    libroId: mockBookRecord.id,
    codigoInventario: 'BTK-2026-AB12CD',
    signaturaTopografica: 'QA76.73.C153 M37',
    pasillo: 'Pasillo A-2',
    estante: 'Estante 4',
    nivelRepisa: null,
    adquisicion: 'COMPRA',
    fechaAdquisicion: '2026-11-03',
    costoEstimado: null,
    donadorOProveedor: null,
    estado: 'DISPONIBLE',
    observacionesCondicion: null,
    registradoPorId: null,
    createdAt: new Date('2026-11-03T12:00:00.000Z'),
    updatedAt: new Date('2026-11-03T12:00:00.000Z'),
  };

  beforeEach(async () => {
    booksRepository = {
      findByIsbn: jest.fn(),
      findSummaryById: jest.fn(),
      findCopiesByBookId: jest.fn(),
      createBookAndCopiesTransaction: jest.fn(),
      findPaginatedInventory: jest.fn(),
      findDistinctLocations: jest.fn(),
      updateCopyStatus: jest.fn(),
      updateBookMetadataTransaction: jest.fn(),
      retireBookCopiesTransaction: jest.fn(),
    };

    isbnMetadataProvider = {
      fetchByIsbn: jest.fn(),
    };

    storageService = {
      uploadExternalCover: jest.fn(),
      deleteFileByUrl: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BooksService,
        { provide: BooksRepository, useValue: booksRepository },
        { provide: IsbnMetadataProvider, useValue: isbnMetadataProvider },
        { provide: StorageService, useValue: storageService },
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
          subtitulo: mockBookRecord.subtitulo,
          autor: mockBookRecord.autor,
          editorial: mockBookRecord.editorial,
          categoria: mockBookRecord.categoria,
          anioPublicacion: mockBookRecord.anioPublicacion,
          idioma: mockBookRecord.idioma,
          numeroPaginas: mockBookRecord.numeroPaginas,
          descripcion: mockBookRecord.descripcion,
          portadaUrl: mockBookRecord.portadaUrl,
          costoEstimado: mockBookRecord.costoEstimado,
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
          subtitulo: null,
          autor: 'Robert C. Martin',
          editorial: 'Prentice Hall',
          categoria: 'Computers',
          anioPublicacion: 2008,
          idioma: 'en',
          numeroPaginas: 464,
          descripcion: null,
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

    it('debe encontrar en LOCAL_DB un libro registrado como ISBN-13 al consultar su equivalente ISBN-10', async () => {
      booksRepository.findByIsbn
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce(mockBookRecord);

      const result = await service.lookupByIsbn('0-13-235088-2');

      expect(booksRepository.findByIsbn).toHaveBeenNthCalledWith(
        1,
        '0132350882',
      );
      expect(booksRepository.findByIsbn).toHaveBeenNthCalledWith(
        2,
        '9780132350884',
      );
      expect(isbnMetadataProvider.fetchByIsbn).not.toHaveBeenCalled();
      expect(result.found).toBe(true);
      expect(result.source).toBe('LOCAL_DB');
      expect(result.existingBookId).toBe(mockBookRecord.id);
    });

    it('debe retornar source CROSSREF cuando los metadatos provienen del proveedor auxiliar', async () => {
      booksRepository.findByIsbn.mockResolvedValue(undefined);
      isbnMetadataProvider.fetchByIsbn.mockResolvedValue({
        source: 'CROSSREF',
        metadata: {
          isbn: '9780132350884',
          titulo: 'Clean Code',
          subtitulo: null,
          autor: 'Robert C. Martin',
          editorial: 'Prentice Hall',
          categoria: 'Software Engineering',
          anioPublicacion: 2008,
          idioma: 'en',
          numeroPaginas: null,
          descripcion: 'Resumen académico',
          portadaUrl: null,
        },
      });

      const result = await service.lookupByIsbn('9780132350884');

      expect(result.found).toBe(true);
      expect(result.source).toBe('CROSSREF');
      expect(result.existingBookId).toBeNull();
    });
  });

  describe('createInventoryBatch', () => {
    it('debe asignar placeholder de portada y generar N códigos internos únicos BTK-2026-XXXXXX', async () => {
      const dto: CreateBookInventoryDto = {
        isbn: null,
        titulo: 'Donación Histórica Regional',
        subtitulo: null,
        autor: 'Archivo Municipal',
        editorial: null,
        categoria: 'Historia',
        anioPublicacion: 1985,
        portadaUrl: null,
        signaturaTopografica: 'F1219 .A73 1985',
        pasillo: 'Pasillo H-1',
        estante: 'Estante 1',
        adquisicion: 'DONACION',
        cantidadCopias: 3,
        observacionesCondicion: 'Donación sin código de barras',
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

      const result = await service.createInventoryBatch(dto, {
        usuarioId: '11111111-1111-4111-8111-111111111111',
        rolEnMomento: 'BIBLIOTECARIO',
        direccionIp: '10.0.0.15',
        userAgent: 'JestClient/1.0',
      });

      expect(result.reusedExistingBook).toBe(false);
      expect(
        booksRepository.createBookAndCopiesTransaction,
      ).toHaveBeenCalledTimes(1);

      const txCallArg =
        booksRepository.createBookAndCopiesTransaction.mock.calls[0]?.[0];
      expect(txCallArg?.book.portadaUrl).toBe(DEFAULT_BOOK_COVER_PLACEHOLDER);
      expect(txCallArg?.auditoria).toEqual({
        usuarioId: '11111111-1111-4111-8111-111111111111',
        rolEnMomento: 'BIBLIOTECARIO',
        direccionIp: '10.0.0.15',
        userAgent: 'JestClient/1.0',
      });
      const expectedYear = new Date().getFullYear();
      const expectedCodePattern = new RegExp(
        `^BTK-${expectedYear}-[A-Z0-9]{6}$`,
      );
      expect(txCallArg?.copiesBatch.codigosInventario).toHaveLength(3);
      for (const code of txCallArg?.copiesBatch.codigosInventario ?? []) {
        expect(code).toMatch(expectedCodePattern);
      }
    });

    it('debe mapear ubicacionesEjemplares individuales y costoEstimado a nivel libro', async () => {
      const dto: CreateBookInventoryDto = {
        isbn: '9780132350884',
        titulo: 'Clean Code',
        autor: 'Robert C. Martin',
        signaturaTopografica: 'QA76.73.C153 M37',
        adquisicion: 'COMPRA',
        costoEstimado: '580.00',
        cantidadCopias: 3,
        ubicacionesEjemplares: [
          {
            pasillo: 'Pasillo A-1',
            estante: 'Estante 1',
            nivelRepisa: 'Nivel 1',
          },
          { pasillo: 'Pasillo A-1', estante: 'Estante 2', nivelRepisa: null },
          {
            pasillo: 'Pasillo B-3',
            estante: 'Estante 5',
            nivelRepisa: 'Nivel 3',
            signaturaTopografica: 'QA76.73.C153 M37 C.3',
          },
        ],
      };

      booksRepository.createBookAndCopiesTransaction.mockResolvedValue({
        book: { ...mockBookRecord, costoEstimado: '580.00' },
        copies: [mockCopyRecord, mockCopyRecord, mockCopyRecord],
        reusedExistingBook: false,
      });

      await service.createInventoryBatch(dto);

      const txCallArg =
        booksRepository.createBookAndCopiesTransaction.mock.calls[0]?.[0];
      expect(txCallArg?.book.costoEstimado).toBe('580.00');
      expect(txCallArg?.copiesBatch.ubicaciones).toEqual([
        {
          pasillo: 'Pasillo A-1',
          estante: 'Estante 1',
          nivelRepisa: 'Nivel 1',
          signaturaTopografica: 'QA76.73.C153 M37',
        },
        {
          pasillo: 'Pasillo A-1',
          estante: 'Estante 2',
          nivelRepisa: null,
          signaturaTopografica: 'QA76.73.C153 M37',
        },
        {
          pasillo: 'Pasillo B-3',
          estante: 'Estante 5',
          nivelRepisa: 'Nivel 3',
          signaturaTopografica: 'QA76.73.C153 M37 C.3',
        },
      ]);
    });

    it('debe descargar la portada externa y persistir /uploads/portadas/... en MinIO', async () => {
      const minioUrl =
        '/uploads/portadas/11111111-1111-4111-8111-111111111111.jpg';
      storageService.uploadExternalCover.mockResolvedValue({
        key: 'portadas/11111111-1111-4111-8111-111111111111.jpg',
        url: minioUrl,
        mimeType: 'image/jpeg',
        size: 12000,
      });
      booksRepository.createBookAndCopiesTransaction.mockResolvedValue({
        book: { ...mockBookRecord, portadaUrl: minioUrl },
        copies: [mockCopyRecord],
        reusedExistingBook: false,
      });

      const dto: CreateBookInventoryDto = {
        isbn: '9780132350884',
        titulo: 'Clean Code',
        autor: 'Robert C. Martin',
        portadaUrl:
          'https://covers.openlibrary.org/b/id/123456-L.jpg?default=false',
        signaturaTopografica: 'QA76.73.C153 M37',
        pasillo: 'Pasillo A-2',
        estante: 'Estante 4',
        adquisicion: 'COMPRA',
        cantidadCopias: 1,
      };

      const result = await service.createInventoryBatch(dto);

      expect(storageService.uploadExternalCover).toHaveBeenCalledWith(
        'https://covers.openlibrary.org/b/id/123456-L.jpg?default=false',
      );
      const txCallArg =
        booksRepository.createBookAndCopiesTransaction.mock.calls[0]?.[0];
      expect(txCallArg?.book.portadaUrl).toBe(minioUrl);
      expect(result.book.portadaUrl).toBe(minioUrl);
    });

    it('debe conservar una portadaUrl local (/uploads/...) sin descargarla de nuevo', async () => {
      const localUrl = '/uploads/portadas/subida-manual.webp';
      booksRepository.createBookAndCopiesTransaction.mockResolvedValue({
        book: { ...mockBookRecord, portadaUrl: localUrl },
        copies: [mockCopyRecord],
        reusedExistingBook: false,
      });

      const dto: CreateBookInventoryDto = {
        isbn: '9780132350884',
        titulo: 'Clean Code',
        autor: 'Robert C. Martin',
        portadaUrl: localUrl,
        signaturaTopografica: 'QA76.73.C153 M37',
        pasillo: 'Pasillo A-2',
        estante: 'Estante 4',
        adquisicion: 'COMPRA',
        cantidadCopias: 1,
      };

      await service.createInventoryBatch(dto);

      expect(storageService.uploadExternalCover).not.toHaveBeenCalled();
      const txCallArg =
        booksRepository.createBookAndCopiesTransaction.mock.calls[0]?.[0];
      expect(txCallArg?.book.portadaUrl).toBe(localUrl);
    });

    it('debe usar el placeholder y advertir sin fallar el alta cuando falla la descarga de portada externa', async () => {
      const warnSpy = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      storageService.uploadExternalCover.mockRejectedValue(
        new Error('The operation was aborted'),
      );
      booksRepository.createBookAndCopiesTransaction.mockResolvedValue({
        book: { ...mockBookRecord, portadaUrl: DEFAULT_BOOK_COVER_PLACEHOLDER },
        copies: [mockCopyRecord],
        reusedExistingBook: false,
      });

      const dto: CreateBookInventoryDto = {
        isbn: '9780132350884',
        titulo: 'Clean Code',
        autor: 'Robert C. Martin',
        portadaUrl: 'https://covers.openlibrary.org/b/id/999-L.jpg',
        signaturaTopografica: 'QA76.73.C153 M37',
        pasillo: 'Pasillo A-2',
        estante: 'Estante 4',
        adquisicion: 'COMPRA',
        cantidadCopias: 1,
      };

      try {
        const result = await service.createInventoryBatch(dto);
        const txCallArg =
          booksRepository.createBookAndCopiesTransaction.mock.calls[0]?.[0];
        expect(txCallArg?.book.portadaUrl).toBe(DEFAULT_BOOK_COVER_PLACEHOLDER);
        expect(result.book.portadaUrl).toBe(DEFAULT_BOOK_COVER_PLACEHOLDER);
        expect(warnSpy).toHaveBeenCalled();
      } finally {
        warnSpy.mockRestore();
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
          estado: 'EN_REPARACION',
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('getBookCopies', () => {
    it('debe devolver la ficha del libro y todos sus ejemplares incluyendo BAJA y EXTRAVIADO', async () => {
      const retiredCopy: EjemplarRecord = {
        ...mockCopyRecord,
        id: '660e8400-e29b-41d4-a716-446655440002',
        codigoInventario: 'BTK-2026-BAJA01',
        estado: 'BAJA',
        costoEstimado: '450.00',
        donadorOProveedor: 'Editorial Demo',
      };
      booksRepository.findSummaryById.mockResolvedValue(mockBookRecord);
      booksRepository.findCopiesByBookId.mockResolvedValue([
        mockCopyRecord,
        retiredCopy,
      ]);

      const result = await service.getBookCopies(mockBookRecord.id);

      expect(result.book.id).toBe(mockBookRecord.id);
      expect(result.copies).toHaveLength(2);
      expect(result.copies[1].estado).toBe('BAJA');
      expect(result.copies[1].costoEstimado).toBe('450.00');
    });

    it('debe lanzar NotFoundException si el libro no existe', async () => {
      booksRepository.findSummaryById.mockResolvedValue(undefined);

      await expect(service.getBookCopies(mockBookRecord.id)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('updateBook', () => {
    it('debe lanzar BadRequestException si no se proporciona ningún campo a actualizar', async () => {
      await expect(service.updateBook(mockBookRecord.id, {})).rejects.toThrow(
        BadRequestException,
      );
    });

    it('debe actualizar los metadatos del libro y propagar el contexto de auditoría', async () => {
      const updatedBook: BookSummaryRecord = {
        ...mockBookRecord,
        titulo: 'Clean Code (2nd Edition)',
      };
      booksRepository.updateBookMetadataTransaction.mockResolvedValue(
        updatedBook,
      );

      const result = await service.updateBook(
        mockBookRecord.id,
        { titulo: 'Clean Code (2nd Edition)' },
        {
          usuarioId: '11111111-1111-4111-8111-111111111111',
          rolEnMomento: 'ADMIN',
          direccionIp: '127.0.0.1',
          userAgent: 'Jest/1.0',
        },
      );

      expect(result.titulo).toBe('Clean Code (2nd Edition)');
      expect(
        booksRepository.updateBookMetadataTransaction,
      ).toHaveBeenCalledWith(
        mockBookRecord.id,
        { titulo: 'Clean Code (2nd Edition)' },
        expect.objectContaining({
          usuarioId: '11111111-1111-4111-8111-111111111111',
        }),
      );
    });

    it('debe lanzar ConflictException si el ISBN actualizado ya existe en otro libro', async () => {
      booksRepository.updateBookMetadataTransaction.mockRejectedValue({
        code: '23505',
      });

      await expect(
        service.updateBook(mockBookRecord.id, { isbn: '9780132350884' }),
      ).rejects.toThrow(
        'El código ISBN proporcionado ya se encuentra asignado a otro libro.',
      );
    });

    it('debe descargar y guardar en MinIO cuando updateBook recibe una portadaUrl externa', async () => {
      const minioUrl =
        '/uploads/portadas/22222222-2222-4222-8222-222222222222.png';
      storageService.uploadExternalCover.mockResolvedValue({
        key: 'portadas/22222222-2222-4222-8222-222222222222.png',
        url: minioUrl,
        mimeType: 'image/png',
        size: 8000,
      });
      booksRepository.updateBookMetadataTransaction.mockResolvedValue({
        ...mockBookRecord,
        portadaUrl: minioUrl,
      });

      const result = await service.updateBook(mockBookRecord.id, {
        portadaUrl: 'https://books.google.com/books/content?id=abc&zoom=1',
      });

      expect(storageService.uploadExternalCover).toHaveBeenCalledWith(
        'https://books.google.com/books/content?id=abc&zoom=1',
      );
      expect(
        booksRepository.updateBookMetadataTransaction,
      ).toHaveBeenCalledWith(
        mockBookRecord.id,
        { portadaUrl: minioUrl },
        undefined,
      );
      expect(result.portadaUrl).toBe(minioUrl);
    });

    it('debe limpiar la portada recién subida si updateBook no encuentra el libro y usar placeholder si falla descarga', async () => {
      const warnSpy = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const minioUrl =
        '/uploads/portadas/33333333-3333-4333-8333-333333333333.jpg';

      try {
        storageService.uploadExternalCover.mockResolvedValueOnce({
          key: 'portadas/33333333-3333-4333-8333-333333333333.jpg',
          url: minioUrl,
          mimeType: 'image/jpeg',
          size: 5000,
        });
        booksRepository.updateBookMetadataTransaction.mockResolvedValueOnce(
          undefined,
        );

        await expect(
          service.updateBook(mockBookRecord.id, {
            portadaUrl: 'https://covers.openlibrary.org/b/id/123-L.jpg',
          }),
        ).rejects.toThrow(NotFoundException);
        expect(storageService.deleteFileByUrl).toHaveBeenCalledWith(minioUrl);

        storageService.uploadExternalCover.mockRejectedValueOnce(
          new Error('Host no permitido'),
        );
        booksRepository.updateBookMetadataTransaction.mockResolvedValueOnce({
          ...mockBookRecord,
          portadaUrl: DEFAULT_BOOK_COVER_PLACEHOLDER,
        });

        const fallbackRes = await service.updateBook(mockBookRecord.id, {
          portadaUrl: 'https://evil.example.com/portada.jpg',
        });

        expect(fallbackRes.portadaUrl).toBe(DEFAULT_BOOK_COVER_PLACEHOLDER);
        expect(warnSpy).toHaveBeenCalled();
      } finally {
        warnSpy.mockRestore();
      }
    });
  });

  describe('retireBook', () => {
    it('debe lanzar ConflictException si el libro tiene ejemplares actualmente prestados', async () => {
      booksRepository.retireBookCopiesTransaction.mockResolvedValue({
        status: 'HAS_LOANED_COPIES',
        loanedCount: 2,
      });

      await expect(service.retireBook(mockBookRecord.id)).rejects.toThrow(
        'No es posible dar de baja el libro porque tiene 2 ejemplar(es) actualmente en préstamo.',
      );
    });

    it('debe retornar el libro y el conteo de ejemplares dados de baja', async () => {
      booksRepository.retireBookCopiesTransaction.mockResolvedValue({
        status: 'OK',
        result: {
          book: mockBookRecord,
          ejemplaresDadosDeBaja: 3,
        },
      });

      const result = await service.retireBook(mockBookRecord.id);

      expect(result.ejemplaresDadosDeBaja).toBe(3);
      expect(result.book.id).toBe(mockBookRecord.id);
    });
  });

  describe('getLocations', () => {
    it('debe delegar findDistinctLocations en BooksRepository', async () => {
      const mockLocations = {
        pasillos: ['Pasillo A-1'],
        estantes: ['Estante 1', 'Estante 2'],
        estantesPorPasillo: { 'Pasillo A-1': ['Estante 1', 'Estante 2'] },
        niveles: ['Nivel A'],
        ubicaciones: [
          {
            pasillo: 'Pasillo A-1',
            estante: 'Estante 1',
            nivelRepisa: 'Nivel A',
            totalEjemplares: 2,
          },
        ],
      };
      booksRepository.findDistinctLocations.mockResolvedValue(mockLocations);

      const result = await service.getLocations();

      expect(result).toEqual(mockLocations);
      expect(booksRepository.findDistinctLocations).toHaveBeenCalledTimes(1);
    });
  });
});
