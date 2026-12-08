import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { authenticator } from 'otplib';
import type { Env } from '../../config/env.validation';
import { LogsRepository } from '../../database/logs.repository';
import type {
  NivelLog,
  RolUsuario,
  UsuarioRecord,
} from '../../database/schema';
import { UsersRepository } from '../../users/users.repository';
import type { RequestMetadata } from '../auth.service';
import type { JwtPayload } from '../interfaces/jwt-payload.interface';
import {
  MfaEstadoResponseDto,
  MfaResetResponseDto,
  MfaSetupResponseDto,
  MfaStepUpResponseDto,
} from './dto/mfa-responses.dto';
import type { MfaStepUpDto } from './dto/mfa-step-up.dto';
import type { MfaVerificarDto } from './dto/mfa-codigo.dto';
import {
  CANTIDAD_CODIGOS_RESPALDO,
  MFA_LOGIN_TOKEN_TTL_SECONDS,
  ROLES_CON_MFA,
  type AccionMfa,
  type MfaScope,
} from './mfa.constants';
import { decryptSecret, encryptSecret } from './mfa-crypto.util';
import { MfaRepository } from './mfa.repository';

export type MfaChallenge =
  | { tipo: 'NINGUNO' }
  | { tipo: 'MFA_REQUERIDO'; mfaToken: string }
  | { tipo: 'ENROLAMIENTO_REQUERIDO'; mfaToken: string };

export interface MfaActor {
  id: string;
  rol: RolUsuario;
}

const ALFABETO_RESPALDO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

@Injectable()
export class MfaService {
  private readonly encryptionKey: Buffer;

  constructor(
    private readonly mfaRepository: MfaRepository,
    private readonly usersRepository: UsersRepository,
    private readonly logsRepository: LogsRepository,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService<Env, true>,
  ) {
    const configured = this.configService.get('MFA_ENCRYPTION_KEY', {
      infer: true,
    });
    authenticator.options = { window: 1 };
    this.encryptionKey =
      configured && configured.length > 0
        ? Buffer.from(configured, 'base64')
        : createHash('sha256')
            .update(this.configService.get('JWT_SECRET', { infer: true }))
            .digest();
  }

  /** `true` si el rol está sujeto a MFA. */
  aplicaARol(rol: RolUsuario): boolean {
    return ROLES_CON_MFA.includes(rol);
  }

  /** `true` si el MFA es obligatorio para este usuario ahora mismo. */
  async esObligatorio(usuario: {
    id: string;
    rol: RolUsuario;
  }): Promise<boolean> {
    if (!this.aplicaARol(usuario.rol)) {
      return false;
    }
    if (this.configService.get('MFA_ENFORCED', { infer: true })) {
      return true;
    }
    const cred = await this.mfaRepository.findCredencial(usuario.id);
    return Boolean(cred?.habilitado);
  }

  /** Consulta el estado MFA del usuario autenticado. */
  async obtenerEstado(actor: MfaActor): Promise<MfaEstadoResponseDto> {
    const aplicaARol = this.aplicaARol(actor.rol);
    const cred = await this.mfaRepository.findCredencial(actor.id);
    const habilitado = Boolean(cred?.habilitado);
    const obligatorio = await this.esObligatorio(actor);
    const codigosVigentes = habilitado
      ? await this.mfaRepository.findCodigosRespaldoVigentes(actor.id)
      : [];

    return {
      habilitado,
      obligatorio,
      aplicaARol,
      fechaActivacion:
        habilitado && cred?.fechaActivacion
          ? cred.fechaActivacion.toISOString()
          : null,
      codigosRespaldoRestantes: codigosVigentes.length,
    };
  }

