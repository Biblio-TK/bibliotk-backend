import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'node:crypto';
import type { Env } from '../config/env.validation';
import { LogsRepository } from '../database/logs.repository';
import {
  DEFAULT_USER_AVATAR_PLACEHOLDER,
  type EstadoCuenta,
  type UsuarioRecord,
} from '../database/schema';
import { MailService } from '../modules/mail/mail.service';
import { UsersRepository } from '../users/users.repository';
import { LoginResponseDto } from './dto/login-response.dto';
import { LoginDto } from './dto/login.dto';
import type { RestablecerPasswordDto } from './dto/restablecer-password.dto';
import type {
  PasswordResetMessageResponseDto,
  SolicitarRecuperacionPasswordDto,
} from './dto/solicitar-recuperacion-password.dto';
import { UserProfileDto } from './dto/user-profile.dto';
import type { MfaVerificarDto } from './mfa/dto/mfa-codigo.dto';
import { MfaService } from './mfa/mfa.service';
import type { JwtPayload } from './interfaces/jwt-payload.interface';
import { PasswordResetRepository } from './password-reset.repository';
import { SesionesService } from './sesiones.service';

export interface RequestMetadata {
  ip?: string;
  userAgent?: string;
}

const PASSWORD_BCRYPT_ROUNDS = 10;
const MENSAJE_SOLICITUD_RECUPERACION =
  'Si el correo está registrado y la cuenta se encuentra activa, recibirás un enlace para restablecer tu contraseña en unos minutos.';
const MENSAJE_TOKEN_INVALIDO =
  'El enlace de recuperación es inválido o ha expirado. Solicita uno nuevo.';
const MENSAJE_PASSWORD_RESTABLECIDA =
  'Tu contraseña ha sido restablecida correctamente. Ya puedes iniciar sesión.';

@Injectable()
export class AuthService {
  constructor(
    private readonly usersRepository: UsersRepository,
    private readonly logsRepository: LogsRepository,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService<Env, true>,
    private readonly mfaService: MfaService,
    private readonly passwordResetRepository: PasswordResetRepository,
    private readonly mailService: MailService,
    private readonly sesionesService: SesionesService,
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

    const expiresInSeconds = this.parseDurationToSeconds(
      this.configService.get('JWT_EXPIRES_IN', { infer: true }),
    );
    const jti = await this.sesionesService.registrar(
      user.id,
      expiresInSeconds,
      meta,
    );

    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      matricula: user.matriculaOIdentificador,
      rol: user.rol,
      scope: 'access',
      amr,
      jti,
    };

    const accessToken = await this.jwtService.signAsync(payload);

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

  /**
   * Genera un token de recuperación de un solo uso y envía el enlace por correo
   * cuando la cuenta existe y está ACTIVA, respondiendo siempre de forma genérica.
   */
  async solicitarRecuperacionPassword(
    dto: SolicitarRecuperacionPasswordDto,
    meta: RequestMetadata = {},
  ): Promise<PasswordResetMessageResponseDto> {
    const user = await this.usersRepository.findByEmail(dto.email);

    if (user && user.estado === 'ACTIVO') {
      const rawToken = randomBytes(32).toString('hex');
      const tokenHash = this.hashResetToken(rawToken);
      const ttlMinutos = this.configService.get('PASSWORD_RESET_TTL_MINUTES', {
        infer: true,
      });
      const ahora = new Date();
      const expiraEn = new Date(ahora.getTime() + ttlMinutos * 60_000);
      const frontendUrlRaw =
        this.configService.get('FRONTEND_URL', { infer: true }) ||
        'http://localhost:4200';
      const enlace = `${frontendUrlRaw.replace(/\/+$/, '')}/restablecer-password?token=${rawToken}`;

      await this.passwordResetRepository.reemplazarTokenUsuarioTx({
        usuarioId: user.id,
        tokenHash,
        expiraEn,
        ipSolicitud: meta.ip ?? null,
        ahora,
      });

      await this.mailService.enviarRecuperacionPassword({
        para: user.email,
        nombre: user.nombre,
        enlace,
        ttlMinutos,
      });

      await this.logsRepository.create({
        usuarioId: user.id,
        rolEnMomento: user.rol,
        nivel: 'SEGURIDAD',
        modulo: 'AUTH',
        accion: 'PASSWORD_RESET_SOLICITADO',
        entidadAfectada: 'usuarios',
        entidadId: user.id,
        detallesAdicionales:
          'Se generó y envió un enlace de recuperación de contraseña.',
        direccionIp: meta.ip ?? null,
        userAgent: meta.userAgent ?? null,
      });
    }

    return { message: MENSAJE_SOLICITUD_RECUPERACION };
  }

