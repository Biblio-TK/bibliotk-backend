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
import type { ColaSincronizacionOfflineRecord } from '../../database/schema';
import type { RolUsuario } from '../../database/schema/usuarios.schema';
import { UsersRepository } from '../../users/users.repository';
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
import { SyncOfflineController } from './sync-offline.controller';
import { SyncOfflineService } from './sync-offline.service';

const TEST_JWT_SECRET = 'test-secret-bibliotk-jwt-123456';

describe('SyncOfflineController (JWT, RBAC y Batch HTTP)', () => {
  let app: INestApplication<App>;
  let jwtService: JwtService;
  let prestamosServiceMock: jest.Mocked<
    Pick<
      PrestamosService,
      | 'registrarPrestamo'
      | 'registrarDevolucionPorId'
      | 'registrarDevolucionPorEjemplar'
      | 'obtenerPrestamoIdPorTransaccionLocal'
    >
  >;

  const usuarioAdmin = {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'admin@bibliotk.edu.mx',
    matriculaOIdentificador: 'ADM-001',
    rol: 'ADMIN' as RolUsuario,
    estado: 'ACTIVO' as const,
  };

  const usuarioBibliotecario = {
    id: '22222222-2222-4222-8222-222222222222',
    email: 'biblio@bibliotk.edu.mx',
    matriculaOIdentificador: 'BIB-001',
    rol: 'BIBLIOTECARIO' as RolUsuario,
    estado: 'ACTIVO' as const,
  };

  const usuarioLector = {
    id: '33333333-3333-4333-8333-333333333333',
    email: 'lector@bibliotk.edu.mx',
    matriculaOIdentificador: '20260001',
    rol: 'LECTOR' as RolUsuario,
    estado: 'ACTIVO' as const,
  };

  const usuariosPorId: Record<string, typeof usuarioAdmin> = {
    [usuarioAdmin.id]: usuarioAdmin,
    [usuarioBibliotecario.id]: usuarioBibliotecario,
    [usuarioLector.id]: usuarioLector,
  };

  const crearToken = (user: typeof usuarioAdmin): string => {
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      matricula: user.matriculaOIdentificador,
      rol: user.rol,
    };
    return jwtService.sign(payload);
  };

  beforeAll(async () => {
    let seq = 1;

    prestamosServiceMock = {
      registrarPrestamo: jest.fn(() =>
        Promise.resolve({
          id: '66666666-6666-4666-8666-666666666666',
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
          bibliotecarioSalidaId: usuarioBibliotecario.id,
          bibliotecarioRecepcionId: null,
          lector: {
            id: usuarioLector.id,
            matriculaOIdentificador: '20260001',
            nombreCompleto: 'Carlos Eduardo Ramírez',
            email: usuarioLector.email,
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
        } satisfies PrestamoDetalladoDto),
      ),
      registrarDevolucionPorId: jest.fn((prestamoId: string) =>
        Promise.resolve({
          prestamo: {
            id: prestamoId,
            estado: 'DEVUELTO',
            estatusVigencia: 'DEVUELTO',
            fechaPrestamo: '2026-11-29T10:00:00.000Z',
            fechaLimite: '2026-12-13T10:00:00.000Z',
            fechaDevolucionReal: '2026-11-29T12:00:00.000Z',
            diasRestantes: 14,
            diasRetraso: 0,
            renovacionesUsadas: 0,
            renovacionesDisponibles: 0,
            puedeRenovarse: false,
            fechaHabilitacionRenovacion: null,
            motivoNoRenovable:
              'El préstamo ya fue finalizado y no puede renovarse.',
            devueltoConDanos: false,
            notasDevolucion: null,
            creadoOffline: true,
            bibliotecarioSalidaId: usuarioBibliotecario.id,
            bibliotecarioRecepcionId: usuarioBibliotecario.id,
            lector: {
              id: usuarioLector.id,
              matriculaOIdentificador: '20260001',
              nombreCompleto: 'Carlos Eduardo Ramírez',
              email: usuarioLector.email,
              carreraOArea: 'Software',
            },
            ejemplar: {
              id: '55555555-5555-4555-8555-555555555555',
              codigoInventario: 'BTK-2026-CC0001',
              signaturaTopografica: 'QA76',
              pasillo: 'A1',
              estante: 'E1',
              estado: 'DISPONIBLE',
              libroId: '44444444-4444-4444-8444-444444444444',
              titulo: 'Clean Code',
              autor: 'Robert C. Martin',
              isbn: '9780132350884',
              portadaUrl: '/images/book-placeholder.svg',
            },
          },
          multasGeneradas: [],
          mensajeResumen: 'Devolución registrada en tiempo.',
        } satisfies ResultadoDevolucionDto),
      ),
      registrarDevolucionPorEjemplar: jest.fn(),
      obtenerPrestamoIdPorTransaccionLocal: jest.fn().mockResolvedValue(null),
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [
        PassportModule.register({ defaultStrategy: 'jwt' }),
        JwtModule.register({ secret: TEST_JWT_SECRET }),
      ],
      controllers: [SyncOfflineController],
      providers: [
        SyncOfflineService,
        JwtStrategy,
        {
          provide: SesionesService,
          useValue: { validar: jest.fn().mockResolvedValue('sesion-test') },
        },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
        {
          provide: SyncOfflineRepository,
          useValue: {
            findByIdTransaccionLocal: jest.fn().mockResolvedValue(undefined),
            registrarEnCola: jest.fn((input: RegistrarColaSyncInput) =>
              Promise.resolve({
                id: `00000000-0000-4000-8000-${String(seq++).padStart(12, '0')}`,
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
            findHistorialPaginado: jest.fn(() =>
              Promise.resolve({ items: [], totalItems: 0 }),
            ),
          },
        },
        { provide: PrestamosService, useValue: prestamosServiceMock },
        {
          provide: AuditoriaService,
          useValue: { registrarLog: jest.fn().mockResolvedValue(undefined) },
        },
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

  const batchPayload = {
    terminalOrigen: 'MOSTRADOR-PWA-01',
    operaciones: [
      {
        idTransaccionLocal: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        tipoOperacion: 'DEVOLUCION',
        timestampEventoLocal: '2026-11-29T12:00:00.000Z',
        payload: {
          prestamoIdTransaccionLocal: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          devueltoConDanos: false,
        },
      },
      {
        idTransaccionLocal: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        tipoOperacion: 'PRESTAMO',
        timestampEventoLocal: '2026-11-29T10:00:00.000Z',
        payload: {
          identificadorUsuario: '20260001',
          identificadorEjemplar: 'BTK-2026-CC0001',
        },
      },
    ],
  };

  it('debe responder 401 sin token y 403 con rol LECTOR en /sync/batch y /sync/historial', async () => {
    const server = app.getHttpServer();
    const tokenLector = crearToken(usuarioLector);

    await request(server).post('/sync/batch').send(batchPayload).expect(401);
    await request(server).get('/sync/historial').expect(401);

    await request(server)
      .post('/sync/batch')
      .set('Authorization', `Bearer ${tokenLector}`)
      .send(batchPayload)
      .expect(403);
    await request(server)
      .get('/sync/historial')
      .set('Authorization', `Bearer ${tokenLector}`)
      .expect(403);
  });

  it('debe permitir POST /sync/batch y GET /sync/historial a BIBLIOTECARIO y ADMIN', async () => {
    const server = app.getHttpServer();

    for (const actor of [usuarioBibliotecario, usuarioAdmin]) {
      const token = crearToken(actor);

      const batchRes = await request(server)
        .post('/sync/batch')
        .set('Authorization', `Bearer ${token}`)
        .send(batchPayload)
        .expect(200);

      expect(batchRes.body).toEqual(
        expect.objectContaining({
          terminalOrigen: 'MOSTRADOR-PWA-01',
          resumen: {
            totalRecibidas: 2,
            sincronizadas: 2,
            duplicadasOmitidas: 0,
            conflictos: 0,
          },
        }),
      );

      await request(server)
        .get('/sync/historial?page=1&limit=10')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
    }
  });
});