  /** Determina si el login debe continuar con un segundo factor o enrolamiento. */
  async resolverDesafioLogin(usuario: UsuarioRecord): Promise<MfaChallenge> {
    if (!(await this.esObligatorio(usuario))) {
      return { tipo: 'NINGUNO' };
    }
    const cred = await this.mfaRepository.findCredencial(usuario.id);
    if (cred?.habilitado) {
      return {
        tipo: 'MFA_REQUERIDO',
        mfaToken: await this.firmarToken(usuario, 'mfa_login'),
      };
    }
    return {
      tipo: 'ENROLAMIENTO_REQUERIDO',
      mfaToken: await this.firmarToken(usuario, 'mfa_setup'),
    };
  }

  /** Valida un token del flujo MFA y devuelve su payload. */
  async verificarToken(
    token: string,
    scopesPermitidos: readonly MfaScope[],
  ): Promise<JwtPayload> {
    let payload: JwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(token);
    } catch {
      throw new UnauthorizedException('Token inválido o expirado.');
    }
    const scope: MfaScope = payload.scope ?? 'access';
    if (!scopesPermitidos.includes(scope)) {
      throw new UnauthorizedException(
        'El token no es válido para esta operación.',
      );
    }
    return payload;
  }

  async iniciarEnrolamiento(userId: string): Promise<MfaSetupResponseDto> {
    const usuario = await this.obtenerUsuarioActivo(userId);
    if (!this.aplicaARol(usuario.rol)) {
      throw new ForbiddenException('El MFA no aplica para este rol.');
    }
    const existente = await this.mfaRepository.findCredencial(userId);
    if (existente?.habilitado) {
      throw new ConflictException('El MFA ya se encuentra habilitado.');
    }

    const secreto = authenticator.generateSecret(20);
    await this.mfaRepository.guardarSecretoPendiente(
      userId,
      encryptSecret(secreto, this.encryptionKey),
    );

    return {
      otpauthUri: authenticator.keyuri(
        usuario.email,
        this.configService.get('MFA_ISSUER', { infer: true }),
        secreto,
      ),
      secretoBase32: secreto,
    };
  }

  /** Activa el MFA verificando el primer código y devuelve los códigos de respaldo. */
  async activar(
    userId: string,
    codigo: string,
    meta: RequestMetadata = {},
  ): Promise<{ usuario: UsuarioRecord; codigosRespaldo: string[] }> {
    const usuario = await this.obtenerUsuarioActivo(userId);
    if (!this.aplicaARol(usuario.rol)) {
      throw new ForbiddenException('El MFA no aplica para este rol.');
    }
    const cred = await this.mfaRepository.findCredencial(userId);
    if (!cred) {
      throw new BadRequestException(
        'Debe iniciar el enrolamiento antes de activar el MFA.',
      );
    }
    if (cred.habilitado) {
      throw new ConflictException('El MFA ya se encuentra habilitado.');
    }
    this.asegurarNoBloqueado(cred.bloqueadoHasta);

    const paso = this.verificarTotp(cred.secretoCifrado, codigo, null);
    if (paso === null) {
      await this.registrarFallo(usuario, 'MFA_ACTIVACION_FALLIDA', meta);
      throw new UnauthorizedException('Código de verificación inválido.');
    }

    await this.mfaRepository.habilitar(userId, paso);
    const codigosRespaldo = await this.generarCodigosRespaldo(userId);
    await this.log(usuario, 'INFO', 'MFA_ACTIVADO', 'MFA habilitado.', meta);
    return { usuario, codigosRespaldo };
  }

  /**
   * Verifica un TOTP o código de respaldo del usuario. Aplica bloqueo por
   * intentos y anti-replay.
   */
  async verificarSegundoFactor(
    userId: string,
    dto: MfaVerificarDto,
    meta: RequestMetadata = {},
  ): Promise<{ usuario: UsuarioRecord; metodo: 'TOTP' | 'RESPALDO' }> {
    if (!dto.codigo && !dto.codigoRespaldo) {
      throw new BadRequestException(
        'Debe enviar un código TOTP o un código de respaldo.',
      );
    }
    const usuario = await this.obtenerUsuarioActivo(userId);
    const cred = await this.mfaRepository.findCredencial(userId);
    if (!cred?.habilitado) {
      throw this.mfaNoConfigurado();
    }
    this.asegurarNoBloqueado(cred.bloqueadoHasta);

    if (dto.codigo) {
      const paso = this.verificarTotp(
        cred.secretoCifrado,
        dto.codigo,
        cred.ultimoPasoTotp,
      );
      if (paso !== null) {
        await this.mfaRepository.registrarExito(userId, paso);
        return { usuario, metodo: 'TOTP' };
      }
    } else if (dto.codigoRespaldo) {
      if (await this.consumirRespaldo(userId, dto.codigoRespaldo)) {
        await this.mfaRepository.registrarExito(userId, null);
        await this.log(
          usuario,
          'WARNING',
          'MFA_CODIGO_RESPALDO_USADO',
          'Se utilizó un código de respaldo MFA.',
          meta,
        );
        return { usuario, metodo: 'RESPALDO' };
      }
    }

    await this.registrarFallo(usuario, 'MFA_VERIFICACION_FALLIDA', meta);
    throw new UnauthorizedException('Código de verificación inválido.');
  }

  /** Verifica el segundo factor y emite una prueba step-up de un solo uso. */
  async emitirPruebaStepUp(
    actor: MfaActor,
    dto: MfaStepUpDto,
    meta: RequestMetadata = {},
  ): Promise<MfaStepUpResponseDto> {
    const { usuario } = await this.verificarSegundoFactor(actor.id, dto, meta);
    const expiresIn = this.configService.get('MFA_STEPUP_TTL_SECONDS', {
      infer: true,
    });
    const payload: JwtPayload = {
      sub: usuario.id,
      email: usuario.email,
      matricula: usuario.matriculaOIdentificador,
      rol: usuario.rol,
      scope: 'step_up',
      accion: dto.accion,
      ...(dto.recursoId ? { recursoId: dto.recursoId } : {}),
      jti: randomUUID(),
    };
    const mfaProof = await this.jwtService.signAsync(payload, { expiresIn });
    await this.log(
      usuario,
      'SEGURIDAD',
      'MFA_STEPUP_EMITIDO',
      `Prueba MFA emitida para ${dto.accion}${dto.recursoId ? ` (${dto.recursoId})` : ''}.`,
      meta,
    );
    return { mfaProof, expiresIn };
  }

  /**
   * Valida y consume una prueba step-up. Lanza `ForbiddenException` con
   * `code: 'MFA_NOT_CONFIGURED'` si el usuario no tiene MFA habilitado, o
   * `code: 'MFA_REQUIRED'` si la prueba falta o no es válida.
   */
  async consumirPruebaStepUp(
    proof: string | undefined,
    actor: MfaActor,
    accion: AccionMfa,
    recursoId: string | undefined,
    meta: RequestMetadata = {},
  ): Promise<void> {
    if (!this.aplicaARol(actor.rol)) {
      return;
    }
    const cred = await this.mfaRepository.findCredencial(actor.id);
    if (!cred?.habilitado) {
      throw this.mfaNoConfigurado();
    }
    if (!proof) {
      throw this.mfaRequerido(
        'Esta acción requiere verificación MFA (encabezado X-MFA-Proof).',
        accion,
      );
    }

    let payload: JwtPayload;
    try {
      payload = await this.verificarToken(proof, ['step_up']);
    } catch {
      throw this.mfaRequerido('La prueba MFA es inválida o expiró.', accion);
    }

    if (
      payload.sub !== actor.id ||
      payload.accion !== accion ||
      (payload.recursoId && payload.recursoId !== recursoId) ||
      !payload.jti ||
      !payload.exp
    ) {
      throw this.mfaRequerido(
        'La prueba MFA no corresponde a esta acción o recurso.',
        accion,
      );
    }

    const consumida = await this.mfaRepository.consumirPrueba(
      payload.jti,
      actor.id,
      new Date(payload.exp * 1000),
    );
    if (!consumida) {
      throw this.mfaRequerido('La prueba MFA ya fue utilizada.', accion);
    }

    await this.logsRepository.create({
      usuarioId: actor.id,
      rolEnMomento: actor.rol,
      nivel: 'SEGURIDAD',
      modulo: 'MFA',
      accion: 'MFA_STEPUP_USADO',
      entidadAfectada: 'usuarios',
      entidadId: actor.id,
      detallesAdicionales: `Prueba MFA consumida para ${accion} (jti ${payload.jti}).`,
      direccionIp: meta.ip ?? null,
      userAgent: meta.userAgent ?? null,
    });
  }

  async regenerarCodigosRespaldo(
    userId: string,
    meta: RequestMetadata = {},
  ): Promise<string[]> {
    const usuario = await this.obtenerUsuarioActivo(userId);
    const cred = await this.mfaRepository.findCredencial(userId);
    if (!cred?.habilitado) {
      throw this.mfaNoConfigurado();
    }
    const codigos = await this.generarCodigosRespaldo(userId);
    await this.log(
      usuario,
      'SEGURIDAD',
      'MFA_RESPALDO_REGENERADO',
      'Se regeneraron los códigos de respaldo MFA.',
      meta,
    );
    return codigos;
  }

  /** Elimina el MFA de un colaborador (recuperación por un ADMIN). */
  async reiniciarParaUsuario(
    objetivoId: string,
    actor: MfaActor,
    meta: RequestMetadata = {},
  ): Promise<MfaResetResponseDto> {
    if (objetivoId === actor.id) {
      throw new ForbiddenException(
        'No puede reiniciar su propio MFA; solicite apoyo de otro administrador.',
      );
    }
    const objetivo = await this.usersRepository.findById(objetivoId);
    if (!objetivo) {
      throw new NotFoundException('Usuario no encontrado.');
    }
    if (objetivo.rol !== 'ADMIN' && objetivo.rol !== 'BIBLIOTECARIO') {
      throw new BadRequestException(
        'Solo es posible reiniciar el MFA de cuentas de personal (ADMIN o BIBLIOTECARIO).',
      );
    }
    const eliminado = await this.mfaRepository.eliminarMfaDeUsuario(objetivoId);
    if (!eliminado) {
      throw new NotFoundException('El usuario no tiene MFA configurado.');
    }
    await this.logsRepository.create({
      usuarioId: actor.id,
      rolEnMomento: actor.rol,
      nivel: 'CRITICO',
      modulo: 'MFA',
      accion: 'MFA_RESET',
      entidadAfectada: 'usuarios',
      entidadId: objetivoId,
      detallesAdicionales: `MFA reiniciado para ${objetivo.matriculaOIdentificador}.`,
      direccionIp: meta.ip ?? null,
      userAgent: meta.userAgent ?? null,
    });
    return {
      usuarioId: objetivoId,
      reiniciado: true,
    };
  }

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async purgarPruebasExpiradas(): Promise<number> {
    return this.mfaRepository.purgarPruebasExpiradas();
  }

  private async firmarToken(
    usuario: UsuarioRecord,
    scope: MfaScope,
  ): Promise<string> {
    const payload: JwtPayload = {
      sub: usuario.id,
      email: usuario.email,
      matricula: usuario.matriculaOIdentificador,
      rol: usuario.rol,
      scope,
    };
    return this.jwtService.signAsync(payload, {
      expiresIn: MFA_LOGIN_TOKEN_TTL_SECONDS,
    });
  }

  /** Devuelve el paso TOTP aceptado o `null` si el código no es válido. */
  private verificarTotp(
    secretoCifrado: string,
    codigo: string,
    ultimoPaso: number | null,
  ): number | null {
    const secret = decryptSecret(secretoCifrado, this.encryptionKey);
    const delta = authenticator.checkDelta(codigo, secret);
    if (delta === null) {
      return null;
    }
    const periodo = authenticator.allOptions().step ?? 30;
    const paso = Math.floor(Date.now() / 1000 / periodo) + delta;
    return ultimoPaso !== null && paso <= ultimoPaso ? null : paso;
  }

  private async generarCodigosRespaldo(userId: string): Promise<string[]> {
    const codigos = Array.from({ length: CANTIDAD_CODIGOS_RESPALDO }, () => {
      const bytes = randomBytes(10);
      const raw = Array.from(
        bytes,
        (byte) => ALFABETO_RESPALDO[byte % ALFABETO_RESPALDO.length],
      ).join('');
      return `${raw.slice(0, 5)}-${raw.slice(5)}`;
    });
    const hashes = await Promise.all(
      codigos.map((codigo) => bcrypt.hash(this.normalizarRespaldo(codigo), 10)),
    );
    await this.mfaRepository.reemplazarCodigosRespaldo(userId, hashes);
    return codigos;
  }

  private async consumirRespaldo(
    userId: string,
    codigo: string,
  ): Promise<boolean> {
    const normalizado = this.normalizarRespaldo(codigo);
    const vigentes =
      await this.mfaRepository.findCodigosRespaldoVigentes(userId);
    for (const registro of vigentes) {
      if (await bcrypt.compare(normalizado, registro.codigoHash)) {
        return this.mfaRepository.consumirCodigoRespaldo(registro.id);
      }
    }
    return false;
  }

  private normalizarRespaldo(codigo: string): string {
    return codigo.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  }

  private asegurarNoBloqueado(bloqueadoHasta: Date | null): void {
    if (bloqueadoHasta && bloqueadoHasta > new Date()) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'MFA_LOCKED',
        message:
          'Verificación MFA bloqueada temporalmente por demasiados intentos fallidos.',
      });
    }
  }

  private async registrarFallo(
    usuario: UsuarioRecord,
    accion: string,
    meta: RequestMetadata,
  ): Promise<void> {
    const bloqueado = await this.mfaRepository.registrarFallo(
      usuario.id,
      this.configService.get('MFA_MAX_ATTEMPTS', { infer: true }),
      new Date(
        Date.now() +
          this.configService.get('MFA_LOCK_MINUTES', { infer: true }) * 60_000,
      ),
    );
    await this.log(
      usuario,
      'SEGURIDAD',
      accion,
      'Código MFA incorrecto.',
      meta,
    );
    if (bloqueado) {
      await this.log(
        usuario,
        'CRITICO',
        'MFA_BLOQUEO',
        'Verificación MFA bloqueada por intentos fallidos.',
        meta,
      );
    }
  }

  private async obtenerUsuarioActivo(userId: string): Promise<UsuarioRecord> {
    const usuario = await this.usersRepository.findById(userId);
    if (!usuario) {
      throw new UnauthorizedException('Sesión inválida o usuario inexistente.');
    }
    if (usuario.estado !== 'ACTIVO') {
      throw new ForbiddenException(
        `La cuenta del usuario se encuentra en estado ${usuario.estado}.`,
      );
    }
    return usuario;
  }

  private mfaNoConfigurado(
    message = 'Debes configurar la autenticación de dos factores (MFA) antes de realizar esta acción sensible.',
  ): ForbiddenException {
    return new ForbiddenException({
      statusCode: 403,
      code: 'MFA_NOT_CONFIGURED',
      message,
    });
  }

  private mfaRequerido(
    message: string,
    accion?: AccionMfa,
  ): ForbiddenException {
    return new ForbiddenException({
      statusCode: 403,
      code: 'MFA_REQUIRED',
      ...(accion ? { accion } : {}),
      message,
    });
  }

  private async log(
    usuario: UsuarioRecord,
    nivel: NivelLog,
    accion: string,
    detalle: string,
    meta: RequestMetadata,
  ): Promise<void> {
    await this.logsRepository.create({
      usuarioId: usuario.id,
      rolEnMomento: usuario.rol,
      nivel,
      modulo: 'MFA',
      accion,
      entidadAfectada: 'usuarios',
      entidadId: usuario.id,
      detallesAdicionales: detalle,
      direccionIp: meta.ip ?? null,
      userAgent: meta.userAgent ?? null,
    });
  }
}
