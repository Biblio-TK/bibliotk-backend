import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import type { JwtPayload } from '../../auth/interfaces/jwt-payload.interface';
import { SesionesService } from '../../auth/sesiones.service';
import { JwtStrategy } from '../../auth/strategies/jwt.strategy';
import type { RolUsuario } from '../../database/schema/usuarios.schema';
import { UsersRepository } from '../../users/users.repository';
import { AutoprestamoController } from './autoprestamo.controller';
import { AutoprestamoService } from './autoprestamo.service';
import type {
  ListaSolicitudesAutoprestamoResponseDto,
  ResultadoAutorizacionAutoprestamoDto,
  SolicitudAutoprestamoDetalladaDto,
} from './dto/autoprestamo-response.dto';

const TEST_JWT_SECRET = 'test-secret-autoprestamo-jwt-123456';

describe('AutoprestamoController (HTTP, JWT, RBAC)', () => {
  let app: INestApplication<App>;
  let jwtService: JwtService;
  let service: jest.Mocked<
    Pick<
      AutoprestamoService,
      | 'crearSolicitud'
      | 'listarPendientes'
      | 'listarMisSolicitudes'
      | 'autorizarSolicitud'
      | 'cancelarSolicitud'
    >
  >;

  const solicitudId = '770e8400-e29b-41d4-a716-446655440000';
  const ejemplarId = '660e8400-e29b-41d4-a716-446655440001';

  const mockSolicitudDto: SolicitudAutoprestamoDetalladaDto = {
    id: solicitudId,
    folio: 'AP-A1B2C3D4',
    estado: 'PENDIENTE',
    expiraEn: '2026-12-06T23:30:00.000Z',
    createdAt: '2026-12-06T23:00:00.000Z',
    autorizadaEn: null,
    canceladaEn: null,
    motivoCancelacion: null,
    bibliotecarioAutorizadorId: null,
    lector: {
      id: '33333333-3333-4333-8333-333333333333',
      matriculaOIdentificador: '20260001',
      nombreCompleto: 'Carlos Eduardo Ramírez',
      email: 'lector@bibliotk.utt.edu.mx',
      carreraOArea: 'Software',
    },
    ejemplares: [
      {
        id: '880e8400-e29b-41d4-a716-446655440001',
        ejemplarId,
        codigoInventario: 'BTK-2026-CC0001',
        signaturaTopografica: 'QA76',
        pasillo: 'Pasillo A-1',
        estante: 'Estante 2',
        estadoEjemplar: 'DISPONIBLE',
        libroId: '550e8400-e29b-41d4-a716-446655440000',
        titulo: 'Clean Code',
        autor: 'Robert C. Martin',
        isbn: '9780132350884',
        portadaUrl: '/images/book-placeholder.svg',
        autorizado: false,
        prestamoId: null,
      },
    ],
  };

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
      email: 'admin@bibliotk.utt.edu.mx',
      matriculaOIdentificador: 'ADM-0001',
      rol: 'ADMIN',
      estado: 'ACTIVO',
    },
    '22222222-2222-4222-8222-222222222222': {
      id: '22222222-2222-4222-8222-222222222222',
      email: 'bibliotecario@bibliotk.utt.edu.mx',
      matriculaOIdentificador: 'BIB-0001',
      rol: 'BIBLIOTECARIO',
      estado: 'ACTIVO',
    },
    '33333333-3333-4333-8333-333333333333': {
      id: '33333333-3333-4333-8333-333333333333',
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
    service = {
      crearSolicitud: jest.fn().mockResolvedValue(mockSolicitudDto),
      listarPendientes: jest.fn().mockResolvedValue({
        items: [mockSolicitudDto],
        total: 1,
      } satisfies ListaSolicitudesAutoprestamoResponseDto),
      listarMisSolicitudes: jest.fn().mockResolvedValue({
        items: [mockSolicitudDto],
        total: 1,
      } satisfies ListaSolicitudesAutoprestamoResponseDto),
      autorizarSolicitud: jest.fn().mockResolvedValue({
        solicitud: {
          ...mockSolicitudDto,
          estado: 'AUTORIZADA',
          bibliotecarioAutorizadorId: '22222222-2222-4222-8222-222222222222',
        },
        prestamos: [],
      } satisfies ResultadoAutorizacionAutoprestamoDto),
      cancelarSolicitud: jest.fn().mockResolvedValue({
        ...mockSolicitudDto,
        estado: 'CANCELADA',
      }),
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [
        PassportModule.register({ defaultStrategy: 'jwt' }),
        JwtModule.register({ secret: TEST_JWT_SECRET }),
      ],
      controllers: [AutoprestamoController],
      providers: [
        JwtStrategy,
        {
          provide: SesionesService,
          useValue: { validar: jest.fn().mockResolvedValue('sesion-test') },
        },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
        { provide: AutoprestamoService, useValue: service },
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

  it('debe exigir JWT en todos los endpoints de /autoprestamo (401)', async () => {
    const server = app.getHttpServer();

    await request(server)
      .post('/autoprestamo/solicitudes')
      .send({ ejemplares: ['BTK-2026-CC0001'] })
      .expect(401);
    await request(server)
      .get('/autoprestamo/solicitudes/pendientes')
      .expect(401);
    await request(server).get('/autoprestamo/solicitudes/mias').expect(401);
    await request(server)
      .post(`/autoprestamo/solicitudes/${solicitudId}/autorizar`)
      .send({})
      .expect(401);
    await request(server)
      .post(`/autoprestamo/solicitudes/${solicitudId}/cancelar`)
      .send({})
      .expect(401);
  });

  it('debe permitir POST /autoprestamo/solicitudes solo a LECTOR y rechazar payload vacío (400)', async () => {
    const server = app.getHttpServer();
    const tokenLector = crearToken('33333333-3333-4333-8333-333333333333');
    const tokenBiblio = crearToken('22222222-2222-4222-8222-222222222222');

    await request(server)
      .post('/autoprestamo/solicitudes')
      .set('Authorization', `Bearer ${tokenBiblio}`)
      .send({ ejemplares: ['BTK-2026-CC0001'] })
      .expect(403);

    await request(server)
      .post('/autoprestamo/solicitudes')
      .set('Authorization', `Bearer ${tokenLector}`)
      .send({ ejemplares: [] })
      .expect(400);

    await request(server)
      .post('/autoprestamo/solicitudes')
      .set('Authorization', `Bearer ${tokenLector}`)
      .send({ ejemplares: ['BTK-2026-CC0001'] })
      .expect(201);
  });

  it('debe restringir pendientes y autorizar a ADMIN/BIBLIOTECARIO y cancelar a LECTOR y personal', async () => {
    const server = app.getHttpServer();
    const tokenLector = crearToken('33333333-3333-4333-8333-333333333333');
    const tokenBiblio = crearToken('22222222-2222-4222-8222-222222222222');
    const tokenAdmin = crearToken('11111111-1111-4111-8111-111111111111');

    await request(server)
      .get('/autoprestamo/solicitudes/pendientes')
      .set('Authorization', `Bearer ${tokenLector}`)
      .expect(403);

    await request(server)
      .post(`/autoprestamo/solicitudes/${solicitudId}/autorizar`)
      .set('Authorization', `Bearer ${tokenLector}`)
      .send({})
      .expect(403);

    await request(server)
      .get('/autoprestamo/solicitudes/pendientes?soloHoy=true')
      .set('Authorization', `Bearer ${tokenBiblio}`)
      .expect(200);

    await request(server)
      .post(`/autoprestamo/solicitudes/${solicitudId}/autorizar`)
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .send({ ejemplarIds: [ejemplarId] })
      .expect(200);

    await request(server)
      .post(`/autoprestamo/solicitudes/${solicitudId}/cancelar`)
      .set('Authorization', `Bearer ${tokenLector}`)
      .send({ motivo: 'Cancelado desde kiosco' })
      .expect(200);
  });
});
