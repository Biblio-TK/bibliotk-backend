import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, type TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { createHash } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { authenticator } from 'otplib';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import type { LoginResponseDto } from '../src/auth/dto/login-response.dto';
import type { MfaActivarResponseDto } from '../src/auth/mfa/dto/mfa-activar-response.dto';
import type { MfaSetupResponseDto } from '../src/auth/mfa/dto/mfa-responses.dto';
import type { Env } from '../src/config/env.validation';
import { configureHttpSecurity } from '../src/config/http-security.config';
import {
  DRIZZLE_DB,
  type DrizzleDatabase,
} from '../src/database/database.provider';
import { mfaCredenciales } from '../src/database/schema/mfa.schema';
import { logsSistema } from '../src/database/schema/multas-auditoria.schema';
import { preguntasSeguridadUsuario } from '../src/database/schema/preguntas-seguridad.schema';
import {
  tokensRecuperacionPassword,
  usuarios,
} from '../src/database/schema/usuarios.schema';
import { IsbnMetadataProvider } from '../src/modules/books/providers/isbn-metadata.provider';
import { MAIL_TRANSPORTER } from '../src/modules/mail/mail.constants';
import { STRONG_PASSWORD_MESSAGE } from '../src/modules/usuarios/dto/usuario-validators.decorator';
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

interface CapturedMail {
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
}

function extractTokenFromEmail(mail: CapturedMail): string {
  const match = /\/restablecer-password\?token=([a-f0-9]+)/.exec(mail.text);
  if (!match) {
    throw new Error(`No se encontró token de recuperación en:\n${mail.text}`);
  }
  return match[1];
}

