import { ConflictException } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { DRIZZLE_DB } from '../../../database/database.provider';
import {
  ejemplares,
  logsSistema,
  multas,
  prestamos,
  type MultaRecord,
  type PrestamoRecord,
} from '../../../database/schema';
import {
  PrestamosRepository,
  type CrearPrestamoTxInput,
  type DevolverPrestamoTxInput,
} from './prestamos.repository';

describe('PrestamosRepository', () => {
  const basePrestamo: PrestamoRecord = {
    id: '66666666-6666-4666-8666-666666666666',
    usuarioId: '22222222-2222-4222-8222-222222222222',
    ejemplarId: '55555555-5555-4555-8555-555555555555',
    bibliotecarioSalidaId: '11111111-1111-4111-8111-111111111111',
    bibliotecarioRecepcionId: null,
    fechaPrestamo: new Date('2026-11-01T12:00:00Z'),
    fechaLimite: new Date('2026-11-15T12:00:00Z'),
    fechaDevolucionReal: null,
    renovacionesUsadas: 0,
    estado: 'VENCIDO',
    devueltoConDanos: false,
    notasDevolucion: null,
    creadoOffline: false,
    idTransaccionLocal: null,
    fechaSincronizacion: null,
    createdAt: new Date('2026-11-01T12:00:00Z'),
    updatedAt: new Date('2026-11-16T12:00:00Z'),
  };

  const baseCrearInput: CrearPrestamoTxInput = {
    usuarioId: basePrestamo.usuarioId,
    ejemplarId: basePrestamo.ejemplarId,
    bibliotecarioSalidaId: basePrestamo.bibliotecarioSalidaId,
    actorId: '11111111-1111-4111-8111-111111111111',
    actorRol: 'BIBLIOTECARIO',
    fechaPrestamo: new Date('2026-11-29T12:00:00Z'),
    fechaLimite: new Date('2026-12-13T12:00:00Z'),
    creadoOffline: false,
    idTransaccionLocal: null,
    fechaSincronizacion: null,
  };

  const baseDevolverInput: DevolverPrestamoTxInput = {
    prestamoId: basePrestamo.id,
    ejemplarId: basePrestamo.ejemplarId,
    usuarioId: basePrestamo.usuarioId,
    bibliotecarioRecepcionId: '11111111-1111-4111-8111-111111111111',
    actorRol: 'BIBLIOTECARIO',
    fechaDevolucionReal: new Date('2026-11-20T12:00:00Z'),
    devueltoConDanos: false,
    notasDevolucion: null,
    estadoEjemplarDestino: 'DISPONIBLE',
    multasACrear: [
      {
        motivo: 'RETRASO',
        diasRetraso: 5,
        monto: '75.00',
      },
    ],
  };

  const createRepositoryWithMockDb = async (
    mockDb: Record<string, unknown>,
  ): Promise<PrestamosRepository> => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PrestamosRepository,
        {
          provide: DRIZZLE_DB,
          useValue: mockDb,
        },
      ],
    }).compile();

    return module.get<PrestamosRepository>(PrestamosRepository);
  };

  describe('crearPrestamoEnTransaccion (concurrencia)', () => {
    it('debe lanzar ConflictException (409) si el UPDATE atómico del ejemplar no afecta filas', async () => {
      const insertMock = jest.fn();
      const txMock = {
        update: jest.fn().mockImplementation((table: unknown) => {
          if (table === ejemplares) {
            return {
              set: jest.fn().mockReturnValue({
                where: jest.fn().mockReturnValue({
                  returning: jest.fn().mockResolvedValue([]),
                }),
              }),
            };
          }
          throw new Error('Tabla inesperada en update');
        }),
        insert: insertMock,
      };

      const repo = await createRepositoryWithMockDb({
        transaction: jest.fn(
          async (callback: (tx: typeof txMock) => Promise<PrestamoRecord>) =>
            callback(txMock),
        ),
      });

      await expect(
        repo.crearPrestamoEnTransaccion(baseCrearInput),
      ).rejects.toThrow(ConflictException);
      expect(insertMock).not.toHaveBeenCalled();
    });

    it('debe convertir el error PG 23505 (idx_unico_ejemplar_prestado) en ConflictException (409)', async () => {
      const pgUniqueError = Object.assign(
        new Error('duplicate key value violates unique constraint'),
        {
          cause: {
            code: '23505',
            constraint: 'idx_unico_ejemplar_prestado',
          },
        },
      );

      const repo = await createRepositoryWithMockDb({
        transaction: jest.fn().mockRejectedValue(pgUniqueError),
      });

      await expect(
        repo.crearPrestamoEnTransaccion(baseCrearInput),
      ).rejects.toThrow(ConflictException);
    });

    it('debe convertir el error PG 23505 directo de id_transaccion_local en ConflictException (409)', async () => {
      const pgUniqueError = Object.assign(
        new Error('duplicate key value violates unique constraint'),
        {
          code: '23505',
          constraint: 'prestamos_id_transaccion_local_key',
        },
      );

      const repo = await createRepositoryWithMockDb({
        transaction: jest.fn().mockRejectedValue(pgUniqueError),
      });

      await expect(
        repo.crearPrestamoEnTransaccion(baseCrearInput),
      ).rejects.toThrow(
        'La transacción local offline indicada ya fue sincronizada previamente.',
      );
    });
  });

  describe('devolverPrestamoEnTransaccion (evitar doble multa RETRASO)', () => {
    it('debe actualizar la multa RETRASO PENDIENTE existente en lugar de insertar una segunda multa', async () => {
      const multaExistente: MultaRecord = {
        id: '77777777-7777-4777-8777-777777777777',
        prestamoId: basePrestamo.id,
        usuarioId: basePrestamo.usuarioId,
        motivo: 'RETRASO',
        diasRetraso: 3,
        monto: '45.00',
        estado: 'PENDIENTE',
        gestionadaPorId: null,
        folioReciboEfectivo: null,
        justificacionCondonacion: null,
        fechaResolucion: null,
        createdAt: new Date('2026-11-18T00:00:00Z'),
        updatedAt: new Date('2026-11-18T00:00:00Z'),
      };

      const multaActualizada: MultaRecord = {
        ...multaExistente,
        diasRetraso: 5,
        monto: '75.00',
        updatedAt: baseDevolverInput.fechaDevolucionReal,
      };

      const multasInsertCalls: unknown[] = [];
      const logsInsertCalls: unknown[] = [];
      const multasUpdateSetPayloads: unknown[] = [];

      const txMock = {
        select: jest.fn().mockReturnValue({
          from: jest.fn().mockImplementation((table: unknown) => ({
            where: jest.fn().mockReturnValue({
              limit: jest
                .fn()
                .mockResolvedValue(
                  table === prestamos ? [basePrestamo] : [multaExistente],
                ),
            }),
          })),
        }),
        update: jest.fn().mockImplementation((table: unknown) => ({
          set: jest.fn().mockImplementation((payload: unknown) => {
            if (table === multas) {
              multasUpdateSetPayloads.push(payload);
            }
            return {
              where: jest.fn().mockReturnValue({
                returning: jest.fn().mockResolvedValue(
                  table === prestamos
                    ? [
                        {
                          ...basePrestamo,
                          estado: 'DEVUELTO',
                          fechaDevolucionReal:
                            baseDevolverInput.fechaDevolucionReal,
                        },
                      ]
                    : [multaActualizada],
                ),
              }),
            };
          }),
        })),
        insert: jest.fn().mockImplementation((table: unknown) => ({
          values: jest.fn().mockImplementation((payload: unknown) => {
            if (table === multas) {
              multasInsertCalls.push(payload);
            }
            if (table === logsSistema) {
              logsInsertCalls.push(payload);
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

      const result = await repo.devolverPrestamoEnTransaccion({
        ...baseDevolverInput,
        direccionIp: '192.168.100.5',
        userAgent: 'BiblioTK-Desk/1.0',
      });

      expect(multasInsertCalls).toHaveLength(0);
      expect(multasUpdateSetPayloads).toHaveLength(1);
      expect(multasUpdateSetPayloads[0]).toEqual({
        diasRetraso: 5,
        monto: '75.00',
        updatedAt: baseDevolverInput.fechaDevolucionReal,
      });
      expect(logsInsertCalls).toHaveLength(1);
      expect(logsInsertCalls[0]).toEqual(
        expect.objectContaining({
          modulo: 'PRESTAMOS',
          accion: 'REGISTRAR_DEVOLUCION',
          direccionIp: '192.168.100.5',
          userAgent: 'BiblioTK-Desk/1.0',
        }),
      );
      expect(result.multasGeneradas).toEqual([multaActualizada]);
    });

    it('debe insertar una multa RETRASO nueva cuando no existe una multa RETRASO PENDIENTE previa', async () => {
      const multaNueva: MultaRecord = {
        id: '88888888-8888-4888-8888-888888888888',
        prestamoId: basePrestamo.id,
        usuarioId: basePrestamo.usuarioId,
        motivo: 'RETRASO',
        diasRetraso: 5,
        monto: '75.00',
        estado: 'PENDIENTE',
        gestionadaPorId: null,
        folioReciboEfectivo: null,
        justificacionCondonacion: null,
        fechaResolucion: null,
        createdAt: baseDevolverInput.fechaDevolucionReal,
        updatedAt: baseDevolverInput.fechaDevolucionReal,
      };

      const multasInsertCalls: unknown[] = [];

      const txMock = {
        select: jest.fn().mockReturnValue({
          from: jest.fn().mockImplementation((table: unknown) => ({
            where: jest.fn().mockReturnValue({
              limit: jest
                .fn()
                .mockResolvedValue(table === prestamos ? [basePrestamo] : []),
            }),
          })),
        }),
        update: jest.fn().mockImplementation((table: unknown) => ({
          set: jest.fn().mockReturnValue({
            where: jest.fn().mockReturnValue({
              returning: jest.fn().mockResolvedValue(
                table === prestamos
                  ? [
                      {
                        ...basePrestamo,
                        estado: 'DEVUELTO',
                        fechaDevolucionReal:
                          baseDevolverInput.fechaDevolucionReal,
                      },
                    ]
                  : [],
              ),
            }),
          }),
        })),
        insert: jest.fn().mockImplementation((table: unknown) => ({
          values: jest.fn().mockImplementation((payload: unknown) => {
            if (table === multas) {
              multasInsertCalls.push(payload);
              return {
                returning: jest.fn().mockResolvedValue([multaNueva]),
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

      const result =
        await repo.devolverPrestamoEnTransaccion(baseDevolverInput);

      expect(multasInsertCalls).toHaveLength(1);
      expect(result.multasGeneradas).toEqual([multaNueva]);
    });
  });
});
