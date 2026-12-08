import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import type { AuthenticatedUser } from '../../auth/interfaces/jwt-payload.interface';
import type {
  EjemplarRecord,
  LibroRecord,
  PrestamoRecord,
  SolicitudAutoprestamoEjemplarRecord,
  SolicitudAutoprestamoRecord,
  UsuarioRecord,
} from '../../database/schema';
import { PrestamosService } from '../prestamos/prestamos.service';
import { PrestamosRepository } from '../prestamos/repositories/prestamos.repository';
import { AutoprestamoService } from './autoprestamo.service';
import {
  AutoprestamoRepository,
  type SolicitudAutoprestamoDetalladaRow,
} from './repositories/autoprestamo.repository';

describe('AutoprestamoService', () => {
  let service: AutoprestamoService;
  let autoprestamoRepository: jest.Mocked<
    Pick<
      AutoprestamoRepository,
      | 'expirarSolicitudesVencidas'
      | 'crearSolicitudEnTransaccion'
      | 'findSolicitudDetalladaById'
      | 'findSolicitudesPendientes'
      | 'findSolicitudesByUsuario'
      | 'autorizarSolicitudEnTransaccion'
      | 'cancelarSolicitudEnTransaccion'
    >
  >;
  let prestamosRepository: jest.Mocked<
    Pick<
      PrestamosRepository,
      | 'marcarPrestamosVencidos'
      | 'findUsuarioByIdentifier'
      | 'getEstadoCirculacionUsuario'
      | 'getConfiguracionParametros'
      | 'findEjemplarByIdentifier'
      | 'crearPrestamoEnTransaccion'
    >
  >;

  const lectorActor: AuthenticatedUser = {
    id: '22222222-2222-4222-8222-222222222222',
    email: 'lector@bibliotk.utt.edu.mx',
    matriculaOIdentificador: '20260001',
    rol: 'LECTOR',
  };

  const biblioActor: AuthenticatedUser = {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'bibliotecario@bibliotk.utt.edu.mx',
    matriculaOIdentificador: 'BIB-0001',
    rol: 'BIBLIOTECARIO',
  };

  const mockLector: UsuarioRecord = {
    id: lectorActor.id,
    matriculaOIdentificador: '20260001',
    nombre: 'Carlos Eduardo',
    apellidos: 'Ramírez Treviño',
    email: lectorActor.email,
    passwordHash: 'hash',
    passwordActualizadoEn: null,
    telefono: null,
    fotografiaUrl: null,
    carreraOArea: 'Software',
    rol: 'LECTOR',
    estado: 'ACTIVO',
    limiteLibros: 3,
    diasPrestamo: 14,
    aprobadoPorId: biblioActor.id,
    fechaAprobacion: new Date('2026-10-01T12:00:00Z'),
    motivoRechazoOSuspension: null,
    aceptoTerminos: true,
    fechaConsentimientoDatos: new Date('2026-10-01T12:00:00Z'),
    ultimoAcceso: null,
    createdAt: new Date('2026-10-01T12:00:00Z'),
    updatedAt: new Date('2026-10-01T12:00:00Z'),
  };

  const mockLibro: LibroRecord = {
    id: '44444444-4444-4444-8444-444444444444',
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
    extraidoDeApi: true,
    registradoPorId: biblioActor.id,
    createdAt: new Date('2026-10-01T12:00:00Z'),
    updatedAt: new Date('2026-10-01T12:00:00Z'),
  };

  const buildEjemplar = (idSuffix: string, codigo: string): EjemplarRecord => ({
    id: `55555555-5555-4555-8555-55555555555${idSuffix}`,
    libroId: mockLibro.id,
    codigoInventario: codigo,
    signaturaTopografica: 'QA76',
    pasillo: 'Pasillo A-1',
    estante: 'Estante 2',
    nivelRepisa: null,
    adquisicion: 'COMPRA',
    fechaAdquisicion: '2026-10-01',
    costoEstimado: '450.00',
    donadorOProveedor: null,
    estado: 'DISPONIBLE',
    observacionesCondicion: null,
    registradoPorId: biblioActor.id,
    createdAt: new Date('2026-10-01T12:00:00Z'),
    updatedAt: new Date('2026-10-01T12:00:00Z'),
  });

  const ejemplar1 = buildEjemplar('1', 'BTK-2026-CC0001');
  const ejemplar2 = buildEjemplar('2', 'BTK-2026-CC0002');

  const buildSolicitudDetallada = (
    overrides?: Partial<SolicitudAutoprestamoRecord>,
  ): SolicitudAutoprestamoDetalladaRow => {
    const solicitud: SolicitudAutoprestamoRecord = {
      id: '770e8400-e29b-41d4-a716-446655440000',
      folio: 'AP-A1B2C3D4',
      usuarioId: lectorActor.id,
      bibliotecarioAutorizadorId: null,
      estado: 'PENDIENTE',
      expiraEn: new Date(Date.now() + 30 * 60_000),
      autorizadaEn: null,
      canceladaEn: null,
      motivoCancelacion: null,
      createdAt: new Date('2026-12-06T22:00:00Z'),
      updatedAt: new Date('2026-12-06T22:00:00Z'),
      ...overrides,
    };

    const detalles: SolicitudAutoprestamoEjemplarRecord[] = [
      {
        id: '880e8400-e29b-41d4-a716-446655440001',
        solicitudId: solicitud.id,
        ejemplarId: ejemplar1.id,
        autorizado: solicitud.estado === 'AUTORIZADA',
        prestamoId:
          solicitud.estado === 'AUTORIZADA'
            ? '990e8400-e29b-41d4-a716-446655440001'
            : null,
        createdAt: solicitud.createdAt,
      },
      {
        id: '880e8400-e29b-41d4-a716-446655440002',
        solicitudId: solicitud.id,
        ejemplarId: ejemplar2.id,
        autorizado: false,
        prestamoId: null,
        createdAt: solicitud.createdAt,
      },
    ];

    return {
      solicitud,
      lector: mockLector,
      ejemplares: [
        {
          detalle: detalles[0],
          ejemplar: ejemplar1,
          libro: mockLibro,
          autor: 'Robert C. Martin',
        },
        {
          detalle: detalles[1],
          ejemplar: ejemplar2,
          libro: mockLibro,
          autor: 'Robert C. Martin',
        },
      ],
    };
  };

  beforeEach(async () => {
    autoprestamoRepository = {
      expirarSolicitudesVencidas: jest.fn().mockResolvedValue(0),
      crearSolicitudEnTransaccion: jest
        .fn()
        .mockResolvedValue(buildSolicitudDetallada().solicitud),
      findSolicitudDetalladaById: jest
        .fn()
        .mockResolvedValue(buildSolicitudDetallada()),
      findSolicitudesPendientes: jest
        .fn()
        .mockResolvedValue([buildSolicitudDetallada()]),
      findSolicitudesByUsuario: jest
        .fn()
        .mockResolvedValue([buildSolicitudDetallada()]),
      autorizarSolicitudEnTransaccion: jest.fn(),
      cancelarSolicitudEnTransaccion: jest.fn(),
    };

    prestamosRepository = {
      marcarPrestamosVencidos: jest.fn().mockResolvedValue(undefined),
      findUsuarioByIdentifier: jest.fn().mockResolvedValue({
        usuario: mockLector,
        credencialQr: {
          id: '33333333-3333-4333-8333-333333333333',
          usuarioId: mockLector.id,
          qrTokenHash: 'QR-BIBLIOTK-20260001',
          estaActiva: true,
          fechaEmision: new Date('2026-10-01T12:00:00Z'),
          fechaExpiracion: new Date(Date.now() + 86_400_000 * 30),
          updatedAt: new Date('2026-10-01T12:00:00Z'),
        },
        resueltoPorQr: false,
      }),
      getEstadoCirculacionUsuario: jest.fn().mockResolvedValue({
        prestamosVigentesCount: 0,
        prestamosVencidosCount: 0,
        multasPendientesCount: 0,
        montoMultasPendientes: 0,
      }),
      getConfiguracionParametros: jest.fn().mockResolvedValue({
        montoMultaDiaria: 15,
        diasPrestamoDefault: 14,
        maxLibrosDefault: 3,
        maxRenovaciones: 1,
      }),
      findEjemplarByIdentifier: jest
        .fn()
        .mockImplementation((codigo: string) => {
          if (codigo === ejemplar1.codigoInventario) {
            return Promise.resolve({
              ejemplar: ejemplar1,
              libro: mockLibro,
              autor: 'Robert C. Martin',
            });
          }
          if (codigo === ejemplar2.codigoInventario) {
            return Promise.resolve({
              ejemplar: ejemplar2,
              libro: mockLibro,
              autor: 'Robert C. Martin',
            });
          }
          return Promise.resolve(undefined);
        }),
      crearPrestamoEnTransaccion: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AutoprestamoService,
        PrestamosService,
        { provide: AutoprestamoRepository, useValue: autoprestamoRepository },
        { provide: PrestamosRepository, useValue: prestamosRepository },
      ],
    }).compile();

    service = module.get<AutoprestamoService>(AutoprestamoService);
  });

  describe('crearSolicitud', () => {
    it('debe crear solicitud PENDIENTE con folio AP-... sin crear filas en prestamos', async () => {
      const result = await service.crearSolicitud(
        { ejemplares: ['BTK-2026-CC0001', 'BTK-2026-CC0002'] },
        lectorActor,
      );

      expect(result.estado).toBe('PENDIENTE');
      expect(result.folio).toMatch(/^AP-[A-F0-9]{8}$/);
      expect(
        autoprestamoRepository.crearSolicitudEnTransaccion,
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          usuarioId: lectorActor.id,
          ejemplarIds: [ejemplar1.id, ejemplar2.id],
          folio: expect.stringMatching(/^AP-[A-F0-9]{8}$/) as string,
        }),
      );
      expect(
        prestamosRepository.crearPrestamoEnTransaccion,
      ).not.toHaveBeenCalled();
    });

    it('debe rechazar con ForbiddenException si el lector tiene multas pendientes', async () => {
      prestamosRepository.getEstadoCirculacionUsuario.mockResolvedValueOnce({
        prestamosVigentesCount: 0,
        prestamosVencidosCount: 0,
        multasPendientesCount: 1,
        montoMultasPendientes: 45,
      });

      await expect(
        service.crearSolicitud(
          { ejemplares: ['BTK-2026-CC0001'] },
          lectorActor,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('debe rechazar con ConflictException si excede el cupo disponible o ejemplar no está DISPONIBLE', async () => {
      prestamosRepository.getEstadoCirculacionUsuario.mockResolvedValueOnce({
        prestamosVigentesCount: 2,
        prestamosVencidosCount: 0,
        multasPendientesCount: 0,
        montoMultasPendientes: 0,
      });

      await expect(
        service.crearSolicitud(
          { ejemplares: ['BTK-2026-CC0001', 'BTK-2026-CC0002'] },
          lectorActor,
        ),
      ).rejects.toThrow(ConflictException);

      prestamosRepository.findEjemplarByIdentifier.mockResolvedValueOnce({
        ejemplar: { ...ejemplar1, estado: 'PRESTADO' },
        libro: mockLibro,
        autor: 'Robert C. Martin',
      });

      await expect(
        service.crearSolicitud(
          { ejemplares: ['BTK-2026-CC0001'] },
          lectorActor,
        ),
      ).rejects.toThrow(ConflictException);
    });

    it('debe rechazar con NotFoundException si algún ejemplar no existe', async () => {
      await expect(
        service.crearSolicitud({ ejemplares: ['BTK-NO-EXISTE'] }, lectorActor),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('autorizarSolicitud', () => {
    it('debe crear préstamos activos con bibliotecarioSalidaId para el subconjunto confirmado', async () => {
      const prestamoCreado: PrestamoRecord = {
        id: '990e8400-e29b-41d4-a716-446655440001',
        usuarioId: lectorActor.id,
        ejemplarId: ejemplar1.id,
        bibliotecarioSalidaId: biblioActor.id,
        bibliotecarioRecepcionId: null,
        fechaPrestamo: new Date(),
        fechaLimite: new Date(Date.now() + 14 * 86_400_000),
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

      const autorizadaRow = buildSolicitudDetallada({
        estado: 'AUTORIZADA',
        bibliotecarioAutorizadorId: biblioActor.id,
        autorizadaEn: new Date(),
      });

      autoprestamoRepository.findSolicitudDetalladaById
        .mockResolvedValueOnce(buildSolicitudDetallada())
        .mockResolvedValueOnce(autorizadaRow);

      autoprestamoRepository.autorizarSolicitudEnTransaccion.mockResolvedValueOnce(
        {
          solicitud: autorizadaRow.solicitud,
          prestamosCreados: [prestamoCreado],
        },
      );

      const result = await service.autorizarSolicitud(
        autorizadaRow.solicitud.id,
        { ejemplarIds: [ejemplar1.id] },
        biblioActor,
      );

      expect(
        autoprestamoRepository.autorizarSolicitudEnTransaccion,
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          bibliotecarioId: biblioActor.id,
          ejemplarIds: [ejemplar1.id],
        }),
      );
      expect(result.solicitud.estado).toBe('AUTORIZADA');
      expect(result.prestamos).toHaveLength(1);
      expect(result.prestamos[0].bibliotecarioSalidaId).toBe(biblioActor.id);
      expect(result.prestamos[0].estado).toBe('ACTIVO');
    });

    it('debe rechazar con 409 Conflict solicitudes EXPIRADA, CANCELADA o AUTORIZADA', async () => {
      for (const estado of ['EXPIRADA', 'CANCELADA', 'AUTORIZADA'] as const) {
        autoprestamoRepository.findSolicitudDetalladaById.mockResolvedValueOnce(
          buildSolicitudDetallada({ estado }),
        );

        await expect(
          service.autorizarSolicitud(
            '770e8400-e29b-41d4-a716-446655440000',
            {},
            biblioActor,
          ),
        ).rejects.toThrow(ConflictException);
      }
    });

    it('debe rechazar con BadRequestException si ejemplarIds incluye un UUID ajeno a la solicitud', async () => {
      await expect(
        service.autorizarSolicitud(
          '770e8400-e29b-41d4-a716-446655440000',
          { ejemplarIds: ['55555555-5555-4555-8555-999999999999'] },
          biblioActor,
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('cancelarSolicitud', () => {
    it('debe permitir cancelar al lector propietario o al bibliotecario y rechazar a otro lector', async () => {
      const canceladaRow = buildSolicitudDetallada({
        estado: 'CANCELADA',
        canceladaEn: new Date(),
        motivoCancelacion: 'Ya no se requiere',
      });
      autoprestamoRepository.findSolicitudDetalladaById
        .mockResolvedValueOnce(buildSolicitudDetallada())
        .mockResolvedValueOnce(canceladaRow);

      const res = await service.cancelarSolicitud(
        canceladaRow.solicitud.id,
        { motivo: 'Ya no se requiere' },
        lectorActor,
      );
      expect(res.estado).toBe('CANCELADA');

      const otroLector: AuthenticatedUser = {
        ...lectorActor,
        id: '99999999-9999-4999-8999-999999999999',
      };
      await expect(
        service.cancelarSolicitud(canceladaRow.solicitud.id, {}, otroLector),
      ).rejects.toThrow(ForbiddenException);
    });
  });
});
