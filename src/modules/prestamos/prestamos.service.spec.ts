import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import type { AuthenticatedUser } from '../../auth/interfaces/jwt-payload.interface';
import type {
  CredencialQrRecord,
  EjemplarRecord,
  LibroRecord,
  MultaRecord,
  PrestamoRecord,
  UsuarioRecord,
} from '../../database/schema';
import { PrestamosService } from './prestamos.service';
import {
  PrestamosRepository,
  type PrestamoDetalladoRow,
} from './repositories/prestamos.repository';

describe('PrestamosService', () => {
  let service: PrestamosService;
  let repository: jest.Mocked<
    Pick<
      PrestamosRepository,
      | 'marcarPrestamosVencidos'
      | 'findByIdTransaccionLocal'
      | 'findUsuarioByIdentifier'
      | 'getEstadoCirculacionUsuario'
      | 'getConfiguracionParametros'
      | 'findEjemplarByIdentifier'
      | 'crearPrestamoEnTransaccion'
      | 'findDetailedById'
      | 'findPrestamosVigentesByEjemplarIdentifier'
      | 'devolverPrestamoEnTransaccion'
      | 'renovarPrestamoEnTransaccion'
      | 'findPaginated'
      | 'findPrestamosByUsuario'
      | 'findLimiteLibrosUsuario'
      | 'findKpisCirculacion'
    >
  >;

  const bibliotecarioActor: AuthenticatedUser = {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'bibliotecario@bibliotk.utt.edu.mx',
    matriculaOIdentificador: 'BIB-0001',
    rol: 'BIBLIOTECARIO',
  };

  const lectorActor: AuthenticatedUser = {
    id: '22222222-2222-4222-8222-222222222222',
    email: 'lector@bibliotk.utt.edu.mx',
    matriculaOIdentificador: '20260001',
    rol: 'LECTOR',
  };

  const mockLector: UsuarioRecord = {
    id: lectorActor.id,
    matriculaOIdentificador: '20260001',
    nombre: 'Carlos Eduardo',
    apellidos: 'Ramírez Treviño',
    email: 'lector@bibliotk.utt.edu.mx',
    passwordHash: 'hash',
    passwordActualizadoEn: null,
    telefono: '8711000003',
    fotografiaUrl: null,
    carreraOArea: 'Ingeniería en Desarrollo y Gestión de Software',
    rol: 'LECTOR',
    estado: 'ACTIVO',
    limiteLibros: 3,
    diasPrestamo: 14,
    aprobadoPorId: bibliotecarioActor.id,
    fechaAprobacion: new Date('2026-10-01T12:00:00Z'),
    motivoRechazoOSuspension: null,
    aceptoTerminos: true,
    fechaConsentimientoDatos: new Date('2026-10-01T12:00:00Z'),
    ultimoAcceso: null,
    createdAt: new Date('2026-10-01T12:00:00Z'),
    updatedAt: new Date('2026-10-01T12:00:00Z'),
  };

  const mockCredencialQr: CredencialQrRecord = {
    id: '33333333-3333-4333-8333-333333333333',
    usuarioId: mockLector.id,
    qrTokenHash: 'QR-BIBLIOTK-20260001',
    estaActiva: true,
    fechaEmision: new Date('2026-10-01T12:00:00Z'),
    fechaExpiracion: new Date(Date.now() + 1000 * 60 * 60 * 24 * 180),
    updatedAt: new Date('2026-10-01T12:00:00Z'),
  };

  const mockLibro: LibroRecord = {
    id: '44444444-4444-4444-8444-444444444444',
    isbn: '9780132350884',
    titulo: 'Clean Code',
    subtitulo: null,
    editorial: 'Prentice Hall',
    anioPublicacion: 2008,
    edicion: '1ra Edición',
    idioma: 'Español',
    numeroPaginas: 464,
    descripcion: null,
    portadaUrl: 'https://covers.openlibrary.org/b/isbn/9780132350884-L.jpg',
    formato: 'FISICO',
    urlRecursoDigital: null,
    categoriaId: 1,
    costoEstimado: '650.00',
    extraidoDeApi: true,
    registradoPorId: bibliotecarioActor.id,
    createdAt: new Date('2026-10-01T12:00:00Z'),
    updatedAt: new Date('2026-10-01T12:00:00Z'),
  };

  const mockEjemplar: EjemplarRecord = {
    id: '55555555-5555-4555-8555-555555555555',
    libroId: mockLibro.id,
    codigoInventario: 'BTK-2026-CC0001',
    signaturaTopografica: 'QA76.73.C153 M37',
    pasillo: 'Pasillo A-1',
    estante: 'Estante 2',
    nivelRepisa: 'Nivel 1',
    adquisicion: 'COMPRA',
    fechaAdquisicion: '2026-10-01',
    costoEstimado: '650.00',
    donadorOProveedor: 'Prentice Hall',
    estado: 'DISPONIBLE',
    observacionesCondicion: null,
    registradoPorId: bibliotecarioActor.id,
    createdAt: new Date('2026-10-01T12:00:00Z'),
    updatedAt: new Date('2026-10-01T12:00:00Z'),
  };

  const buildMockPrestamoRecord = (
    overrides: Partial<PrestamoRecord> = {},
  ): PrestamoRecord => ({
    id: '66666666-6666-4666-8666-666666666666',
    usuarioId: mockLector.id,
    ejemplarId: mockEjemplar.id,
    bibliotecarioSalidaId: bibliotecarioActor.id,
    bibliotecarioRecepcionId: null,
    fechaPrestamo: new Date(),
    fechaLimite: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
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
    ...overrides,
  });

  beforeEach(async () => {
    repository = {
      marcarPrestamosVencidos: jest.fn().mockResolvedValue(undefined),
      findByIdTransaccionLocal: jest.fn().mockResolvedValue(undefined),
      findUsuarioByIdentifier: jest.fn().mockResolvedValue({
        usuario: mockLector,
        credencialQr: mockCredencialQr,
        resueltoPorQr: true,
      }),
      getEstadoCirculacionUsuario: jest.fn().mockResolvedValue({
        prestamosVigentesCount: 1,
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
      findEjemplarByIdentifier: jest.fn().mockResolvedValue({
        ejemplar: mockEjemplar,
        libro: mockLibro,
        autor: 'Robert C. Martin',
      }),
      crearPrestamoEnTransaccion: jest
        .fn()
        .mockImplementation(() => Promise.resolve(buildMockPrestamoRecord())),
      findDetailedById: jest.fn(),
      findPrestamosVigentesByEjemplarIdentifier: jest.fn(),
      devolverPrestamoEnTransaccion: jest.fn(),
      renovarPrestamoEnTransaccion: jest.fn(),
      findPaginated: jest.fn(),
      findPrestamosByUsuario: jest.fn(),
      findLimiteLibrosUsuario: jest
        .fn()
        .mockResolvedValue(mockLector.limiteLibros),
      findKpisCirculacion: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PrestamosService,
        { provide: PrestamosRepository, useValue: repository },
      ],
    }).compile();

    service = module.get<PrestamosService>(PrestamosService);
  });

  describe('registrarPrestamo (RF-08)', () => {
    it('debe registrar un préstamo exitosamente vinculando QR/matrícula y código de ejemplar', async () => {
      const result = await service.registrarPrestamo(
        {
          identificadorUsuario: 'QR-BIBLIOTK-20260001',
          identificadorEjemplar: 'BTK-2026-CC0001',
        },
        bibliotecarioActor,
        {
          direccionIp: '172.16.0.10',
          userAgent: 'BiblioTK-Kiosk/1.0',
        },
      );

      expect(result.estado).toBe('ACTIVO');
      expect(result.ejemplar.estado).toBe('PRESTADO');
      expect(result.lector.matriculaOIdentificador).toBe('20260001');
      expect(repository.crearPrestamoEnTransaccion).toHaveBeenCalledWith(
        expect.objectContaining({
          usuarioId: mockLector.id,
          ejemplarId: mockEjemplar.id,
          bibliotecarioSalidaId: bibliotecarioActor.id,
          direccionIp: '172.16.0.10',
          userAgent: 'BiblioTK-Kiosk/1.0',
        }),
      );
    });

    it('debe rechazar con ForbiddenException si el lector presenta multas pendientes', async () => {
      repository.getEstadoCirculacionUsuario.mockResolvedValueOnce({
        prestamosVigentesCount: 1,
        prestamosVencidosCount: 0,
        multasPendientesCount: 1,
        montoMultasPendientes: 45,
      });

      await expect(
        service.registrarPrestamo(
          {
            identificadorUsuario: '20260001',
            identificadorEjemplar: 'BTK-2026-CC0001',
          },
          bibliotecarioActor,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('debe rechazar con ConflictException si el lector alcanzó su límite de libros', async () => {
      repository.getEstadoCirculacionUsuario.mockResolvedValueOnce({
        prestamosVigentesCount: 3,
        prestamosVencidosCount: 0,
        multasPendientesCount: 0,
        montoMultasPendientes: 0,
      });

      await expect(
        service.registrarPrestamo(
          {
            identificadorUsuario: '20260001',
            identificadorEjemplar: 'BTK-2026-CC0001',
          },
          bibliotecarioActor,
        ),
      ).rejects.toThrow(ConflictException);
    });

    it('debe rechazar con ConflictException si el ejemplar no está DISPONIBLE', async () => {
      repository.findEjemplarByIdentifier.mockResolvedValueOnce({
        ejemplar: { ...mockEjemplar, estado: 'PRESTADO' },
        libro: mockLibro,
        autor: 'Robert C. Martin',
      });

      await expect(
        service.registrarPrestamo(
          {
            identificadorUsuario: '20260001',
            identificadorEjemplar: 'BTK-2026-CC0001',
          },
          bibliotecarioActor,
        ),
      ).rejects.toThrow(ConflictException);
    });

    it('debe rechazar con ForbiddenException cuando un LECTOR intenta registrar un préstamo directo', async () => {
      await expect(
        service.registrarPrestamo(
          {
            identificadorUsuario: lectorActor.id,
            identificadorEjemplar: 'BTK-2026-CC0001',
          },
          lectorActor,
        ),
      ).rejects.toThrow(ForbiddenException);

      expect(repository.crearPrestamoEnTransaccion).not.toHaveBeenCalled();
    });
  });

  describe('registrarDevolucionPorId (RF-09, RF-14)', () => {
    it('debe procesar devolución en tiempo sin daños y dejar el ejemplar DISPONIBLE sin multas', async () => {
      const prestamoRow: PrestamoDetalladoRow = {
        prestamo: buildMockPrestamoRecord(),
        lector: mockLector,
        ejemplar: { ...mockEjemplar, estado: 'PRESTADO' },
        libro: mockLibro,
        autor: 'Robert C. Martin',
      };
      repository.findDetailedById.mockResolvedValueOnce(prestamoRow);
      repository.devolverPrestamoEnTransaccion.mockResolvedValueOnce({
        prestamo: {
          ...prestamoRow.prestamo,
          estado: 'DEVUELTO',
          fechaDevolucionReal: new Date(),
        },
        multasGeneradas: [],
      });

      const result = await service.registrarDevolucionPorId(
        prestamoRow.prestamo.id,
        { devueltoConDanos: false },
        bibliotecarioActor,
      );

      expect(result.prestamo.estado).toBe('DEVUELTO');
      expect(result.prestamo.ejemplar.estado).toBe('DISPONIBLE');
      expect(result.multasGeneradas).toHaveLength(0);
    });

    it('debe generar multa automática por retraso (RF-14) cuando se devuelve después de fechaLimite', async () => {
      const haceTresDias = new Date(Date.now() - 2.5 * 24 * 60 * 60 * 1000);
      const prestamoVencido = buildMockPrestamoRecord({
        estado: 'VENCIDO',
        fechaLimite: haceTresDias,
      });

      repository.findDetailedById.mockResolvedValueOnce({
        prestamo: prestamoVencido,
        lector: mockLector,
        ejemplar: { ...mockEjemplar, estado: 'PRESTADO' },
        libro: mockLibro,
        autor: 'Robert C. Martin',
      });

      const multaGenerada: MultaRecord = {
        id: '77777777-7777-4777-8777-777777777777',
        prestamoId: prestamoVencido.id,
        usuarioId: mockLector.id,
        motivo: 'RETRASO',
        diasRetraso: 3,
        monto: '45.00',
        estado: 'PENDIENTE',
        gestionadaPorId: null,
        folioReciboEfectivo: null,
        justificacionCondonacion: null,
        fechaResolucion: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      repository.devolverPrestamoEnTransaccion.mockResolvedValueOnce({
        prestamo: {
          ...prestamoVencido,
          estado: 'DEVUELTO',
          fechaDevolucionReal: new Date(),
        },
        multasGeneradas: [multaGenerada],
      });

      const result = await service.registrarDevolucionPorId(
        prestamoVencido.id,
        { devueltoConDanos: false },
        bibliotecarioActor,
      );

      expect(repository.devolverPrestamoEnTransaccion).toHaveBeenCalledWith(
        expect.objectContaining({
          multasACrear: [
            expect.objectContaining({
              motivo: 'RETRASO',
              monto: '45.00',
            }),
          ],
        }),
      );
      expect(result.multasGeneradas).toHaveLength(1);
      expect(result.multasGeneradas[0].monto).toBe(45);
    });

    it('debe exigir notasDevolucion si se marca devueltoConDanos = true', async () => {
      repository.findDetailedById.mockResolvedValueOnce({
        prestamo: buildMockPrestamoRecord(),
        lector: mockLector,
        ejemplar: { ...mockEjemplar, estado: 'PRESTADO' },
        libro: mockLibro,
        autor: 'Robert C. Martin',
      });

      await expect(
        service.registrarDevolucionPorId(
          '66666666-6666-4666-8666-666666666666',
          { devueltoConDanos: true },
          bibliotecarioActor,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('debe rechazar con BadRequestException si montoMultaDano > 0 cuando devueltoConDanos es false', async () => {
      repository.findDetailedById.mockResolvedValueOnce({
        prestamo: buildMockPrestamoRecord(),
        lector: mockLector,
        ejemplar: { ...mockEjemplar, estado: 'PRESTADO' },
        libro: mockLibro,
        autor: 'Robert C. Martin',
      });

      await expect(
        service.registrarDevolucionPorId(
          '66666666-6666-4666-8666-666666666666',
          { devueltoConDanos: false, montoMultaDano: 150 },
          bibliotecarioActor,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('debe incluir advertencia en mensajeResumen si devueltoConDanos es true sin montoMultaDano > 0', async () => {
      const prestamoRow: PrestamoDetalladoRow = {
        prestamo: buildMockPrestamoRecord(),
        lector: mockLector,
        ejemplar: { ...mockEjemplar, estado: 'PRESTADO' },
        libro: mockLibro,
        autor: 'Robert C. Martin',
      };
      repository.findDetailedById.mockResolvedValueOnce(prestamoRow);
      repository.devolverPrestamoEnTransaccion.mockResolvedValueOnce({
        prestamo: {
          ...prestamoRow.prestamo,
          estado: 'DEVUELTO',
          devueltoConDanos: true,
          notasDevolucion: 'Hojas desprendidas en portada.',
          fechaDevolucionReal: new Date(),
        },
        multasGeneradas: [],
      });

      const result = await service.registrarDevolucionPorId(
        prestamoRow.prestamo.id,
        {
          devueltoConDanos: true,
          notasDevolucion: 'Hojas desprendidas en portada.',
        },
        bibliotecarioActor,
      );

      expect(result.multasGeneradas).toHaveLength(0);
      expect(result.mensajeResumen).toContain('Advertencia:');
    });
  });

  describe('registrarDevolucionPorEjemplar', () => {
    it('debe localizar el préstamo vigente por código de inventario o ISBN y procesar la devolución', async () => {
      const prestamoRow: PrestamoDetalladoRow = {
        prestamo: buildMockPrestamoRecord(),
        lector: mockLector,
        ejemplar: { ...mockEjemplar, estado: 'PRESTADO' },
        libro: mockLibro,
        autor: 'Robert C. Martin',
      };
      repository.findPrestamosVigentesByEjemplarIdentifier.mockResolvedValueOnce(
        [prestamoRow],
      );
      repository.devolverPrestamoEnTransaccion.mockResolvedValueOnce({
        prestamo: {
          ...prestamoRow.prestamo,
          estado: 'DEVUELTO',
          fechaDevolucionReal: new Date(),
        },
        multasGeneradas: [],
      });

      const result = await service.registrarDevolucionPorEjemplar(
        {
          identificadorEjemplar: 'BTK-2026-CC0001',
          devueltoConDanos: false,
        },
        bibliotecarioActor,
        { direccionIp: '10.0.0.5', userAgent: 'BiblioTK-Desk/1.0' },
      );

      expect(result.prestamo.estado).toBe('DEVUELTO');
      expect(repository.devolverPrestamoEnTransaccion).toHaveBeenCalledWith(
        expect.objectContaining({
          prestamoId: prestamoRow.prestamo.id,
          direccionIp: '10.0.0.5',
          userAgent: 'BiblioTK-Desk/1.0',
        }),
      );
    });

    it('debe lanzar NotFoundException si no existe préstamo vigente para el ejemplar escaneado', async () => {
      repository.findPrestamosVigentesByEjemplarIdentifier.mockResolvedValueOnce(
        [],
      );

      await expect(
        service.registrarDevolucionPorEjemplar(
          { identificadorEjemplar: 'BTK-INEXISTENTE', devueltoConDanos: false },
          bibliotecarioActor,
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('debe lanzar ConflictException si existen múltiples préstamos vigentes para el mismo ISBN', async () => {
      const prestamoRow: PrestamoDetalladoRow = {
        prestamo: buildMockPrestamoRecord(),
        lector: mockLector,
        ejemplar: { ...mockEjemplar, estado: 'PRESTADO' },
        libro: mockLibro,
        autor: 'Robert C. Martin',
      };
      repository.findPrestamosVigentesByEjemplarIdentifier.mockResolvedValueOnce(
        [prestamoRow, prestamoRow],
      );

      await expect(
        service.registrarDevolucionPorEjemplar(
          { identificadorEjemplar: '9780132350884', devueltoConDanos: false },
          bibliotecarioActor,
        ),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('obtenerPanelLector', () => {
    it('debe respetar el limiteLibros configurado en el usuario aunque tenga 0 préstamos', async () => {
      repository.findPrestamosByUsuario.mockResolvedValueOnce([]);
      repository.findLimiteLibrosUsuario.mockResolvedValueOnce(5);

      const panel = await service.obtenerPanelLector(mockLector.id);

      expect(panel.cupoMaximo).toBe(5);
      expect(panel.prestamosActivosCount).toBe(0);
      expect(panel.prestamosActivos).toHaveLength(0);
    });
  });

  describe('renovarPrestamo (RF-10)', () => {
    it('debe rechazar con 409 ConflictException y código RENOVACION_FUERA_DE_VENTANA si aún faltan más de 3 días para vencer', async () => {
      const fechaLimiteLejana = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
      const fechaHabilitacionEsperada = new Date(
        fechaLimiteLejana.getTime() - 3 * 24 * 60 * 60 * 1000,
      ).toISOString();
      const prestamoTemprano = buildMockPrestamoRecord({
        fechaLimite: fechaLimiteLejana,
        renovacionesUsadas: 0,
      });

      repository.findDetailedById
        .mockResolvedValueOnce({
          prestamo: prestamoTemprano,
          lector: mockLector,
          ejemplar: { ...mockEjemplar, estado: 'PRESTADO' },
          libro: mockLibro,
          autor: 'Robert C. Martin',
        })
        .mockResolvedValueOnce({
          prestamo: prestamoTemprano,
          lector: mockLector,
          ejemplar: { ...mockEjemplar, estado: 'PRESTADO' },
          libro: mockLibro,
          autor: 'Robert C. Martin',
        });

      const detalle = await service.obtenerPrestamoPorId(
        prestamoTemprano.id,
        lectorActor,
      );
      expect(detalle.estatusVigencia).toBe('EN_TIEMPO');
      expect(detalle.puedeRenovarse).toBe(false);
      expect(detalle.fechaHabilitacionRenovacion).toBe(
        fechaHabilitacionEsperada,
      );
      expect(detalle.motivoNoRenovable).toContain('Disponible a partir del');

      let errorCapturado: unknown;
      try {
        await service.renovarPrestamo(prestamoTemprano.id, lectorActor);
      } catch (err: unknown) {
        errorCapturado = err;
      }

      expect(errorCapturado).toBeInstanceOf(ConflictException);
      expect((errorCapturado as ConflictException).getResponse()).toEqual(
        expect.objectContaining({
          code: 'RENOVACION_FUERA_DE_VENTANA',
          fechaHabilitacionRenovacion: fechaHabilitacionEsperada,
        }),
      );
      expect(repository.renovarPrestamoEnTransaccion).not.toHaveBeenCalled();
    });

    it('debe extender fechaLimite e incrementar renovacionesUsadas a 1 cuando está dentro de la ventana POR_VENCER (últimos 3 días)', async () => {
      const fechaLimitePorVencer = new Date(
        Date.now() + 2 * 24 * 60 * 60 * 1000,
      );
      const prestamoInicial = buildMockPrestamoRecord({
        fechaLimite: fechaLimitePorVencer,
        renovacionesUsadas: 0,
      });

      repository.findDetailedById
        .mockResolvedValueOnce({
          prestamo: prestamoInicial,
          lector: mockLector,
          ejemplar: { ...mockEjemplar, estado: 'PRESTADO' },
          libro: mockLibro,
          autor: 'Robert C. Martin',
        })
        .mockResolvedValueOnce({
          prestamo: prestamoInicial,
          lector: mockLector,
          ejemplar: { ...mockEjemplar, estado: 'PRESTADO' },
          libro: mockLibro,
          autor: 'Robert C. Martin',
        });

      repository.renovarPrestamoEnTransaccion.mockImplementationOnce((input) =>
        Promise.resolve({
          ...prestamoInicial,
          fechaLimite: input.nuevaFechaLimite,
          renovacionesUsadas: input.nuevasRenovacionesUsadas,
        }),
      );

      const antes = await service.obtenerPrestamoPorId(
        prestamoInicial.id,
        lectorActor,
      );
      expect(antes.estatusVigencia).toBe('POR_VENCER');
      expect(antes.puedeRenovarse).toBe(true);
      expect(antes.motivoNoRenovable).toBeNull();

      const result = await service.renovarPrestamo(
        prestamoInicial.id,
        lectorActor,
      );

      expect(result.renovacionesUsadas).toBe(1);
      expect(result.renovacionesDisponibles).toBe(0);
      expect(result.puedeRenovarse).toBe(false);
      expect(result.motivoNoRenovable).toBe(
        'Ya utilizaste tu única renovación permitida para este préstamo.',
      );
    });

    it('debe rechazar con ConflictException cuando ya fue renovado 1 vez (MAX_RENOVACIONES = 1)', async () => {
      const prestamoAgotado = buildMockPrestamoRecord({
        fechaLimite: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
        renovacionesUsadas: 1,
      });

      repository.findDetailedById.mockResolvedValueOnce({
        prestamo: prestamoAgotado,
        lector: mockLector,
        ejemplar: { ...mockEjemplar, estado: 'PRESTADO' },
        libro: mockLibro,
        autor: 'Robert C. Martin',
      });

      await expect(
        service.renovarPrestamo(prestamoAgotado.id, lectorActor),
      ).rejects.toThrow(ConflictException);
    });

    it('debe rechazar con ConflictException un préstamo vencido y reflejarlo en PrestamoDetalladoDto', async () => {
      const prestamoVencido = buildMockPrestamoRecord({
        fechaLimite: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
        renovacionesUsadas: 0,
      });

      repository.findDetailedById
        .mockResolvedValueOnce({
          prestamo: prestamoVencido,
          lector: mockLector,
          ejemplar: { ...mockEjemplar, estado: 'PRESTADO' },
          libro: mockLibro,
          autor: 'Robert C. Martin',
        })
        .mockResolvedValueOnce({
          prestamo: prestamoVencido,
          lector: mockLector,
          ejemplar: { ...mockEjemplar, estado: 'PRESTADO' },
          libro: mockLibro,
          autor: 'Robert C. Martin',
        });

      const detalle = await service.obtenerPrestamoPorId(
        prestamoVencido.id,
        lectorActor,
      );
      expect(detalle.estatusVigencia).toBe('VENCIDO');
      expect(detalle.puedeRenovarse).toBe(false);
      expect(detalle.fechaHabilitacionRenovacion).toBeNull();
      expect(detalle.motivoNoRenovable).toBe(
        'El préstamo se encuentra vencido y no puede renovarse.',
      );

      await expect(
        service.renovarPrestamo(prestamoVencido.id, lectorActor),
      ).rejects.toThrow(ConflictException);
    });

    it('debe lanzar NotFoundException si el préstamo no existe', async () => {
      repository.findDetailedById.mockResolvedValueOnce(undefined);

      await expect(
        service.renovarPrestamo(
          '99999999-9999-4999-8999-999999999999',
          lectorActor,
        ),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('Soporte de timestamps locales offline (RF-18..20)', () => {
    it('debe usar timestampEventoLocal como fechaPrestamo y calcular fechaLimite desde esa fecha al crear préstamo offline', async () => {
      const fechaEventoIso = '2026-11-20T15:30:00.000Z';
      const expectedFechaPrestamo = new Date(fechaEventoIso);
      const expectedFechaLimite = new Date(
        expectedFechaPrestamo.getTime() + 14 * 24 * 60 * 60 * 1000,
      );
      const idTx = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

      repository.crearPrestamoEnTransaccion.mockImplementationOnce((input) =>
        Promise.resolve(
          buildMockPrestamoRecord({
            fechaPrestamo: input.fechaPrestamo,
            fechaLimite: input.fechaLimite,
            creadoOffline: input.creadoOffline,
            idTransaccionLocal: input.idTransaccionLocal,
            fechaSincronizacion: input.fechaSincronizacion,
          }),
        ),
      );

      const res = await service.registrarPrestamo(
        {
          identificadorUsuario: mockCredencialQr.qrTokenHash,
          identificadorEjemplar: mockEjemplar.codigoInventario,
          creadoOffline: true,
          idTransaccionLocal: idTx,
          timestampEventoLocal: fechaEventoIso,
        },
        bibliotecarioActor,
      );

      expect(repository.crearPrestamoEnTransaccion).toHaveBeenCalledWith(
        expect.objectContaining({
          fechaPrestamo: expectedFechaPrestamo,
          fechaLimite: expectedFechaLimite,
          creadoOffline: true,
          idTransaccionLocal: idTx,
        }),
      );
      expect(res.fechaPrestamo).toBe(fechaEventoIso);
      expect(res.fechaLimite).toBe(expectedFechaLimite.toISOString());
    });

    it('debe evaluar retraso contra timestampEventoLocal en devoluciones offline y pasar creadoOffline=true', async () => {
      const fechaLimite = new Date('2026-11-25T18:00:00.000Z');
      const fechaDevolucionOffline = '2026-11-24T12:00:00.000Z';
      const prestamoVencidoEnFechaActual = buildMockPrestamoRecord({
        estado: 'VENCIDO',
        fechaPrestamo: new Date('2026-11-11T18:00:00.000Z'),
        fechaLimite,
      });

      repository.findDetailedById.mockResolvedValueOnce({
        prestamo: prestamoVencidoEnFechaActual,
        lector: mockLector,
        ejemplar: { ...mockEjemplar, estado: 'PRESTADO' },
        libro: mockLibro,
        autor: 'Robert C. Martin',
      });

      repository.devolverPrestamoEnTransaccion.mockImplementationOnce((input) =>
        Promise.resolve({
          prestamo: {
            ...prestamoVencidoEnFechaActual,
            estado: 'DEVUELTO',
            fechaDevolucionReal: input.fechaDevolucionReal,
          },
          multasGeneradas: [],
        }),
      );

      const res = await service.registrarDevolucionPorId(
        prestamoVencidoEnFechaActual.id,
        {
          devueltoConDanos: false,
          creadoOffline: true,
          idTransaccionLocal: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
          timestampEventoLocal: fechaDevolucionOffline,
        },
        bibliotecarioActor,
      );

      expect(repository.devolverPrestamoEnTransaccion).toHaveBeenCalledWith(
        expect.objectContaining({
          fechaDevolucionReal: new Date(fechaDevolucionOffline),
          multasACrear: [],
          creadoOffline: true,
        }),
      );
      expect(res.multasGeneradas).toHaveLength(0);
      expect(res.prestamo.fechaDevolucionReal).toBe(fechaDevolucionOffline);
    });
  });

  describe('previsualizarEjemplar()', () => {
    it('debe devolver la vista previa pública de un ejemplar disponible por código de inventario sin datos administrativos', async () => {
      repository.findEjemplarByIdentifier.mockResolvedValueOnce({
        ejemplar: {
          ...mockEjemplar,
          estado: 'DISPONIBLE',
          costoEstimado: '850.00',
          donadorOProveedor: 'Proveedor Interno Confidencial',
          observacionesCondicion: 'Nota interna solo para personal',
        },
        libro: mockLibro,
        autor: 'Robert C. Martin',
        autores: ['Robert C. Martin'],
      });

      const res = await service.previsualizarEjemplar('  BTK-2026-CC0001  ');

      expect(repository.findEjemplarByIdentifier).toHaveBeenCalledWith(
        'BTK-2026-CC0001',
      );
      expect(res).toEqual({
        ejemplarId: mockEjemplar.id,
        libroId: mockLibro.id,
        titulo: mockLibro.titulo,
        autores: ['Robert C. Martin'],
        isbn: mockLibro.isbn,
        portadaUrl: mockLibro.portadaUrl,
        codigoInventario: mockEjemplar.codigoInventario,
        signaturaTopografica: mockEjemplar.signaturaTopografica,
        pasillo: mockEjemplar.pasillo,
        estante: mockEjemplar.estante,
        nivelRepisa: mockEjemplar.nivelRepisa,
        estado: 'DISPONIBLE',
        disponibleParaPrestamo: true,
      });

      const rawResponse = res as unknown as Record<string, unknown>;
      expect(rawResponse['costoEstimado']).toBeUndefined();
      expect(rawResponse['donadorOProveedor']).toBeUndefined();
      expect(rawResponse['observacionesCondicion']).toBeUndefined();
      expect(rawResponse['adquisicion']).toBeUndefined();
      expect(rawResponse['registradoPorId']).toBeUndefined();
    });

    it('debe resolver vista previa por ISBN con múltiples autores y portada placeholder cuando portadaUrl es null', async () => {
      repository.findEjemplarByIdentifier.mockResolvedValueOnce({
        ejemplar: { ...mockEjemplar, estado: 'DISPONIBLE' },
        libro: { ...mockLibro, portadaUrl: null },
        autor: 'Erich Gamma, Richard Helm, Ralph Johnson, John Vlissides',
        autores: [
          'Erich Gamma',
          'Richard Helm',
          'Ralph Johnson',
          'John Vlissides',
        ],
      });

      const res = await service.previsualizarEjemplar('978-0-13-235088-4');

      expect(res.autores).toEqual([
        'Erich Gamma',
        'Richard Helm',
        'Ralph Johnson',
        'John Vlissides',
      ]);
      expect(res.portadaUrl).toBe('/images/book-placeholder.svg');
      expect(res.disponibleParaPrestamo).toBe(true);
    });

    it('debe lanzar BadRequestException cuando el código está vacío', async () => {
      await expect(service.previsualizarEjemplar('   ')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('debe lanzar NotFoundException cuando no existe ningún ejemplar o libro con el código/ISBN', async () => {
      repository.findEjemplarByIdentifier.mockResolvedValueOnce(undefined);

      await expect(
        service.previsualizarEjemplar('BTK-INEXISTENTE'),
      ).rejects.toThrow(NotFoundException);
    });

    it.each([
      ['PRESTADO', 'prestado'],
      ['SOLO_SALA', 'SOLO_SALA'],
      ['EN_REPARACION', 'EN_REPARACION'],
      ['EXTRAVIADO', 'EXTRAVIADO'],
      ['BAJA', 'BAJA'],
    ] as const)(
      'debe lanzar ConflictException descriptivo cuando el ejemplar está en estado %s',
      async (estadoNoDisponible, textoEsperado) => {
        repository.findEjemplarByIdentifier.mockResolvedValueOnce({
          ejemplar: { ...mockEjemplar, estado: estadoNoDisponible },
          libro: mockLibro,
          autor: 'Robert C. Martin',
        });

        await expect(
          service.previsualizarEjemplar(mockEjemplar.codigoInventario),
        ).rejects.toThrow(ConflictException);

        repository.findEjemplarByIdentifier.mockResolvedValueOnce({
          ejemplar: { ...mockEjemplar, estado: estadoNoDisponible },
          libro: mockLibro,
          autor: 'Robert C. Martin',
        });

        await expect(
          service.previsualizarEjemplar(mockEjemplar.codigoInventario),
        ).rejects.toThrow(textoEsperado);
      },
    );
  });
});
