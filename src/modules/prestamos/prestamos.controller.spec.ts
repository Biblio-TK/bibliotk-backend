import { Test, type TestingModule } from '@nestjs/testing';
import { ROLES_KEY } from '../../auth/decorators/roles.decorator';
import type { AuthenticatedUser } from '../../auth/interfaces/jwt-payload.interface';
import type {
  KpisCirculacionDto,
  PaginatedPrestamosResponseDto,
  PanelLectorPrestamosDto,
  PrestamoDetalladoDto,
  PreviewEjemplarPrestamoDto,
  ResultadoDevolucionDto,
} from './dto/prestamos-response.dto';
import { PrestamosController } from './prestamos.controller';
import { PrestamosService } from './prestamos.service';

describe('PrestamosController', () => {
  let controller: PrestamosController;
  let service: jest.Mocked<
    Pick<
      PrestamosService,
      | 'registrarPrestamo'
      | 'obtenerPanelLector'
      | 'obtenerKpis'
      | 'listarPrestamos'
      | 'previsualizarEjemplar'
      | 'obtenerPrestamoPorId'
      | 'registrarDevolucionPorId'
      | 'registrarDevolucionPorEjemplar'
      | 'renovarPrestamo'
    >
  >;

  const mockActor: AuthenticatedUser = {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'bibliotecario@bibliotk.utt.edu.mx',
    matriculaOIdentificador: 'BIB-0001',
    rol: 'BIBLIOTECARIO',
  };

  const mockPrestamoDto: PrestamoDetalladoDto = {
    id: '66666666-6666-4666-8666-666666666666',
    estado: 'ACTIVO',
    estatusVigencia: 'EN_TIEMPO',
    fechaPrestamo: '2026-11-10T18:00:00.000Z',
    fechaLimite: '2026-11-24T18:00:00.000Z',
    fechaDevolucionReal: null,
    diasRestantes: 14,
    diasRetraso: 0,
    renovacionesUsadas: 0,
    renovacionesDisponibles: 2,
    devueltoConDanos: false,
    notasDevolucion: null,
    creadoOffline: false,
    bibliotecarioSalidaId: mockActor.id,
    bibliotecarioRecepcionId: null,
    lector: {
      id: '22222222-2222-4222-8222-222222222222',
      matriculaOIdentificador: '20260001',
      nombreCompleto: 'Carlos Eduardo Ramírez Treviño',
      email: 'lector@bibliotk.utt.edu.mx',
      carreraOArea: 'Ingeniería en Desarrollo y Gestión de Software',
    },
    ejemplar: {
      id: '55555555-5555-4555-8555-555555555555',
      codigoInventario: 'BTK-2026-CC0001',
      signaturaTopografica: 'QA76.73.C153 M37',
      pasillo: 'Pasillo A-1',
      estante: 'Estante 2',
      estado: 'PRESTADO',
      libroId: '44444444-4444-4444-8444-444444444444',
      titulo: 'Clean Code',
      autor: 'Robert C. Martin',
      isbn: '9780132350884',
      portadaUrl: 'https://covers.openlibrary.org/b/isbn/9780132350884-L.jpg',
    },
  };

  beforeEach(async () => {
    service = {
      registrarPrestamo: jest.fn().mockResolvedValue(mockPrestamoDto),
      obtenerPanelLector: jest.fn(),
      obtenerKpis: jest.fn(),
      listarPrestamos: jest.fn(),
      previsualizarEjemplar: jest.fn(),
      obtenerPrestamoPorId: jest.fn().mockResolvedValue(mockPrestamoDto),
      registrarDevolucionPorId: jest.fn(),
      registrarDevolucionPorEjemplar: jest.fn(),
      renovarPrestamo: jest.fn().mockResolvedValue(mockPrestamoDto),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [PrestamosController],
      providers: [{ provide: PrestamosService, useValue: service }],
    }).compile();

    controller = module.get<PrestamosController>(PrestamosController);
  });

  it('debe delegar registrarPrestamo() en PrestamosService', async () => {
    const dto = {
      identificadorUsuario: '20260001',
      identificadorEjemplar: 'BTK-2026-CC0001',
    };

    const result = await controller.registrarPrestamo(dto, mockActor);

    expect(result).toEqual(mockPrestamoDto);
    expect(service.registrarPrestamo).toHaveBeenCalledWith(dto, mockActor, {
      direccionIp: null,
      userAgent: null,
    });
  });

  it('debe delegar registrarDevolucionPorId() en PrestamosService', async () => {
    const devolucionMock: ResultadoDevolucionDto = {
      prestamo: { ...mockPrestamoDto, estado: 'DEVUELTO' },
      multasGeneradas: [],
      mensajeResumen: 'Devolución registrada en tiempo.',
    };
    service.registrarDevolucionPorId.mockResolvedValueOnce(devolucionMock);

    const dto = { devueltoConDanos: false };
    const result = await controller.registrarDevolucionPorId(
      { id: mockPrestamoDto.id },
      dto,
      mockActor,
    );

    expect(result).toEqual(devolucionMock);
    expect(service.registrarDevolucionPorId).toHaveBeenCalledWith(
      mockPrestamoDto.id,
      dto,
      mockActor,
      {
        direccionIp: null,
        userAgent: null,
      },
    );
  });

  it('debe delegar registrarDevolucionPorEjemplar() en PrestamosService', async () => {
    const devolucionMock: ResultadoDevolucionDto = {
      prestamo: { ...mockPrestamoDto, estado: 'DEVUELTO' },
      multasGeneradas: [],
      mensajeResumen: 'Devolución registrada en tiempo.',
    };
    service.registrarDevolucionPorEjemplar.mockResolvedValueOnce(
      devolucionMock,
    );

    const dto = {
      identificadorEjemplar: 'BTK-2026-CC0001',
      devueltoConDanos: false,
    };
    const result = await controller.registrarDevolucionPorEjemplar(
      dto,
      mockActor,
    );

    expect(result).toEqual(devolucionMock);
    expect(service.registrarDevolucionPorEjemplar).toHaveBeenCalledWith(
      dto,
      mockActor,
      {
        direccionIp: null,
        userAgent: null,
      },
    );
  });

  it('debe delegar renovarPrestamo() en PrestamosService', async () => {
    const result = await controller.renovarPrestamo(
      { id: mockPrestamoDto.id },
      mockActor,
    );

    expect(result).toEqual(mockPrestamoDto);
    expect(service.renovarPrestamo).toHaveBeenCalledWith(
      mockPrestamoDto.id,
      mockActor,
      {
        direccionIp: null,
        userAgent: null,
      },
    );
  });

  it('debe delegar obtenerMisPrestamos(), obtenerKpis() y listarPrestamos()', async () => {
    const mockPanel: PanelLectorPrestamosDto = {
      cupoMaximo: 3,
      prestamosActivosCount: 1,
      proximosAVencerCount: 0,
      vencidosCount: 0,
      multasPendientesTotal: 0,
      prestamosActivos: [mockPrestamoDto],
      historialLectura: [],
    };
    const mockKpis: KpisCirculacionDto = {
      prestamosActivos: 1,
      porVencerHoy: 0,
      vencidos: 0,
      prestadosHoy: 1,
      devueltosHoy: 0,
    };
    const mockPaginated: PaginatedPrestamosResponseDto = {
      items: [mockPrestamoDto],
      meta: {
        page: 1,
        limit: 10,
        totalItems: 1,
        totalPages: 1,
        hasPreviousPage: false,
        hasNextPage: false,
      },
    };

    service.obtenerPanelLector.mockResolvedValueOnce(mockPanel);
    service.obtenerKpis.mockResolvedValueOnce(mockKpis);
    service.listarPrestamos.mockResolvedValueOnce(mockPaginated);

    expect(await controller.obtenerMisPrestamos(mockActor)).toEqual(mockPanel);
    expect(await controller.obtenerKpis()).toEqual(mockKpis);
    expect(await controller.listarPrestamos({ page: 1, limit: 10 })).toEqual(
      mockPaginated,
    );
  });

  it('debe delegar previsualizarEjemplar() en PrestamosService y permitir acceso a LECTOR', async () => {
    const mockPreview: PreviewEjemplarPrestamoDto = {
      ejemplarId: mockPrestamoDto.ejemplar.id,
      libroId: mockPrestamoDto.ejemplar.libroId,
      titulo: mockPrestamoDto.ejemplar.titulo,
      autores: [mockPrestamoDto.ejemplar.autor],
      isbn: mockPrestamoDto.ejemplar.isbn,
      portadaUrl: mockPrestamoDto.ejemplar.portadaUrl,
      codigoInventario: mockPrestamoDto.ejemplar.codigoInventario,
      signaturaTopografica: mockPrestamoDto.ejemplar.signaturaTopografica,
      pasillo: mockPrestamoDto.ejemplar.pasillo,
      estante: mockPrestamoDto.ejemplar.estante,
      nivelRepisa: null,
      estado: 'DISPONIBLE',
      disponibleParaPrestamo: true,
    };
    service.previsualizarEjemplar.mockResolvedValueOnce(mockPreview);

    const result = await controller.previsualizarEjemplar({
      codigo: mockPreview.codigoInventario,
    });

    expect(result).toEqual(mockPreview);
    expect(service.previsualizarEjemplar).toHaveBeenCalledWith(
      mockPreview.codigoInventario,
    );

    const rolesPermitidos = Reflect.getMetadata(
      ROLES_KEY,
      Object.getOwnPropertyDescriptor(
        PrestamosController.prototype,
        'previsualizarEjemplar',
      )?.value as object,
    ) as string[];
    expect(rolesPermitidos).toEqual(
      expect.arrayContaining(['ADMIN', 'BIBLIOTECARIO', 'LECTOR']),
    );
  });
});
