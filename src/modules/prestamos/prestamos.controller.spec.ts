import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { ROLES_KEY } from '../../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import type {
  AuthenticatedUser,
  JwtPayload,
} from '../../auth/interfaces/jwt-payload.interface';
import { SesionesService } from '../../auth/sesiones.service';
import { JwtStrategy } from '../../auth/strategies/jwt.strategy';
import type { RolUsuario } from '../../database/schema/usuarios.schema';
import { UsersRepository } from '../../users/users.repository';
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
    renovacionesDisponibles: 1,
    puedeRenovarse: false,
    fechaHabilitacionRenovacion: '2026-11-21T18:00:00.000Z',
    motivoNoRenovable:
      'Disponible a partir del 21/11/2026 (últimos 3 días previos al vencimiento).',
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

  it('debe restringir POST /prestamos exclusivamente a ADMIN y BIBLIOTECARIO en metadatos de roles', () => {
    const rolesPermitidos = Reflect.getMetadata(
      ROLES_KEY,
      Object.getOwnPropertyDescriptor(
        PrestamosController.prototype,
        'registrarPrestamo',
      )?.value as object,
    ) as string[];

    expect(rolesPermitidos).toEqual(['ADMIN', 'BIBLIOTECARIO']);
    expect(rolesPermitidos).not.toContain('LECTOR');
  });

  describe('Seguridad HTTP en POST /prestamos', () => {
    const TEST_JWT_SECRET = 'test-secret-prestamos-jwt-123456';
    let app: INestApplication<App>;
    let jwtService: JwtService;
    let httpPrestamosService: jest.Mocked<
      Pick<PrestamosService, 'registrarPrestamo'>
    >;

    const usuariosPorId: Record<
      string,
      {
        id: string;
        email: string;
        matriculaOIdentificador: string;
        rol: RolUsuario;
        estado: 'ACTIVO';
      }
    > = {
      '11111111-1111-4111-8111-111111111111': {
        id: '11111111-1111-4111-8111-111111111111',
        email: 'bibliotecario@bibliotk.utt.edu.mx',
        matriculaOIdentificador: 'BIB-0001',
        rol: 'BIBLIOTECARIO',
        estado: 'ACTIVO',
      },
      '22222222-2222-4222-8222-222222222222': {
        id: '22222222-2222-4222-8222-222222222222',
        email: 'lector@bibliotk.utt.edu.mx',
        matriculaOIdentificador: '20260001',
        rol: 'LECTOR',
        estado: 'ACTIVO',
      },
    };

    const crearToken = (userId: string): string => {
      const user = usuariosPorId[userId];
      const payload: JwtPayload = {
        sub: user.id,
        email: user.email,
        matricula: user.matriculaOIdentificador,
        rol: user.rol,
      };
      return jwtService.sign(payload);
    };

    beforeAll(async () => {
      httpPrestamosService = {
        registrarPrestamo: jest.fn().mockResolvedValue(mockPrestamoDto),
      };

      const moduleFixture: TestingModule = await Test.createTestingModule({
        imports: [
          PassportModule.register({ defaultStrategy: 'jwt' }),
          JwtModule.register({ secret: TEST_JWT_SECRET }),
        ],
        controllers: [PrestamosController],
        providers: [
          JwtStrategy,
          {
            provide: SesionesService,
            useValue: { validar: jest.fn().mockResolvedValue('sesion-test') },
          },
          { provide: APP_GUARD, useClass: JwtAuthGuard },
          { provide: APP_GUARD, useClass: RolesGuard },
          { provide: PrestamosService, useValue: httpPrestamosService },
          {
            provide: ConfigService,
            useValue: {
              get: jest.fn((key: string) =>
                key === 'JWT_SECRET' ? TEST_JWT_SECRET : undefined,
              ),
            },
          },
          {
            provide: UsersRepository,
            useValue: {
              findById: jest.fn((id: string) =>
                Promise.resolve(usuariosPorId[id] ?? null),
              ),
            },
          },
        ],
      }).compile();

      app = moduleFixture.createNestApplication<App>();
      app.useGlobalPipes(
        new ValidationPipe({
          whitelist: true,
          forbidNonWhitelisted: true,
          transform: true,
        }),
      );
      await app.init();

      jwtService = moduleFixture.get<JwtService>(JwtService);
    });

    afterAll(async () => {
      await app.close();
    });

    it('debe responder 403 Forbidden cuando un LECTOR intenta invocar directamente POST /prestamos', async () => {
      const tokenLector = crearToken('22222222-2222-4222-8222-222222222222');

      await request(app.getHttpServer())
        .post('/prestamos')
        .set('Authorization', `Bearer ${tokenLector}`)
        .send({
          identificadorUsuario: '20260001',
          identificadorEjemplar: 'BTK-2026-CC0001',
        })
        .expect(403);

      expect(httpPrestamosService.registrarPrestamo).not.toHaveBeenCalled();
    });

    it('debe responder 201 Created cuando un BIBLIOTECARIO registra un préstamo por POST /prestamos', async () => {
      const tokenBiblio = crearToken('11111111-1111-4111-8111-111111111111');

      await request(app.getHttpServer())
        .post('/prestamos')
        .set('Authorization', `Bearer ${tokenBiblio}`)
        .send({
          identificadorUsuario: '20260001',
          identificadorEjemplar: 'BTK-2026-CC0001',
        })
        .expect(201);

      expect(httpPrestamosService.registrarPrestamo).toHaveBeenCalledTimes(1);
    });
  });
});
