import { MfaGuard } from '../auth/mfa/guards/mfa.guard';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { SwaggerModule } from '@nestjs/swagger';
import { Test, type TestingModule } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { apiReference } from '@scalar/nestjs-api-reference';
import request from 'supertest';
import { AppController } from '../app.controller';
import { AppService } from '../app.service';
import { AuthController } from '../auth/auth.controller';
import { AuthService } from '../auth/auth.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PreguntaSeguridadService } from '../auth/pregunta-seguridad.service';
import { SesionesService } from '../auth/sesiones.service';
import { UsuariosController } from '../modules/usuarios/usuarios.controller';
import { UsuariosService } from '../modules/usuarios/usuarios.service';
import type { Env } from './env.validation';
import {
  configureApiDocs,
  configureHttpSecurity,
} from './http-security.config';

jest.mock('@scalar/nestjs-api-reference', () => ({
  apiReference: jest.fn(
    (options: { content?: { info?: { title?: string } } }) =>
      (
        _req: unknown,
        res: {
          type: (contentType: string) => { send: (body: string) => void };
        },
      ) => {
        const title = options.content?.info?.title ?? 'API Docs';
        res.type('text/html').send(`<html><title>${title}</title></html>`);
      },
  ),
}));

function createConfigServiceMock(
  nodeEnv: Env['NODE_ENV'],
): ConfigService<Env, true> {
  const values: Record<string, unknown> = {
    NODE_ENV: nodeEnv,
    CORS_ORIGIN: 'http://localhost:4200,http://localhost',
    PORT: 3000,
  };

  return {
    get: jest.fn((key: keyof Env) => values[key]),
  } as unknown as ConfigService<Env, true>;
}

