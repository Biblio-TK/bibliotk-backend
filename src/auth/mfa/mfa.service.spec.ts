import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, type TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { authenticator } from 'otplib';
import { randomBytes } from 'node:crypto';
import { LogsRepository } from '../../database/logs.repository';
import type { UsuarioRecord } from '../../database/schema';
import { UsersRepository } from '../../users/users.repository';
import { encryptSecret } from './mfa-crypto.util';
import { MfaRepository } from './mfa.repository';
import { MfaService } from './mfa.service';

describe('MfaService', () => {
  const key = randomBytes(32);
  const secret = authenticator.generateSecret(20);
  const baseConfig: Record<string, unknown> = {
    MFA_ENCRYPTION_KEY: key.toString('base64'),
    MFA_ENFORCED: true,
    MFA_ISSUER: 'Biblio-TK',
    MFA_STEPUP_TTL_SECONDS: 300,
    MFA_MAX_ATTEMPTS: 3,
    MFA_LOCK_MINUTES: 15,
    JWT_SECRET: 'super-secret-jwt-key-123456',
  };

  const staff = {
    id: 'u-1',
    email: 'bib@bibliotk.utt.edu.mx',
    matriculaOIdentificador: 'BIB-0001',
    rol: 'BIBLIOTECARIO',
    estado: 'ACTIVO',
  } as UsuarioRecord;
  const lector = { ...staff, id: 'u-2', rol: 'LECTOR' } as UsuarioRecord;

  let service: MfaService;
  let repo: jest.Mocked<
    Pick<
      MfaRepository,
      | 'findCredencial'
      | 'guardarSecretoPendiente'
      | 'habilitar'
      | 'registrarExito'
      | 'registrarFallo'
      | 'reemplazarCodigosRespaldo'
      | 'findCodigosRespaldoVigentes'
      | 'consumirCodigoRespaldo'
      | 'eliminarMfaDeUsuario'
      | 'consumirPrueba'
      | 'purgarPruebasExpiradas'
    >
  >;
  let users: { findById: jest.Mock };
  let logs: { create: jest.Mock };
  let jwt: { signAsync: jest.Mock; verifyAsync: jest.Mock };
  let config: Record<string, unknown>;

  const credencial = (over: Record<string, unknown> = {}) => ({
    id: 'c-1',
    usuarioId: staff.id,
    secretoCifrado: encryptSecret(secret, key),
    habilitado: true,
    ultimoPasoTotp: null,
    intentosFallidos: 0,
    bloqueadoHasta: null,
    fechaActivacion: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
    ...over,
  });

  async function build(): Promise<void> {
    repo = {
      findCredencial: jest.fn(),
      guardarSecretoPendiente: jest.fn().mockResolvedValue(undefined),
      habilitar: jest.fn().mockResolvedValue(undefined),
      registrarExito: jest.fn().mockResolvedValue(undefined),
      registrarFallo: jest.fn().mockResolvedValue(false),
      reemplazarCodigosRespaldo: jest.fn().mockResolvedValue(undefined),
      findCodigosRespaldoVigentes: jest.fn().mockResolvedValue([]),
      consumirCodigoRespaldo: jest.fn().mockResolvedValue(true),
      eliminarMfaDeUsuario: jest.fn().mockResolvedValue(true),
      consumirPrueba: jest.fn().mockResolvedValue(true),
      purgarPruebasExpiradas: jest.fn().mockResolvedValue(0),
    };
    users = { findById: jest.fn().mockResolvedValue(staff) };
    logs = { create: jest.fn().mockResolvedValue(undefined) };
    jwt = {
      signAsync: jest.fn().mockResolvedValue('signed'),
      verifyAsync: jest.fn(),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MfaService,
        { provide: MfaRepository, useValue: repo },
        { provide: UsersRepository, useValue: users },
        { provide: LogsRepository, useValue: logs },
        { provide: JwtService, useValue: jwt },
        {
          provide: ConfigService,
          useValue: { get: jest.fn((k: string) => config[k]) },
        },
      ],
    }).compile();
    service = module.get(MfaService);
  }

  beforeEach(async () => {
    config = { ...baseConfig };
    await build();
  });

  describe('resolverDesafioLogin', () => {
    it('no aplica a LECTOR', async () => {
      await expect(service.resolverDesafioLogin(lector)).resolves.toEqual({
        tipo: 'NINGUNO',
      });
    });

    it('exige enrolamiento a personal sin MFA con MFA_ENFORCED', async () => {
      repo.findCredencial.mockResolvedValue(undefined);
      const res = await service.resolverDesafioLogin(staff);
      expect(res.tipo).toBe('ENROLAMIENTO_REQUERIDO');
    });

    it('exige segundo factor si ya está habilitado', async () => {
      repo.findCredencial.mockResolvedValue(credencial());
      const res = await service.resolverDesafioLogin(staff);
      expect(res.tipo).toBe('MFA_REQUERIDO');
    });

    it('sin MFA_ENFORCED solo exige MFA a quien ya lo habilitó', async () => {
      config.MFA_ENFORCED = false;
      repo.findCredencial.mockResolvedValue(undefined);
      await expect(service.resolverDesafioLogin(staff)).resolves.toEqual({
        tipo: 'NINGUNO',
      });
      repo.findCredencial.mockResolvedValue(credencial());
      expect((await service.resolverDesafioLogin(staff)).tipo).toBe(
        'MFA_REQUERIDO',
      );
    });
  });

  describe('enrolamiento y activación', () => {
    it('inicia enrolamiento con secreto cifrado y URI otpauth', async () => {
      repo.findCredencial.mockResolvedValue(undefined);
      const res = await service.iniciarEnrolamiento(staff.id);
      expect(res.otpauthUri).toContain('otpauth://totp/');
      expect(res.otpauthUri).toContain(res.secretoBase32);
      const guardado = repo.guardarSecretoPendiente.mock.calls[0][1];
      expect(guardado).not.toContain(res.secretoBase32);
    });

    it('rechaza enrolar si ya está habilitado', async () => {
      repo.findCredencial.mockResolvedValue(credencial());
      await expect(service.iniciarEnrolamiento(staff.id)).rejects.toThrow(
        ConflictException,
      );
    });

    it('activa con TOTP válido y devuelve 10 códigos de respaldo', async () => {
      repo.findCredencial.mockResolvedValue(credencial({ habilitado: false }));
      const res = await service.activar(
        staff.id,
        authenticator.generate(secret),
      );
      expect(res.codigosRespaldo).toHaveLength(10);
      expect(repo.habilitar).toHaveBeenCalled();
      expect(repo.reemplazarCodigosRespaldo.mock.calls[0][1]).toHaveLength(10);
    });

    it('rechaza activación con código inválido', async () => {
      repo.findCredencial.mockResolvedValue(credencial({ habilitado: false }));
      await expect(service.activar(staff.id, '000000')).rejects.toThrow(
        UnauthorizedException,
      );
      expect(repo.habilitar).not.toHaveBeenCalled();
    });
  });

  describe('verificarSegundoFactor', () => {
    it('acepta TOTP válido y guarda el paso', async () => {
      repo.findCredencial.mockResolvedValue(credencial());
      const res = await service.verificarSegundoFactor(staff.id, {
        codigo: authenticator.generate(secret),
      });
      expect(res.metodo).toBe('TOTP');
      expect(repo.registrarExito).toHaveBeenCalledWith(
        staff.id,
        expect.any(Number),
      );
    });

    it('rechaza reutilizar un código (anti-replay)', async () => {
      const paso = Math.floor(Date.now() / 30_000);
      repo.findCredencial.mockResolvedValue(
        credencial({ ultimoPasoTotp: paso + 1 }),
      );
      await expect(
        service.verificarSegundoFactor(staff.id, {
          codigo: authenticator.generate(secret),
        }),
      ).rejects.toThrow(UnauthorizedException);
      expect(repo.registrarFallo).toHaveBeenCalled();
    });

    it('rechaza código incorrecto y registra fallo en bitácora', async () => {
      repo.findCredencial.mockResolvedValue(credencial());
      await expect(
        service.verificarSegundoFactor(staff.id, { codigo: '000000' }),
      ).rejects.toThrow(UnauthorizedException);
      expect(logs.create).toHaveBeenCalledWith(
        expect.objectContaining({ accion: 'MFA_VERIFICACION_FALLIDA' }),
      );
    });

    it('registra MFA_BLOQUEO cuando el fallo bloquea la cuenta', async () => {
      repo.findCredencial.mockResolvedValue(credencial());
      repo.registrarFallo.mockResolvedValue(true);
      await expect(
        service.verificarSegundoFactor(staff.id, { codigo: '000000' }),
      ).rejects.toThrow(UnauthorizedException);
      expect(logs.create).toHaveBeenCalledWith(
        expect.objectContaining({ accion: 'MFA_BLOQUEO' }),
      );
    });

    it('rechaza mientras esté bloqueado', async () => {
      repo.findCredencial.mockResolvedValue(
        credencial({ bloqueadoHasta: new Date(Date.now() + 60_000) }),
      );
      await expect(
        service.verificarSegundoFactor(staff.id, {
          codigo: authenticator.generate(secret),
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('consume un código de respaldo válido una sola vez', async () => {
      repo.findCredencial.mockResolvedValue(credencial());
      repo.findCodigosRespaldoVigentes.mockResolvedValue([
        {
          id: 'r-1',
          usuarioId: staff.id,
          codigoHash: await bcrypt.hash('ABCDE12345', 4),
          usadoEn: null,
          createdAt: new Date(),
        },
      ]);
      const res = await service.verificarSegundoFactor(staff.id, {
        codigoRespaldo: 'abcde-12345',
      });
      expect(res.metodo).toBe('RESPALDO');
      expect(repo.consumirCodigoRespaldo).toHaveBeenCalledWith('r-1');
    });

    it('rechaza usuarios no activos', async () => {
      users.findById.mockResolvedValue({ ...staff, estado: 'SUSPENDIDO' });
      await expect(
        service.verificarSegundoFactor(staff.id, { codigo: '123456' }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('step-up', () => {
    const actor = { id: staff.id, rol: staff.rol };

    it('emite prueba ligada a acción y recurso', async () => {
      repo.findCredencial.mockResolvedValue(credencial());
      const res = await service.emitirPruebaStepUp(actor, {
        codigo: authenticator.generate(secret),
        accion: 'MULTA_CONDONAR',
        recursoId: 'multa-1',
      });
      expect(res).toEqual({ mfaProof: 'signed', expiresIn: 300 });
      const [firmado, opciones] = jwt.signAsync.mock.calls[0] as [
        Record<string, unknown>,
        unknown,
      ];
      expect(firmado).toMatchObject({
        scope: 'step_up',
        accion: 'MULTA_CONDONAR',
        recursoId: 'multa-1',
      });
      expect(typeof firmado.jti).toBe('string');
      expect(opciones).toEqual({ expiresIn: 300 });
    });

    const payload = (over: Record<string, unknown> = {}) => ({
      sub: staff.id,
      scope: 'step_up',
      accion: 'MULTA_CONDONAR',
      jti: 'jti-1',
      exp: Math.floor(Date.now() / 1000) + 100,
      ...over,
    });

    it('consume una prueba válida', async () => {
      repo.findCredencial.mockResolvedValue(credencial());
      jwt.verifyAsync.mockResolvedValue(payload());
      await expect(
        service.consumirPruebaStepUp('p', actor, 'MULTA_CONDONAR', 'm-1'),
      ).resolves.toBeUndefined();
      expect(repo.consumirPrueba).toHaveBeenCalledWith(
        'jti-1',
        staff.id,
        expect.any(Date),
      );
    });

    it.each([
      ['falta la prueba', undefined, {}],
      ['acción distinta', 'p', { accion: 'LIBRO_BAJA' }],
      ['otro usuario', 'p', { sub: 'otro' }],
      ['otro recurso', 'p', { recursoId: 'otro' }],
      ['scope incorrecto', 'p', { scope: 'access' }],
    ])('rechaza: %s', async (_n, proof, over) => {
      repo.findCredencial.mockResolvedValue(credencial());
      jwt.verifyAsync.mockResolvedValue(payload(over));
      await expect(
        service.consumirPruebaStepUp(proof, actor, 'MULTA_CONDONAR', 'm-1'),
      ).rejects.toMatchObject({ response: { code: 'MFA_REQUIRED' } });
      expect(repo.consumirPrueba).not.toHaveBeenCalled();
    });

    it('rechaza prueba expirada o con firma inválida', async () => {
      repo.findCredencial.mockResolvedValue(credencial());
      jwt.verifyAsync.mockRejectedValue(new Error('jwt expired'));
      await expect(
        service.consumirPruebaStepUp('p', actor, 'MULTA_CONDONAR', 'm-1'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rechaza una prueba ya utilizada (un solo uso)', async () => {
      repo.findCredencial.mockResolvedValue(credencial());
      jwt.verifyAsync.mockResolvedValue(payload());
      repo.consumirPrueba.mockResolvedValue(false);
      await expect(
        service.consumirPruebaStepUp('p', actor, 'MULTA_CONDONAR', 'm-1'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rechaza cualquier acción sensible con MFA_NOT_CONFIGURED cuando MFA_ENFORCED=false y el usuario no tiene MFA habilitado', async () => {
      config.MFA_ENFORCED = false;
      repo.findCredencial.mockResolvedValue(undefined);
      await expect(
        service.consumirPruebaStepUp(undefined, actor, 'MULTA_CONDONAR', 'm'),
      ).rejects.toMatchObject({
        response: { statusCode: 403, code: 'MFA_NOT_CONFIGURED' },
      });

      repo.findCredencial.mockResolvedValue(credencial({ habilitado: false }));
      await expect(
        service.consumirPruebaStepUp('p', actor, 'MULTA_CONDONAR', 'm'),
      ).rejects.toMatchObject({
        response: { statusCode: 403, code: 'MFA_NOT_CONFIGURED' },
      });
    });

    it('no exige MFA step-up para roles exentos como LECTOR', async () => {
      await expect(
        service.consumirPruebaStepUp(
          undefined,
          { id: lector.id, rol: 'LECTOR' },
          'MULTA_CONDONAR',
          'm',
        ),
      ).resolves.toBeUndefined();
      expect(repo.findCredencial).not.toHaveBeenCalled();
    });

    it('emite MFA_NOT_CONFIGURED en verificarSegundoFactor y emitirPruebaStepUp si el usuario no tiene MFA habilitado', async () => {
      repo.findCredencial.mockResolvedValue(undefined);
      await expect(
        service.verificarSegundoFactor(staff.id, { codigo: '123456' }),
      ).rejects.toMatchObject({
        response: { statusCode: 403, code: 'MFA_NOT_CONFIGURED' },
      });

      await expect(
        service.emitirPruebaStepUp(actor, {
          codigo: '123456',
          accion: 'MULTA_CONDONAR',
        }),
      ).rejects.toMatchObject({
        response: { statusCode: 403, code: 'MFA_NOT_CONFIGURED' },
      });
    });

    it('incluye la acción esperada en MFA_REQUIRED cuando tiene MFA habilitado pero falta la prueba', async () => {
      repo.findCredencial.mockResolvedValue(credencial());
      await expect(
        service.consumirPruebaStepUp(undefined, actor, 'MULTA_CONDONAR', 'm-1'),
      ).rejects.toMatchObject({
        response: {
          statusCode: 403,
          code: 'MFA_REQUIRED',
          accion: 'MULTA_CONDONAR',
        },
      });
    });
  });

  describe('reiniciarParaUsuario', () => {
    it('impide reiniciar el propio MFA', async () => {
      await expect(
        service.reiniciarParaUsuario(staff.id, {
          id: staff.id,
          rol: 'ADMIN',
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rechaza reiniciar el MFA de un usuario con rol LECTOR', async () => {
      users.findById.mockResolvedValue(lector);
      await expect(
        service.reiniciarParaUsuario(lector.id, {
          id: 'admin-1',
          rol: 'ADMIN',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(repo.eliminarMfaDeUsuario).not.toHaveBeenCalled();
    });

    it('reinicia el MFA de un bibliotecario (incluyendo bloqueo) y audita como CRITICO', async () => {
      const result = await service.reiniciarParaUsuario(staff.id, {
        id: 'admin-1',
        rol: 'ADMIN',
      });
      expect(result).toEqual({
        usuarioId: staff.id,
        reiniciado: true,
      });
      expect(repo.eliminarMfaDeUsuario).toHaveBeenCalledWith(staff.id);
      expect(logs.create).toHaveBeenCalledWith(
        expect.objectContaining({ nivel: 'CRITICO', accion: 'MFA_RESET' }),
      );
    });
  });

  describe('obtenerEstado', () => {
    it('devuelve estado completo cuando el personal tiene MFA habilitado', async () => {
      const fecha = new Date('2026-12-03T17:00:00.000Z');
      repo.findCredencial.mockResolvedValue(
        credencial({ fechaActivacion: fecha }),
      );
      repo.findCodigosRespaldoVigentes.mockResolvedValue([
        {
          id: 'r-1',
          usuarioId: staff.id,
          codigoHash: 'h1',
          usadoEn: null,
          createdAt: fecha,
        },
        {
          id: 'r-2',
          usuarioId: staff.id,
          codigoHash: 'h2',
          usadoEn: null,
          createdAt: fecha,
        },
      ]);

      await expect(
        service.obtenerEstado({ id: staff.id, rol: 'BIBLIOTECARIO' }),
      ).resolves.toEqual({
        habilitado: true,
        obligatorio: true,
        aplicaARol: true,
        fechaActivacion: fecha.toISOString(),
        codigosRespaldoRestantes: 2,
      });
    });

    it('devuelve no habilitado y no aplicable para LECTOR', async () => {
      repo.findCredencial.mockResolvedValue(undefined);

      await expect(
        service.obtenerEstado({ id: lector.id, rol: 'LECTOR' }),
      ).resolves.toEqual({
        habilitado: false,
        obligatorio: false,
        aplicaARol: false,
        fechaActivacion: null,
        codigosRespaldoRestantes: 0,
      });
      expect(repo.findCodigosRespaldoVigentes).not.toHaveBeenCalled();
    });
  });
});
