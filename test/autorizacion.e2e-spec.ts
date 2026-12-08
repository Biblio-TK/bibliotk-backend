import { Controller, Get } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, type TestingModule } from '@nestjs/testing';
import { inArray } from 'drizzle-orm';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import type { JwtPayload } from '../src/auth/interfaces/jwt-payload.interface';
import type { Env } from '../src/config/env.validation';
import { configureHttpSecurity } from '../src/config/http-security.config';
import {
  DRIZZLE_DB,
  type DrizzleDatabase,
} from '../src/database/database.provider';
import {
  solicitudesAutoprestamo,
  solicitudesAutoprestamoEjemplares,
} from '../src/database/schema/autoprestamo.schema';
import { ejemplares, libros } from '../src/database/schema/books.schema';
import { prestamos } from '../src/database/schema/circulacion.schema';
import {
  credencialesQr,
  type RolUsuario,
} from '../src/database/schema/usuarios.schema';
import { IsbnMetadataProvider } from '../src/modules/books/providers/isbn-metadata.provider';
import {
  buildClientIpHeader,
  buildTestIsbn13,
  cleanupE2eRecords,
  createE2eUser,
  MockIsbnMetadataProvider,
  type E2eCleanupTargets,
  type E2eUserFixture,
} from './e2e-helpers';

jest.mock('@scalar/nestjs-api-reference', () => ({
  apiReference: jest.fn(),
}));

@Controller('__test-default-auth')
class SinDecoradoresTestController {
  @Get('privado')
  obtenerPrivado(): { ok: boolean } {
    return { ok: true };
  }
}

