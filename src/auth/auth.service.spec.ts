import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, type TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { LogsRepository } from '../database/logs.repository';
import type { UsuarioRecord } from '../database/schema';
import { UsersRepository } from '../users/users.repository';
import { MfaService } from './mfa/mfa.service';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  let service: AuthService;
  let usersRepository: jest.Mocked<
    Pick<
      UsersRepository,
      'findByEmailOrIdentifier' | 'findById' | 'updateLastAccess'
    >
  >;
  let logsRepository: jest.Mocked<Pick<LogsRepository, 'create'>>;
  let jwtService: jest.Mocked<Pick<JwtService, 'signAsync'>>;

  const mockActiveUser: UsuarioRecord = {
    id: '550e8400-e29b-41d4-a716-446655440000',
    matriculaOIdentificador: 'ADM-0001',
    nombre: 'Administrador',
    apellidos: 'General del Sistema',
    email: 'admin@bibliotk.utt.edu.mx',
    passwordHash: bcrypt.hashSync('AdminBiblio2026!', 4),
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

  beforeEach(async () => {
    usersRepository = {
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

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersRepository, useValue: usersRepository },
        { provide: LogsRepository, useValue: logsRepository },
        { provide: JwtService, useValue: jwtService },
        { provide: MfaService, useValue: mfaService },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn().mockReturnValue('8h'),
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
});
