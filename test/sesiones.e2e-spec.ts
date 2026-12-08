import { ConfigService } from '@nestjs/config';
import { and, eq, isNull } from 'drizzle-orm';
import { createHash, randomBytes } from 'node:crypto';
import { authenticator } from 'otplib';
import request from 'supertest';
import type { LoginResponseDto } from '../src/auth/dto/login-response.dto';
import type {
  SesionActivaDto,
  SesionesRevocadasResponseDto,
} from '../src/auth/dto/sesion.dto';
import type { MfaActivarResponseDto } from '../src/auth/mfa/dto/mfa-activar-response.dto';
import type {
  MfaSetupResponseDto,
  MfaStepUpResponseDto,
} from '../src/auth/mfa/dto/mfa-responses.dto';
import type { AccionMfa } from '../src/auth/mfa/mfa.constants';
import type { Env } from '../src/config/env.validation';
import { sesionesUsuario } from '../src/database/schema/sesiones.schema';
import { tokensRecuperacionPassword } from '../src/database/schema/usuarios.schema';
import {
  buildClientIpHeader,
  cleanupE2eRecords,
  createE2eApp,
  createE2eUser,
  type E2eCleanupTargets,
  type E2eContext,
  type E2eUserFixture,
} from './e2e-helpers';

const UA_CHROME_WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const UA_FIREFOX_LINUX =
  'Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0';

