import { Test, type TestingModule } from '@nestjs/testing';
import { PgDialect } from 'drizzle-orm/pg-core';
import { DRIZZLE_DB } from '../../../database/database.provider';
import {
  autores,
  categorias,
  ejemplares,
  libros,
  librosAutores,
  type EjemplarRecord,
  type LibroRecord,
} from '../../../database/schema/books.schema';
import { logsSistema } from '../../../database/schema/multas-auditoria.schema';
import {
  BooksRepository,
  construirCondicionBusquedaInventario,
} from './books.repository';

describe('BooksRepository (auditoría y registradoPorId)', () => {
  const actorId = '11111111-1111-4111-8111-111111111111';
  const bookId = '550e8400-e29b-41d4-a716-446655440000';
  const copyId = '660e8400-e29b-41d4-a716-446655440001';

  const baseBookRecord: LibroRecord = {
    id: bookId,
    isbn: '9780132350884',
    titulo: 'Clean Code',
    subtitulo: null,
    editorial: 'Prentice Hall',
    anioPublicacion: 2008,
    edicion: null,
    idioma: 'Español',
    numeroPaginas: 464,
    descripcion: null,
    portadaUrl: '/images/book-placeholder.svg',
    formato: 'FISICO',
    urlRecursoDigital: null,
    categoriaId: 1,
    costoEstimado: '450.00',
    extraidoDeApi: false,
    registradoPorId: actorId,
    createdAt: new Date('2026-11-29T12:00:00Z'),
    updatedAt: new Date('2026-11-29T12:00:00Z'),
  };

  const baseCopyRecord: EjemplarRecord = {
    id: copyId,
    libroId: bookId,
    codigoInventario: 'BTK-2026-AB12CD',
    signaturaTopografica: 'QA76.73.C153 M37',
    pasillo: 'Pasillo A-2',
    estante: 'Estante 4',
    nivelRepisa: null,
    adquisicion: 'COMPRA',
    fechaAdquisicion: '2026-11-29',
    costoEstimado: null,
    donadorOProveedor: null,
    estado: 'DISPONIBLE',
    observacionesCondicion: null,
    registradoPorId: actorId,
    createdAt: new Date('2026-11-29T12:00:00Z'),
    updatedAt: new Date('2026-11-29T12:00:00Z'),
  };

  const createRepositoryWithMockDb = async (
    mockDb: Record<string, unknown>,
  ): Promise<BooksRepository> => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BooksRepository,
        {
          provide: DRIZZLE_DB,
          useValue: mockDb,
        },
      ],
    }).compile();

    return module.get<BooksRepository>(BooksRepository);
  };

  describe('createBookAndCopiesTransaction', () => {
    it('debe guardar registradoPorId en libros y ejemplares y registrar evento en logs_sistema con IP y User-Agent', async () => {
      const insertedLibros: unknown[] = [];
      const insertedEjemplares: unknown[] = [];
      const insertedLogs: unknown[] = [];

      const txMock = {
        select: jest.fn().mockReturnValue({
          from: jest.fn().mockImplementation((table: unknown) => ({
            where: jest.fn().mockReturnValue({
              limit: jest
                .fn()
                .mockResolvedValue(
                  table === categorias
                    ? [{ id: 1, nombre: 'Tecnología' }]
                    : table === autores
                      ? [{ id: 10, nombreCompleto: 'Robert C. Martin' }]
                      : [],
                ),
            }),
          })),
        }),
        insert: jest.fn().mockImplementation((table: unknown) => ({
          values: jest.fn().mockImplementation((payload: unknown) => {
            if (table === libros) {
              insertedLibros.push(payload);
              return {
                returning: jest.fn().mockResolvedValue([baseBookRecord]),
              };
            }
            if (table === librosAutores) {
              return {
                onConflictDoNothing: jest.fn().mockResolvedValue(undefined),
              };
            }
            if (table === ejemplares) {
              insertedEjemplares.push(payload);
              return {
                returning: jest.fn().mockResolvedValue([baseCopyRecord]),
              };
            }
            if (table === logsSistema) {
              insertedLogs.push(payload);
              return Promise.resolve(undefined);
            }
            return {
              returning: jest.fn().mockResolvedValue([]),
            };
          }),
        })),
      };

      const repo = await createRepositoryWithMockDb({
        transaction: jest.fn(
          async (callback: (tx: typeof txMock) => Promise<unknown>) =>
            callback(txMock),
        ),
      });

      const result = await repo.createBookAndCopiesTransaction({
        book: {
          isbn: '9780132350884',
          titulo: 'Clean Code',
          autor: 'Robert C. Martin',
          editorial: 'Prentice Hall',
          categoria: 'Tecnología',
          anioPublicacion: 2008,
          portadaUrl: null,
        },
        copiesBatch: {
          signaturaTopografica: 'QA76.73.C153 M37',
          pasillo: 'Pasillo A-2',
          estante: 'Estante 4',
          adquisicion: 'COMPRA',
          observacionesCondicion: null,
          codigosInventario: ['BTK-2026-AB12CD'],
        },
        auditoria: {
          usuarioId: actorId,
          rolEnMomento: 'BIBLIOTECARIO',
          direccionIp: '192.168.1.40',
          userAgent: 'BiblioTK-Admin/1.0',
        },
      });

      expect(result.reusedExistingBook).toBe(false);
      expect(result.book.costoEstimado).toBe('450.00');
      expect(insertedLibros).toHaveLength(1);
      expect(insertedLibros[0]).toEqual(
        expect.objectContaining({
          registradoPorId: actorId,
        }),
      );
      expect(insertedEjemplares).toHaveLength(1);
      expect(insertedEjemplares[0]).toEqual([
        expect.objectContaining({
          codigoInventario: 'BTK-2026-AB12CD',
          registradoPorId: actorId,
        }),
      ]);
      expect(insertedLogs).toHaveLength(1);
      expect(insertedLogs[0]).toEqual(
        expect.objectContaining({
          usuarioId: actorId,
          rolEnMomento: 'BIBLIOTECARIO',
          nivel: 'INFO',
          modulo: 'INVENTARIO',
          accion: 'ALTA_LIBRO_INVENTARIO',
          entidadAfectada: 'libros',
          entidadId: bookId,
          direccionIp: '192.168.1.40',
          userAgent: 'BiblioTK-Admin/1.0',
        }),
      );
    });
  });

  describe('updateCopyStatus', () => {
    it('debe registrar un log WARNING en logs_sistema con datosAnteriores y datosNuevos al cambiar estado a BAJA', async () => {
      const updatedCopy: EjemplarRecord = {
        ...baseCopyRecord,
        estado: 'BAJA',
        observacionesCondicion: 'Daño irreversible por humedad',
      };
      const insertedLogs: unknown[] = [];

      const txMock = {
        select: jest.fn().mockReturnValue({
          from: jest.fn().mockReturnValue({
            where: jest.fn().mockReturnValue({
              limit: jest.fn().mockResolvedValue([baseCopyRecord]),
            }),
          }),
        }),
        update: jest.fn().mockReturnValue({
          set: jest.fn().mockReturnValue({
            where: jest.fn().mockReturnValue({
              returning: jest.fn().mockResolvedValue([updatedCopy]),
            }),
          }),
        }),
        insert: jest.fn().mockImplementation((table: unknown) => ({
          values: jest.fn().mockImplementation((payload: unknown) => {
            if (table === logsSistema) {
              insertedLogs.push(payload);
            }
            return Promise.resolve(undefined);
          }),
        })),
      };

      const repo = await createRepositoryWithMockDb({
        transaction: jest.fn(
          async (callback: (tx: typeof txMock) => Promise<unknown>) =>
            callback(txMock),
        ),
      });

      const result = await repo.updateCopyStatus(
        copyId,
        {
          estado: 'BAJA',
          observacionesCondicion: 'Daño irreversible por humedad',
        },
        {
          usuarioId: actorId,
          rolEnMomento: 'ADMIN',
          direccionIp: '10.0.0.88',
          userAgent: 'BiblioTK-Console/2.0',
        },
      );

      expect(result?.estado).toBe('BAJA');
      expect(insertedLogs).toHaveLength(1);
      const logEntry = insertedLogs[0] as {
        usuarioId?: string | null;
        rolEnMomento?: string | null;
        nivel?: string;
        modulo?: string;
        accion?: string;
        entidadAfectada?: string;
        entidadId?: string;
        datosAnteriores?: Record<string, unknown>;
        datosNuevos?: Record<string, unknown>;
        direccionIp?: string | null;
        userAgent?: string | null;
      };
      expect(logEntry.usuarioId).toBe(actorId);
      expect(logEntry.rolEnMomento).toBe('ADMIN');
      expect(logEntry.nivel).toBe('WARNING');
      expect(logEntry.modulo).toBe('INVENTARIO');
      expect(logEntry.accion).toBe('BAJA_EJEMPLAR');
      expect(logEntry.entidadAfectada).toBe('ejemplares');
      expect(logEntry.entidadId).toBe(copyId);
      expect(logEntry.datosAnteriores).toMatchObject({
        estado: 'DISPONIBLE',
      });
      expect(logEntry.datosNuevos).toMatchObject({
        estado: 'BAJA',
        observacionesCondicion: 'Daño irreversible por humedad',
      });
      expect(logEntry.direccionIp).toBe('10.0.0.88');
      expect(logEntry.userAgent).toBe('BiblioTK-Console/2.0');
    });

    it('debe registrar un log WARNING con acción EXTRAVIO_EJEMPLAR al marcar un ejemplar como EXTRAVIADO', async () => {
      const updatedCopy: EjemplarRecord = {
        ...baseCopyRecord,
        estado: 'EXTRAVIADO',
      };
      const insertedLogs: unknown[] = [];

      const txMock = {
        select: jest.fn().mockReturnValue({
          from: jest.fn().mockReturnValue({
            where: jest.fn().mockReturnValue({
              limit: jest.fn().mockResolvedValue([baseCopyRecord]),
            }),
          }),
        }),
        update: jest.fn().mockReturnValue({
          set: jest.fn().mockReturnValue({
            where: jest.fn().mockReturnValue({
              returning: jest.fn().mockResolvedValue([updatedCopy]),
            }),
          }),
        }),
        insert: jest.fn().mockImplementation((table: unknown) => ({
          values: jest.fn().mockImplementation((payload: unknown) => {
            if (table === logsSistema) {
              insertedLogs.push(payload);
            }
            return Promise.resolve(undefined);
          }),
        })),
      };

      const repo = await createRepositoryWithMockDb({
        transaction: jest.fn(
          async (callback: (tx: typeof txMock) => Promise<unknown>) =>
            callback(txMock),
        ),
      });

      await repo.updateCopyStatus(
        copyId,
        { estado: 'EXTRAVIADO' },
        {
          usuarioId: actorId,
          rolEnMomento: 'BIBLIOTECARIO',
          direccionIp: '10.0.0.89',
          userAgent: 'BiblioTK-Console/2.0',
        },
      );

      expect(insertedLogs[0]).toEqual(
        expect.objectContaining({
          nivel: 'WARNING',
          accion: 'EXTRAVIO_EJEMPLAR',
          direccionIp: '10.0.0.89',
          userAgent: 'BiblioTK-Console/2.0',
        }),
      );
    });
  });

  describe('construirCondicionBusquedaInventario', () => {
    it('debe retornar undefined si la búsqueda está vacía', () => {
      expect(construirCondicionBusquedaInventario('   ')).toBeUndefined();
    });

    it('debe incluir búsqueda por código de barras de ejemplar e ISBN sin guiones', () => {
      const dialect = new PgDialect();
      const condicion = construirCondicionBusquedaInventario('BTK-2026-0001');
      expect(condicion).toBeDefined();

      const query = dialect.sqlToQuery(condicion!);
      expect(query.sql).toContain('"ejemplares"."codigo_inventario"');
      expect(query.sql).toContain('REPLACE(');
      expect(query.params).toContain('%btk20260001%');
    });

    it('debe soportar búsqueda multi-palabra insensible a acentos en inventario', () => {
      const dialect = new PgDialect();
      const condicion = construirCondicionBusquedaInventario(
        'programación robert',
      );
      expect(condicion).toBeDefined();

      const query = dialect.sqlToQuery(condicion!);
      expect(query.sql).toContain('TRANSLATE(');
      expect(query.sql).toContain('"libros"."editorial"');
      expect(query.sql).toContain('"categorias"."nombre"');
      expect(query.params).toContain('%programacion%');
      expect(query.params).toContain('%robert%');
    });
  });

  describe('createBookAndCopiesTransaction (ubicaciones por ejemplar y costoEstimado en libro)', () => {
    it('debe actualizar libros.costo_estimado al reutilizar libro existente y asignar ubicaciones distintas por copia', async () => {
      const insertedEjemplares: Array<Array<Record<string, unknown>>> = [];
      const updatedLibrosPayloads: Array<Record<string, unknown>> = [];

      const txMock = {
        select: jest.fn().mockReturnValue({
          from: jest.fn().mockImplementation((table: unknown) => ({
            where: jest.fn().mockReturnValue({
              limit: jest
                .fn()
                .mockResolvedValue(
                  table === categorias
                    ? [{ id: 1, nombre: 'Tecnología' }]
                    : table === libros
                      ? [{ ...baseBookRecord, costoEstimado: '300.00' }]
                      : [],
                ),
            }),
          })),
        }),
        update: jest.fn().mockImplementation((table: unknown) => ({
          set: jest
            .fn()
            .mockImplementation((payload: Record<string, unknown>) => {
              if (table === libros) {
                updatedLibrosPayloads.push(payload);
              }
              return {
                where: jest.fn().mockReturnValue({
                  returning: jest
                    .fn()
                    .mockResolvedValue([
                      { ...baseBookRecord, costoEstimado: '620.00' },
                    ]),
                }),
              };
            }),
        })),
        insert: jest.fn().mockImplementation((table: unknown) => ({
          values: jest.fn().mockImplementation((payload: unknown) => {
            if (table === ejemplares) {
              const rows = payload as Array<Record<string, unknown>>;
              insertedEjemplares.push(rows);
              return {
                returning: jest.fn().mockResolvedValue(
                  rows.map((row, idx) => ({
                    ...baseCopyRecord,
                    id: `660e8400-e29b-41d4-a716-44665544000${idx + 1}`,
                    codigoInventario: String(row.codigoInventario),
                    pasillo: String(row.pasillo),
                    estante: String(row.estante),
                    nivelRepisa: (row.nivelRepisa as string | null) ?? null,
                  })),
                ),
              };
            }
            return Promise.resolve(undefined);
          }),
        })),
      };

      const repo = await createRepositoryWithMockDb({
        transaction: jest.fn(
          async (callback: (tx: typeof txMock) => Promise<unknown>) =>
            callback(txMock),
        ),
      });

      const result = await repo.createBookAndCopiesTransaction({
        book: {
          isbn: '9780132350884',
          titulo: 'Clean Code',
          autor: 'Robert C. Martin',
          editorial: 'Prentice Hall',
          categoria: 'Tecnología',
          anioPublicacion: 2008,
          portadaUrl: null,
          costoEstimado: '620.00',
        },
        copiesBatch: {
          codigosInventario: ['BTK-2026-A1', 'BTK-2026-A2', 'BTK-2026-A3'],
          signaturaTopografica: 'QA76.73.C153 M37',
          pasillo: 'Pasillo A-1',
          estante: 'Estante 1',
          ubicaciones: [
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
              estante: 'Estante 4',
              nivelRepisa: 'Nivel 2',
              signaturaTopografica: 'QA76.73.C153 M37',
            },
          ],
          adquisicion: 'COMPRA',
          observacionesCondicion: null,
        },
      });

      expect(result.reusedExistingBook).toBe(true);
      expect(result.book.costoEstimado).toBe('620.00');
      expect(updatedLibrosPayloads).toHaveLength(1);
      expect(updatedLibrosPayloads[0]).toEqual(
        expect.objectContaining({ costoEstimado: '620.00' }),
      );
      expect(insertedEjemplares[0]).toHaveLength(3);
      expect(insertedEjemplares[0][0]).toEqual(
        expect.objectContaining({
          pasillo: 'Pasillo A-1',
          estante: 'Estante 1',
          nivelRepisa: 'Nivel 1',
          costoEstimado: '620.00',
        }),
      );
      expect(insertedEjemplares[0][2]).toEqual(
        expect.objectContaining({
          pasillo: 'Pasillo B-3',
          estante: 'Estante 4',
          nivelRepisa: 'Nivel 2',
        }),
      );
    });
  });

  describe('findDistinctLocations', () => {
    it('debe consultar ubicaciones físicas agrupadas en una sola consulta SQL', async () => {
      const selectMock = jest.fn().mockReturnValue({
        from: jest.fn().mockReturnValue({
          where: jest.fn().mockReturnValue({
            groupBy: jest.fn().mockReturnValue({
              orderBy: jest.fn().mockResolvedValue([
                {
                  pasillo: 'Pasillo A-1',
                  estante: 'Estante 1',
                  nivelRepisa: 'Nivel A',
                  totalEjemplares: 3,
                },
                {
                  pasillo: 'Pasillo A-1',
                  estante: 'Estante 2',
                  nivelRepisa: null,
                  totalEjemplares: 1,
                },
                {
                  pasillo: 'Pasillo B-2',
                  estante: 'Estante 4',
                  nivelRepisa: 'Nivel B',
                  totalEjemplares: 2,
                },
              ]),
            }),
          }),
        }),
      });

      const repo = await createRepositoryWithMockDb({ select: selectMock });
      const result = await repo.findDistinctLocations();

      expect(selectMock).toHaveBeenCalledTimes(1);
      expect(result.pasillos).toEqual(['Pasillo A-1', 'Pasillo B-2']);
      expect(result.estantes).toEqual(['Estante 1', 'Estante 2', 'Estante 4']);
      expect(result.estantesPorPasillo).toEqual({
        'Pasillo A-1': ['Estante 1', 'Estante 2'],
        'Pasillo B-2': ['Estante 4'],
      });
      expect(result.niveles).toEqual(['Nivel A', 'Nivel B']);
      expect(result.ubicaciones).toHaveLength(3);
    });
  });
});