describe('HTTP Security & Rate Limiting', () => {
  const appServiceMock = {
    getHello: jest.fn().mockReturnValue('BiblioTK API'),
    checkHealth: jest.fn(),
  };

  afterEach(() => {
    jest.clearAllMocks();
    jest.restoreAllMocks();
  });

  it('debe aplicar cabeceras helmet sin romper CORS ni la carga de /assets/*', async () => {
    const configService = createConfigServiceMock('production');
    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [{ provide: AppService, useValue: appServiceMock }],
    }).compile();

    const app = moduleFixture.createNestApplication<NestExpressApplication>();
    configureHttpSecurity(app, configService);
    configureApiDocs(app, configService, { writeOpenApiFile: false });
    await app.init();

    try {
      const server = app.getHttpServer();

      const healthRes = await request(server)
        .get('/')
        .set('Origin', 'http://localhost:4200')
        .expect(200);

      expect(healthRes.headers['x-content-type-options']).toBe('nosniff');
      expect(healthRes.headers['x-frame-options']).toBe('SAMEORIGIN');
      expect(healthRes.headers['cross-origin-resource-policy']).toBe(
        'cross-origin',
      );
      expect(healthRes.headers['x-powered-by']).toBeUndefined();
      expect(healthRes.headers['access-control-allow-origin']).toBe(
        'http://localhost:4200',
      );

      const assetRes = await request(server)
        .get('/assets/images/book-placeholder.webp')
        .set('Origin', 'http://localhost:4200')
        .expect(200);

      expect(assetRes.headers['cross-origin-resource-policy']).toBe(
        'cross-origin',
      );
      expect(assetRes.headers['access-control-allow-origin']).toBe(
        'http://localhost:4200',
      );
    } finally {
      await app.close();
    }
  });

  it('debe ocultar /docs y omitir escritura de openapi.json cuando NODE_ENV=production', async () => {
    const configService = createConfigServiceMock('production');
    const swaggerSpy = jest.spyOn(SwaggerModule, 'createDocument');

    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [{ provide: AppService, useValue: appServiceMock }],
    }).compile();

    const app = moduleFixture.createNestApplication<NestExpressApplication>();
    configureHttpSecurity(app, configService);
    configureApiDocs(app, configService);
    await app.init();

    try {
      await request(app.getHttpServer()).get('/docs').expect(404);
      expect(swaggerSpy).not.toHaveBeenCalled();
      expect(apiReference).not.toHaveBeenCalled();
    } finally {
      await app.close();
    }
  });

  it('debe exponer /docs cuando NODE_ENV=development', async () => {
    const configService = createConfigServiceMock('development');

    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [{ provide: AppService, useValue: appServiceMock }],
    }).compile();

    const app = moduleFixture.createNestApplication<NestExpressApplication>();
    configureHttpSecurity(app, configService);
    configureApiDocs(app, configService, { writeOpenApiFile: false });
    await app.init();

    try {
      const res = await request(app.getHttpServer()).get('/docs').expect(200);
      expect(res.text).toContain('BiblioTK API');
    } finally {
      await app.close();
    }
  });

  it('debe limitar a 5 peticiones/minuto (429 al exceder) en POST /auth/login y POST /usuarios/solicitud', async () => {
    const configService = createConfigServiceMock('development');

    const authServiceMock = {
      login: jest.fn().mockResolvedValue({
        accessToken: 'jwt-token',
        tokenType: 'Bearer',
        expiresIn: 28800,
        user: {
          id: '550e8400-e29b-41d4-a716-446655440000',
          matriculaOIdentificador: '202614098',
          nombre: 'Ana',
          apellidos: 'Pérez',
          email: 'ana@universidad.edu.mx',
          telefono: null,
          fotografiaUrl: '/assets/images/avatar-placeholder.webp',
          carreraOArea: null,
          rol: 'LECTOR',
          estado: 'ACTIVO',
          limiteLibros: 3,
          diasPrestamo: 14,
          ultimoAcceso: null,
        },
      }),
      getProfile: jest.fn(),
    };

    const usuariosServiceMock = {
      crearSolicitud: jest.fn().mockResolvedValue({
        id: '550e8400-e29b-41d4-a716-446655440000',
        matriculaOIdentificador: '202614098',
        nombre: 'Ana',
        apellidos: 'Pérez',
        email: 'ana@universidad.edu.mx',
        telefono: null,
        fotografiaUrl: '/assets/images/avatar-placeholder.webp',
        carreraOArea: null,
        rol: 'LECTOR',
        estado: 'PENDIENTE',
        limiteLibros: 3,
        diasPrestamo: 14,
        aprobadoPorId: null,
        fechaAprobacion: null,
        motivoRechazoOSuspension: null,
        aceptoTerminos: true,
        fechaConsentimientoDatos: new Date('2026-12-01T10:00:00.000Z'),
        ultimoAcceso: null,
        createdAt: new Date('2026-12-01T10:00:00.000Z'),
        updatedAt: new Date('2026-12-01T10:00:00.000Z'),
      }),
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [
        ThrottlerModule.forRoot([
          {
            name: 'default',
            ttl: 60_000,
            limit: 100,
          },
        ]),
      ],
      controllers: [AuthController, UsuariosController],
      providers: [
        { provide: AuthService, useValue: authServiceMock },
        { provide: SesionesService, useValue: {} },
        { provide: PreguntaSeguridadService, useValue: {} },
        { provide: UsuariosService, useValue: usuariosServiceMock },
        { provide: APP_GUARD, useClass: ThrottlerGuard },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(MfaGuard)
      .useValue({ canActivate: () => true })
      .compile();

    const app = moduleFixture.createNestApplication<NestExpressApplication>();
    configureHttpSecurity(app, configService);
    await app.init();

    try {
      const server = app.getHttpServer();

      for (let i = 0; i < 5; i += 1) {
        await request(server)
          .post('/auth/login')
          .set('X-Forwarded-For', '198.51.100.10')
          .send({
            identifier: 'ana@universidad.edu.mx',
            password: 'Password#2026',
          })
          .expect(200);
      }

      await request(server)
        .post('/auth/login')
        .set('X-Forwarded-For', '198.51.100.10')
        .send({
          identifier: 'ana@universidad.edu.mx',
          password: 'Password#2026',
        })
        .expect(429);

      for (let i = 0; i < 5; i += 1) {
        await request(server)
          .post('/usuarios/solicitud')
          .set('X-Forwarded-For', '198.51.100.20')
          .send({
            matriculaOIdentificador: '202614098',
            nombre: 'Ana',
            apellidos: 'Pérez',
            email: 'ana@universidad.edu.mx',
            password: 'Password#2026',
            aceptaTerminos: true,
            recaptchaToken: 'test-recaptcha-token',
          })
          .expect(201);
      }

      await request(server)
        .post('/usuarios/solicitud')
        .set('X-Forwarded-For', '198.51.100.20')
        .send({
          matriculaOIdentificador: '202614098',
          nombre: 'Ana',
          apellidos: 'Pérez',
          email: 'ana@universidad.edu.mx',
          password: 'Password#2026',
          aceptaTerminos: true,
          recaptchaToken: 'test-recaptcha-token',
        })
        .expect(429);
    } finally {
      await app.close();
    }
  });
});