describe('Recuperación de contraseña (e2e)', () => {
  let app: NestExpressApplication;
  let db: DrizzleDatabase;
  let configGetSpy: jest.SpyInstance | undefined;
  let sentMails: CapturedMail[];
  let lectorActivo: E2eUserFixture;
  let lectorPendiente: E2eUserFixture;
  let staffConMfa: E2eUserFixture;

  const targets: E2eCleanupTargets = {
    userIds: [],
    bookIds: [],
    ejemplarIds: [],
    prestamoIds: [],
    autorNames: [],
    categoriaNames: [],
  };
  const usedIps: string[] = [];
  const suffix = `pwdreset${Date.now()}`;
  let ipCounter = 10;

  const server = () => app.getHttpServer() as Parameters<typeof request>[0];
  const nextIp = (): string => {
    const ip = buildClientIpHeader(ipCounter++);
    usedIps.push(ip);
    return ip;
  };

  beforeAll(async () => {
    sentMails = [];
    const transporterStub = {
      verify: jest.fn().mockResolvedValue(true),
      close: jest.fn(),
      sendMail: jest.fn((mail: CapturedMail) => {
        sentMails.push(mail);
        return Promise.resolve({ messageId: `msg-${sentMails.length}` });
      }),
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(IsbnMetadataProvider)
      .useClass(MockIsbnMetadataProvider)
      .overrideProvider(MAIL_TRANSPORTER)
      .useValue(transporterStub)
      .compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>();
    const configService = app.get<ConfigService<Env, true>>(ConfigService);
    const originalGet = configService.get.bind(configService) as (
      propertyPath: keyof Env,
      options?: { infer: true },
    ) => Env[keyof Env];
    configGetSpy = jest.spyOn(configService, 'get').mockImplementation(((
      propertyPath: keyof Env,
      options?: { infer: true },
    ) => {
      if (propertyPath === 'FRONTEND_URL') {
        return 'https://app.bibliotk.test';
      }
      if (propertyPath === 'MFA_ENFORCED') {
        return true;
      }
      return originalGet(propertyPath, options);
    }) as ConfigService<Env, true>['get']);

    configureHttpSecurity(app, configService);
    await app.init();

    db = app.get<DrizzleDatabase>(DRIZZLE_DB);

    lectorActivo = await createE2eUser(db, { rol: 'LECTOR', suffix });
    staffConMfa = await createE2eUser(db, {
      rol: 'BIBLIOTECARIO',
      suffix: `${suffix}mfa`,
    });

    const pendienteHash = await bcrypt.hash('Pendiente#2026', 10);
    const [pendienteRow] = await db
      .insert(usuarios)
      .values({
        matriculaOIdentificador: `E2E-PEN-${suffix}`,
        nombre: 'Usuario Pendiente',
        apellidos: `Prueba ${suffix}`,
        email: `e2e.pendiente.${suffix}@bibliotk.test`,
        passwordHash: pendienteHash,
        rol: 'LECTOR',
        estado: 'PENDIENTE',
        aceptoTerminos: true,
        fechaConsentimientoDatos: new Date(),
      })
      .returning({
        id: usuarios.id,
        email: usuarios.email,
        matriculaOIdentificador: usuarios.matriculaOIdentificador,
        rol: usuarios.rol,
      });

    lectorPendiente = {
      id: pendienteRow.id,
      email: pendienteRow.email,
      matriculaOIdentificador: pendienteRow.matriculaOIdentificador,
      password: 'Pendiente#2026',
      rol: pendienteRow.rol,
    };

    targets.userIds.push(lectorActivo.id, lectorPendiente.id, staffConMfa.id);
  });

  afterAll(async () => {
    configGetSpy?.mockRestore();
    if (usedIps.length > 0) {
      await db
        .delete(logsSistema)
        .where(inArray(logsSistema.direccionIp, usedIps));
    }
    await cleanupE2eRecords(db, targets);
    await app.close();
  });

  it('responde 200 idéntico sin enviar correo para cuentas inexistentes o no activas', async () => {
    sentMails.length = 0;

    const resInexistente = await request(server())
      .post('/auth/password/solicitar')
      .set('X-Forwarded-For', nextIp())
      .send({ email: `noexiste.${suffix}@bibliotk.test` })
      .expect(200);

    const resPendiente = await request(server())
      .post('/auth/password/solicitar')
      .set('X-Forwarded-For', nextIp())
      .send({ email: lectorPendiente.email })
      .expect(200);

    expect(resInexistente.body).toEqual(resPendiente.body);
    expect(sentMails).toHaveLength(0);
  });

  it('envía correo con hash almacenado en BD, invalida solicitudes previas y registra auditoría', async () => {
    sentMails.length = 0;

    const ipSolicitud1 = nextIp();
    const res1 = await request(server())
      .post('/auth/password/solicitar')
      .set('X-Forwarded-For', ipSolicitud1)
      .send({ email: lectorActivo.email.toUpperCase() })
      .expect(200);

    expect((res1.body as { message: string }).message.length).toBeGreaterThan(
      10,
    );
    expect(sentMails).toHaveLength(1);
    expect(sentMails[0].to).toBe(lectorActivo.email);
    expect(sentMails[0].html).toContain(
      'https://app.bibliotk.test/restablecer-password?token=',
    );

    const token1 = extractTokenFromEmail(sentMails[0]);
    const token1Hash = createHash('sha256').update(token1).digest('hex');

    const [dbToken1] = await db
      .select()
      .from(tokensRecuperacionPassword)
      .where(eq(tokensRecuperacionPassword.usuarioId, lectorActivo.id));
    expect(dbToken1).toBeDefined();
    expect(dbToken1.tokenHash).toBe(token1Hash);
    expect(dbToken1.tokenHash).not.toBe(token1);
    expect(dbToken1.usadoEn).toBeNull();

    await request(server())
      .post('/auth/password/solicitar')
      .set('X-Forwarded-For', nextIp())
      .send({ email: lectorActivo.email })
      .expect(200);

    expect(sentMails).toHaveLength(2);
    const token2 = extractTokenFromEmail(sentMails[1]);
    expect(token2).not.toBe(token1);

    await request(server())
      .post('/auth/password/restablecer')
      .set('X-Forwarded-For', nextIp())
      .send({ token: token1, nuevaPassword: 'ClaveValida#2026' })
      .expect(400);

    const logsInvalidos = await db
      .select()
      .from(logsSistema)
      .where(
        and(
          eq(logsSistema.usuarioId, lectorActivo.id),
          eq(logsSistema.accion, 'PASSWORD_RESET_TOKEN_INVALIDO'),
        ),
      );
    expect(logsInvalidos.length).toBeGreaterThanOrEqual(1);

    const [token2Db] = await db
      .select()
      .from(tokensRecuperacionPassword)
      .where(
        eq(
          tokensRecuperacionPassword.tokenHash,
          createHash('sha256').update(token2).digest('hex'),
        ),
      );
    expect(token2Db.usadoEn).toBeNull();
  });

  it('rechaza con 400 una contraseña débil y tokens expirados', async () => {
    sentMails.length = 0;

    await request(server())
      .post('/auth/password/solicitar')
      .set('X-Forwarded-For', nextIp())
      .send({ email: lectorActivo.email })
      .expect(200);

    const token = extractTokenFromEmail(sentMails[0]);

    const weakRes = await request(server())
      .post('/auth/password/restablecer')
      .set('X-Forwarded-For', nextIp())
      .send({ token, nuevaPassword: 'debil' })
      .expect(400);

    expect(JSON.stringify(weakRes.body)).toContain(STRONG_PASSWORD_MESSAGE);

    const tokenHash = createHash('sha256').update(token).digest('hex');
    await db
      .update(tokensRecuperacionPassword)
      .set({ expiraEn: new Date(Date.now() - 60_000) })
      .where(eq(tokensRecuperacionPassword.tokenHash, tokenHash));

    await request(server())
      .post('/auth/password/restablecer')
      .set('X-Forwarded-For', nextIp())
      .send({ token, nuevaPassword: 'ClaveValida#2026' })
      .expect(400);
  });

  it('restablece la contraseña, invalida JWT previos (401), permite nuevo login y audita', async () => {
    const loginAntes = await request(server())
      .post('/auth/login')
      .set('X-Forwarded-For', nextIp())
      .send({ identifier: lectorActivo.email, password: lectorActivo.password })
      .expect(200);
    const jwtAnterior = (loginAntes.body as LoginResponseDto)
      .accessToken as string;

    await request(server())
      .get('/auth/me')
      .set('Authorization', `Bearer ${jwtAnterior}`)
      .expect(200);

    await new Promise((resolve) => setTimeout(resolve, 1100));

    sentMails.length = 0;
    await request(server())
      .post('/auth/password/solicitar')
      .set('X-Forwarded-For', nextIp())
      .send({ email: lectorActivo.email })
      .expect(200);

    const token = extractTokenFromEmail(sentMails[0]);
    const nuevaPassword = 'NuevaClaveSegura#2026';

    await request(server())
      .post('/auth/password/restablecer')
      .set('X-Forwarded-For', nextIp())
      .send({ token, nuevaPassword })
      .expect(200);

    await request(server())
      .post('/auth/password/restablecer')
      .set('X-Forwarded-For', nextIp())
      .send({ token, nuevaPassword: 'OtraClaveSegura#2026' })
      .expect(400);

    await request(server())
      .get('/auth/me')
      .set('Authorization', `Bearer ${jwtAnterior}`)
      .expect(401);

    await request(server())
      .post('/auth/login')
      .set('X-Forwarded-For', nextIp())
      .send({ identifier: lectorActivo.email, password: lectorActivo.password })
      .expect(401);

    const loginDespues = await request(server())
      .post('/auth/login')
      .set('X-Forwarded-For', nextIp())
      .send({ identifier: lectorActivo.email, password: nuevaPassword })
      .expect(200);

    const jwtNuevo = (loginDespues.body as LoginResponseDto)
      .accessToken as string;
    await request(server())
      .get('/auth/me')
      .set('Authorization', `Bearer ${jwtNuevo}`)
      .expect(200);

    const logs = await db
      .select()
      .from(logsSistema)
      .where(eq(logsSistema.usuarioId, lectorActivo.id));
    const acciones = logs.map((l) => l.accion);
    expect(acciones).toContain('PASSWORD_RESET_SOLICITADO');
    expect(acciones).toContain('PASSWORD_RESET_COMPLETADO');
    expect(acciones).toContain('PASSWORD_RESET_TOKEN_INVALIDO');
  });

  it('mantiene habilitado el MFA del usuario después de restablecer su contraseña', async () => {
    const loginSetup = await request(server())
      .post('/auth/login')
      .set('X-Forwarded-For', nextIp())
      .send({ identifier: staffConMfa.email, password: staffConMfa.password })
      .expect(200);
    const setupBody = loginSetup.body as LoginResponseDto;
    expect(setupBody.mfaSetupRequired).toBe(true);

    const setupRes = await request(server())
      .post('/auth/mfa/setup')
      .set('Authorization', `Bearer ${setupBody.mfaToken}`)
      .expect(200);
    const secreto = (setupRes.body as MfaSetupResponseDto).secretoBase32;

    const activateRes = await request(server())
      .post('/auth/mfa/activate')
      .set('Authorization', `Bearer ${setupBody.mfaToken}`)
      .send({ codigo: authenticator.generate(secreto) })
      .expect(200);
    expect(
      (activateRes.body as MfaActivarResponseDto).accessToken,
    ).toBeTruthy();

    sentMails.length = 0;
    await request(server())
      .post('/auth/password/solicitar')
      .set('X-Forwarded-For', nextIp())
      .send({ email: staffConMfa.email })
      .expect(200);

    const resetToken = extractTokenFromEmail(sentMails[0]);
    const nuevaStaffPassword = 'StaffNuevaClave#2026';

    await request(server())
      .post('/auth/password/restablecer')
      .set('X-Forwarded-For', nextIp())
      .send({ token: resetToken, nuevaPassword: nuevaStaffPassword })
      .expect(200);

    const [mfaRow] = await db
      .select()
      .from(mfaCredenciales)
      .where(eq(mfaCredenciales.usuarioId, staffConMfa.id));
    expect(mfaRow?.habilitado).toBe(true);

    const loginConMfa = await request(server())
      .post('/auth/login')
      .set('X-Forwarded-For', nextIp())
      .send({ identifier: staffConMfa.email, password: nuevaStaffPassword })
      .expect(200);
    expect((loginConMfa.body as LoginResponseDto).mfaRequired).toBe(true);
  });

  it('aplica rate limit (429) a partir de la 4ª solicitud en 15 minutos desde la misma IP', async () => {
    const dedicatedIp = nextIp();

    for (let i = 0; i < 3; i += 1) {
      await request(server())
        .post('/auth/password/solicitar')
        .set('X-Forwarded-For', dedicatedIp)
        .send({ email: `ratelimit.${suffix}@bibliotk.test` })
        .expect(200);
    }

    await request(server())
      .post('/auth/password/solicitar')
      .set('X-Forwarded-For', dedicatedIp)
      .send({ email: `ratelimit.${suffix}@bibliotk.test` })
      .expect(429);
  });

  describe('recuperación por pregunta secreta', () => {
    const PREGUNTA = '¿Cómo se llamaba tu primera mascota?';
    const RESPUESTA = 'Firulais';
    let lectorPregunta: E2eUserFixture;
    let lectorSinPregunta: E2eUserFixture;
    let staffPregunta: E2eUserFixture;

    const loginToken = async (user: E2eUserFixture): Promise<string> => {
      const res = await request(server())
        .post('/auth/login')
        .set('X-Forwarded-For', nextIp())
        .send({ identifier: user.email, password: user.password })
        .expect(200);
      return (res.body as LoginResponseDto).accessToken as string;
    };

    const configurar = (
      token: string,
      body: Record<string, string>,
      mfaProof?: string,
    ) => {
      const req = request(server())
        .put('/auth/pregunta-seguridad')
        .set('Authorization', `Bearer ${token}`)
        .set('X-Forwarded-For', nextIp());
      if (mfaProof) {
        req.set('X-MFA-Proof', mfaProof);
      }
      return req.send(body);
    };

    const verificar = (body: Record<string, string>) =>
      request(server())
        .post('/auth/password/pregunta/verificar')
        .set('X-Forwarded-For', nextIp())
        .send(body);

    beforeAll(async () => {
      lectorPregunta = await createE2eUser(db, {
        rol: 'LECTOR',
        suffix: `${suffix}pq`,
      });
      lectorSinPregunta = await createE2eUser(db, {
        rol: 'LECTOR',
        suffix: `${suffix}sp`,
      });
      staffPregunta = await createE2eUser(db, {
        rol: 'BIBLIOTECARIO',
        suffix: `${suffix}pqm`,
      });
      targets.userIds.push(
        lectorPregunta.id,
        lectorSinPregunta.id,
        staffPregunta.id,
      );
    });

    it('configura la pregunta con la contraseña actual y guarda solo el hash', async () => {
      const token = await loginToken(lectorPregunta);

      const inicial = await request(server())
        .get('/auth/pregunta-seguridad')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(inicial.body).toEqual(
        expect.objectContaining({ configurada: false, pregunta: null }),
      );
      expect((inicial.body as { catalogo: string[] }).catalogo).toContain(
        PREGUNTA,
      );

      await configurar(token, {
        pregunta: PREGUNTA,
        respuesta: RESPUESTA,
        passwordActual: 'NoEsMiClave#2026',
      }).expect(400);

      await configurar(token, {
        pregunta: '¿Cuánto es 1+1?',
        respuesta: RESPUESTA,
        passwordActual: lectorPregunta.password,
      }).expect(400);

      const ok = await configurar(token, {
        pregunta: PREGUNTA,
        respuesta: RESPUESTA,
        passwordActual: lectorPregunta.password,
      }).expect(200);
      expect(ok.body).toEqual(
        expect.objectContaining({ configurada: true, pregunta: PREGUNTA }),
      );
      expect(JSON.stringify(ok.body)).not.toMatch(/firulais/i);

      const [row] = await db
        .select()
        .from(preguntasSeguridadUsuario)
        .where(eq(preguntasSeguridadUsuario.usuarioId, lectorPregunta.id));
      expect(row.respuestaHash).toMatch(/^\$2[aby]\$\d{2}\$/);
      expect(row.respuestaHash).not.toMatch(/firulais/i);
      await expect(bcrypt.compare('firulais', row.respuestaHash)).resolves.toBe(
        true,
      );
    });

    it('permite a un lector restablecer su contraseña sin acceso al correo', async () => {
      sentMails.length = 0;

      const preguntaRes = await request(server())
        .post('/auth/password/pregunta')
        .set('X-Forwarded-For', nextIp())
        .send({ identifier: lectorPregunta.matriculaOIdentificador })
        .expect(200);
      expect(preguntaRes.body).toEqual({ pregunta: PREGUNTA });

      const verificado = await verificar({
        identifier: lectorPregunta.email.toUpperCase(),
        respuesta: '  FIRULÁIS ',
      }).expect(200);
      const { token, expiresIn } = verificado.body as {
        token: string;
        expiresIn: number;
      };
      expect(token).toMatch(/^[a-f0-9]{64}$/);
      expect(expiresIn).toBe(600);

      const nuevaPassword = 'PreguntaNueva#2026';
      await request(server())
        .post('/auth/password/restablecer')
        .set('X-Forwarded-For', nextIp())
        .send({ token, nuevaPassword })
        .expect(200);

      await request(server())
        .post('/auth/password/restablecer')
        .set('X-Forwarded-For', nextIp())
        .send({ token, nuevaPassword: 'OtraNueva#2026' })
        .expect(400);

      lectorPregunta = { ...lectorPregunta, password: nuevaPassword };
      await loginToken(lectorPregunta);
      expect(sentMails).toHaveLength(0);

      const logs = await db
        .select()
        .from(logsSistema)
        .where(eq(logsSistema.usuarioId, lectorPregunta.id));
      const acciones = logs.map((l) => l.accion);
      expect(acciones).toEqual(
        expect.arrayContaining([
          'PREGUNTA_SEGURIDAD_CONFIGURADA',
          'PREGUNTA_SEGURIDAD_VERIFICADA',
          'PASSWORD_RESET_COMPLETADO',
        ]),
      );
      expect(JSON.stringify(logs)).not.toMatch(/firul/i);
    });

    it('no distingue un identificador inexistente de uno real', async () => {
      const inexistente = `nadie.${suffix}@bibliotk.test`;
      const consultar = (identifier: string) =>
        request(server())
          .post('/auth/password/pregunta')
          .set('X-Forwarded-For', nextIp())
          .send({ identifier })
          .expect(200);

      const a = await consultar(inexistente);
      const b = await consultar(inexistente.toUpperCase());
      const sinPregunta = await consultar(lectorSinPregunta.email);

      expect(Object.keys(a.body as object)).toEqual(['pregunta']);
      expect(Object.keys(sinPregunta.body as object)).toEqual(['pregunta']);
      expect(b.body).toEqual(a.body);

      const fallaInexistente = await verificar({
        identifier: inexistente,
        respuesta: RESPUESTA,
      }).expect(400);
      const fallaIncorrecta = await verificar({
        identifier: lectorPregunta.email,
        respuesta: 'otra respuesta',
      }).expect(400);
      expect(fallaInexistente.body).toEqual(fallaIncorrecta.body);
    });

    it('bloquea el método 30 minutos tras 5 respuestas incorrectas y lo audita', async () => {
      const identifier = lectorPregunta.matriculaOIdentificador;
      const antes = Date.now();

      for (let i = 0; i < 5; i += 1) {
        await verificar({ identifier, respuesta: `incorrecta ${i}` }).expect(
          400,
        );
      }

      const [row] = await db
        .select()
        .from(preguntasSeguridadUsuario)
        .where(eq(preguntasSeguridadUsuario.usuarioId, lectorPregunta.id));
      expect(row.bloqueadaHasta).not.toBeNull();
      const bloqueoMs = (row.bloqueadaHasta as Date).getTime() - antes;
      expect(bloqueoMs).toBeGreaterThan(29 * 60_000);
      expect(bloqueoMs).toBeLessThanOrEqual(31 * 60_000);

      await verificar({ identifier, respuesta: RESPUESTA }).expect(400);

      const [bloqueo] = await db
        .select()
        .from(logsSistema)
        .where(
          and(
            eq(logsSistema.usuarioId, lectorPregunta.id),
            eq(logsSistema.accion, 'PREGUNTA_SEGURIDAD_BLOQUEO'),
          ),
        );
      expect(bloqueo).toBeDefined();
    });

    it('exige MFA al personal para configurar y para recuperar con la pregunta', async () => {
      const loginSetup = await request(server())
        .post('/auth/login')
        .set('X-Forwarded-For', nextIp())
        .send({
          identifier: staffPregunta.email,
          password: staffPregunta.password,
        })
        .expect(200);
      const { mfaToken } = loginSetup.body as LoginResponseDto;
      const setupRes = await request(server())
        .post('/auth/mfa/setup')
        .set('Authorization', `Bearer ${mfaToken}`)
        .expect(200);
      const activado = await request(server())
        .post('/auth/mfa/activate')
        .set('Authorization', `Bearer ${mfaToken}`)
        .send({
          codigo: authenticator.generate(
            (setupRes.body as MfaSetupResponseDto).secretoBase32,
          ),
        })
        .expect(200);
      const { accessToken, codigosRespaldo } =
        activado.body as MfaActivarResponseDto;

      const body = {
        pregunta: PREGUNTA,
        respuesta: RESPUESTA,
        passwordActual: staffPregunta.password,
      };
      const sinProof = await configurar(accessToken as string, body).expect(
        403,
      );
      expect((sinProof.body as { code: string }).code).toBe('MFA_REQUIRED');

      const stepUp = await request(server())
        .post('/auth/mfa/step-up')
        .set('Authorization', `Bearer ${accessToken}`)
        .set('X-Forwarded-For', nextIp())
        .send({
          accion: 'PREGUNTA_SEGURIDAD_CONFIGURAR',
          codigoRespaldo: codigosRespaldo[0],
        })
        .expect(200);
      await configurar(
        accessToken as string,
        body,
        (stepUp.body as { mfaProof: string }).mfaProof,
      ).expect(200);

      const sinCodigo = await verificar({
        identifier: staffPregunta.email,
        respuesta: RESPUESTA,
      }).expect(403);
      expect((sinCodigo.body as { code: string }).code).toBe('MFA_REQUIRED');

      await verificar({
        identifier: staffPregunta.email,
        respuesta: RESPUESTA,
        codigoRespaldo: 'ZZZZZ-ZZZZZ',
      }).expect(401);

      const conCodigo = await verificar({
        identifier: staffPregunta.email,
        respuesta: RESPUESTA,
        codigoRespaldo: codigosRespaldo[1],
      }).expect(200);
      expect((conCodigo.body as { token: string }).token).toMatch(
        /^[a-f0-9]{64}$/,
      );
    });
  });
});
