import { Controller, Get } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, type TestingModule } from '@nestjs/testing';
import { apiReference } from '@scalar/nestjs-api-reference';
import { eq } from 'drizzle-orm';
import type { Request, Response } from 'express';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { Public } from '../src/auth/decorators/public.decorator';
import type { JwtPayload } from '../src/auth/interfaces/jwt-payload.interface';
import { JsonLogWriter } from '../src/common/observability/json-log.writer';
import type { MetricasServidorDto } from '../src/common/observability/dto/metricas-servidor.dto';
import type { Env } from '../src/config/env.validation';
import {
  configureApiDocs,
  configureHttpSecurity,
} from '../src/config/http-security.config';
import {
  DRIZZLE_DB,
  type DrizzleDatabase,
} from '../src/database/database.provider';
import { usuarios } from '../src/database/schema/usuarios.schema';
import { IsbnMetadataProvider } from '../src/modules/books/providers/isbn-metadata.provider';
import {
  buildClientIpHeader,
  cleanupE2eRecords,
  createE2eUser,
  MockIsbnMetadataProvider,
  type E2eCleanupTargets,
  type E2eUserFixture,
} from './e2e-helpers';

jest.mock('@scalar/nestjs-api-reference', () => ({
  apiReference: jest.fn(),
}));

const MENSAJE_FALLA_INTERNA = 'detalle-interno-que-no-debe-salir';

@Controller('__test-seguridad')
class FallaInternaTestController {
  @Get('falla')
  @Public()
  fallar(): never {
    throw new Error(MENSAJE_FALLA_INTERNA);
  }
}

type RegistroLog = [string, string, Record<string, unknown>];

/** Codifica en base64url un objeto para construir JWT manipulados. */
const base64Url = (valor: object): string =>
  Buffer.from(JSON.stringify(valor)).toString('base64url');