describe('Multisesión y cierre remoto (e2e)', () => {
  let ctx: E2eContext;
  let configGetSpy: jest.SpyInstance | undefined;
  let lector: E2eUserFixture;
  let otroLector: E2eUserFixture;
  let lectorSuspendido: E2eUserFixture;
  let lectorReset: E2eUserFixture;
  let admin: E2eUserFixture;
  let adminToken = '';
  let codigosRespaldo: string[] = [];
  const targets: E2eCleanupTargets = {
    userIds: [],
    bookIds: [],
    ejemplarIds: [],
    prestamoIds: [],
    autorNames: [],
    categoriaNames: [],
  };
  const suffix = `ses${Date.now()}`;
  let ip = 500;

  const server = () => ctx.app.getHttpServer() as Parameters<typeof request>[0];
  const nextIp = () => buildClientIpHeader(ip++);

  const iniciarSesion = async (
    u: E2eUserFixture,
    userAgent = UA_CHROME_WINDOWS,
  ): Promise<LoginResponseDto> => {
    const res = await request(server())
      .post('/auth/login')
      .set('X-Forwarded-For', nextIp())
      .set('User-Agent', userAgent)
      .send({ identifier: u.email, password: u.password })
      .expect(200);
    return res.body as LoginResponseDto;
  };

  const tokenDe = async (
    u: E2eUserFixture,
    userAgent?: string,
  ): Promise<string> =>
    (await iniciarSesion(u, userAgent)).accessToken as string;

  const listar = async (token: string): Promise<SesionActivaDto[]> => {
    const res = await request(server())
      .get('/auth/sesiones')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    return res.body as SesionActivaDto[];
  };

  const perfil = (token: string) =>
    request(server()).get('/auth/me').set('Authorization', `Bearer ${token}`);

  const pruebaStepUp = async (
    accion: AccionMfa,
    recursoId?: string,
  ): Promise<string> => {
    const res = await request(server())
      .post('/auth/mfa/step-up')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ codigoRespaldo: codigosRespaldo.shift(), accion, recursoId })
      .expect(200);
    return (res.body as MfaStepUpResponseDto).mfaProof;
  };

  beforeAll(async () => {
    ctx = await createE2eApp();
    const configService = ctx.app.get<ConfigService<Env, true>>(ConfigService);
    const originalGet = configService.get.bind(configService) as (
      propertyPath: keyof Env,
      options?: { infer: true },
    ) => Env[keyof Env];
    configGetSpy = jest.spyOn(configService, 'get').mockImplementation(((
      propertyPath: keyof Env,
      options?: { infer: true },
    ) => {
      if (propertyPath === 'MFA_ENFORCED') {
        return true;
      }
      return originalGet(propertyPath, options);
    }) as ConfigService<Env, true>['get']);

    lector = await createE2eUser(ctx.db, { rol: 'LECTOR', suffix });
    otroLector = await createE2eUser(ctx.db, {
      rol: 'LECTOR',
      suffix: `${suffix}b`,
    });
    lectorSuspendido = await createE2eUser(ctx.db, {
      rol: 'LECTOR',
      suffix: `${suffix}s`,
    });
    lectorReset = await createE2eUser(ctx.db, {
      rol: 'LECTOR',
      suffix: `${suffix}r`,
    });
    admin = await createE2eUser(ctx.db, { rol: 'ADMIN', suffix });
    targets.userIds.push(
      lector.id,
      otroLector.id,
      lectorSuspendido.id,
      lectorReset.id,
      admin.id,
    );

    // El ADMIN enrola MFA para poder usar las acciones con step-up.
    const adminLogin = await iniciarSesion(admin);
    const mfaToken = adminLogin.mfaToken as string;
    const setup = await request(server())
      .post('/auth/mfa/setup')
      .set('Authorization', `Bearer ${mfaToken}`)
      .expect(200);
    const activate = await request(server())
      .post('/auth/mfa/activate')
      .set('Authorization', `Bearer ${mfaToken}`)
      .send({
        codigo: authenticator.generate(
          (setup.body as MfaSetupResponseDto).secretoBase32,
        ),
      })
      .expect(200);
    const activado = activate.body as MfaActivarResponseDto;
    adminToken = activado.accessToken as string;
    codigosRespaldo = [...activado.codigosRespaldo];
  });

  afterAll(async () => {
    configGetSpy?.mockRestore();
    await cleanupE2eRecords(ctx.db, targets);
    await ctx.app.close();
  });

  it('dos inicios de sesión aparecen en GET /auth/sesiones con la actual marcada', async () => {
    const tokenA = await tokenDe(lector, UA_CHROME_WINDOWS);
    await tokenDe(lector, UA_FIREFOX_LINUX);

    const sesiones = await listar(tokenA);

    expect(sesiones).toHaveLength(2);
    expect(sesiones.filter((s) => s.actual)).toHaveLength(1);
    expect(sesiones.map((s) => s.dispositivo).sort()).toEqual([
      'Chrome en Windows',
      'Firefox en Linux',
    ]);
    expect(sesiones.find((s) => s.actual)?.dispositivo).toBe(
      'Chrome en Windows',
    );
    expect(sesiones[0].ip).toMatch(/^10\.99\./);
  });

  it('cerrar una sesión hace que su token reciba 401 y la otra siga funcionando', async () => {
    const tokenA = await tokenDe(otroLector, UA_CHROME_WINDOWS);
    const tokenB = await tokenDe(otroLector, UA_FIREFOX_LINUX);
    const sesionB = (await listar(tokenA)).find((s) => !s.actual);
    expect(sesionB).toBeDefined();

    await request(server())
      .delete(`/auth/sesiones/${sesionB?.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(204);

    const rechazo = await perfil(tokenB).expect(401);
    expect((rechazo.body as { message: string }).message).toBe(
      'La sesión fue cerrada. Inicia sesión nuevamente.',
    );
    await perfil(tokenA).expect(200);
    expect(await listar(tokenA)).toHaveLength(1);
  });

  it('no permite cerrar sesiones de otro usuario (404) ni ids inválidos (400)', async () => {
    const tokenLector = await tokenDe(lector);
    const tokenOtro = await tokenDe(otroLector);
    const sesionAjena = (await listar(tokenOtro)).find((s) => s.actual);

    await request(server())
      .delete(`/auth/sesiones/${sesionAjena?.id}`)
      .set('Authorization', `Bearer ${tokenLector}`)
      .expect(404);
    await perfil(tokenOtro).expect(200);

    await request(server())
      .delete('/auth/sesiones/no-es-uuid')
      .set('Authorization', `Bearer ${tokenLector}`)
      .expect(400);
  });

  it('cerrar-otras deja viva solo la sesión actual', async () => {
    const actual = await tokenDe(lector);
    const otra1 = await tokenDe(lector, UA_FIREFOX_LINUX);
    const otra2 = await tokenDe(lector);
    const antes = (await listar(actual)).length;

    const res = await request(server())
      .post('/auth/sesiones/cerrar-otras')
      .set('Authorization', `Bearer ${actual}`)
      .expect(200);

    expect((res.body as SesionesRevocadasResponseDto).revocadas).toBe(
      antes - 1,
    );
    await perfil(otra1).expect(401);
    await perfil(otra2).expect(401);
    const restantes = await listar(actual);
    expect(restantes).toHaveLength(1);
    expect(restantes[0].actual).toBe(true);
  });

  it('logout invalida el token actual en el servidor', async () => {
    const token = await tokenDe(lector);

    await request(server())
      .post('/auth/logout')
      .set('Authorization', `Bearer ${token}`)
      .expect(204);

    await perfil(token).expect(401);
  });

  it('el personal con MFA necesita step-up para cerrar sesiones remotas', async () => {
    await request(server())
      .post('/auth/sesiones/cerrar-otras')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(403);

    const proof = await pruebaStepUp('SESION_REVOCAR');
    await request(server())
      .post('/auth/sesiones/cerrar-otras')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-MFA-Proof', proof)
      .expect(200);
    await perfil(adminToken).expect(200);
  });

  it('ADMIN fuerza el cierre de todas las sesiones de un usuario; un LECTOR no puede', async () => {
    const token1 = await tokenDe(otroLector);
    const token2 = await tokenDe(otroLector, UA_FIREFOX_LINUX);

    await request(server())
      .delete(`/usuarios/${otroLector.id}/sesiones`)
      .set('Authorization', `Bearer ${token1}`)
      .expect(403);

    const proof = await pruebaStepUp('USUARIO_SESIONES_REVOCAR', otroLector.id);
    const res = await request(server())
      .delete(`/usuarios/${otroLector.id}/sesiones`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-MFA-Proof', proof)
      .expect(200);

    expect(
      (res.body as SesionesRevocadasResponseDto).revocadas,
    ).toBeGreaterThanOrEqual(2);
    await perfil(token1).expect(401);
    await perfil(token2).expect(401);
  });

  it('suspender a un usuario revoca sus sesiones aunque luego se reactive', async () => {
    const tokenViejo = await tokenDe(lectorSuspendido);

    const proofSuspender = await pruebaStepUp(
      'USUARIO_DICTAMINAR',
      lectorSuspendido.id,
    );
    await request(server())
      .patch(`/usuarios/${lectorSuspendido.id}/dictaminar`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-MFA-Proof', proofSuspender)
      .send({
        nuevoEstado: 'SUSPENDIDO',
        motivoRechazoOSuspension: 'Prueba E2E de revocación.',
      })
      .expect(200);

    const proofReactivar = await pruebaStepUp(
      'USUARIO_DICTAMINAR',
      lectorSuspendido.id,
    );
    await request(server())
      .patch(`/usuarios/${lectorSuspendido.id}/dictaminar`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-MFA-Proof', proofReactivar)
      .send({ nuevoEstado: 'ACTIVO' })
      .expect(200);

    const rechazo = await perfil(tokenViejo).expect(401);
    expect((rechazo.body as { message: string }).message).toBe(
      'La sesión fue cerrada. Inicia sesión nuevamente.',
    );
  });

  it('restablecer la contraseña revoca todas las sesiones del usuario', async () => {
    await tokenDe(lectorReset);
    await tokenDe(lectorReset, UA_FIREFOX_LINUX);
    const rawToken = randomBytes(32).toString('hex');
    await ctx.db.insert(tokensRecuperacionPassword).values({
      usuarioId: lectorReset.id,
      tokenHash: createHash('sha256').update(rawToken).digest('hex'),
      expiraEn: new Date(Date.now() + 10 * 60_000),
    });

    await request(server())
      .post('/auth/password/restablecer')
      .set('X-Forwarded-For', nextIp())
      .send({ token: rawToken, nuevaPassword: 'OtraClave#2026' })
      .expect(200);

    const vigentes = await ctx.db
      .select({ id: sesionesUsuario.id })
      .from(sesionesUsuario)
      .where(
        and(
          eq(sesionesUsuario.usuarioId, lectorReset.id),
          isNull(sesionesUsuario.revocadaEn),
        ),
      );
    expect(vigentes).toHaveLength(0);
  });
});
