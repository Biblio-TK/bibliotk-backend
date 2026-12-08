import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  UnauthorizedException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { createHash } from 'node:crypto';
import type { Env } from '../config/env.validation';
import type { LogsRepository } from '../database/logs.repository';
import type {
  MfaCredencialRecord,
  PreguntaSeguridadRecord,
  UsuarioRecord,
} from '../database/schema';
import type { UsersRepository } from '../users/users.repository';
import type { MfaRepository } from './mfa/mfa.repository';
import type { MfaService } from './mfa/mfa.service';
import type { PasswordResetRepository } from './password-reset.repository';
import {
  CATALOGO_PREGUNTAS_SEGURIDAD,
  PREGUNTA_BLOQUEO_MINUTOS,
  PREGUNTA_MAX_INTENTOS,
  normalizarRespuestaSeguridad,
} from './pregunta-seguridad.constants';
import type { PreguntaSeguridadRepository } from './pregunta-seguridad.repository';
import {
  MENSAJE_VERIFICACION_FALLIDA,
  PreguntaSeguridadService,
} from './pregunta-seguridad.service';

describe('normalizarRespuestaSeguridad', () => {
  it('ignora mayúsculas, acentos y espacios extremos o repetidos', () => {
    expect(normalizarRespuestaSeguridad('  Firuláis  ')).toBe('firulais');
    expect(normalizarRespuestaSeguridad('FIRULAIS')).toBe('firulais');
    expect(normalizarRespuestaSeguridad('Peña   Güero')).toBe('pena guero');
  });
});

// bcrypt de 10 rondas es lento a propósito; con la suite completa en paralelo
// algunas pruebas superan los 5 s por defecto.
jest.setTimeout(20_000);

const sinError = (): never => {
  throw new Error('Se esperaba un error.');
};