describe('Autorización global, RBAC y propiedad de recursos (e2e)', () => {
  let app: NestExpressApplication;
  let db: DrizzleDatabase;
  let jwtService: JwtService;
  let admin: E2eUserFixture;
  let bibliotecario: E2eUserFixture;
  let lectorA: E2eUserFixture;
  let lectorB: E2eUserFixture;

  let tokenAdmin = '';
  let tokenBiblio = '';
  let tokenLectorA = '';
  let tokenLectorB = '';
  let tokenExpirado = '';

  let libroId = '';
  let ejemplarPrestadoId = '';
  let ejemplarDisponibleId = '';
  let prestamoDeLectorBId = '';
  let solicitudDeLectorBId = '';

  const suffix = `authz${Date.now()}`;
  const targets: E2eCleanupTargets = {
    userIds: [],
    bookIds: [],
    ejemplarIds: [],
    prestamoIds: [],
    autorNames: [],
    categoriaNames: [],
  };
  let ipCounter = 50;

  const server = () => app.getHttpServer() as Parameters<typeof request>[0];
  const nextIp = () => buildClientIpHeader(ipCounter++);

  const signAccessToken = (
    user: E2eUserFixture,
    expiresIn?: number,
  ): string => {
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      matricula: user.matriculaOIdentificador,
      rol: user.rol,
      scope: 'access',
      amr: ['pwd'],
    };
    return expiresIn !== undefined
      ? jwtService.sign(payload, { expiresIn })
      : jwtService.sign(payload);
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [SinDecoradoresTestController],
    })
      .overrideProvider(IsbnMetadataProvider)
      .useClass(MockIsbnMetadataProvider)
      .compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>();
    const configService = app.get<ConfigService<Env, true>>(ConfigService);
    configureHttpSecurity(app, configService);
    await app.init();

    db = app.get<DrizzleDatabase>(DRIZZLE_DB);
    jwtService = app.get(JwtService);

    admin = await createE2eUser(db, { rol: 'ADMIN', suffix });
    bibliotecario = await createE2eUser(db, {
      rol: 'BIBLIOTECARIO',
      suffix,
    });
    lectorA = await createE2eUser(db, {
      rol: 'LECTOR',
      suffix: `${suffix}a`,
    });
    lectorB = await createE2eUser(db, {
      rol: 'LECTOR',
      suffix: `${suffix}b`,
    });

    targets.userIds.push(admin.id, bibliotecario.id, lectorA.id, lectorB.id);

    tokenAdmin = signAccessToken(admin);
    tokenBiblio = signAccessToken(bibliotecario);
    tokenLectorA = signAccessToken(lectorA);
    tokenLectorB = signAccessToken(lectorB);
    tokenExpirado = signAccessToken(lectorA, -10);

    await db.insert(credencialesQr).values([
      {
        usuarioId: lectorA.id,
        qrTokenHash: `QR-${suffix}-A`,
        estaActiva: true,
        fechaExpiracion: new Date(Date.now() + 86_400_000),
      },
      {
        usuarioId: lectorB.id,
        qrTokenHash: `QR-${suffix}-B`,
        estaActiva: true,
        fechaExpiracion: new Date(Date.now() + 86_400_000),
      },
    ]);

    const [libro] = await db
      .insert(libros)
      .values({
        isbn: buildTestIsbn13(Date.now() + 77),
        titulo: `Libro Autorización E2E ${suffix}`,
        formato: 'FISICO',
      })
      .returning({ id: libros.id });
    libroId = libro.id;
    targets.bookIds.push(libroId);

    const [ej1, ej2] = await db
      .insert(ejemplares)
      .values([
        {
          libroId,
          codigoInventario: `INV-AUTHZ-1-${suffix}`,
          signaturaTopografica: 'QA76.9.A9',
          pasillo: 'P1',
          estante: 'E1',
          estado: 'PRESTADO',
        },
        {
          libroId,
          codigoInventario: `INV-AUTHZ-2-${suffix}`,
          signaturaTopografica: 'QA76.9.A9',
          pasillo: 'P1',
          estante: 'E2',
          estado: 'DISPONIBLE',
        },
      ])
      .returning({ id: ejemplares.id });
    ejemplarPrestadoId = ej1.id;
    ejemplarDisponibleId = ej2.id;
    targets.ejemplarIds.push(ejemplarPrestadoId, ejemplarDisponibleId);

    const ahora = new Date();
    const limite = new Date(ahora.getTime() + 14 * 86_400_000);
    const [prestamo] = await db
      .insert(prestamos)
      .values({
        usuarioId: lectorB.id,
        ejemplarId: ejemplarPrestadoId,
        bibliotecarioSalidaId: bibliotecario.id,
        fechaPrestamo: ahora,
        fechaLimite: limite,
        estado: 'ACTIVO',
      })
      .returning({ id: prestamos.id });
    prestamoDeLectorBId = prestamo.id;
    targets.prestamoIds.push(prestamoDeLectorBId);

    const [solicitud] = await db
      .insert(solicitudesAutoprestamo)
      .values({
        folio: `AP-E2E-${Date.now().toString().slice(-8)}`,
        usuarioId: lectorB.id,
        estado: 'PENDIENTE',
        expiraEn: new Date(ahora.getTime() + 30 * 60_000),
      })
      .returning({ id: solicitudesAutoprestamo.id });
    solicitudDeLectorBId = solicitud.id;

    await db.insert(solicitudesAutoprestamoEjemplares).values({
      solicitudId: solicitudDeLectorBId,
      ejemplarId: ejemplarDisponibleId,
      autorizado: false,
    });
  });

  afterAll(async () => {
    if (solicitudDeLectorBId) {
      await db
        .delete(solicitudesAutoprestamo)
        .where(inArray(solicitudesAutoprestamo.id, [solicitudDeLectorBId]));
    }
    await cleanupE2eRecords(db, targets);
    await app.close();
  });

  it('seguro por defecto: un endpoint nuevo sin decoradores responde 401 sin token y 200 con JWT válido', async () => {
    await request(server()).get('/__test-default-auth/privado').expect(401);
    await request(server())
      .get('/__test-default-auth/privado')
      .set('Authorization', `Bearer ${tokenLectorA}`)
      .expect(200)
      .expect({ ok: true });
  });

  describe('Matriz de autenticación (401 sin token y con token expirado en todos los controladores)', () => {
    const rutasProtegidas = (): Array<{
      metodo: 'get' | 'post' | 'patch';
      ruta: string;
    }> => [
      { metodo: 'get', ruta: '/auth/me' },
      { metodo: 'get', ruta: '/auth/mfa/estado' },
      { metodo: 'get', ruta: '/auditoria/logs' },
      { metodo: 'get', ruta: '/autoprestamo/solicitudes/mias' },
      { metodo: 'get', ruta: '/libros/inventario' },
      {
        metodo: 'get',
        ruta: `/catalogo/recomendaciones/lector/${lectorA.id}`,
      },
      { metodo: 'get', ruta: '/catalogo/recomendaciones/mias' },
      { metodo: 'get', ruta: '/circulacion/mis-prestamos' },
      { metodo: 'get', ruta: '/multas' },
      { metodo: 'get', ruta: `/multas/usuario/${lectorA.id}` },
      { metodo: 'get', ruta: '/prestamos' },
      { metodo: 'post', ruta: '/storage/upload?carpeta=documentos' },
      { metodo: 'get', ruta: '/sync/historial' },
      { metodo: 'get', ruta: '/usuarios' },
      { metodo: 'get', ruta: `/usuarios/${lectorA.id}/credencial` },
    ];

    it('rechaza con 401 sin token en todos los controladores protegidos', async () => {
      for (const item of rutasProtegidas()) {
        await request(server())[item.metodo](item.ruta).expect(401);
      }
    });

    it('rechaza con 401 un JWT expirado', async () => {
      for (const item of rutasProtegidas().slice(0, 6)) {
        await request(server())
          [item.metodo](item.ruta)
          .set('Authorization', `Bearer ${tokenExpirado}`)
          .expect(401);
      }
    });
  });

  describe('Matriz de roles (403 con rol incorrecto)', () => {
    const tokenPorRol = (rol: RolUsuario): string => {
      if (rol === 'ADMIN') return tokenAdmin;
      if (rol === 'BIBLIOTECARIO') return tokenBiblio;
      return tokenLectorA;
    };

    it.each<{
      metodo: 'get' | 'post' | 'patch';
      ruta: string;
      rolProhibido: RolUsuario;
    }>([
      { metodo: 'get', ruta: '/libros/inventario', rolProhibido: 'LECTOR' },
      { metodo: 'get', ruta: '/prestamos', rolProhibido: 'LECTOR' },
      { metodo: 'get', ruta: '/multas', rolProhibido: 'LECTOR' },
      { metodo: 'get', ruta: '/usuarios', rolProhibido: 'LECTOR' },
      { metodo: 'get', ruta: '/sync/historial', rolProhibido: 'LECTOR' },
      {
        metodo: 'get',
        ruta: '/autoprestamo/solicitudes/pendientes',
        rolProhibido: 'LECTOR',
      },
      {
        metodo: 'post',
        ruta: '/storage/upload?carpeta=documentos',
        rolProhibido: 'LECTOR',
      },
      {
        metodo: 'get',
        ruta: '/auditoria/logs',
        rolProhibido: 'BIBLIOTECARIO',
      },
      {
        metodo: 'get',
        ruta: '/usuarios/personal',
        rolProhibido: 'BIBLIOTECARIO',
      },
      {
        metodo: 'patch',
        ruta: '/multas/configuracion/tarifa_multa_diaria',
        rolProhibido: 'BIBLIOTECARIO',
      },
      {
        metodo: 'post',
        ruta: `/auth/mfa/usuarios/00000000-0000-4000-8000-000000000001/reset`,
        rolProhibido: 'BIBLIOTECARIO',
      },
      {
        metodo: 'get',
        ruta: '/circulacion/mis-prestamos',
        rolProhibido: 'BIBLIOTECARIO',
      },
      {
        metodo: 'get',
        ruta: '/autoprestamo/solicitudes/mias',
        rolProhibido: 'ADMIN',
      },
    ])(
      '$metodo $ruta responde 403 para rol $rolProhibido',
      async ({ metodo, ruta, rolProhibido }) => {
        await request(server())
          [metodo](ruta)
          .set('Authorization', `Bearer ${tokenPorRol(rolProhibido)}`)
          .expect(403);
      },
    );
  });

  describe('Aislamiento por propietario (LECTOR solo accede a sus propios recursos)', () => {
    it('LECTOR A recibe 403 al consultar o modificar recursos de LECTOR B', async () => {
      await request(server())
        .get(`/catalogo/recomendaciones/lector/${lectorB.id}`)
        .set('Authorization', `Bearer ${tokenLectorA}`)
        .expect(403);

      await request(server())
        .get(`/multas/usuario/${lectorB.id}`)
        .set('Authorization', `Bearer ${tokenLectorA}`)
        .expect(403);

      await request(server())
        .get(`/prestamos/${prestamoDeLectorBId}`)
        .set('Authorization', `Bearer ${tokenLectorA}`)
        .expect(403);

      await request(server())
        .patch(`/prestamos/${prestamoDeLectorBId}/renovar`)
        .set('Authorization', `Bearer ${tokenLectorA}`)
        .expect(403);

      await request(server())
        .get(`/usuarios/${lectorB.id}/credencial`)
        .set('Authorization', `Bearer ${tokenLectorA}`)
        .expect(403);

      await request(server())
        .post(`/autoprestamo/solicitudes/${solicitudDeLectorBId}/cancelar`)
        .set('Authorization', `Bearer ${tokenLectorA}`)
        .send({ motivo: 'Intento ajeno' })
        .expect(403);
    });

    it('LECTOR A accede a sus propios recursos y BIBLIOTECARIO/ADMIN acceden a recursos de LECTOR B', async () => {
      await request(server())
        .get('/catalogo/recomendaciones/mias')
        .set('Authorization', `Bearer ${tokenLectorA}`)
        .expect(200);

      await request(server())
        .get('/catalogo/recomendaciones/mias')
        .set('Authorization', `Bearer ${tokenLectorB}`)
        .expect(200);

      await request(server())
        .get(`/catalogo/recomendaciones/lector/${lectorA.id}`)
        .set('Authorization', `Bearer ${tokenLectorA}`)
        .expect(200);

      await request(server())
        .get(`/multas/usuario/${lectorA.id}`)
        .set('Authorization', `Bearer ${tokenLectorA}`)
        .expect(200);

      await request(server())
        .get(`/usuarios/${lectorA.id}/credencial`)
        .set('Authorization', `Bearer ${tokenLectorA}`)
        .expect(200);

      await request(server())
        .get(`/catalogo/recomendaciones/lector/${lectorB.id}`)
        .set('Authorization', `Bearer ${tokenBiblio}`)
        .expect(200);

      await request(server())
        .get(`/multas/usuario/${lectorB.id}`)
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .expect(200);

      await request(server())
        .get(`/prestamos/${prestamoDeLectorBId}`)
        .set('Authorization', `Bearer ${tokenBiblio}`)
        .expect(200);

      await request(server())
        .get(`/usuarios/${lectorB.id}/credencial`)
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .expect(200);
    });
  });

  describe('Endpoints públicos y flujo MFA temporal preservados', () => {
    it('permite catálogo público, salud, recuperación de contraseña, solicitud, portadas y login sin Bearer', async () => {
      await request(server()).get('/').expect(200);
      await request(server()).get('/health').expect(200);
      await request(server()).get('/catalogo/libros').expect(200);
      await request(server()).get(`/catalogo/libros/${libroId}`).expect(200);
      await request(server())
        .get(`/catalogo/libros/${libroId}/recomendaciones`)
        .expect(200);
      await request(server()).get('/catalogo/categorias').expect(200);

      await request(server())
        .post('/auth/password/solicitar')
        .set('X-Forwarded-For', nextIp())
        .send({ email: `publico.${suffix}@bibliotk.test` })
        .expect(200);

      const loginRes = await request(server())
        .post('/auth/login')
        .set('X-Forwarded-For', nextIp())
        .send({ identifier: lectorA.email, password: lectorA.password })
        .expect(200);
      expect(
        (loginRes.body as { accessToken?: string }).accessToken,
      ).toBeTruthy();

      await request(server())
        .post('/usuarios/solicitud')
        .set('X-Forwarded-For', nextIp())
        .send({})
        .expect(400);

      const uploadRes = await request(server())
        .get('/uploads/portadas/inexistente.webp')
        .expect((res) => {
          if (res.status !== 404 && res.status !== 500) {
            throw new Error(
              `Estado inesperado para /uploads/portadas: ${res.status}`,
            );
          }
        });
      expect(uploadRes.status).not.toBe(401);
    });

    it('los endpoints con MfaTokenGuard siguen exigiendo token temporal MFA válido', async () => {
      await request(server())
        .post('/auth/mfa/login')
        .send({ codigo: '123456' })
        .expect(401);

      await request(server())
        .post('/auth/mfa/login')
        .set('Authorization', `Bearer ${tokenLectorA}`)
        .send({ codigo: '123456' })
        .expect(401);
    });
  });
});
