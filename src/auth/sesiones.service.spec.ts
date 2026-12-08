import { NotFoundException, UnauthorizedException } from '@nestjs/common';
import type { LogsRepository } from '../database/logs.repository';
import type { SesionUsuarioRecord } from '../database/schema';
import type { SesionesRepository } from './sesiones.repository';
import {
  INTERVALO_ACTIVIDAD_MS,
  SesionesService,
  type ActorSesion,
} from './sesiones.service';

describe('SesionesService', () => {
  const USUARIO_ID = '550e8400-e29b-41d4-a716-446655440000';
  const JTI = '0f8fad5b-d9cb-469f-a165-70867728950e';
  const SESION_ACTUAL = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
  const OTRA_SESION = '9b2a8f4e-1c3d-4e5f-8a9b-0c1d2e3f4a5b';

  let repo: jest.Mocked<
    Pick<
      SesionesRepository,
      | 'crear'
      | 'findByJti'
      | 'registrarActividad'
      | 'listarVigentes'
      | 'revocarSesionDeUsuario'
      | 'revocarTodas'
    >
  >;
  let logs: jest.Mocked<Pick<LogsRepository, 'create'>>;
  let service: SesionesService;

  const actor: ActorSesion = {
    id: USUARIO_ID,
    rol: 'LECTOR',
    sesionId: SESION_ACTUAL,
  };

  const sesion = (
    over: Partial<SesionUsuarioRecord> = {},
  ): SesionUsuarioRecord => ({
    id: SESION_ACTUAL,
    usuarioId: USUARIO_ID,
    jti: JTI,
    userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/131.0',
    ip: '192.168.1.10',
    dispositivo: 'Chrome en Windows',
    creadaEn: new Date(Date.now() - 10_000),
    ultimaActividadEn: new Date(Date.now() - 10_000),
    expiraEn: new Date(Date.now() + 3_600_000),
    revocadaEn: null,
    revocadaPor: null,
    ...over,
  });

  beforeEach(() => {
    repo = {
      crear: jest.fn().mockImplementation((s) => Promise.resolve(s)),
      findByJti: jest.fn().mockResolvedValue(sesion()),
      registrarActividad: jest.fn().mockResolvedValue(undefined),
      listarVigentes: jest.fn().mockResolvedValue([]),
      revocarSesionDeUsuario: jest.fn().mockResolvedValue(sesion()),
      revocarTodas: jest.fn().mockResolvedValue(2),
    };
    logs = { create: jest.fn().mockResolvedValue(undefined) };
    service = new SesionesService(
      repo as unknown as SesionesRepository,
      logs as unknown as LogsRepository,
    );
  });

  describe('registrar', () => {
    it('guarda la sesión con jti nuevo, dispositivo legible y expiración del JWT', async () => {
      const antes = Date.now();
      const jti = await service.registrar(USUARIO_ID, 28_800, {
        ip: '::ffff:127.0.0.1',
        userAgent:
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0 Safari/537.36',
      });

      expect(jti).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
      const guardada = repo.crear.mock.calls[0][0];
      expect(guardada).toMatchObject({
        usuarioId: USUARIO_ID,
        jti,
        ip: '::ffff:127.0.0.1',
        dispositivo: 'Chrome en Windows',
      });
      const duracionMs =
        guardada.expiraEn.getTime() - (guardada.creadaEn as Date).getTime();
      expect(duracionMs).toBe(28_800_000);
      expect((guardada.creadaEn as Date).getTime()).toBeGreaterThanOrEqual(
        antes,
      );
    });

    it('descarta IP inválida, recorta el User-Agent a 512 y tolera metadatos vacíos', async () => {
      await service.registrar(USUARIO_ID, 60, {
        ip: 'no-es-ip',
        userAgent: 'x'.repeat(600),
      });
      const guardada = repo.crear.mock.calls[0][0];
      expect(guardada.ip).toBeNull();
      expect(guardada.userAgent).toHaveLength(512);

      await service.registrar(USUARIO_ID, 60);
      expect(repo.crear.mock.calls[1][0]).toMatchObject({
        ip: null,
        userAgent: null,
        dispositivo: null,
      });
    });
  });

  describe('validar', () => {
    it('devuelve el id de la sesión vigente del usuario', async () => {
      await expect(service.validar(JTI, USUARIO_ID)).resolves.toBe(
        SESION_ACTUAL,
      );
      expect(repo.registrarActividad).not.toHaveBeenCalled();
    });

    it.each([
      ['sin jti', undefined],
      ['con jti que no es UUID', 'no-es-uuid'],
    ])('rechaza tokens %s sin consultar la BD', async (_caso, jti) => {
      await expect(service.validar(jti, USUARIO_ID)).rejects.toThrow(
        UnauthorizedException,
      );
      expect(repo.findByJti).not.toHaveBeenCalled();
    });

    it('rechaza si la sesión no existe o es de otro usuario', async () => {
      repo.findByJti.mockResolvedValueOnce(undefined);
      await expect(service.validar(JTI, USUARIO_ID)).rejects.toThrow(
        'La sesión no es válida',
      );

      repo.findByJti.mockResolvedValueOnce(
        sesion({ usuarioId: '11111111-1111-4111-8111-111111111111' }),
      );
      await expect(service.validar(JTI, USUARIO_ID)).rejects.toThrow(
        'La sesión no es válida',
      );
    });

    it('rechaza sesiones revocadas o expiradas', async () => {
      repo.findByJti.mockResolvedValueOnce(sesion({ revocadaEn: new Date() }));
      await expect(service.validar(JTI, USUARIO_ID)).rejects.toThrow(
        'La sesión fue cerrada',
      );

      repo.findByJti.mockResolvedValueOnce(
        sesion({ expiraEn: new Date(Date.now() - 1) }),
      );
      await expect(service.validar(JTI, USUARIO_ID)).rejects.toThrow(
        'La sesión expiró',
      );
    });

    it('marca la actividad cuando pasó al menos un minuto desde la última', async () => {
      repo.findByJti.mockResolvedValueOnce(
        sesion({
          ultimaActividadEn: new Date(Date.now() - INTERVALO_ACTIVIDAD_MS - 5),
        }),
      );

      await service.validar(JTI, USUARIO_ID);

      expect(repo.registrarActividad).toHaveBeenCalledWith(
        SESION_ACTUAL,
        expect.any(Date),
        expect.any(Date),
      );
      const [, ahora, umbral] = repo.registrarActividad.mock.calls[0];
      expect(ahora.getTime() - umbral.getTime()).toBe(INTERVALO_ACTIVIDAD_MS);
    });
  });

  it('listar marca como actual solo la sesión del token', async () => {
    repo.listarVigentes.mockResolvedValueOnce([
      sesion(),
      sesion({ id: OTRA_SESION, dispositivo: 'Firefox en Linux' }),
    ]);

    const resultado = await service.listar(actor);

    expect(repo.listarVigentes).toHaveBeenCalledWith(
      USUARIO_ID,
      expect.any(Date),
    );
    expect(resultado.map((s) => [s.id, s.actual])).toEqual([
      [SESION_ACTUAL, true],
      [OTRA_SESION, false],
    ]);
    expect(typeof resultado[0].creadaEn).toBe('string');
  });

  describe('cerrar', () => {
    it('revoca una sesión propia y lo audita', async () => {
      repo.revocarSesionDeUsuario.mockResolvedValueOnce(
        sesion({ id: OTRA_SESION, revocadaEn: new Date() }),
      );

      await service.cerrar(actor, OTRA_SESION, { ip: '10.0.0.1' });

      expect(repo.revocarSesionDeUsuario).toHaveBeenCalledWith(
        OTRA_SESION,
        USUARIO_ID,
        USUARIO_ID,
        expect.any(Date),
      );
      expect(logs.create).toHaveBeenCalledWith(
        expect.objectContaining({
          accion: 'SESION_REVOCADA',
          nivel: 'SEGURIDAD',
          entidadAfectada: 'sesiones_usuario',
          entidadId: OTRA_SESION,
          direccionIp: '10.0.0.1',
        }),
      );
    });

    it('responde 404 si la sesión no es del usuario o ya estaba cerrada', async () => {
      repo.revocarSesionDeUsuario.mockResolvedValueOnce(undefined);

      await expect(service.cerrar(actor, OTRA_SESION)).rejects.toThrow(
        NotFoundException,
      );
      expect(logs.create).not.toHaveBeenCalled();
    });
  });

  it('cerrarOtras conserva la sesión actual', async () => {
    await expect(service.cerrarOtras(actor)).resolves.toEqual({
      revocadas: 2,
    });
    expect(repo.revocarTodas).toHaveBeenCalledWith({
      usuarioId: USUARIO_ID,
      revocadaPor: USUARIO_ID,
      ahora: expect.any(Date) as Date,
      exceptoSesionId: SESION_ACTUAL,
    });
    expect(logs.create).toHaveBeenCalledWith(
      expect.objectContaining({ accion: 'SESIONES_OTRAS_REVOCADAS' }),
    );
  });

  describe('logout', () => {
    it('revoca la sesión del token actual', async () => {
      await service.logout(actor);

      expect(repo.revocarSesionDeUsuario).toHaveBeenCalledWith(
        SESION_ACTUAL,
        USUARIO_ID,
        USUARIO_ID,
        expect.any(Date),
      );
      expect(logs.create).toHaveBeenCalledWith(
        expect.objectContaining({ accion: 'LOGOUT' }),
      );
    });

    it('rechaza con 401 si el token no trae sesión', async () => {
      await expect(
        service.logout({ ...actor, sesionId: undefined }),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  it('revocarTodasDeUsuario sin actor (sistema) audita con el rol del dueño', async () => {
    await expect(
      service.revocarTodasDeUsuario(USUARIO_ID, {
        actor: null,
        rolUsuario: 'LECTOR',
        motivo: 'contraseña restablecida.',
      }),
    ).resolves.toBe(2);

    expect(repo.revocarTodas).toHaveBeenCalledWith({
      usuarioId: USUARIO_ID,
      revocadaPor: null,
      ahora: expect.any(Date) as Date,
    });
    expect(logs.create).toHaveBeenCalledWith(
      expect.objectContaining({
        usuarioId: USUARIO_ID,
        rolEnMomento: 'LECTOR',
        accion: 'SESIONES_REVOCADAS',
        entidadId: USUARIO_ID,
        detallesAdicionales:
          '2 sesión(es) cerrada(s). Motivo: contraseña restablecida.',
      }),
    );
  });
});
