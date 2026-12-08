import { ConfigService } from '@nestjs/config';
import { authenticator } from 'otplib';
import request from 'supertest';
import type { LoginResponseDto } from '../src/auth/dto/login-response.dto';
import type { MfaActivarResponseDto } from '../src/auth/mfa/dto/mfa-activar-response.dto';
import type {
  MfaCodigosRespaldoResponseDto,
  MfaEstadoResponseDto,
  MfaResetResponseDto,
  MfaSetupResponseDto,
  MfaStepUpResponseDto,
} from '../src/auth/mfa/dto/mfa-responses.dto';
import type { PaginatedPersonalResponseDto } from '../src/modules/usuarios/dto/personal.dto';
import type { Env } from '../src/config/env.validation';
import {
  buildClientIpHeader,
  cleanupE2eRecords,
  createE2eApp,
  createE2eUser,
  type E2eCleanupTargets,
  type E2eContext,
  type E2eUserFixture,
} from './e2e-helpers';

describe('MFA TOTP y step-up (e2e)', () => {
  let ctx: E2eContext;
  let configGetSpy: jest.SpyInstance | undefined;
  let mfaEnforcedOverride = true;
  let staff: E2eUserFixture;
  let admin: E2eUserFixture;
  let lector: E2eUserFixture;
  const targets: E2eCleanupTargets = {
    userIds: [],
    bookIds: [],
    ejemplarIds: [],
    prestamoIds: [],
    autorNames: [],
    categoriaNames: [],
  };
  const suffix = `mfa${Date.now()}`;
  const libroInexistente = '00000000-0000-4000-8000-000000000001';
  let ip = 200;
  let secreto = '';
  let accessToken = '';
  let codigosRespaldo: string[] = [];

  const server = () => ctx.app.getHttpServer() as Parameters<typeof request>[0];
  const nextIp = () => buildClientIpHeader(ip++);

  const login = (u: E2eUserFixture) =>
    request(server())
      .post('/auth/login')
      .set('X-Forwarded-For', nextIp())
      .send({ identifier: u.email, password: u.password })
      .expect(200);

  /** Enrola y activa MFA para un usuario que recibe `mfaSetupRequired`. */
  const enrolarYActivar = async (
    mfaToken: string,
  ): Promise<{
    secreto: string;
    accessToken: string;
    codigosRespaldo: string[];
  }> => {
    const setup = await request(server())
      .post('/auth/mfa/setup')
      .set('Authorization', `Bearer ${mfaToken}`)
      .expect(200);
    const setupBody = setup.body as MfaSetupResponseDto;
    const activate = await request(server())
      .post('/auth/mfa/activate')
      .set('Authorization', `Bearer ${mfaToken}`)
      .send({ codigo: authenticator.generate(setupBody.secretoBase32) })
      .expect(200);
    const activated = activate.body as MfaActivarResponseDto;
    return {
      secreto: setupBody.secretoBase32,
      accessToken: activated.accessToken as string,
      codigosRespaldo: activated.codigosRespaldo,
    };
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
        return mfaEnforcedOverride;
      }
      return originalGet(propertyPath, options);
    }) as ConfigService<Env, true>['get']);

    staff = await createE2eUser(ctx.db, { rol: 'BIBLIOTECARIO', suffix });
    admin = await createE2eUser(ctx.db, { rol: 'ADMIN', suffix });
    lector = await createE2eUser(ctx.db, { rol: 'LECTOR', suffix });
    targets.userIds.push(staff.id, admin.id, lector.id);
  });

  afterAll(async () => {
    configGetSpy?.mockRestore();
    await cleanupE2eRecords(ctx.db, targets);
    await ctx.app.close();
  });

  it('LECTOR inicia sesión sin MFA y consulta estado no aplicable', async () => {
    const res = await login(lector);
    const lectorToken = (res.body as LoginResponseDto).accessToken as string;
    expect(lectorToken).toBeTruthy();

    const estadoRes = await request(server())
      .get('/auth/mfa/estado')
      .set('Authorization', `Bearer ${lectorToken}`)
      .expect(200);
    expect(estadoRes.body as MfaEstadoResponseDto).toEqual({
      habilitado: false,
      obligatorio: false,
      aplicaARol: false,
      fechaActivacion: null,
      codigosRespaldoRestantes: 0,
    });
  });

  it('personal sin MFA recibe enrolamiento obligatorio y su token no sirve como Bearer', async () => {
    const res = await login(staff);
    const body = res.body as LoginResponseDto;
    expect(body.mfaSetupRequired).toBe(true);
    expect(body.accessToken).toBeUndefined();

    await request(server())
      .get('/auth/me')
      .set('Authorization', `Bearer ${body.mfaToken}`)
      .expect(401);

    const setup = await request(server())
      .post('/auth/mfa/setup')
      .set('Authorization', `Bearer ${body.mfaToken}`)
      .expect(200);
    const setupBody = setup.body as MfaSetupResponseDto;
    expect(setupBody.otpauthUri).toContain('otpauth://totp/');
    secreto = setupBody.secretoBase32;

    await request(server())
      .post('/auth/mfa/activate')
      .set('Authorization', `Bearer ${body.mfaToken}`)
      .send({ codigo: '000000' })
      .expect(401);

    const activate = await request(server())
      .post('/auth/mfa/activate')
      .set('Authorization', `Bearer ${body.mfaToken}`)
      .send({ codigo: authenticator.generate(secreto) })
      .expect(200);
    const activated = activate.body as MfaActivarResponseDto;
    expect(activated.accessToken).toBeTruthy();
    expect(activated.codigosRespaldo).toHaveLength(10);
    codigosRespaldo = activated.codigosRespaldo;

    const estadoRes = await request(server())
      .get('/auth/mfa/estado')
      .set('Authorization', `Bearer ${activated.accessToken}`)
      .expect(200);
    expect(estadoRes.body as MfaEstadoResponseDto).toMatchObject({
      habilitado: true,
      obligatorio: true,
      aplicaARol: true,
      codigosRespaldoRestantes: 10,
    });
    expect(
      (estadoRes.body as MfaEstadoResponseDto).fechaActivacion,
    ).toBeTruthy();
  });

  it('login con MFA habilitado exige segundo factor; respaldo es de un solo uso y actualiza estado', async () => {
    const first = (await login(staff)).body as LoginResponseDto;
    expect(first.mfaRequired).toBe(true);
    expect(first.accessToken).toBeUndefined();

    // El mismo código TOTP ya usado en la activación es rechazado (anti-replay).
    await request(server())
      .post('/auth/mfa/login')
      .set('Authorization', `Bearer ${first.mfaToken}`)
      .send({ codigo: authenticator.generate(secreto) })
      .expect(401);

    const ok = await request(server())
      .post('/auth/mfa/login')
      .set('Authorization', `Bearer ${first.mfaToken}`)
      .send({ codigoRespaldo: codigosRespaldo[0] })
      .expect(200);
    accessToken = (ok.body as LoginResponseDto).accessToken as string;
    expect(accessToken).toBeTruthy();

    const estadoRes = await request(server())
      .get('/auth/mfa/estado')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(
      (estadoRes.body as MfaEstadoResponseDto).codigosRespaldoRestantes,
    ).toBe(9);

    const second = (await login(staff)).body as LoginResponseDto;
    await request(server())
      .post('/auth/mfa/login')
      .set('Authorization', `Bearer ${second.mfaToken}`)
      .send({ codigoRespaldo: codigosRespaldo[0] })
      .expect(401);
  });

  it('acción delicada: 403 sin prueba, pasa con prueba y no admite reutilizarla', async () => {
    await request(server())
      .delete(`/libros/${libroInexistente}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(403)
      .expect((res) => {
        expect((res.body as { code?: string }).code).toBe('MFA_REQUIRED');
      });

    const stepUp = await request(server())
      .post('/auth/mfa/step-up')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ codigoRespaldo: codigosRespaldo[1], accion: 'LIBRO_BAJA' })
      .expect(200);
    const proof = (stepUp.body as MfaStepUpResponseDto).mfaProof;

    // Prueba para otra acción: rechazada.
    const otra = await request(server())
      .post('/auth/mfa/step-up')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ codigoRespaldo: codigosRespaldo[2], accion: 'MULTA_CONDONAR' })
      .expect(200);
    await request(server())
      .delete(`/libros/${libroInexistente}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .set('X-MFA-Proof', (otra.body as MfaStepUpResponseDto).mfaProof)
      .expect(403);

    // Con la prueba correcta el guard deja pasar (el libro no existe → 404).
    await request(server())
      .delete(`/libros/${libroInexistente}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .set('X-MFA-Proof', proof)
      .expect(404);

    // Uso único.
    await request(server())
      .delete(`/libros/${libroInexistente}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .set('X-MFA-Proof', proof)
      .expect(403);
  });

  it('una prueba step-up no sirve como Bearer', async () => {
    const stepUp = await request(server())
      .post('/auth/mfa/step-up')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ codigoRespaldo: codigosRespaldo[3], accion: 'LIBRO_BAJA' })
      .expect(200);
    await request(server())
      .get('/auth/me')
      .set(
        'Authorization',
        `Bearer ${(stepUp.body as MfaStepUpResponseDto).mfaProof}`,
      )
      .expect(401);
  });

  it('regenerar códigos de respaldo exige step-up y emite 10 nuevos códigos', async () => {
    await request(server())
      .post('/auth/mfa/codigos-respaldo/regenerar')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(403);

    const stepUp = await request(server())
      .post('/auth/mfa/step-up')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        codigoRespaldo: codigosRespaldo[4],
        accion: 'MFA_CODIGOS_RESPALDO',
      })
      .expect(200);

    const regen = await request(server())
      .post('/auth/mfa/codigos-respaldo/regenerar')
      .set('Authorization', `Bearer ${accessToken}`)
      .set('X-MFA-Proof', (stepUp.body as MfaStepUpResponseDto).mfaProof)
      .expect(200);

    const nuevos = (regen.body as MfaCodigosRespaldoResponseDto)
      .codigosRespaldo;
    expect(nuevos).toHaveLength(10);

    const estadoRes = await request(server())
      .get('/auth/mfa/estado')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(
      (estadoRes.body as MfaEstadoResponseDto).codigosRespaldoRestantes,
    ).toBe(10);
  });

  it('ADMIN puede reiniciar el MFA de otro usuario con step-up pero no el propio', async () => {
    const adminLogin = (await login(admin)).body as LoginResponseDto;
    expect(adminLogin.mfaSetupRequired).toBe(true);
    const adminMfa = await enrolarYActivar(adminLogin.mfaToken as string);

    // Intento de auto-reset: bloqueado (403) aun con step-up válido.
    const selfStepUp = await request(server())
      .post('/auth/mfa/step-up')
      .set('Authorization', `Bearer ${adminMfa.accessToken}`)
      .send({
        codigoRespaldo: adminMfa.codigosRespaldo[0],
        accion: 'MFA_RESET_USUARIO',
        recursoId: admin.id,
      })
      .expect(200);

    await request(server())
      .post(`/auth/mfa/usuarios/${admin.id}/reset`)
      .set('Authorization', `Bearer ${adminMfa.accessToken}`)
      .set('X-MFA-Proof', (selfStepUp.body as MfaStepUpResponseDto).mfaProof)
      .expect(403);

    // Consulta GET /usuarios/personal: debe reflejar MFA habilitado del bibliotecario.
    const personalAntesRes = await request(server())
      .get('/usuarios/personal')
      .query({ search: staff.email })
      .set('Authorization', `Bearer ${adminMfa.accessToken}`)
      .expect(200);
    const personalAntes = (
      personalAntesRes.body as PaginatedPersonalResponseDto
    ).data[0];
    expect(personalAntes?.mfa.habilitado).toBe(true);
    expect(personalAntes?.mfa.bloqueadoHasta).toBeNull();
    expect(personalAntes?.mfa.fechaActivacion).toEqual(expect.any(String));

    // Intento de resetear MFA de un LECTOR: rechazado con 400.
    const lectorStepUp = await request(server())
      .post('/auth/mfa/step-up')
      .set('Authorization', `Bearer ${adminMfa.accessToken}`)
      .send({
        codigoRespaldo: adminMfa.codigosRespaldo[2],
        accion: 'MFA_RESET_USUARIO',
        recursoId: lector.id,
      })
      .expect(200);

    await request(server())
      .post(`/auth/mfa/usuarios/${lector.id}/reset`)
      .set('Authorization', `Bearer ${adminMfa.accessToken}`)
      .set('X-MFA-Proof', (lectorStepUp.body as MfaStepUpResponseDto).mfaProof)
      .expect(400);

    // Reset de otro colaborador: 200 OK con confirmación y el usuario vuelve a requerir enrolamiento.
    const resetStepUp = await request(server())
      .post('/auth/mfa/step-up')
      .set('Authorization', `Bearer ${adminMfa.accessToken}`)
      .send({
        codigoRespaldo: adminMfa.codigosRespaldo[1],
        accion: 'MFA_RESET_USUARIO',
        recursoId: staff.id,
      })
      .expect(200);

    const resetRes = await request(server())
      .post(`/auth/mfa/usuarios/${staff.id}/reset`)
      .set('Authorization', `Bearer ${adminMfa.accessToken}`)
      .set('X-MFA-Proof', (resetStepUp.body as MfaStepUpResponseDto).mfaProof)
      .expect(200);
    expect(resetRes.body as MfaResetResponseDto).toEqual({
      usuarioId: staff.id,
      reiniciado: true,
    });

    const personalDespuesRes = await request(server())
      .get('/usuarios/personal')
      .query({ search: staff.email })
      .set('Authorization', `Bearer ${adminMfa.accessToken}`)
      .expect(200);
    const personalDespues = (
      personalDespuesRes.body as PaginatedPersonalResponseDto
    ).data[0];
    expect(personalDespues?.mfa).toEqual({
      habilitado: false,
      bloqueadoHasta: null,
      fechaActivacion: null,
    });

    const relogin = (await login(staff)).body as LoginResponseDto;
    expect(relogin.mfaSetupRequired).toBe(true);
  });

  it('con MFA_ENFORCED=false permite login y enrolamiento pero bloquea acciones sensibles con MFA_NOT_CONFIGURED', async () => {
    const staffOpcional = await createE2eUser(ctx.db, {
      rol: 'BIBLIOTECARIO',
      suffix: `${suffix}-opt`,
    });
    targets.userIds.push(staffOpcional.id);

    mfaEnforcedOverride = false;

    try {
      const loginRes = (await login(staffOpcional)).body as LoginResponseDto;
      expect(loginRes.mfaSetupRequired).toBeUndefined();
      expect(loginRes.mfaRequired).toBeUndefined();
      const tokenSinMfa = loginRes.accessToken as string;
      expect(tokenSinMfa).toBeTruthy();

      await request(server())
        .delete(`/libros/${libroInexistente}`)
        .set('Authorization', `Bearer ${tokenSinMfa}`)
        .expect(403)
        .expect((res) => {
          expect((res.body as { code?: string }).code).toBe(
            'MFA_NOT_CONFIGURED',
          );
        });

      await request(server())
        .post('/auth/mfa/step-up')
        .set('Authorization', `Bearer ${tokenSinMfa}`)
        .send({ codigo: '123456', accion: 'LIBRO_BAJA' })
        .expect(403)
        .expect((res) => {
          expect((res.body as { code?: string }).code).toBe(
            'MFA_NOT_CONFIGURED',
          );
        });

      const enrolado = await enrolarYActivar(tokenSinMfa);
      await request(server())
        .delete(`/libros/${libroInexistente}`)
        .set('Authorization', `Bearer ${enrolado.accessToken}`)
        .expect(403)
        .expect((res) => {
          expect((res.body as { code?: string }).code).toBe('MFA_REQUIRED');
        });
    } finally {
      mfaEnforcedOverride = true;
    }
  });
});
