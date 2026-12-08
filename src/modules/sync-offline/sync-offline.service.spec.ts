import { BadRequestException, ConflictException } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import type { AuthenticatedUser } from '../../auth/interfaces/jwt-payload.interface';
import type { ColaSincronizacionOfflineRecord } from '../../database/schema';
import { AuditoriaService } from '../auditoria/auditoria.service';
import type {
  PrestamoDetalladoDto,
  ResultadoDevolucionDto,
} from '../prestamos/dto/prestamos-response.dto';
import { PrestamosService } from '../prestamos/prestamos.service';
import {
  SyncOfflineRepository,
  type RegistrarColaSyncInput,
} from './repositories/sync-offline.repository';
import { SyncOfflineService } from './sync-offline.service';

describe('SyncOfflineService', () => {
  let service: SyncOfflineService;
  let syncRepo: jest.Mocked<
    Pick<
      SyncOfflineRepository,
      'findByIdTransaccionLocal' | 'registrarEnCola' | 'findHistorialPaginado'
    >
  >;
  let prestamosService: jest.Mocked<
    Pick<
      PrestamosService,
      | 'registrarPrestamo'
      | 'registrarDevolucionPorId'
      | 'registrarDevolucionPorEjemplar'
      | 'obtenerPrestamoIdPorTransaccionLocal'
    >
  >;
  let auditoriaService: jest.Mocked<Pick<AuditoriaService, 'registrarLog'>>;

  const actorBiblio: AuthenticatedUser = {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'biblio@bibliotk.edu.mx',
    matriculaOIdentificador: 'BIB-001',
    rol: 'BIBLIOTECARIO',
  };

  const buildPrestamoDto = (id: string): PrestamoDetalladoDto => ({
    id,
    estado: 'ACTIVO',
    estatusVigencia: 'EN_TIEMPO',
    fechaPrestamo: '2026-11-29T10:00:00.000Z',
    fechaLimite: '2026-12-13T10:00:00.000Z',
    fechaDevolucionReal: null,
    diasRestantes: 14,
    diasRetraso: 0,
    renovacionesUsadas: 0,
    renovacionesDisponibles: 1,
    puedeRenovarse: false,
    fechaHabilitacionRenovacion: '2026-12-10T10:00:00.000Z',
    motivoNoRenovable:
      'Disponible a partir del 10/12/2026 (últimos 3 días previos al vencimiento).',
    devueltoConDanos: false,
    notasDevolucion: null,
    creadoOffline: true,
    bibliotecarioSalidaId: actorBiblio.id,
    bibliotecarioRecepcionId: null,
    lector: {
      id: '22222222-2222-4222-8222-222222222222',
      matriculaOIdentificador: '20260001',
      nombreCompleto: 'Carlos Eduardo Ramírez',
      email: 'lector@bibliotk.edu.mx',
      carreraOArea: 'Software',
    },
    ejemplar: {
      id: '55555555-5555-4555-8555-555555555555',
      codigoInventario: 'BTK-2026-CC0001',
      signaturaTopografica: 'QA76',
      pasillo: 'A1',
      estante: 'E1',
      estado: 'PRESTADO',
      libroId: '44444444-4444-4444-8444-444444444444',
      titulo: 'Clean Code',
      autor: 'Robert C. Martin',
      isbn: '9780132350884',
      portadaUrl: '/images/book-placeholder.svg',
    },
  });

  const buildDevolucionResultado = (id: string): ResultadoDevolucionDto => ({
    prestamo: {
      ...buildPrestamoDto(id),
      estado: 'DEVUELTO',
      fechaDevolucionReal: '2026-11-29T12:00:00.000Z',
      bibliotecarioRecepcionId: actorBiblio.id,
    },
    multasGeneradas: [],
    mensajeResumen: 'Devolución registrada en tiempo.',
  });

  beforeEach(async () => {
    let colaCounter = 1;

    syncRepo = {
      findByIdTransaccionLocal: jest.fn().mockResolvedValue(undefined),
      registrarEnCola: jest.fn((input: RegistrarColaSyncInput) =>
        Promise.resolve({
          id: `00000000-0000-4000-8000-${String(colaCounter++).padStart(12, '0')}`,
          idTransaccionLocal: input.idTransaccionLocal,
          terminalOrigen: input.terminalOrigen,
          bibliotecarioId: input.bibliotecarioId,
          tipoOperacion: input.tipoOperacion,
          payloadDatos: input.payloadDatos,
          timestampEventoLocal: input.timestampEventoLocal,
          sincronizadoExitosamente: input.sincronizadoExitosamente,
          mensajeErrorConflicto: input.mensajeErrorConflicto,
          createdAt: new Date('2026-11-29T20:00:00.000Z'),
        } satisfies ColaSincronizacionOfflineRecord),
      ),
      findHistorialPaginado: jest.fn(),
    };

    prestamosService = {
      registrarPrestamo: jest.fn(),
      registrarDevolucionPorId: jest.fn(),
      registrarDevolucionPorEjemplar: jest.fn(),
      obtenerPrestamoIdPorTransaccionLocal: jest.fn().mockResolvedValue(null),
    };

    auditoriaService = {
      registrarLog: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SyncOfflineService,
        { provide: SyncOfflineRepository, useValue: syncRepo },
        { provide: PrestamosService, useValue: prestamosService },
        { provide: AuditoriaService, useValue: auditoriaService },
      ],
    }).compile();

    service = module.get<SyncOfflineService>(SyncOfflineService);
  });

  it('debe ordenar cronológicamente por timestampEventoLocal y permitir devolver en el mismo lote un préstamo creado offline', async () => {
    const txPrestamo = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const txDevolucion = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const prestamoCreadoId = '66666666-6666-4666-8666-666666666666';

    const executionOrder: string[] = [];

    prestamosService.registrarPrestamo.mockImplementationOnce(() => {
      executionOrder.push('PRESTAMO');
      return Promise.resolve(buildPrestamoDto(prestamoCreadoId));
    });
    prestamosService.registrarDevolucionPorId.mockImplementationOnce(() => {
      executionOrder.push('DEVOLUCION');
      return Promise.resolve(buildDevolucionResultado(prestamoCreadoId));
    });

    const response = await service.sincronizarLote(
      {
        terminalOrigen: 'MOSTRADOR-PWA-01',
        operaciones: [
          {
            idTransaccionLocal: txDevolucion,
            tipoOperacion: 'DEVOLUCION',
            timestampEventoLocal: '2026-11-29T12:00:00.000Z',
            payload: {
              prestamoIdTransaccionLocal: txPrestamo,
              devueltoConDanos: false,
            },
          },
          {
            idTransaccionLocal: txPrestamo,
            tipoOperacion: 'PRESTAMO',
            timestampEventoLocal: '2026-11-29T10:00:00.000Z',
            payload: {
              identificadorUsuario: '20260001',
              identificadorEjemplar: 'BTK-2026-CC0001',
            },
          },
        ],
      },
      actorBiblio,
    );

    expect(executionOrder).toEqual(['PRESTAMO', 'DEVOLUCION']);
    expect(prestamosService.registrarDevolucionPorId).toHaveBeenCalledWith(
      prestamoCreadoId,
      expect.objectContaining({
        creadoOffline: true,
        idTransaccionLocal: txDevolucion,
        timestampEventoLocal: '2026-11-29T12:00:00.000Z',
      }),
      actorBiblio,
      undefined,
    );
    expect(response.resumen).toEqual({
      totalRecibidas: 2,
      sincronizadas: 2,
      duplicadasOmitidas: 0,
      conflictos: 0,
    });
    expect(response.resultados.map((r) => r.estado)).toEqual([
      'SINCRONIZADO',
      'SINCRONIZADO',
    ]);
    expect(auditoriaService.registrarLog).toHaveBeenCalledWith(
      expect.objectContaining({
        usuarioId: actorBiblio.id,
        rolEnMomento: actorBiblio.rol,
        nivel: 'SYNC_OFFLINE',
        modulo: 'SYNC',
        accion: 'SINCRONIZAR_LOTE_OFFLINE',
      }),
    );
  });

  it('debe garantizar idempotencia por idTransaccionLocal (previo en cola y repetido en el mismo lote)', async () => {
    const txPrevia = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    const txNueva = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    const prestamoPrevioId = '77777777-7777-4777-8777-777777777777';
    const prestamoNuevoId = '88888888-8888-4888-8888-888888888888';

    syncRepo.findByIdTransaccionLocal.mockImplementation((id: string) => {
      if (id === txPrevia) {
        return Promise.resolve({
          id: '99999999-9999-4999-8999-999999999999',
          idTransaccionLocal: txPrevia,
          terminalOrigen: 'MOSTRADOR-PWA-01',
          bibliotecarioId: actorBiblio.id,
          tipoOperacion: 'PRESTAMO',
          payloadDatos: {},
          timestampEventoLocal: new Date('2026-11-29T09:00:00.000Z'),
          sincronizadoExitosamente: true,
          mensajeErrorConflicto: null,
          createdAt: new Date('2026-11-29T09:05:00.000Z'),
        });
      }
      return Promise.resolve(undefined);
    });

    prestamosService.obtenerPrestamoIdPorTransaccionLocal.mockImplementation(
      (id: string) =>
        Promise.resolve(id === txPrevia ? prestamoPrevioId : null),
    );
    prestamosService.registrarPrestamo.mockResolvedValueOnce(
      buildPrestamoDto(prestamoNuevoId),
    );

    const response = await service.sincronizarLote(
      {
        terminalOrigen: 'MOSTRADOR-PWA-01',
        operaciones: [
          {
            idTransaccionLocal: txPrevia,
            tipoOperacion: 'PRESTAMO',
            timestampEventoLocal: '2026-11-29T09:00:00.000Z',
            payload: {
              identificadorUsuario: '20260001',
              identificadorEjemplar: 'BTK-2026-CC0001',
            },
          },
          {
            idTransaccionLocal: txNueva,
            tipoOperacion: 'PRESTAMO',
            timestampEventoLocal: '2026-11-29T10:00:00.000Z',
            payload: {
              identificadorUsuario: '20260001',
              identificadorEjemplar: 'BTK-2026-CC0002',
            },
          },
          {
            idTransaccionLocal: txNueva,
            tipoOperacion: 'PRESTAMO',
            timestampEventoLocal: '2026-11-29T10:00:00.000Z',
            payload: {
              identificadorUsuario: '20260001',
              identificadorEjemplar: 'BTK-2026-CC0002',
            },
          },
        ],
      },
      actorBiblio,
    );

    expect(prestamosService.registrarPrestamo).toHaveBeenCalledTimes(1);
    expect(syncRepo.registrarEnCola).toHaveBeenCalledTimes(1);
    expect(response.resumen).toEqual({
      totalRecibidas: 3,
      sincronizadas: 1,
      duplicadasOmitidas: 2,
      conflictos: 0,
    });
    expect(response.resultados[0].estado).toBe('DUPLICADO_OMITIDO');
    expect(response.resultados[0].prestamoId).toBe(prestamoPrevioId);
    expect(response.resultados[1].estado).toBe('SINCRONIZADO');
    expect(response.resultados[2].estado).toBe('DUPLICADO_OMITIDO');
  });

  it('debe registrar el conflicto en cola_sincronizacion_offline sin abortar el resto del lote', async () => {
    const txConflicto = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    const txExitosa = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
    const prestamoExitosoId = '66666666-6666-4666-8666-666666666666';

    prestamosService.registrarPrestamo
      .mockRejectedValueOnce(
        new ConflictException(
          'El ejemplar "BTK-2026-CC0001" no se encuentra disponible para préstamo.',
        ),
      )
      .mockResolvedValueOnce(buildPrestamoDto(prestamoExitosoId));

    const response = await service.sincronizarLote(
      {
        terminalOrigen: 'MOSTRADOR-PWA-02',
        operaciones: [
          {
            idTransaccionLocal: txConflicto,
            tipoOperacion: 'PRESTAMO',
            timestampEventoLocal: '2026-11-29T10:00:00.000Z',
            payload: {
              identificadorUsuario: '20260001',
              identificadorEjemplar: 'BTK-2026-CC0001',
            },
          },
          {
            idTransaccionLocal: txExitosa,
            tipoOperacion: 'PRESTAMO',
            timestampEventoLocal: '2026-11-29T10:05:00.000Z',
            payload: {
              identificadorUsuario: '20260001',
              identificadorEjemplar: 'BTK-2026-CC0002',
            },
          },
        ],
      },
      actorBiblio,
    );

    expect(response.resumen).toEqual({
      totalRecibidas: 2,
      sincronizadas: 1,
      duplicadasOmitidas: 0,
      conflictos: 1,
    });
    expect(response.resultados[0]).toEqual(
      expect.objectContaining({
        idTransaccionLocal: txConflicto,
        estado: 'CONFLICTO',
        prestamoId: null,
      }),
    );
    expect(response.resultados[1]).toEqual(
      expect.objectContaining({
        idTransaccionLocal: txExitosa,
        estado: 'SINCRONIZADO',
        prestamoId: prestamoExitosoId,
      }),
    );
    expect(syncRepo.registrarEnCola).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        idTransaccionLocal: txConflicto,
        sincronizadoExitosamente: false,
        mensajeErrorConflicto: expect.stringContaining(
          'no se encuentra disponible',
        ) as string,
      }),
    );
  });

  it('debe consultar historial paginado y rechazar rangos fechaDesde > fechaHasta', async () => {
    await expect(
      service.listarHistorial({
        fechaDesde: '2026-11-30T00:00:00.000Z',
        fechaHasta: '2026-11-01T00:00:00.000Z',
      }),
    ).rejects.toThrow(BadRequestException);

    syncRepo.findHistorialPaginado.mockResolvedValueOnce({
      items: [
        {
          registro: {
            id: '00000000-0000-4000-8000-000000000001',
            idTransaccionLocal: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
            terminalOrigen: 'MOSTRADOR-PWA-01',
            bibliotecarioId: actorBiblio.id,
            tipoOperacion: 'PRESTAMO',
            payloadDatos: { identificadorUsuario: '20260001' },
            timestampEventoLocal: new Date('2026-11-29T18:30:00.000Z'),
            sincronizadoExitosamente: true,
            mensajeErrorConflicto: null,
            createdAt: new Date('2026-11-29T19:00:00.000Z'),
          },
          bibliotecario: {
            id: actorBiblio.id,
            nombre: 'Ana',
            apellidos: 'Mendoza',
          },
        },
      ],
      totalItems: 1,
    });

    const historial = await service.listarHistorial({ page: 1, limit: 20 });

    expect(historial.meta.totalItems).toBe(1);
    expect(historial.items[0].bibliotecarioNombre).toBe('Ana Mendoza');
  });
});
