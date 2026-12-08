import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { DRIZZLE_DB } from '../../../database/database.provider';
import {
  ejemplares,
  logsSistema,
  prestamos,
  solicitudesAutoprestamo,
  solicitudesAutoprestamoEjemplares,
  type EjemplarRecord,
  type PrestamoRecord,
  type SolicitudAutoprestamoRecord,
} from '../../../database/schema';
import { AutoprestamoRepository } from './autoprestamo.repository';

describe('AutoprestamoRepository', () => {
  const solicitudId = '770e8400-e29b-41d4-a716-446655440000';
  const usuarioId = '22222222-2222-4222-8222-222222222222';
  const bibliotecarioId = '11111111-1111-4111-8111-111111111111';
  const ejemplarId1 = '55555555-5555-4555-8555-555555555551';
  const ejemplarId2 = '55555555-5555-4555-8555-555555555552';

  const baseSolicitud: SolicitudAutoprestamoRecord = {
    id: solicitudId,
    folio: 'AP-A1B2C3D4',
    usuarioId,
    bibliotecarioAutorizadorId: null,
    estado: 'PENDIENTE',
    expiraEn: new Date(Date.now() + 30 * 60_000),
    autorizadaEn: null,
    canceladaEn: null,
    motivoCancelacion: null,
    createdAt: new Date('2026-12-06T22:00:00Z'),
    updatedAt: new Date('2026-12-06T22:00:00Z'),
  };

  const baseEjemplar: EjemplarRecord = {
    id: ejemplarId1,
    libroId: '44444444-4444-4444-8444-444444444444',
    codigoInventario: 'BTK-2026-CC0001',
    signaturaTopografica: 'QA76',
    pasillo: 'A1',
    estante: 'E1',
    nivelRepisa: null,
    adquisicion: 'COMPRA',
    fechaAdquisicion: '2026-10-01',
    costoEstimado: '450.00',
    donadorOProveedor: null,
    estado: 'DISPONIBLE',
    observacionesCondicion: null,
    registradoPorId: null,
    createdAt: new Date('2026-10-01T12:00:00Z'),
    updatedAt: new Date('2026-10-01T12:00:00Z'),
  };

  const createRepo = async (
    mockDb: Record<string, unknown>,
  ): Promise<AutoprestamoRepository> => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AutoprestamoRepository,
        { provide: DRIZZLE_DB, useValue: mockDb },
      ],
    }).compile();

    return module.get<AutoprestamoRepository>(AutoprestamoRepository);
  };

  describe('autorizarSolicitudEnTransaccion', () => {
    it('debe marcar ejemplares como PRESTADO, insertar préstamos con bibliotecarioSalidaId y pasar solicitud a AUTORIZADA', async () => {
      const insertedPrestamos: Array<Record<string, unknown>> = [];
      const insertedLogs: Array<Record<string, unknown>> = [];
      const updatedTablas: unknown[] = [];

      let prestamoSeq = 0;

      const txMock = {
        select: jest.fn().mockReturnValue({
          from: jest.fn().mockReturnValue({
            where: jest.fn().mockReturnValue({
              limit: jest.fn().mockResolvedValue([baseSolicitud]),
            }),
          }),
        }),
        update: jest.fn().mockImplementation((table: unknown) => {
          updatedTablas.push(table);
          return {
            set: jest.fn().mockReturnValue({
              where: jest.fn().mockReturnValue({
                returning: jest.fn().mockImplementation(() => {
                  if (table === ejemplares) {
                    return Promise.resolve([
                      { ...baseEjemplar, estado: 'PRESTADO' },
                    ]);
                  }
                  if (table === solicitudesAutoprestamo) {
                    return Promise.resolve([
                      {
                        ...baseSolicitud,
                        estado: 'AUTORIZADA',
                        bibliotecarioAutorizadorId: bibliotecarioId,
                        autorizadaEn: new Date(),
                      },
                    ]);
                  }
                  return Promise.resolve([]);
                }),
              }),
            }),
          };
        }),
        insert: jest.fn().mockImplementation((table: unknown) => ({
          values: jest
            .fn()
            .mockImplementation((payload: Record<string, unknown>) => {
              if (table === prestamos) {
                insertedPrestamos.push(payload);
                prestamoSeq += 1;
                const created: PrestamoRecord = {
                  id: `88888888-8888-4888-8888-88888888888${prestamoSeq}`,
                  usuarioId: String(payload.usuarioId),
                  ejemplarId: String(payload.ejemplarId),
                  bibliotecarioSalidaId: String(payload.bibliotecarioSalidaId),
                  bibliotecarioRecepcionId: null,
                  fechaPrestamo: payload.fechaPrestamo as Date,
                  fechaLimite: payload.fechaLimite as Date,
                  fechaDevolucionReal: null,
                  renovacionesUsadas: 0,
                  estado: 'ACTIVO',
                  devueltoConDanos: false,
                  notasDevolucion: null,
                  creadoOffline: false,
                  idTransaccionLocal: null,
                  fechaSincronizacion: null,
                  createdAt: new Date(),
                  updatedAt: new Date(),
                };
                return {
                  returning: jest.fn().mockResolvedValue([created]),
                };
              }
              if (table === logsSistema) {
                insertedLogs.push(payload);
                return Promise.resolve(undefined);
              }
              return { returning: jest.fn().mockResolvedValue([]) };
            }),
        })),
      };

      const repo = await createRepo({
        transaction: jest.fn(
          async (cb: (tx: typeof txMock) => Promise<unknown>) => cb(txMock),
        ),
      });

      const ahora = new Date();
      const limite = new Date(ahora.getTime() + 14 * 86_400_000);
      const result = await repo.autorizarSolicitudEnTransaccion({
        solicitudId,
        bibliotecarioId,
        actorRol: 'BIBLIOTECARIO',
        ejemplarIds: [ejemplarId1, ejemplarId2],
        fechaPrestamo: ahora,
        fechaLimite: limite,
        direccionIp: '127.0.0.1',
        userAgent: 'Jest/1.0',
      });

      expect(result.solicitud.estado).toBe('AUTORIZADA');
      expect(result.prestamosCreados).toHaveLength(2);
      expect(insertedPrestamos[0]).toEqual(
        expect.objectContaining({
          usuarioId,
          ejemplarId: ejemplarId1,
          bibliotecarioSalidaId: bibliotecarioId,
          estado: 'ACTIVO',
        }),
      );
      expect(updatedTablas).toContain(solicitudesAutoprestamoEjemplares);
      expect(insertedLogs[0]).toEqual(
        expect.objectContaining({
          accion: 'AUTORIZAR_SOLICITUD_AUTOPRESTAMO',
          entidadAfectada: 'solicitudes_autoprestamo',
          entidadId: solicitudId,
        }),
      );
    });

    it('debe lanzar ConflictException si algún ejemplar dejó de estar DISPONIBLE durante la transacción', async () => {
      const txMock = {
        select: jest.fn().mockReturnValue({
          from: jest.fn().mockReturnValue({
            where: jest.fn().mockReturnValue({
              limit: jest.fn().mockResolvedValue([baseSolicitud]),
            }),
          }),
        }),
        update: jest.fn().mockImplementation(() => ({
          set: jest.fn().mockReturnValue({
            where: jest.fn().mockReturnValue({
              returning: jest.fn().mockResolvedValue([]),
            }),
          }),
        })),
        insert: jest.fn(),
      };

      const repo = await createRepo({
        transaction: jest.fn(
          async (cb: (tx: typeof txMock) => Promise<unknown>) => cb(txMock),
        ),
      });

      await expect(
        repo.autorizarSolicitudEnTransaccion({
          solicitudId,
          bibliotecarioId,
          actorRol: 'BIBLIOTECARIO',
          ejemplarIds: [ejemplarId1],
          fechaPrestamo: new Date(),
          fechaLimite: new Date(Date.now() + 86_400_000),
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('debe lanzar NotFoundException si la solicitud no existe en transacción', async () => {
      const txMock = {
        select: jest.fn().mockReturnValue({
          from: jest.fn().mockReturnValue({
            where: jest.fn().mockReturnValue({
              limit: jest.fn().mockResolvedValue([]),
            }),
          }),
        }),
      };

      const repo = await createRepo({
        transaction: jest.fn(
          async (cb: (tx: typeof txMock) => Promise<unknown>) => cb(txMock),
        ),
      });

      await expect(
        repo.autorizarSolicitudEnTransaccion({
          solicitudId,
          bibliotecarioId,
          actorRol: 'BIBLIOTECARIO',
          ejemplarIds: [ejemplarId1],
          fechaPrestamo: new Date(),
          fechaLimite: new Date(Date.now() + 86_400_000),
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
