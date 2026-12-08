import { MfaGuard } from '../../auth/mfa/guards/mfa.guard';
import { MfaService } from '../../auth/mfa/mfa.service';
import {
  ForbiddenException,
  type INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import type {
  AuthenticatedUser,
  JwtPayload,
} from '../../auth/interfaces/jwt-payload.interface';
import { SesionesService } from '../../auth/sesiones.service';
import { JwtStrategy } from '../../auth/strategies/jwt.strategy';
import type {
  CredencialQrRecord,
  UsuarioRecord,
} from '../../database/schema/usuarios.schema';
import { UsersRepository } from '../../users/users.repository';
import { CirculacionService } from '../circulacion/circulacion.service';
import { MAX_USER_PHOTO_SIZE_BYTES } from '../storage/storage.constants';
import { StorageService } from '../storage/storage.service';
import type { CrearSolicitudUsuarioDto } from './dto/crear-solicitud-usuario.dto';
import type { DictaminarUsuarioDto } from './dto/dictaminar-usuario.dto';
import type {
  DictamenUsuarioResponseDto,
  ExpedienteCredencialQrDto,
  FiltroUsuariosDto,
  PaginatedUsuariosResponseDto,
  UsuarioPublicoDto,
  ValidacionQrMostradorDto,
} from './dto/filtro-usuarios.dto';
import { RecaptchaService } from './recaptcha.service';
import { UsuariosRepository } from './repositories/usuarios.repository';
import { UsuariosController } from './usuarios.controller';
import { UsuariosService } from './usuarios.service';

const TEST_JWT_SECRET = 'test-secret-bibliotk-jwt-123456';

describe('UsuariosController', () => {
  let controller: UsuariosController;
  let service: jest.Mocked<
    Pick<
      UsuariosService,
      | 'crearSolicitud'
      | 'subirFotografiaSolicitud'
      | 'actualizarFotografiaUsuario'
      | 'listarUsuarios'
      | 'dictaminarUsuario'
      | 'obtenerCredencialDigital'
      | 'validarTokenQrMostrador'
    >
  >;

  const mockUsuarioPublico: UsuarioPublicoDto = {
    id: '550e8400-e29b-41d4-a716-446655440000',
    matriculaOIdentificador: '202614098',
    nombre: 'María Fernanda',
    apellidos: 'González Rojas',
    email: 'mfernanda.gonzalez@universidad.edu.mx',
    telefono: '+525512345678',
    fotografiaUrl: null,
    carreraOArea: 'Ingeniería en Sistemas Computacionales',
    rol: 'LECTOR',
    estado: 'PENDIENTE',
    limiteLibros: 3,
    diasPrestamo: 14,
    aprobadoPorId: null,
    fechaAprobacion: null,
    motivoRechazoOSuspension: null,
    aceptoTerminos: true,
    fechaConsentimientoDatos: new Date('2026-11-01T10:00:00.000Z'),
    ultimoAcceso: null,
    createdAt: new Date('2026-11-01T10:00:00.000Z'),
    updatedAt: new Date('2026-11-01T10:00:00.000Z'),
  };

  beforeEach(async () => {
    service = {
      crearSolicitud: jest.fn(),
      subirFotografiaSolicitud: jest.fn(),
      actualizarFotografiaUsuario: jest.fn(),
      listarUsuarios: jest.fn(),
      dictaminarUsuario: jest.fn(),
      obtenerCredencialDigital: jest.fn(),
      validarTokenQrMostrador: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [UsuariosController],
      providers: [
        {
          provide: UsuariosService,
          useValue: service,
        },
      ],
    })
      .overrideGuard(MfaGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<UsuariosController>(UsuariosController);
  });

  it('debe delegar POST /usuarios/solicitud a UsuariosService.crearSolicitud', async () => {
    const dto: CrearSolicitudUsuarioDto = {
      matriculaOIdentificador: '202614098',
      nombre: 'María Fernanda',
      apellidos: 'González Rojas',
      email: 'mfernanda.gonzalez@universidad.edu.mx',
      password: 'Password#2026',
      aceptaTerminos: true,
      recaptchaToken: 'valid-recaptcha-token',
    };
    service.crearSolicitud.mockResolvedValue(mockUsuarioPublico);

    const result = await controller.crearSolicitud(dto);

    expect(service.crearSolicitud).toHaveBeenCalledWith(dto, {
      direccionIp: null,
      userAgent: null,
    });
    expect(result).toEqual(mockUsuarioPublico);
  });

  it('debe delegar GET /usuarios a UsuariosService.listarUsuarios', async () => {
    const filtro: FiltroUsuariosDto = {
      page: 1,
      limit: 10,
      estado: 'PENDIENTE',
    };
    const response: PaginatedUsuariosResponseDto = {
      data: [
        {
          ...mockUsuarioPublico,
          credencialQr: null,
          conMora: false,
          montoMora: 0,
        },
      ],
      meta: { page: 1, limit: 10, totalItems: 1, totalPages: 1 },
    };
    service.listarUsuarios.mockResolvedValue(response);

    const result = await controller.listarUsuarios(filtro);

    expect(service.listarUsuarios).toHaveBeenCalledWith(filtro);
    expect(result).toEqual(response);
  });

  it('debe delegar PATCH /usuarios/:id/dictaminar a UsuariosService.dictaminarUsuario con el actor autenticado', async () => {
    const mockActor: AuthenticatedUser = {
      id: '770e8400-e29b-41d4-a716-446655440099',
      email: 'admin@bibliotk.edu.mx',
      matriculaOIdentificador: 'ADM-001',
      rol: 'ADMIN',
    };
    const dto: DictaminarUsuarioDto = {
      nuevoEstado: 'ACTIVO',
    };
    const response: DictamenUsuarioResponseDto = {
      usuario: { ...mockUsuarioPublico, estado: 'ACTIVO' },
      credencialQr: {
        id: '880e8400-e29b-41d4-a716-446655440011',
        usuarioId: mockUsuarioPublico.id,
        qrTokenHash: 'hash64',
        estaActiva: true,
        fechaEmision: new Date(),
        fechaExpiracion: null,
        updatedAt: new Date(),
      },
    };
    service.dictaminarUsuario.mockResolvedValue(response);

    const result = await controller.dictaminarUsuario(
      { id: mockUsuarioPublico.id },
      dto,
      mockActor,
    );

    expect(service.dictaminarUsuario).toHaveBeenCalledWith(
      mockUsuarioPublico.id,
      dto,
      mockActor,
      {
        direccionIp: null,
        userAgent: null,
      },
    );
    expect(result).toEqual(response);
  });

  it('debe delegar GET /usuarios/:id/credencial a UsuariosService.obtenerCredencialDigital', async () => {
    const mockActor: AuthenticatedUser = {
      id: mockUsuarioPublico.id,
      email: mockUsuarioPublico.email,
      matriculaOIdentificador: mockUsuarioPublico.matriculaOIdentificador,
      rol: 'LECTOR',
    };
    const response: ExpedienteCredencialQrDto = {
      usuario: { ...mockUsuarioPublico, estado: 'ACTIVO' },
      credencialQr: {
        id: '880e8400-e29b-41d4-a716-446655440011',
        usuarioId: mockUsuarioPublico.id,
        qrTokenHash: 'hash64',
        estaActiva: true,
        fechaEmision: new Date(),
        fechaExpiracion: null,
        updatedAt: new Date(),
      },
    };
    service.obtenerCredencialDigital.mockResolvedValue(response);

    const result = await controller.obtenerCredencialDigital(
      {
        id: mockUsuarioPublico.id,
      },
      mockActor,
    );

    expect(service.obtenerCredencialDigital).toHaveBeenCalledWith(
      mockUsuarioPublico.id,
      mockActor,
    );
    expect(result).toEqual(response);
  });

  it('debe delegar GET /usuarios/qr/:token a UsuariosService.validarTokenQrMostrador', async () => {
    const response: ValidacionQrMostradorDto = {
      valido: true,
      usuario: { ...mockUsuarioPublico, estado: 'ACTIVO' },
      credencialQr: {
        id: '880e8400-e29b-41d4-a716-446655440011',
        usuarioId: mockUsuarioPublico.id,
        qrTokenHash: 'hash64',
        estaActiva: true,
        fechaEmision: new Date(),
        fechaExpiracion: null,
        updatedAt: new Date(),
      },
    };
    service.validarTokenQrMostrador.mockResolvedValue(response);

    const result = await controller.validarTokenQrMostrador({
      token: 'hash64',
    });

    expect(service.validarTokenQrMostrador).toHaveBeenCalledWith('hash64');
    expect(result).toEqual(response);
  });

  describe('Seguridad JWT y RBAC en credencial y QR (HTTP)', () => {
    let app: INestApplication<App>;
    let jwtService: JwtService;
    let dictaminarEnTransaccionMock: jest.Mock;
    let verifyTokenMock: jest.Mock;

    const lectorPropietario: UsuarioRecord = {
      ...mockUsuarioPublico,
      id: '550e8400-e29b-41d4-a716-446655440000',
      passwordHash: '$2b$10$hashedPasswordMock',
      passwordActualizadoEn: null,
      rol: 'LECTOR',
      estado: 'ACTIVO',
    };

    const otroLector: UsuarioRecord = {
      ...lectorPropietario,
      id: '550e8400-e29b-41d4-a716-446655440002',
      matriculaOIdentificador: '202699999',
      email: 'otro.lector@universidad.edu.mx',
    };

    const usuarioBibliotecario: UsuarioRecord = {
      ...lectorPropietario,
      id: '660e8400-e29b-41d4-a716-446655440088',
      matriculaOIdentificador: 'BIB-001',
      email: 'bibliotecario@bibliotk.edu.mx',
      rol: 'BIBLIOTECARIO',
    };

    const usuarioAdmin: UsuarioRecord = {
      ...lectorPropietario,
      id: '770e8400-e29b-41d4-a716-446655440099',
      matriculaOIdentificador: 'ADM-001',
      email: 'admin@bibliotk.edu.mx',
      rol: 'ADMIN',
    };

    const usuariosPorId: Record<string, UsuarioRecord> = {
      [lectorPropietario.id]: lectorPropietario,
      [otroLector.id]: otroLector,
      [usuarioBibliotecario.id]: usuarioBibliotecario,
      [usuarioAdmin.id]: usuarioAdmin,
    };

    const qrTokenValido =
      '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08';

    const credencialActiva: CredencialQrRecord = {
      id: '880e8400-e29b-41d4-a716-446655440011',
      usuarioId: lectorPropietario.id,
      qrTokenHash: qrTokenValido,
      estaActiva: true,
      fechaEmision: new Date('2026-11-02T12:00:00.000Z'),
      fechaExpiracion: new Date('2028-11-02T12:00:00.000Z'),
      updatedAt: new Date('2026-11-02T12:00:00.000Z'),
    };

    const crearToken = (user: UsuarioRecord): string => {
      const payload: JwtPayload = {
        sub: user.id,
        email: user.email,
        matricula: user.matriculaOIdentificador,
        rol: user.rol,
      };
      return jwtService.sign(payload);
    };

    beforeAll(async () => {
      verifyTokenMock = jest.fn().mockResolvedValue(undefined);
      dictaminarEnTransaccionMock = jest.fn(() =>
        Promise.resolve({
          usuario: {
            ...lectorPropietario,
            estado: 'ACTIVO',
            aprobadoPorId: usuarioAdmin.id,
          },
          credencialQr: credencialActiva,
        }),
      );

      const moduleFixture: TestingModule = await Test.createTestingModule({
        imports: [
          PassportModule.register({ defaultStrategy: 'jwt' }),
          JwtModule.register({ secret: TEST_JWT_SECRET }),
        ],
        controllers: [UsuariosController],
        providers: [
          UsuariosService,
          JwtStrategy,
          { provide: APP_GUARD, useClass: JwtAuthGuard },
          { provide: APP_GUARD, useClass: RolesGuard },
          MfaGuard,
          {
            provide: SesionesService,
            useValue: {
              validar: jest.fn().mockResolvedValue('sesion-test'),
              revocarTodasDeUsuario: jest.fn().mockResolvedValue(0),
            },
          },
          {
            provide: MfaService,
            useValue: {
              consumirPruebaStepUp: jest.fn().mockResolvedValue(undefined),
            },
          },
          {
            provide: UsuariosRepository,
            useValue: {
              findById: jest.fn((id: string) =>
                Promise.resolve(usuariosPorId[id]),
              ),
              findByEmail: jest.fn().mockResolvedValue(undefined),
              findByMatricula: jest.fn().mockResolvedValue(undefined),
              findPaginatedPersonal: jest.fn().mockResolvedValue({
                items: [
                  {
                    usuario: usuarioBibliotecario,
                    mfaHabilitado: true,
                    mfaBloqueadoHasta: null,
                    mfaFechaActivacion: new Date('2026-11-10T10:00:00.000Z'),
                  },
                  {
                    usuario: usuarioAdmin,
                    mfaHabilitado: false,
                    mfaBloqueadoHasta: null,
                    mfaFechaActivacion: null,
                  },
                ],
                totalItems: 2,
              }),
              crearPersonalEnTransaccion: jest.fn().mockResolvedValue({
                ...usuarioBibliotecario,
                id: '660e8400-e29b-41d4-a716-446655440077',
                matriculaOIdentificador: 'BIB-002',
                email: 'nuevo.biblio@bibliotk.edu.mx',
              }),
              crearAlumnoEnTransaccion: jest
                .fn()
                .mockImplementation(
                  (input: {
                    matriculaOIdentificador: string;
                    nombre: string;
                    apellidos: string;
                    email: string;
                    limiteLibros: number;
                    diasPrestamo: number;
                  }) =>
                    Promise.resolve({
                      usuario: {
                        ...lectorPropietario,
                        matriculaOIdentificador: input.matriculaOIdentificador,
                        nombre: input.nombre,
                        apellidos: input.apellidos,
                        email: input.email,
                        limiteLibros: input.limiteLibros,
                        diasPrestamo: input.diasPrestamo,
                      },
                      credencialQr: credencialActiva,
                    }),
                ),
              actualizarAlumnoEnTransaccion: jest
                .fn()
                .mockImplementation(
                  (input: { cambios: Record<string, unknown> }) =>
                    Promise.resolve({
                      ...lectorPropietario,
                      ...input.cambios,
                    }),
                ),
              actualizarPersonalEnTransaccion: jest.fn().mockResolvedValue({
                ...usuarioBibliotecario,
                estado: 'SUSPENDIDO',
              }),
              bajaPersonalEnTransaccion: jest.fn().mockResolvedValue({
                ...usuarioBibliotecario,
                estado: 'INACTIVO',
              }),
              dictaminarEnTransaccion: dictaminarEnTransaccionMock,
              findExpedienteCredencialByUsuarioId: jest.fn((id: string) => {
                const usuario = usuariosPorId[id];
                if (!usuario) {
                  return Promise.resolve(undefined);
                }
                return Promise.resolve({
                  usuario,
                  credencialQr: credencialActiva,
                });
              }),
              findByQrTokenHash: jest.fn((token: string) => {
                if (token !== qrTokenValido) {
                  return Promise.resolve(undefined);
                }
                return Promise.resolve({
                  usuario: lectorPropietario,
                  credencialQr: credencialActiva,
                });
              }),
              createSolicitud: jest.fn().mockImplementation((payload) =>
                Promise.resolve({
                  ...lectorPropietario,
                  ...payload,
                  estado: 'PENDIENTE',
                }),
              ),
              actualizarFotografiaEnTransaccion: jest
                .fn()
                .mockImplementation((input: { fotografiaUrl: string }) =>
                  Promise.resolve({
                    ...lectorPropietario,
                    fotografiaUrl: input.fotografiaUrl,
                  }),
                ),
            },
          },
          {
            provide: StorageService,
            useValue: {
              uploadFile: jest.fn().mockResolvedValue({
                key: 'usuarios/mock-uuid.png',
                url: '/uploads/usuarios/mock-uuid.png',
                mimeType: 'image/png',
                size: 16,
              }),
              deleteFileByUrl: jest.fn().mockResolvedValue(undefined),
            },
          },
          {
            provide: RecaptchaService,
            useValue: {
              verifyToken: verifyTokenMock,
            },
          },
          {
            provide: CirculacionService,
            useValue: {
              obtenerEstadoCirculacion: jest.fn(),
            },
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

    it('GET /usuarios/:id/credencial debe responder 401 sin token y 403 si otro LECTOR la solicita', async () => {
      const server = app.getHttpServer();

      await request(server)
        .get(`/usuarios/${lectorPropietario.id}/credencial`)
        .expect(401);

      await request(server)
        .get(`/usuarios/${lectorPropietario.id}/credencial`)
        .set('Authorization', `Bearer ${crearToken(otroLector)}`)
        .expect(403);
    });

    it('GET /usuarios/:id/credencial debe responder 200 para el propietario, BIBLIOTECARIO y ADMIN', async () => {
      const server = app.getHttpServer();

      for (const actor of [
        lectorPropietario,
        usuarioBibliotecario,
        usuarioAdmin,
      ]) {
        await request(server)
          .get(`/usuarios/${lectorPropietario.id}/credencial`)
          .set('Authorization', `Bearer ${crearToken(actor)}`)
          .expect(200);
      }
    });

    it('GET /usuarios/qr/:token debe responder 401 sin token y 403 para LECTOR', async () => {
      const server = app.getHttpServer();

      await request(server).get(`/usuarios/qr/${qrTokenValido}`).expect(401);

      await request(server)
        .get(`/usuarios/qr/${qrTokenValido}`)
        .set('Authorization', `Bearer ${crearToken(lectorPropietario)}`)
        .expect(403);
    });

    it('GET /usuarios/qr/:token debe responder 200 para BIBLIOTECARIO y ADMIN', async () => {
      const server = app.getHttpServer();

      for (const actor of [usuarioBibliotecario, usuarioAdmin]) {
        await request(server)
          .get(`/usuarios/qr/${qrTokenValido}`)
          .set('Authorization', `Bearer ${crearToken(actor)}`)
          .expect(200);
      }
    });

    it('PATCH /usuarios/:id/dictaminar debe rechazar aprobadoPorId en el body (400) y usar el usuario real del JWT', async () => {
      const server = app.getHttpServer();
      dictaminarEnTransaccionMock.mockClear();

      await request(server)
        .patch(`/usuarios/${lectorPropietario.id}/dictaminar`)
        .set('Authorization', `Bearer ${crearToken(usuarioAdmin)}`)
        .send({
          nuevoEstado: 'ACTIVO',
          aprobadoPorId: usuarioBibliotecario.id,
        })
        .expect(400);

      expect(dictaminarEnTransaccionMock).not.toHaveBeenCalled();

      await request(server)
        .patch(`/usuarios/${lectorPropietario.id}/dictaminar`)
        .set('Authorization', `Bearer ${crearToken(usuarioAdmin)}`)
        .set('x-forwarded-for', '192.168.1.99')
        .set('user-agent', 'BiblioTK-Web/1.0')
        .send({
          nuevoEstado: 'ACTIVO',
        })
        .expect(200);

      expect(dictaminarEnTransaccionMock).toHaveBeenCalledWith(
        expect.objectContaining({
          usuarioId: lectorPropietario.id,
          aprobadoPorId: usuarioAdmin.id,
          rolAprobador: 'ADMIN',
          direccionIp: '192.168.1.99',
          userAgent: 'BiblioTK-Web/1.0',
        }),
      );
    });

    it('GET/POST/PATCH/DELETE /usuarios/personal debe ser exclusivo de ADMIN (401 sin token, 403 para LECTOR y BIBLIOTECARIO, 200/201 para ADMIN)', async () => {
      const server = app.getHttpServer();

      await request(server).get('/usuarios/personal').expect(401);

      for (const actorSinPermiso of [lectorPropietario, usuarioBibliotecario]) {
        const token = crearToken(actorSinPermiso);
        await request(server)
          .get('/usuarios/personal')
          .set('Authorization', `Bearer ${token}`)
          .expect(403);
        await request(server)
          .post('/usuarios/personal')
          .set('Authorization', `Bearer ${token}`)
          .send({
            matriculaOIdentificador: 'BIB-002',
            nombre: 'Laura',
            apellidos: 'Mendoza',
            email: 'nuevo.biblio@bibliotk.edu.mx',
            password: 'Password#2026',
            rol: 'BIBLIOTECARIO',
          })
          .expect(403);
        await request(server)
          .patch(`/usuarios/personal/${usuarioBibliotecario.id}`)
          .set('Authorization', `Bearer ${token}`)
          .send({ estado: 'SUSPENDIDO' })
          .expect(403);
        await request(server)
          .delete(`/usuarios/personal/${usuarioBibliotecario.id}`)
          .set('Authorization', `Bearer ${token}`)
          .expect(403);
      }

      const tokenAdmin = crearToken(usuarioAdmin);
      await request(server)
        .get('/usuarios/personal')
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .expect(200);
      await request(server)
        .post('/usuarios/personal')
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .send({
          matriculaOIdentificador: 'BIB-002',
          nombre: 'Laura',
          apellidos: 'Mendoza',
          email: 'nuevo.biblio@bibliotk.edu.mx',
          password: 'Password#2026',
          rol: 'BIBLIOTECARIO',
        })
        .expect(201);
      await request(server)
        .patch(`/usuarios/personal/${usuarioBibliotecario.id}`)
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .send({ estado: 'SUSPENDIDO' })
        .expect(200);
      await request(server)
        .delete(`/usuarios/personal/${usuarioBibliotecario.id}`)
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .expect(200);
    });

    it('POST /usuarios/solicitud debe exigir aceptaTerminos: true y recaptchaToken válido (400 si falta/vacío, 403 si falla reCAPTCHA, 201 si es válido)', async () => {
      const server = app.getHttpServer();
      const baseBody = {
        matriculaOIdentificador: '202699111',
        nombre: 'Sofía',
        apellidos: 'López',
        email: 'sofia.lopez@universidad.edu.mx',
        password: 'Password#2026',
      };

      await request(server)
        .post('/usuarios/solicitud')
        .send({ ...baseBody, aceptaTerminos: true })
        .expect(400);

      await request(server)
        .post('/usuarios/solicitud')
        .send({ ...baseBody, aceptaTerminos: true, recaptchaToken: '   ' })
        .expect(400);

      await request(server)
        .post('/usuarios/solicitud')
        .send({ ...baseBody, recaptchaToken: 'valid-recaptcha-token' })
        .expect(400);

      await request(server)
        .post('/usuarios/solicitud')
        .send({
          ...baseBody,
          aceptaTerminos: false,
          recaptchaToken: 'valid-recaptcha-token',
        })
        .expect(400);

      verifyTokenMock.mockRejectedValueOnce(
        new ForbiddenException('Verificación reCAPTCHA inválida.'),
      );

      await request(server)
        .post('/usuarios/solicitud')
        .send({
          ...baseBody,
          aceptaTerminos: true,
          recaptchaToken: 'invalid-recaptcha-token',
        })
        .expect(403);

      const createdRes = await request(server)
        .post('/usuarios/solicitud')
        .send({
          ...baseBody,
          aceptaTerminos: true,
          recaptchaToken: 'valid-recaptcha-token',
        })
        .expect(201);

      const createdBody = createdRes.body as {
        aceptoTerminos?: boolean;
        fechaConsentimientoDatos?: string | null;
      };
      expect(createdBody.aceptoTerminos).toBe(true);
      expect(createdBody.fechaConsentimientoDatos).toBeTruthy();
    });

    it('POST /usuarios/solicitud/foto debe aceptar PNG válido (201), rechazar MIME inválido (400) y rechazar > 2 MB (413)', async () => {
      const server = app.getHttpServer();
      const pngBytes = Buffer.from([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
      ]);

      const okRes = await request(server)
        .post('/usuarios/solicitud/foto')
        .attach('foto', pngBytes, {
          filename: 'foto.png',
          contentType: 'image/png',
        })
        .expect(201);

      const uploadBody = okRes.body as { url?: string };
      expect(uploadBody.url).toBe('/uploads/usuarios/mock-uuid.png');

      await request(server)
        .post('/usuarios/solicitud/foto')
        .attach('foto', Buffer.from('texto plano'), {
          filename: 'script.txt',
          contentType: 'text/plain',
        })
        .expect(400);

      const oversized = Buffer.alloc(MAX_USER_PHOTO_SIZE_BYTES + 10, 0x01);
      await request(server)
        .post('/usuarios/solicitud/foto')
        .attach('foto', oversized, {
          filename: 'grande.png',
          contentType: 'image/png',
        })
        .expect(413);
    });

    it('PATCH /usuarios/:id/foto debe exigir rol BIBLIOTECARIO o ADMIN (401/403/200)', async () => {
      const server = app.getHttpServer();
      const pngBytes = Buffer.from([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      ]);

      await request(server)
        .patch(`/usuarios/${lectorPropietario.id}/foto`)
        .attach('foto', pngBytes, {
          filename: 'foto.png',
          contentType: 'image/png',
        })
        .expect(401);

      await request(server)
        .patch(`/usuarios/${lectorPropietario.id}/foto`)
        .set('Authorization', `Bearer ${crearToken(lectorPropietario)}`)
        .attach('foto', pngBytes, {
          filename: 'foto.png',
          contentType: 'image/png',
        })
        .expect(403);

      const okRes = await request(server)
        .patch(`/usuarios/${lectorPropietario.id}/foto`)
        .set('Authorization', `Bearer ${crearToken(usuarioBibliotecario)}`)
        .attach('foto', pngBytes, {
          filename: 'foto.png',
          contentType: 'image/png',
        })
        .expect(200);

      const updatedBody = okRes.body as { fotografiaUrl?: string | null };
      expect(updatedBody.fotografiaUrl).toBe('/uploads/usuarios/mock-uuid.png');
    });

    it('POST /usuarios y PATCH /usuarios/:id deben exigir contraseña robusta obligatoria en alta, topes 0..10 y 1..30 y fecha futura (HTTP)', async () => {
      const server = app.getHttpServer();
      const tokenAdmin = crearToken(usuarioAdmin);
      const futureIso = new Date(Date.now() + 86_400_000 * 60).toISOString();
      const pastIso = new Date(Date.now() - 86_400_000).toISOString();

      const baseAlumno = {
        matriculaOIdentificador: '2026-0999',
        nombre: 'Alejandro',
        apellidos: 'Morales Méndez',
        email: 'alejandro.morales@universidad.edu.mx',
      };

      // Alta sin password -> 400
      await request(server)
        .post('/usuarios')
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .send(baseAlumno)
        .expect(400);

      // Alta con password débil -> 400
      await request(server)
        .post('/usuarios')
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .send({ ...baseAlumno, password: 'password123' })
        .expect(400);

      // Alta con topes fuera de rango -> 400
      await request(server)
        .post('/usuarios')
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .send({ ...baseAlumno, password: 'AlumnoPass#2026', limiteLibros: 11 })
        .expect(400);

      await request(server)
        .post('/usuarios')
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .send({ ...baseAlumno, password: 'AlumnoPass#2026', limiteLibros: -1 })
        .expect(400);

      await request(server)
        .post('/usuarios')
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .send({ ...baseAlumno, password: 'AlumnoPass#2026', diasPrestamo: 31 })
        .expect(400);

      await request(server)
        .post('/usuarios')
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .send({ ...baseAlumno, password: 'AlumnoPass#2026', diasPrestamo: 0 })
        .expect(400);

      // Alta con fecha de expiración en el pasado -> 400
      await request(server)
        .post('/usuarios')
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .send({
          ...baseAlumno,
          password: 'AlumnoPass#2026',
          fechaExpiracionCredencial: pastIso,
        })
        .expect(400);

      // Alta válida -> 201
      await request(server)
        .post('/usuarios')
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .send({
          ...baseAlumno,
          password: 'AlumnoPass#2026',
          limiteLibros: 10,
          diasPrestamo: 30,
          fechaExpiracionCredencial: futureIso,
        })
        .expect(201);

      // Edición sin password -> 200
      await request(server)
        .patch(`/usuarios/${lectorPropietario.id}`)
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .send({ nombre: 'María Editada' })
        .expect(200);

      // Edición con password débil, tope inválido o fecha pasada -> 400
      await request(server)
        .patch(`/usuarios/${lectorPropietario.id}`)
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .send({ password: 'weakpassword' })
        .expect(400);

      await request(server)
        .patch(`/usuarios/${lectorPropietario.id}`)
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .send({ limiteLibros: 11 })
        .expect(400);

      await request(server)
        .patch(`/usuarios/${lectorPropietario.id}`)
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .send({ diasPrestamo: 31 })
        .expect(400);

      await request(server)
        .patch(`/usuarios/${lectorPropietario.id}`)
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .send({ fechaExpiracionCredencial: pastIso })
        .expect(400);

      // Edición con password robusta -> 200
      await request(server)
        .patch(`/usuarios/${lectorPropietario.id}`)
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .send({ password: 'NuevoPassword#2026' })
        .expect(200);
    });

    it('POST /usuarios/solicitud, /usuarios/personal y PATCH /usuarios/:id/dictaminar deben validar contraseña robusta y fecha futura (HTTP)', async () => {
      const server = app.getHttpServer();
      const tokenAdmin = crearToken(usuarioAdmin);
      const pastIso = new Date(Date.now() - 86_400_000).toISOString();
      const futureIso = new Date(Date.now() + 86_400_000 * 60).toISOString();

      await request(server)
        .post('/usuarios/solicitud')
        .send({
          matriculaOIdentificador: '202699112',
          nombre: 'Sofía',
          apellidos: 'López',
          email: 'sofia.debil@universidad.edu.mx',
          password: 'password123',
          aceptaTerminos: true,
          recaptchaToken: 'valid-recaptcha-token',
        })
        .expect(400);

      await request(server)
        .post('/usuarios/personal')
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .send({
          matriculaOIdentificador: 'BIB-003',
          nombre: 'Laura',
          apellidos: 'Mendoza',
          email: 'laura.debil@bibliotk.edu.mx',
          password: 'Password123',
          rol: 'BIBLIOTECARIO',
        })
        .expect(400);

      await request(server)
        .patch(`/usuarios/personal/${usuarioBibliotecario.id}`)
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .send({ password: 'Password123' })
        .expect(400);

      await request(server)
        .patch(`/usuarios/personal/${usuarioBibliotecario.id}`)
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .send({ password: 'StaffPassword#2026' })
        .expect(200);

      await request(server)
        .patch(`/usuarios/${lectorPropietario.id}/dictaminar`)
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .send({
          nuevoEstado: 'ACTIVO',
          fechaExpiracionCredencial: pastIso,
        })
        .expect(400);

      await request(server)
        .patch(`/usuarios/${lectorPropietario.id}/dictaminar`)
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .send({
          nuevoEstado: 'ACTIVO',
          fechaExpiracionCredencial: futureIso,
        })
        .expect(200);
    });

    it('GET /usuarios/personal debe incluir el estado mfa de cada colaborador (HTTP)', async () => {
      const server = app.getHttpServer();
      const tokenAdmin = crearToken(usuarioAdmin);

      const response = await request(server)
        .get('/usuarios/personal')
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .expect(200);

      const body = response.body as {
        data: Array<{
          id: string;
          mfa: {
            habilitado: boolean;
            bloqueadoHasta: string | null;
            fechaActivacion: string | null;
          };
        }>;
        meta: { totalItems: number };
      };

      expect(body.meta.totalItems).toBe(2);
      expect(body.data[0].mfa).toEqual({
        habilitado: true,
        bloqueadoHasta: null,
        fechaActivacion: '2026-11-10T10:00:00.000Z',
      });
      expect(body.data[1].mfa).toEqual({
        habilitado: false,
        bloqueadoHasta: null,
        fechaActivacion: null,
      });
    });
  });
});
