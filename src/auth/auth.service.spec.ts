import {
  BadRequestException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, type TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { createHash } from 'node:crypto';
import { LogsRepository } from '../database/logs.repository';
import type { UsuarioRecord } from '../database/schema';
import { MailService } from '../modules/mail/mail.service';
import { UsersRepository } from '../users/users.repository';
import { MfaService } from './mfa/mfa.service';
import { AuthService } from './auth.service';
import { PasswordResetRepository } from './password-reset.repository';
import { SesionesService } from './sesiones.service';

describe('AuthService', () => {
  let service: AuthService;
  let usersRepository: jest.Mocked<
    Pick<
      UsersRepository,
      | 'findByEmail'
      | 'findByEmailOrIdentifier'
      | 'findById'
      | 'updateLastAccess'
    >
  >;
  let logsRepository: jest.Mocked<Pick<LogsRepository, 'create'>>;
  let jwtService: jest.Mocked<Pick<JwtService, 'signAsync'>>;
  let passwordResetRepository: jest.Mocked<
    Pick<
      PasswordResetRepository,
      | 'reemplazarTokenUsuarioTx'
      | 'findByTokenHashConUsuario'
      | 'completarRestablecimientoTx'
    >
  >;
  let mailService: jest.Mocked<Pick<MailService, 'enviarRecuperacionPassword'>>;

  const mockActiveUser: UsuarioRecord = {
    id: '550e8400-e29b-41d4-a716-446655440000',
    matriculaOIdentificador: 'ADM-0001',
    nombre: 'Administrador',
    apellidos: 'General del Sistema',
    email: 'admin@bibliotk.utt.edu.mx',
    passwordHash: bcrypt.hashSync('AdminBiblio2026!', 4),
    passwordActualizadoEn: null,
    telefono: '8711000001',
    fotografiaUrl: null,
    carreraOArea: 'Dirección de Tecnologías de la Información',
    rol: 'ADMIN',
    estado: 'ACTIVO',
    limiteLibros: 10,
    diasPrestamo: 30,
    aprobadoPorId: null,
    fechaAprobacion: new Date('2026-10-01T12:00:00Z'),
    motivoRechazoOSuspension: null,
    aceptoTerminos: true,
    fechaConsentimientoDatos: new Date('2026-10-01T12:00:00Z'),
    ultimoAcceso: null,
    createdAt: new Date('2026-10-01T12:00:00Z'),
    updatedAt: new Date('2026-10-01T12:00:00Z'),
  };

  let mfaService: { resolverDesafioLogin: jest.Mock };
  let sesionesService: jest.Mocked<
    Pick<SesionesService, 'registrar' | 'revocarTodasDeUsuario'>
  >;
  const JTI_SESION = '0f8fad5b-d9cb-469f-a165-70867728950e';

  beforeEach(async () => {
    usersRepository = {
      findByEmail: jest.fn(),
      findByEmailOrIdentifier: jest.fn(),
      findById: jest.fn(),
      updateLastAccess: jest
        .fn()
        .mockResolvedValue(new Date('2026-11-02T18:00:00Z')),
    };

    logsRepository = {
      create: jest.fn().mockResolvedValue(undefined),
    };

    jwtService = {
      signAsync: jest.fn().mockResolvedValue('signed-jwt-token'),
    };

    mfaService = {
      resolverDesafioLogin: jest.fn().mockResolvedValue({ tipo: 'NINGUNO' }),
    };

    passwordResetRepository = {
      reemplazarTokenUsuarioTx: jest.fn().mockResolvedValue({
        id: 'token-id-1',
        usuarioId: mockActiveUser.id,
        tokenHash: 'hash',
        expiraEn: new Date(Date.now() + 30 * 60_000),
        usadoEn: null,
        ipSolicitud: '127.0.0.1',
        createdAt: new Date(),
      }),
      findByTokenHashConUsuario: jest.fn(),
      completarRestablecimientoTx: jest.fn().mockResolvedValue(true),
    };

    mailService = {
      enviarRecuperacionPassword: jest.fn().mockResolvedValue(undefined),
    };

    sesionesService = {
      registrar: jest.fn().mockResolvedValue(JTI_SESION),
      revocarTodasDeUsuario: jest.fn().mockResolvedValue(2),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersRepository, useValue: usersRepository },
        { provide: LogsRepository, useValue: logsRepository },
        { provide: JwtService, useValue: jwtService },
        { provide: MfaService, useValue: mfaService },
        {
          provide: PasswordResetRepository,
          useValue: passwordResetRepository,
        },
        { provide: MailService, useValue: mailService },
        { provide: SesionesService, useValue: sesionesService },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string) => {
              if (key === 'JWT_EXPIRES_IN') return '8h';
              if (key === 'PASSWORD_RESET_TTL_MINUTES') return 30;
              if (key === 'FRONTEND_URL') return 'http://localhost:4200';
              return undefined;
            }),
          },
        },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('debe autenticar exitosamente con email o matrícula cuando la cuenta está ACTIVA', async () => {
    usersRepository.findByEmailOrIdentifier.mockResolvedValue(mockActiveUser);

    const result = await service.login(
      {
        identifier: 'ADM-0001',
        password: 'AdminBiblio2026!',
      },
      { ip: '127.0.0.1', userAgent: 'Jest' },
    );

    expect(result.accessToken).toBe('signed-jwt-token');
    expect(result.tokenType).toBe('Bearer');
    expect(result.expiresIn).toBe(28800);
    expect(result.user?.id).toBe(mockActiveUser.id);
    expect(result.user?.rol).toBe('ADMIN');
    expect(usersRepository.updateLastAccess).toHaveBeenCalledWith(
      mockActiveUser.id,
    );
    expect(logsRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        modulo: 'AUTH',
        accion: 'LOGIN_EXITOSO',
        nivel: 'INFO',
      }),
    );
  });

  it('registra una sesión con la duración del JWT e incluye su jti en el token', async () => {
    usersRepository.findByEmailOrIdentifier.mockResolvedValue(mockActiveUser);
    const meta = { ip: '127.0.0.1', userAgent: 'Jest' };

    await service.login(
      { identifier: 'ADM-0001', password: 'AdminBiblio2026!' },
      meta,
    );

    expect(sesionesService.registrar).toHaveBeenCalledWith(
      mockActiveUser.id,
      28800,
      meta,
    );
    expect(jwtService.signAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        sub: mockActiveUser.id,
        scope: 'access',
        jti: JTI_SESION,
      }),
    );
  });

  it('no registra sesión cuando el login queda pendiente de MFA', async () => {
    usersRepository.findByEmailOrIdentifier.mockResolvedValue(mockActiveUser);
    mfaService.resolverDesafioLogin.mockResolvedValue({
      tipo: 'MFA_REQUERIDO',
      mfaToken: 'mfa-token',
    });

    await service.login({
      identifier: 'ADM-0001',
      password: 'AdminBiblio2026!',
    });

    expect(sesionesService.registrar).not.toHaveBeenCalled();
  });

  it('debe lanzar UnauthorizedException si el usuario no existe', async () => {
    usersRepository.findByEmailOrIdentifier.mockResolvedValue(undefined);

    await expect(
      service.login({
        identifier: 'inexistente@utt.edu.mx',
        password: 'Password123!',
      }),
    ).rejects.toThrow(UnauthorizedException);

    expect(logsRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        modulo: 'AUTH',
        accion: 'LOGIN_FALLIDO',
        nivel: 'SEGURIDAD',
      }),
    );
  });

  it('debe lanzar UnauthorizedException si la contraseña no coincide', async () => {
    usersRepository.findByEmailOrIdentifier.mockResolvedValue(mockActiveUser);

    await expect(
      service.login({
        identifier: 'admin@bibliotk.utt.edu.mx',
        password: 'WrongPassword123!',
      }),
    ).rejects.toThrow(UnauthorizedException);

    expect(logsRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        usuarioId: mockActiveUser.id,
        modulo: 'AUTH',
        accion: 'LOGIN_FALLIDO',
        nivel: 'SEGURIDAD',
      }),
    );
  });

  it('debe lanzar ForbiddenException si la cuenta está en estado PENDIENTE o SUSPENDIDO', async () => {
    usersRepository.findByEmailOrIdentifier.mockResolvedValue({
      ...mockActiveUser,
      estado: 'PENDIENTE',
    });

    await expect(
      service.login({
        identifier: 'admin@bibliotk.utt.edu.mx',
        password: 'AdminBiblio2026!',
      }),
    ).rejects.toThrow(ForbiddenException);

    expect(logsRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        usuarioId: mockActiveUser.id,
        modulo: 'AUTH',
        accion: 'LOGIN_CUENTA_NO_ACTIVA',
        nivel: 'WARNING',
      }),
    );
  });

  describe('login con MFA', () => {
    beforeEach(() => {
      usersRepository.findByEmailOrIdentifier.mockResolvedValue(mockActiveUser);
    });

    it('debe exigir segundo factor sin emitir access token', async () => {
      mfaService.resolverDesafioLogin.mockResolvedValue({
        tipo: 'MFA_REQUERIDO',
        mfaToken: 'mfa-login-token',
      });

      const result = await service.login({
        identifier: mockActiveUser.email,
        password: 'AdminBiblio2026!',
      });

      expect(result.mfaRequired).toBe(true);
      expect(result.mfaToken).toBe('mfa-login-token');
      expect(result.accessToken).toBeUndefined();
      expect(usersRepository.updateLastAccess).not.toHaveBeenCalled();
    });

    it('debe exigir enrolamiento cuando el MFA es obligatorio y no está configurado', async () => {
      mfaService.resolverDesafioLogin.mockResolvedValue({
        tipo: 'ENROLAMIENTO_REQUERIDO',
        mfaToken: 'mfa-setup-token',
      });

      const result = await service.login({
        identifier: mockActiveUser.email,
        password: 'AdminBiblio2026!',
      });

      expect(result.mfaSetupRequired).toBe(true);
      expect(result.accessToken).toBeUndefined();
    });
  });

  describe('recuperación de contraseña', () => {
    it('solicitarRecuperacionPassword genera hash SHA-256, invalida previos, envía correo y audita si la cuenta está ACTIVA', async () => {
      usersRepository.findByEmail.mockResolvedValue(mockActiveUser);

      const response = await service.solicitarRecuperacionPassword(
        { email: mockActiveUser.email },
        { ip: '198.51.100.1', userAgent: 'Jest' },
      );

      expect(response.message).toContain('Si el correo está registrado');
      expect(
        passwordResetRepository.reemplazarTokenUsuarioTx,
      ).toHaveBeenCalledTimes(1);
      expect(mailService.enviarRecuperacionPassword).toHaveBeenCalledTimes(1);

      const mailInput = mailService.enviarRecuperacionPassword.mock.calls[0][0];
      const url = new URL(mailInput.enlace);
      const rawToken = url.searchParams.get('token');
      expect(rawToken).toBeTruthy();
      expect(url.pathname).toBe('/restablecer-password');

      const repoInput =
        passwordResetRepository.reemplazarTokenUsuarioTx.mock.calls[0][0];
      expect(repoInput.tokenHash).toBe(
        createHash('sha256')
          .update(rawToken ?? '')
          .digest('hex'),
      );
      expect(repoInput.tokenHash).not.toBe(rawToken);
      expect(repoInput.ipSolicitud).toBe('198.51.100.1');

      expect(logsRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          usuarioId: mockActiveUser.id,
          modulo: 'AUTH',
          accion: 'PASSWORD_RESET_SOLICITADO',
          nivel: 'SEGURIDAD',
        }),
      );
    });

    it('solicitarRecuperacionPassword responde el mismo 200 sin enviar correo si el usuario no existe o no está ACTIVO', async () => {
      usersRepository.findByEmail.mockResolvedValueOnce(undefined);
      const r1 = await service.solicitarRecuperacionPassword({
        email: 'noexiste@utt.edu.mx',
      });

      usersRepository.findByEmail.mockResolvedValueOnce({
        ...mockActiveUser,
        estado: 'SUSPENDIDO',
      });
      const r2 = await service.solicitarRecuperacionPassword({
        email: mockActiveUser.email,
      });

      expect(r1).toEqual(r2);
      expect(
        passwordResetRepository.reemplazarTokenUsuarioTx,
      ).not.toHaveBeenCalled();
      expect(mailService.enviarRecuperacionPassword).not.toHaveBeenCalled();
    });

    it('restablecerPassword valida token vigente, guarda hash bcrypt, actualiza timestamp y audita', async () => {
      const rawToken = 'token-plano-de-prueba';
      const tokenHash = createHash('sha256').update(rawToken).digest('hex');

      passwordResetRepository.findByTokenHashConUsuario.mockResolvedValue({
        token: {
          id: 'tok-1',
          usuarioId: mockActiveUser.id,
          tokenHash,
          expiraEn: new Date(Date.now() + 10 * 60_000),
          usadoEn: null,
          ipSolicitud: '127.0.0.1',
          createdAt: new Date(),
        },
        usuario: mockActiveUser,
      });

      const res = await service.restablecerPassword(
        { token: rawToken, nuevaPassword: 'NuevaClave#2026' },
        { ip: '198.51.100.2', userAgent: 'Jest' },
      );

      expect(res.message).toContain('restablecida correctamente');
      expect(
        passwordResetRepository.completarRestablecimientoTx,
      ).toHaveBeenCalledTimes(1);
      const txCall =
        passwordResetRepository.completarRestablecimientoTx.mock.calls[0][0];
      expect(await bcrypt.compare('NuevaClave#2026', txCall.passwordHash)).toBe(
        true,
      );
      expect(logsRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          usuarioId: mockActiveUser.id,
          modulo: 'AUTH',
          accion: 'PASSWORD_RESET_COMPLETADO',
          nivel: 'SEGURIDAD',
        }),
      );
      expect(sesionesService.revocarTodasDeUsuario).toHaveBeenCalledWith(
        mockActiveUser.id,
        expect.objectContaining({ actor: null, rolUsuario: 'ADMIN' }),
      );
    });

    it('restablecerPassword rechaza tokens inexistentes, usados, expirados o concurrentes y audita PASSWORD_RESET_TOKEN_INVALIDO', async () => {
      passwordResetRepository.findByTokenHashConUsuario.mockResolvedValueOnce(
        undefined,
      );
      await expect(
        service.restablecerPassword({
          token: 'inexistente',
          nuevaPassword: 'NuevaClave#2026',
        }),
      ).rejects.toThrow(BadRequestException);

      passwordResetRepository.findByTokenHashConUsuario.mockResolvedValueOnce({
        token: {
          id: 'tok-usado',
          usuarioId: mockActiveUser.id,
          tokenHash: 'h1',
          expiraEn: new Date(Date.now() + 60_000),
          usadoEn: new Date(),
          ipSolicitud: null,
          createdAt: new Date(),
        },
        usuario: mockActiveUser,
      });
      await expect(
        service.restablecerPassword({
          token: 'usado',
          nuevaPassword: 'NuevaClave#2026',
        }),
      ).rejects.toThrow(BadRequestException);

      passwordResetRepository.findByTokenHashConUsuario.mockResolvedValueOnce({
        token: {
          id: 'tok-expirado',
          usuarioId: mockActiveUser.id,
          tokenHash: 'h2',
          expiraEn: new Date(Date.now() - 60_000),
          usadoEn: null,
          ipSolicitud: null,
          createdAt: new Date(),
        },
        usuario: mockActiveUser,
      });
      await expect(
        service.restablecerPassword({
          token: 'expirado',
          nuevaPassword: 'NuevaClave#2026',
        }),
      ).rejects.toThrow(BadRequestException);

      expect(logsRepository.create).toHaveBeenCalledTimes(3);
      for (const call of logsRepository.create.mock.calls) {
        expect(call[0].accion).toBe('PASSWORD_RESET_TOKEN_INVALIDO');
        expect(call[0].nivel).toBe('SEGURIDAD');
      }
    });
  });
});