  /**
   * Valida el token de recuperación, actualiza la contraseña con bcrypt, invalida
   * tokens y sesiones JWT previas sin desactivar el MFA del usuario.
   */
  async restablecerPassword(
    dto: RestablecerPasswordDto,
    meta: RequestMetadata = {},
  ): Promise<PasswordResetMessageResponseDto> {
    const tokenHash = this.hashResetToken(dto.token.trim());
    const registro =
      await this.passwordResetRepository.findByTokenHashConUsuario(tokenHash);
    const ahora = new Date();

    if (!registro) {
      await this.registrarTokenInvalido(null, null, meta, 'Token inexistente.');
      throw new BadRequestException(MENSAJE_TOKEN_INVALIDO);
    }

    if (registro.token.usadoEn !== null) {
      await this.registrarTokenInvalido(
        registro.usuario,
        registro.token.id,
        meta,
        'Token ya utilizado o invalidado previamente.',
      );
      throw new BadRequestException(MENSAJE_TOKEN_INVALIDO);
    }

    if (registro.token.expiraEn.getTime() <= ahora.getTime()) {
      await this.registrarTokenInvalido(
        registro.usuario,
        registro.token.id,
        meta,
        'Token de recuperación expirado.',
      );
      throw new BadRequestException(MENSAJE_TOKEN_INVALIDO);
    }

    if (registro.usuario.estado !== 'ACTIVO') {
      await this.registrarTokenInvalido(
        registro.usuario,
        registro.token.id,
        meta,
        `Cuenta en estado no activo (${registro.usuario.estado}).`,
      );
      throw new BadRequestException(MENSAJE_TOKEN_INVALIDO);
    }

    const passwordHash = await bcrypt.hash(
      dto.nuevaPassword,
      PASSWORD_BCRYPT_ROUNDS,
    );
    const completado =
      await this.passwordResetRepository.completarRestablecimientoTx({
        tokenId: registro.token.id,
        usuarioId: registro.usuario.id,
        passwordHash,
        ahora,
      });

    if (!completado) {
      await this.registrarTokenInvalido(
        registro.usuario,
        registro.token.id,
        meta,
        'Token consumido concurrentemente o expirado durante la transacción.',
      );
      throw new BadRequestException(MENSAJE_TOKEN_INVALIDO);
    }

    await this.sesionesService.revocarTodasDeUsuario(registro.usuario.id, {
      actor: null,
      rolUsuario: registro.usuario.rol,
      motivo: 'contraseña restablecida mediante token de recuperación.',
      meta,
    });

    await this.logsRepository.create({
      usuarioId: registro.usuario.id,
      rolEnMomento: registro.usuario.rol,
      nivel: 'SEGURIDAD',
      modulo: 'AUTH',
      accion: 'PASSWORD_RESET_COMPLETADO',
      entidadAfectada: 'usuarios',
      entidadId: registro.usuario.id,
      detallesAdicionales:
        'Contraseña restablecida mediante token de recuperación; sesiones JWT previas invalidadas.',
      direccionIp: meta.ip ?? null,
      userAgent: meta.userAgent ?? null,
    });

    return { message: MENSAJE_PASSWORD_RESTABLECIDA };
  }

  private hashResetToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }

  private async registrarTokenInvalido(
    usuario: UsuarioRecord | null,
    tokenId: string | null,
    meta: RequestMetadata,
    detalle: string,
  ): Promise<void> {
    await this.logsRepository.create({
      usuarioId: usuario?.id ?? null,
      rolEnMomento: usuario?.rol ?? null,
      nivel: 'SEGURIDAD',
      modulo: 'AUTH',
      accion: 'PASSWORD_RESET_TOKEN_INVALIDO',
      entidadAfectada: 'tokens_recuperacion_password',
      entidadId: tokenId,
      detallesAdicionales: detalle,
      direccionIp: meta.ip ?? null,
      userAgent: meta.userAgent ?? null,
    });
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
