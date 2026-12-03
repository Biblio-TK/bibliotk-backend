import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import type { Env } from '../config/env.validation';
import { LogsRepository } from '../database/logs.repository';
import {
  DEFAULT_USER_AVATAR_PLACEHOLDER,
  type EstadoCuenta,
  type UsuarioRecord,
} from '../database/schema';
import { UsersRepository } from '../users/users.repository';
import { LoginResponseDto } from './dto/login-response.dto';
import { LoginDto } from './dto/login.dto';
import { UserProfileDto } from './dto/user-profile.dto';
import type { MfaVerificarDto } from './mfa/dto/mfa-codigo.dto';
import { MfaService } from './mfa/mfa.service';
import type { JwtPayload } from './interfaces/jwt-payload.interface';

export interface RequestMetadata {
  ip?: string;
  userAgent?: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly usersRepository: UsersRepository,
    private readonly logsRepository: LogsRepository,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService<Env, true>,
    private readonly mfaService: MfaService,
  ) {}

  async login(
    loginDto: LoginDto,
    meta: RequestMetadata = {},
  ): Promise<LoginResponseDto> {
    const user = await this.usersRepository.findByEmailOrIdentifier(
      loginDto.identifier,
    );

    if (!user) {
      await this.logsRepository.create({
        nivel: 'SEGURIDAD',
        modulo: 'AUTH',
        accion: 'LOGIN_FALLIDO',
        entidadAfectada: 'usuarios',
        detallesAdicionales: `Intento de inicio de sesión fallido para identificador no registrado: ${loginDto.identifier}`,
        direccionIp: meta.ip ?? null,
        userAgent: meta.userAgent ?? null,
      });

      throw new UnauthorizedException('Credenciales de acceso inválidas.');
    }

    const isPasswordValid = await bcrypt.compare(
      loginDto.password,
      user.passwordHash,
    );

    if (!isPasswordValid) {
      await this.logsRepository.create({
        usuarioId: user.id,
        rolEnMomento: user.rol,
        nivel: 'SEGURIDAD',
        modulo: 'AUTH',
        accion: 'LOGIN_FALLIDO',
        entidadAfectada: 'usuarios',
        entidadId: user.id,
        detallesAdicionales:
          'Contraseña incorrecta durante intento de inicio de sesión.',
        direccionIp: meta.ip ?? null,
        userAgent: meta.userAgent ?? null,
      });

      throw new UnauthorizedException('Credenciales de acceso inválidas.');
    }

    if (user.estado !== 'ACTIVO') {
      await this.logsRepository.create({
        usuarioId: user.id,
        rolEnMomento: user.rol,
        nivel: 'WARNING',
        modulo: 'AUTH',
        accion: 'LOGIN_CUENTA_NO_ACTIVA',
        entidadAfectada: 'usuarios',
        entidadId: user.id,
        detallesAdicionales: `Intento de acceso con cuenta en estado ${user.estado}.`,
        direccionIp: meta.ip ?? null,
        userAgent: meta.userAgent ?? null,
      });

      throw new ForbiddenException(this.buildAccountStatusMessage(user));
    }

    const challenge = await this.mfaService.resolverDesafioLogin(user);
    if (challenge.tipo === 'MFA_REQUERIDO') {
      return {
        mfaRequired: true,
        mfaToken: challenge.mfaToken,
        tokenType: 'Bearer',
        expiresIn: 300,
      };
    }
    if (challenge.tipo === 'ENROLAMIENTO_REQUERIDO') {
      return {
        mfaSetupRequired: true,
        mfaToken: challenge.mfaToken,
        tokenType: 'Bearer',
        expiresIn: 300,
      };
    }

    return this.completeLogin(user, ['pwd'], meta);
  }

  /** Completa el login con un segundo factor (TOTP o código de respaldo). */
  async loginWithMfa(
    userId: string,
    dto: MfaVerificarDto,
    meta: RequestMetadata = {},
  ): Promise<LoginResponseDto> {
    const { usuario } = await this.mfaService.verificarSegundoFactor(
      userId,
      dto,
      meta,
    );
    return this.completeLogin(usuario, ['pwd', 'otp'], meta);
  }

  /** Activa el MFA del usuario y emite un access token completo. */
  async activateMfa(
    userId: string,
    codigo: string,
    meta: RequestMetadata = {},
  ): Promise<LoginResponseDto & { codigosRespaldo: string[] }> {
    const { usuario, codigosRespaldo } = await this.mfaService.activar(
      userId,
      codigo,
      meta,
    );
    const login = await this.completeLogin(usuario, ['pwd', 'otp'], meta);
    return { ...login, codigosRespaldo };
  }

  private async completeLogin(
    user: UsuarioRecord,
    amr: string[],
    meta: RequestMetadata,
  ): Promise<LoginResponseDto> {
    const lastAccess = await this.usersRepository.updateLastAccess(user.id);
    const updatedUser: UsuarioRecord = {
      ...user,
      ultimoAcceso: lastAccess,
    };

    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      matricula: user.matriculaOIdentificador,
      rol: user.rol,
      scope: 'access',
      amr,
    };

    const accessToken = await this.jwtService.signAsync(payload);
    const expiresInSeconds = this.parseDurationToSeconds(
      this.configService.get('JWT_EXPIRES_IN', { infer: true }),
    );

    await this.logsRepository.create({
      usuarioId: user.id,
      rolEnMomento: user.rol,
      nivel: 'INFO',
      modulo: 'AUTH',
      accion: 'LOGIN_EXITOSO',
      entidadAfectada: 'usuarios',
      entidadId: user.id,
      detallesAdicionales: `Inicio de sesión exitoso (${user.rol}${amr.includes('otp') ? ', MFA' : ''}).`,
      direccionIp: meta.ip ?? null,
      userAgent: meta.userAgent ?? null,
    });

    return {
      accessToken,
      tokenType: 'Bearer',
      expiresIn: expiresInSeconds,
      user: this.mapToUserProfileDto(updatedUser),
    };
  }

  async getProfile(userId: string): Promise<UserProfileDto> {
    const user = await this.usersRepository.findById(userId);

    if (!user) {
      throw new NotFoundException('Usuario no encontrado.');
    }

    return this.mapToUserProfileDto(user);
  }

  private mapToUserProfileDto(user: UsuarioRecord): UserProfileDto {
    return {
      id: user.id,
      matriculaOIdentificador: user.matriculaOIdentificador,
      nombre: user.nombre,
      apellidos: user.apellidos,
      email: user.email,
      telefono: user.telefono,
      fotografiaUrl:
        user.fotografiaUrl && user.fotografiaUrl.trim().length > 0
          ? user.fotografiaUrl
          : DEFAULT_USER_AVATAR_PLACEHOLDER,
      carreraOArea: user.carreraOArea,
      rol: user.rol,
      estado: user.estado,
      limiteLibros: user.limiteLibros,
      diasPrestamo: user.diasPrestamo,
      ultimoAcceso: user.ultimoAcceso ? user.ultimoAcceso.toISOString() : null,
    };
  }

  private buildAccountStatusMessage(user: UsuarioRecord): string {
    const statusMessages: Record<Exclude<EstadoCuenta, 'ACTIVO'>, string> = {
      PENDIENTE:
        'Su solicitud de registro aún se encuentra pendiente de revisión y aprobación por el personal de biblioteca.',
      RECHAZADO: user.motivoRechazoOSuspension
        ? `Su solicitud de cuenta fue rechazada. Motivo: ${user.motivoRechazoOSuspension}`
        : 'Su solicitud de cuenta fue rechazada por la administración.',
      SUSPENDIDO: user.motivoRechazoOSuspension
        ? `Su cuenta se encuentra suspendida. Motivo: ${user.motivoRechazoOSuspension}`
        : 'Su cuenta se encuentra suspendida temporalmente. Acuda al mostrador de biblioteca.',
      INACTIVO:
        'Su cuenta se encuentra inactiva. Contacte al administrador de la biblioteca.',
    };

    return statusMessages[user.estado as Exclude<EstadoCuenta, 'ACTIVO'>];
  }

  private parseDurationToSeconds(duration: string): number {
    const match = /^(\d+)([smhd])?$/i.exec(duration.trim());
    if (!match) {
      return 28800;
    }

    const value = Number.parseInt(match[1], 10);
    const unit = (match[2] ?? 's').toLowerCase();

    const multipliers: Record<string, number> = {
      s: 1,
      m: 60,
      h: 3600,
      d: 86400,
    };

    return value * (multipliers[unit] ?? 1);
  }
}
