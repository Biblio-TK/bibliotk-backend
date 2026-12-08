import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.validation';
import type { UsuarioRecord } from '../../database/schema';
import type { UsersRepository } from '../../users/users.repository';
import type { JwtPayload } from '../interfaces/jwt-payload.interface';
import type { SesionesService } from '../sesiones.service';
import { JwtStrategy } from './jwt.strategy';

describe('JwtStrategy', () => {
  let strategy: JwtStrategy;
  let usersRepository: { findById: jest.Mock };
  let sesionesService: { validar: jest.Mock };
  const JTI = '0f8fad5b-d9cb-469f-a165-70867728950e';

  const activeUser: UsuarioRecord = {
    id: 'user-1',
    matriculaOIdentificador: 'BIB-0001',
    nombre: 'Laura',
    apellidos: 'Mendoza',
    email: 'bib@bibliotk.utt.edu.mx',
    passwordHash: 'hash',
    passwordActualizadoEn: null,
    telefono: null,
    fotografiaUrl: null,
    carreraOArea: null,
    rol: 'BIBLIOTECARIO',
    estado: 'ACTIVO',
    limiteLibros: 5,
    diasPrestamo: 14,
    aprobadoPorId: null,
    fechaAprobacion: null,
    motivoRechazoOSuspension: null,
    aceptoTerminos: true,
    fechaConsentimientoDatos: null,
    ultimoAcceso: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    usersRepository = {
      findById: jest.fn().mockResolvedValue(activeUser),
    };
    sesionesService = {
      validar: jest.fn().mockResolvedValue('sesion-1'),
    };
    const configService = {
      get: jest.fn().mockReturnValue('super-secret-jwt-key-123456'),
    } as unknown as ConfigService<Env, true>;

    strategy = new JwtStrategy(
      configService,
      usersRepository as unknown as UsersRepository,
      sesionesService as unknown as SesionesService,
    );
  });

  const basePayload = (over: Partial<JwtPayload> = {}): JwtPayload => ({
    sub: activeUser.id,
    email: activeUser.email,
    matricula: activeUser.matriculaOIdentificador,
    rol: activeUser.rol,
    jti: JTI,
    ...over,
  });

  it('acepta tokens con scope "access" y tokens legados sin scope', async () => {
    await expect(
      strategy.validate(basePayload({ scope: 'access' })),
    ).resolves.toEqual({
      id: activeUser.id,
      email: activeUser.email,
      matriculaOIdentificador: activeUser.matriculaOIdentificador,
      rol: activeUser.rol,
      sesionId: 'sesion-1',
    });

    await expect(strategy.validate(basePayload())).resolves.toEqual({
      id: activeUser.id,
      email: activeUser.email,
      matriculaOIdentificador: activeUser.matriculaOIdentificador,
      rol: activeUser.rol,
      sesionId: 'sesion-1',
    });
  });

  it.each(['mfa_login', 'mfa_setup', 'step_up'] as const)(
    'rechaza tokens con scope "%s"',
    async (scope) => {
      await expect(strategy.validate(basePayload({ scope }))).rejects.toThrow(
        UnauthorizedException,
      );
      expect(usersRepository.findById).not.toHaveBeenCalled();
    },
  );

  it('rechaza con 401 si el usuario no existe', async () => {
    usersRepository.findById.mockResolvedValue(undefined);

    await expect(
      strategy.validate(basePayload({ scope: 'access' })),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('rechaza con 403 si la cuenta no está ACTIVO', async () => {
    usersRepository.findById.mockResolvedValue({
      ...activeUser,
      estado: 'SUSPENDIDO',
    });

    await expect(
      strategy.validate(basePayload({ scope: 'access' })),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rechaza con 401 los JWT emitidos antes de passwordActualizadoEn o sin iat', async () => {
    const passwordUpdatedAt = new Date('2026-12-08T05:00:00.500Z');
    const updatedAtSeconds = Math.floor(passwordUpdatedAt.getTime() / 1000);
    usersRepository.findById.mockResolvedValue({
      ...activeUser,
      passwordActualizadoEn: passwordUpdatedAt,
    });

    await expect(
      strategy.validate(
        basePayload({ scope: 'access', iat: updatedAtSeconds - 1 }),
      ),
    ).rejects.toThrow(UnauthorizedException);

    await expect(
      strategy.validate(basePayload({ scope: 'access' })),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('acepta los JWT emitidos en o después del segundo de passwordActualizadoEn', async () => {
    const passwordUpdatedAt = new Date('2026-12-08T05:00:00.500Z');
    const updatedAtSeconds = Math.floor(passwordUpdatedAt.getTime() / 1000);
    usersRepository.findById.mockResolvedValue({
      ...activeUser,
      passwordActualizadoEn: passwordUpdatedAt,
    });

    await expect(
      strategy.validate(
        basePayload({ scope: 'access', iat: updatedAtSeconds }),
      ),
    ).resolves.toMatchObject({ id: activeUser.id });
  });

  it('valida la sesión del jti contra el usuario del token', async () => {
    await strategy.validate(basePayload({ scope: 'access' }));

    expect(sesionesService.validar).toHaveBeenCalledWith(JTI, activeUser.id);
  });

  it('propaga el 401 cuando la sesión está cerrada, vencida o no existe', async () => {
    sesionesService.validar.mockRejectedValue(
      new UnauthorizedException('La sesión fue cerrada.'),
    );

    await expect(
      strategy.validate(basePayload({ scope: 'access' })),
    ).rejects.toThrow('La sesión fue cerrada.');
  });

  it('no consulta la sesión si la cuenta no está ACTIVO', async () => {
    usersRepository.findById.mockResolvedValue({
      ...activeUser,
      estado: 'SUSPENDIDO',
    });

    await expect(
      strategy.validate(basePayload({ scope: 'access' })),
    ).rejects.toThrow(ForbiddenException);
    expect(sesionesService.validar).not.toHaveBeenCalled();
  });
});