describe('Seguridad OWASP y observabilidad (e2e)', () => {
  let app: NestExpressApplication;
  let db: DrizzleDatabase;
  let jwtService: JwtService;
  let configService: ConfigService<Env, true>;
  let logWriteSpy: jest.SpyInstance;

  let admin: E2eUserFixture;
  let lector: E2eUserFixture;
  let tokenAdmin = '';
  let tokenLector = '';

  const suffix = `seg${Date.now()}`;
  const targets: E2eCleanupTargets = {
    userIds: [],
    bookIds: [],
    ejemplarIds: [],
    prestamoIds: [],
    autorNames: [],
    categoriaNames: [],
  };
  let ipCounter = 900;
  const nextIp = () => buildClientIpHeader(ipCounter++);

  const firmarToken = (user: E2eUserFixture): string => {
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      matricula: user.matriculaOIdentificador,
      rol: user.rol,
      scope: 'access',
      amr: ['pwd'],
    };
    return jwtService.sign(payload);
  };

  const registrosLog = (): RegistroLog[] =>
    logWriteSpy.mock.calls as RegistroLog[];

  const solicitudValida = (clave: string) => ({
    matriculaOIdentificador: `SEG-${clave}-${suffix}`.slice(0, 50),
    nombre: 'Seguridad',
    apellidos: 'Prueba E2E',
    email: `e2e.seguridad.${clave}.${suffix}@bibliotk.test`,
    password: 'PasswordSeguridad#2026',
    aceptaTerminos: true,
    recaptchaToken: 'e2e-recaptcha-token',
  });

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [FallaInternaTestController],
    })
      .overrideProvider(IsbnMetadataProvider)
      .useClass(MockIsbnMetadataProvider)
      .compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>();
    configService = app.get<ConfigService<Env, true>>(ConfigService);
    configureHttpSecurity(app, configService);
    await app.init();

    db = app.get<DrizzleDatabase>(DRIZZLE_DB);
    jwtService = app.get(JwtService);
    logWriteSpy = jest.spyOn(app.get(JsonLogWriter), 'write');

    admin = await createE2eUser(db, { rol: 'ADMIN', suffix });
    lector = await createE2eUser(db, { rol: 'LECTOR', suffix });
    targets.userIds.push(admin.id, lector.id);

    tokenAdmin = firmarToken(admin);
    tokenLector = firmarToken(lector);
  });

  afterAll(async () => {
    await cleanupE2eRecords(db, targets);
    await app.close();
  });

  describe('A03 Inyección SQL en la búsqueda del catálogo', () => {
    it.each([
      "' OR 1=1 --",
      "' OR '1'='1",
      "'; DROP TABLE libros; --",
      "%' UNION SELECT password_hash FROM usuarios --",
    ])('trata %p como texto literal: 200 sin resultados', async (payload) => {
      const res = await request(app.getHttpServer())
        .get('/catalogo/libros')
        .query({ busqueda: payload })
        .expect(200);

      const body = res.body as {
        items: unknown[];
        meta: { totalItems: number };
      };
      expect(body.items).toEqual([]);
      expect(body.meta.totalItems).toBe(0);
      expect(JSON.stringify(body)).not.toMatch(/password|\$2[aby]\$/i);
    });

    it('la tabla libros sigue existiendo tras el intento de DROP', async () => {
      await request(app.getHttpServer()).get('/catalogo/libros').expect(200);
    });

    it('rechaza con 400 un filtro numérico con SQL inyectado', async () => {
      await request(app.getHttpServer())
        .get('/catalogo/libros')
        .query({ categoriaId: '1 OR 1=1' })
        .expect(400);
    });
  });

  describe('A03 XSS almacenado en campos libres', () => {
    it('guarda <script> como texto y lo devuelve como JSON con nosniff, nunca como HTML', async () => {
      const nombre = '<script>alert("xss")</script>';
      const apellidos = '<img src=x onerror=alert(1)>';

      const res = await request(app.getHttpServer())
        .post('/usuarios/solicitud')
        .set('X-Forwarded-For', nextIp())
        .send({ ...solicitudValida('xss'), nombre, apellidos })
        .expect(201);

      const body = res.body as {
        id: string;
        nombre: string;
        apellidos: string;
      };
      targets.userIds.push(body.id);

      expect(res.headers['content-type']).toMatch(/^application\/json/);
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      // Se almacena el texto tal cual: el escape ocurre al renderizar en Angular
      // (interpolación), así que la API no debe transformarlo ni servirlo como HTML.
      expect(body.nombre).toBe(nombre);
      expect(body.apellidos).toBe(apellidos);
    });
  });

  describe('A01/A08 Mass assignment en el registro público', () => {
    it.each([
      ['rol', { rol: 'ADMIN' }],
      ['estado', { estado: 'ACTIVO' }],
    ])(
      'rechaza con 400 la propiedad %s y no crea la cuenta',
      async (clave, extra) => {
        const solicitud = solicitudValida(`ma-${clave}`);

        const res = await request(app.getHttpServer())
          .post('/usuarios/solicitud')
          .set('X-Forwarded-For', nextIp())
          .send({ ...solicitud, ...extra })
          .expect(400);

        expect(JSON.stringify(res.body)).toContain(
          `property ${clave} should not exist`,
        );

        const creados = await db
          .select({ id: usuarios.id })
          .from(usuarios)
          .where(eq(usuarios.email, solicitud.email));
        expect(creados).toHaveLength(0);
      },
    );
  });

  describe('A07 JWT manipulado', () => {
    it('acepta el token legítimo del LECTOR como control', async () => {
      await request(app.getHttpServer())
        .get('/auth/me')
        .set('Authorization', `Bearer ${tokenLector}`)
        .expect(200);
      await request(app.getHttpServer())
        .get('/usuarios')
        .set('Authorization', `Bearer ${tokenLector}`)
        .expect(403);
    });

    it('rechaza con 401 un token firmado con otra clave', async () => {
      const otraClave = new JwtService({
        secret: 'clave-de-un-atacante-0123456789',
      });
      const token = otraClave.sign({
        sub: admin.id,
        email: admin.email,
        matricula: admin.matriculaOIdentificador,
        rol: 'ADMIN',
        scope: 'access',
      });

      await request(app.getHttpServer())
        .get('/auth/me')
        .set('Authorization', `Bearer ${token}`)
        .expect(401);
    });

    it('rechaza con 401 un token con alg: none', async () => {
      const ahora = Math.floor(Date.now() / 1000);
      const token = `${base64Url({ alg: 'none', typ: 'JWT' })}.${base64Url({
        sub: admin.id,
        email: admin.email,
        matricula: admin.matriculaOIdentificador,
        rol: 'ADMIN',
        scope: 'access',
        iat: ahora,
        exp: ahora + 3600,
      })}.`;

      await request(app.getHttpServer())
        .get('/auth/me')
        .set('Authorization', `Bearer ${token}`)
        .expect(401);
    });

    it('rechaza con 401 un token del LECTOR con rol cambiado a ADMIN', async () => {
      const [header, payload, firma] = tokenLector.split('.');
      const claims = JSON.parse(
        Buffer.from(payload, 'base64url').toString('utf8'),
      ) as JwtPayload;
      const manipulado = `${header}.${base64Url({ ...claims, rol: 'ADMIN' })}.${firma}`;

      await request(app.getHttpServer())
        .get('/usuarios')
        .set('Authorization', `Bearer ${manipulado}`)
        .expect(401);
    });
  });

  describe('A05 CORS', () => {
    it('no devuelve Access-Control-Allow-Origin a un origen no permitido', async () => {
      const origenMalicioso = 'https://sitio-malicioso.example';

      const preflight = await request(app.getHttpServer())
        .options('/auth/login')
        .set('Origin', origenMalicioso)
        .set('Access-Control-Request-Method', 'POST');
      const simple = await request(app.getHttpServer())
        .get('/catalogo/libros')
        .set('Origin', origenMalicioso);

      expect(preflight.headers['access-control-allow-origin']).toBeUndefined();
      expect(simple.headers['access-control-allow-origin']).toBeUndefined();
    });

    it('sí lo devuelve al origen configurado en CORS_ORIGIN', async () => {
      const origenPermitido = configService
        .get('CORS_ORIGIN', { infer: true })
        .split(',')[0]
        .trim();

      const res = await request(app.getHttpServer())
        .get('/catalogo/libros')
        .set('Origin', origenPermitido)
        .expect(200);

      expect(res.headers['access-control-allow-origin']).toBe(origenPermitido);
    });
  });

  describe('A07 Rate limit del login', () => {
    it('responde 429 al sexto intento de login en un minuto desde la misma IP', async () => {
      const ip = nextIp();
      const intento = () =>
        request(app.getHttpServer())
          .post('/auth/login')
          .set('X-Forwarded-For', ip)
          .send({
            identifier: `no.existe.${suffix}@bibliotk.test`,
            password: 'PasswordIncorrecta#1',
          });

      for (let i = 0; i < 5; i += 1) {
        await intento().expect(401);
      }
      await intento().expect(429);
    });
  });

  describe('A05 /docs en producción', () => {
    const crearAppDocs = async (
      nodeEnv: Env['NODE_ENV'],
    ): Promise<NestExpressApplication> => {
      const modulo = await Test.createTestingModule({}).compile();
      const appDocs = modulo.createNestApplication<NestExpressApplication>({
        logger: false,
      });
      const configFalsa = {
        get: (clave: string) => (clave === 'NODE_ENV' ? nodeEnv : undefined),
      } as unknown as ConfigService<Env, true>;

      configureApiDocs(appDocs, configFalsa, { writeOpenApiFile: false });
      await appDocs.init();
      return appDocs;
    };

    beforeAll(() => {
      (apiReference as jest.Mock).mockImplementation(
        () => (_req: Request, res: Response) => {
          res.status(200).send('documentacion');
        },
      );
    });

    it('monta /docs fuera de producción (control)', async () => {
      const appDocs = await crearAppDocs('development');
      await request(appDocs.getHttpServer()).get('/docs').expect(200);
      await appDocs.close();
    });

    it('no monta /docs con NODE_ENV=production', async () => {
      const appDocs = await crearAppDocs('production');
      await request(appDocs.getHttpServer()).get('/docs').expect(404);
      await appDocs.close();
    });
  });

  describe('Monitoreo: GET /health/metrics', () => {
    it('responde 401 sin token', async () => {
      await request(app.getHttpServer()).get('/health/metrics').expect(401);
    });

    it('responde 403 a un LECTOR', async () => {
      await request(app.getHttpServer())
        .get('/health/metrics')
        .set('Authorization', `Bearer ${tokenLector}`)
        .expect(403);
    });

    it('responde 200 al ADMIN con uptime, peticiones, latencia y BD', async () => {
      const res = await request(app.getHttpServer())
        .get('/health/metrics')
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .expect(200);

      const body = res.body as MetricasServidorDto;
      expect(body.uptimeSegundos).toBeGreaterThanOrEqual(0);
      expect(body.peticiones.total).toBeGreaterThan(0);
      expect(body.peticiones.porStatus['401']).toBeGreaterThan(0);
      expect(body.peticiones.porClase['2xx']).toBeGreaterThan(0);
      expect(body.latenciaMs.p50).toEqual(expect.any(Number));
      expect(body.latenciaMs.p95).toEqual(expect.any(Number));
      expect(body.baseDeDatos.estado).toBe('up');
    });
  });

  describe('Logging HTTP estructurado', () => {
    it('responde un 500 sin stack ni detalle y con el requestId que queda en el log', async () => {
      logWriteSpy.mockClear();

      const res = await request(app.getHttpServer())
        .get('/__test-seguridad/falla')
        .expect(500);

      const requestId = String(res.headers['x-request-id']);
      expect(requestId).toBeTruthy();
      expect(res.body).toEqual({
        statusCode: 500,
        message: 'Error interno del servidor.',
        requestId,
      });
      expect(JSON.stringify(res.body)).not.toContain(MENSAJE_FALLA_INTERNA);

      const errorLog = registrosLog().find(
        ([, ctx]) => ctx === 'ExceptionFilter',
      );
      expect(errorLog?.[2]).toMatchObject({
        requestId,
        status: 500,
        message: MENSAJE_FALLA_INTERNA,
      });
      expect(String(errorLog?.[2].stack)).toContain(
        'FallaInternaTestController',
      );
    });

    it('registra una línea JSON por petición sin contraseñas ni JWT', async () => {
      logWriteSpy.mockClear();

      const login = await request(app.getHttpServer())
        .post('/auth/login')
        .set('X-Forwarded-For', nextIp())
        .send({ identifier: lector.email, password: lector.password })
        .expect(200);
      const accessToken = (login.body as { accessToken?: string }).accessToken;

      await request(app.getHttpServer())
        .get('/auth/me')
        .set('Authorization', `Bearer ${tokenLector}`)
        .expect(200);

      const http = registrosLog().filter(([, ctx]) => ctx === 'HTTP');
      expect(http).toHaveLength(2);

      const [, , loginLog] = http[0];
      expect(loginLog).toMatchObject({
        method: 'POST',
        path: '/auth/login',
        status: 200,
      });
      expect(Object.keys(http[1][2]).sort()).toEqual(
        ['ip', 'method', 'ms', 'path', 'requestId', 'status', 'userId'].sort(),
      );
      expect(http[1][2].userId).toBe(lector.id);

      const todo = JSON.stringify(registrosLog());
      expect(todo).not.toContain(lector.password);
      expect(todo).not.toContain(tokenLector);
      if (accessToken) {
        expect(todo).not.toContain(accessToken);
      }
      expect(todo).not.toMatch(/eyJ[A-Za-z0-9_-]+\.eyJ/);
    });
  });
});