describe('PreguntaSeguridadService', () => {
  const USUARIO_ID = '550e8400-e29b-41d4-a716-446655440000';
  const PREGUNTA = CATALOGO_PREGUNTAS_SEGURIDAD[0];
  const meta = { ip: '198.51.100.7', userAgent: 'Jest' };

  let preguntaRepo: jest.Mocked<
    Pick<
      PreguntaSeguridadRepository,
      'findByUsuarioId' | 'guardar' | 'registrarFallo' | 'reiniciarIntentos'
    >
  >;
  let usersRepo: jest.Mocked<
    Pick<UsersRepository, 'findById' | 'findByEmailOrIdentifier'>
  >;
  let resetRepo: jest.Mocked<
    Pick<PasswordResetRepository, 'reemplazarTokenUsuarioTx'>
  >;
  let mfaRepo: jest.Mocked<Pick<MfaRepository, 'findCredencial'>>;
  let mfaService: jest.Mocked<Pick<MfaService, 'verificarSegundoFactor'>>;
  let logs: jest.Mocked<Pick<LogsRepository, 'create'>>;
  let service: PreguntaSeguridadService;
  let respuestaHash: string;
  let passwordHash: string;

  const usuario = (over: Partial<UsuarioRecord> = {}): UsuarioRecord =>
    ({
      id: USUARIO_ID,
      matriculaOIdentificador: '20260001',
      email: 'lector@bibliotk.test',
      nombre: 'Lector',
      rol: 'LECTOR',
      estado: 'ACTIVO',
      passwordHash,
      ...over,
    }) as UsuarioRecord;

  const registro = (
    over: Partial<PreguntaSeguridadRecord> = {},
  ): PreguntaSeguridadRecord => ({
    usuarioId: USUARIO_ID,
    pregunta: PREGUNTA,
    respuestaHash,
    intentosFallidos: 0,
    bloqueadaHasta: null,
    actualizadaEn: new Date(),
    ...over,
  });

  const accionesLog = (): string[] =>
    logs.create.mock.calls.map(([log]) => log.accion);

  beforeAll(async () => {
    respuestaHash = await bcrypt.hash('firulais', 4);
    passwordHash = await bcrypt.hash('Lector#2026', 4);
  });

  beforeEach(() => {
    preguntaRepo = {
      findByUsuarioId: jest.fn().mockResolvedValue(registro()),
      guardar: jest.fn().mockResolvedValue(undefined),
      registrarFallo: jest.fn().mockResolvedValue(false),
      reiniciarIntentos: jest.fn().mockResolvedValue(undefined),
    };
    usersRepo = {
      findById: jest.fn().mockResolvedValue(usuario()),
      findByEmailOrIdentifier: jest.fn().mockResolvedValue(usuario()),
    };
    resetRepo = { reemplazarTokenUsuarioTx: jest.fn() };
    mfaRepo = { findCredencial: jest.fn().mockResolvedValue(undefined) };
    mfaService = { verificarSegundoFactor: jest.fn() };
    logs = { create: jest.fn().mockResolvedValue(undefined) };
    const config = {
      get: jest.fn().mockReturnValue('secreto-de-prueba'),
    } as unknown as ConfigService<Env, true>;

    service = new PreguntaSeguridadService(
      preguntaRepo as unknown as PreguntaSeguridadRepository,
      usersRepo as unknown as UsersRepository,
      resetRepo as unknown as PasswordResetRepository,
      mfaRepo as unknown as MfaRepository,
      mfaService as unknown as MfaService,
      logs as unknown as LogsRepository,
      config,
    );
  });

  describe('obtenerEstado', () => {
    it('indica la pregunta configurada sin exponer la respuesta', async () => {
      const estado = await service.obtenerEstado({ id: USUARIO_ID });

      expect(estado).toEqual({
        configurada: true,
        pregunta: PREGUNTA,
        catalogo: [...CATALOGO_PREGUNTAS_SEGURIDAD],
      });
      expect(JSON.stringify(estado)).not.toContain(respuestaHash);
    });

    it('indica que no hay pregunta configurada', async () => {
      preguntaRepo.findByUsuarioId.mockResolvedValue(undefined);

      await expect(service.obtenerEstado({ id: USUARIO_ID })).resolves.toEqual(
        expect.objectContaining({ configurada: false, pregunta: null }),
      );
    });
  });

  describe('configurar', () => {
    it('rechaza con 400 si la contraseña actual es incorrecta y lo audita', async () => {
      await expect(
        service.configurar(
          { id: USUARIO_ID },
          {
            pregunta: PREGUNTA,
            respuesta: 'Firulais',
            passwordActual: 'Mala1!',
          },
          meta,
        ),
      ).rejects.toThrow(BadRequestException);

      expect(preguntaRepo.guardar).not.toHaveBeenCalled();
      expect(accionesLog()).toEqual(['PREGUNTA_SEGURIDAD_PASSWORD_INCORRECTA']);
    });

    it('guarda solo el hash bcrypt de la respuesta normalizada', async () => {
      await service.configurar(
        { id: USUARIO_ID },
        {
          pregunta: PREGUNTA,
          respuesta: '  FIRULÁIS ',
          passwordActual: 'Lector#2026',
        },
        meta,
      );

      const [guardado] = preguntaRepo.guardar.mock.calls[0];
      expect(guardado.usuarioId).toBe(USUARIO_ID);
      expect(guardado.pregunta).toBe(PREGUNTA);
      expect(guardado.respuestaHash).toMatch(/^\$2[aby]\$10\$/);
      expect(guardado.respuestaHash).not.toContain('irul');
      await expect(
        bcrypt.compare('firulais', guardado.respuestaHash),
      ).resolves.toBe(true);
      expect(accionesLog()).toEqual(['PREGUNTA_SEGURIDAD_CONFIGURADA']);
      expect(JSON.stringify(logs.create.mock.calls)).not.toMatch(/firul/i);
    });

    it('rechaza una respuesta que queda vacía tras normalizar', async () => {
      await expect(
        service.configurar(
          { id: USUARIO_ID },
          {
            pregunta: PREGUNTA,
            respuesta: '́́',
            passwordActual: 'Lector#2026',
          },
        ),
      ).rejects.toThrow(BadRequestException);
      expect(preguntaRepo.guardar).not.toHaveBeenCalled();
    });

    it('rechaza con 401 si el usuario del token ya no existe', async () => {
      usersRepo.findById.mockResolvedValue(undefined);

      await expect(
        service.configurar(
          { id: USUARIO_ID },
          { pregunta: PREGUNTA, respuesta: 'x1', passwordActual: 'y' },
        ),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('obtenerPreguntaRecuperacion', () => {
    it('devuelve la pregunta real de una cuenta activa', async () => {
      await expect(
        service.obtenerPreguntaRecuperacion({ identifier: '20260001' }),
      ).resolves.toEqual({ pregunta: PREGUNTA });
    });

    it('devuelve un señuelo estable del catálogo para identificadores inexistentes', async () => {
      usersRepo.findByEmailOrIdentifier.mockResolvedValue(undefined);

      const a = await service.obtenerPreguntaRecuperacion({
        identifier: 'nadie@bibliotk.test',
      });
      const b = await service.obtenerPreguntaRecuperacion({
        identifier: '  NADIE@bibliotk.test ',
      });

      expect(CATALOGO_PREGUNTAS_SEGURIDAD).toContain(a.pregunta);
      expect(b).toEqual(a);
      expect(Object.keys(a)).toEqual(['pregunta']);
    });

    it('no revela la pregunta real de una cuenta no activa', async () => {
      usersRepo.findByEmailOrIdentifier.mockResolvedValue(
        usuario({ estado: 'SUSPENDIDO' }),
      );

      const res = await service.obtenerPreguntaRecuperacion({
        identifier: '20260001',
      });

      expect(preguntaRepo.findByUsuarioId).not.toHaveBeenCalled();
      expect(CATALOGO_PREGUNTAS_SEGURIDAD).toContain(res.pregunta);
    });

    it('usa el mismo señuelo para el correo y la matrícula de una cuenta sin pregunta', async () => {
      preguntaRepo.findByUsuarioId.mockResolvedValue(undefined);

      const porMatricula = await service.obtenerPreguntaRecuperacion({
        identifier: '20260001',
      });
      const porCorreo = await service.obtenerPreguntaRecuperacion({
        identifier: 'lector@bibliotk.test',
      });

      expect(porCorreo).toEqual(porMatricula);
    });
  });

  describe('verificarRespuesta', () => {
    const dto = { identifier: '20260001', respuesta: 'Firuláis ' };

    it('emite un token de un solo uso al acertar y reinicia los intentos', async () => {
      const antes = Date.now();
      const res = await service.verificarRespuesta(dto, meta);

      expect(res.token).toMatch(/^[a-f0-9]{64}$/);
      expect(res.expiresIn).toBe(600);
      const [input] = resetRepo.reemplazarTokenUsuarioTx.mock.calls[0];
      expect(input.usuarioId).toBe(USUARIO_ID);
      expect(input.tokenHash).toBe(
        createHash('sha256').update(res.token).digest('hex'),
      );
      expect(input.expiraEn.getTime()).toBeGreaterThanOrEqual(
        antes + 600_000 - 1_000,
      );
      expect(input.ipSolicitud).toBe(meta.ip);
      expect(preguntaRepo.reiniciarIntentos).toHaveBeenCalledWith(USUARIO_ID);
      expect(accionesLog()).toEqual(['PREGUNTA_SEGURIDAD_VERIFICADA']);
    });

    it('registra el fallo con bloqueo de 30 minutos al quinto intento', async () => {
      const antes = Date.now();
      await expect(
        service.verificarRespuesta({ ...dto, respuesta: 'otra' }, meta),
      ).rejects.toThrow(MENSAJE_VERIFICACION_FALLIDA);

      const [id, max, hasta] = preguntaRepo.registrarFallo.mock.calls[0];
      expect(id).toBe(USUARIO_ID);
      expect(max).toBe(PREGUNTA_MAX_INTENTOS);
      expect(hasta.getTime()).toBeGreaterThanOrEqual(
        antes + PREGUNTA_BLOQUEO_MINUTOS * 60_000 - 1_000,
      );
      expect(resetRepo.reemplazarTokenUsuarioTx).not.toHaveBeenCalled();
      expect(accionesLog()).toEqual(['PREGUNTA_SEGURIDAD_FALLIDA']);
    });

    it('audita el bloqueo cuando el fallo alcanza el máximo', async () => {
      preguntaRepo.registrarFallo.mockResolvedValue(true);

      await expect(
        service.verificarRespuesta({ ...dto, respuesta: 'otra' }, meta),
      ).rejects.toThrow(BadRequestException);

      expect(accionesLog()).toEqual([
        'PREGUNTA_SEGURIDAD_FALLIDA',
        'PREGUNTA_SEGURIDAD_BLOQUEO',
      ]);
    });

    it('rechaza incluso la respuesta correcta mientras el método está bloqueado', async () => {
      preguntaRepo.findByUsuarioId.mockResolvedValue(
        registro({ bloqueadaHasta: new Date(Date.now() + 60_000) }),
      );

      await expect(service.verificarRespuesta(dto, meta)).rejects.toThrow(
        MENSAJE_VERIFICACION_FALLIDA,
      );
      expect(preguntaRepo.registrarFallo).not.toHaveBeenCalled();
      expect(resetRepo.reemplazarTokenUsuarioTx).not.toHaveBeenCalled();
    });

    it('acepta la respuesta cuando el bloqueo ya venció', async () => {
      preguntaRepo.findByUsuarioId.mockResolvedValue(
        registro({ bloqueadaHasta: new Date(Date.now() - 1_000) }),
      );

      await expect(service.verificarRespuesta(dto, meta)).resolves.toEqual(
        expect.objectContaining({ expiresIn: 600 }),
      );
    });

    it('responde igual a un identificador inexistente que a una respuesta incorrecta', async () => {
      usersRepo.findByEmailOrIdentifier.mockResolvedValue(undefined);
      const inexistente = await service
        .verificarRespuesta(dto, meta)
        .then(sinError, (e: HttpException) => e);

      usersRepo.findByEmailOrIdentifier.mockResolvedValue(usuario());
      const incorrecta = await service
        .verificarRespuesta({ ...dto, respuesta: 'otra' }, meta)
        .then(sinError, (e: HttpException) => e);

      expect(inexistente).toBeInstanceOf(BadRequestException);
      expect(inexistente.getResponse()).toEqual(incorrecta.getResponse());
      expect(preguntaRepo.registrarFallo).toHaveBeenCalledTimes(1);
    });

    it('rechaza cuentas no activas o sin pregunta sin emitir token', async () => {
      usersRepo.findByEmailOrIdentifier.mockResolvedValue(
        usuario({ estado: 'INACTIVO' }),
      );
      await expect(service.verificarRespuesta(dto, meta)).rejects.toThrow(
        MENSAJE_VERIFICACION_FALLIDA,
      );

      usersRepo.findByEmailOrIdentifier.mockResolvedValue(usuario());
      preguntaRepo.findByUsuarioId.mockResolvedValue(undefined);
      await expect(service.verificarRespuesta(dto, meta)).rejects.toThrow(
        MENSAJE_VERIFICACION_FALLIDA,
      );

      expect(resetRepo.reemplazarTokenUsuarioTx).not.toHaveBeenCalled();
    });

    describe('personal con MFA', () => {
      beforeEach(() => {
        usersRepo.findByEmailOrIdentifier.mockResolvedValue(
          usuario({ rol: 'BIBLIOTECARIO' }),
        );
        mfaRepo.findCredencial.mockResolvedValue({
          habilitado: true,
        } as MfaCredencialRecord);
      });

      it('exige un código MFA además de la respuesta', async () => {
        const error = await service
          .verificarRespuesta(dto, meta)
          .then(sinError, (e: HttpException) => e);

        expect(error).toBeInstanceOf(ForbiddenException);
        expect(error.getResponse()).toEqual(
          expect.objectContaining({ code: 'MFA_REQUIRED' }),
        );
        expect(resetRepo.reemplazarTokenUsuarioTx).not.toHaveBeenCalled();
      });

      it('emite el token si el segundo factor es válido', async () => {
        mfaService.verificarSegundoFactor.mockResolvedValue({
          usuario: usuario({ rol: 'BIBLIOTECARIO' }),
          metodo: 'TOTP',
        });

        await expect(
          service.verificarRespuesta({ ...dto, codigo: '123456' }, meta),
        ).resolves.toEqual(expect.objectContaining({ expiresIn: 600 }));
        expect(mfaService.verificarSegundoFactor).toHaveBeenCalledWith(
          USUARIO_ID,
          { codigo: '123456', codigoRespaldo: undefined },
          meta,
        );
      });

      it('no emite token si el código MFA es inválido', async () => {
        mfaService.verificarSegundoFactor.mockRejectedValue(
          new UnauthorizedException('Código de verificación inválido.'),
        );

        await expect(
          service.verificarRespuesta(
            { ...dto, codigoRespaldo: 'ABCDE-12345' },
            meta,
          ),
        ).rejects.toThrow(UnauthorizedException);
        expect(resetRepo.reemplazarTokenUsuarioTx).not.toHaveBeenCalled();
      });
    });
  });
});
