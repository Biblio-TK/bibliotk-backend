import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import type { Env } from '../config/env.validation';
import { LogsRepository } from '../database/logs.repository';
import type { NivelLog, UsuarioRecord } from '../database/schema';
import { UsersRepository } from '../users/users.repository';
import type { RequestMetadata } from './auth.service';
import type {
  ConfigurarPreguntaSeguridadDto,
  ObtenerPreguntaRecuperacionDto,
  PreguntaRecuperacionResponseDto,
  PreguntaSeguridadEstadoDto,
  TokenRecuperacionResponseDto,
  VerificarPreguntaRecuperacionDto,
} from './dto/pregunta-seguridad.dto';
import type { AuthenticatedUser } from './interfaces/jwt-payload.interface';
import { MfaRepository } from './mfa/mfa.repository';
import { MfaService } from './mfa/mfa.service';
import { PasswordResetRepository } from './password-reset.repository';
import {
  CATALOGO_PREGUNTAS_SEGURIDAD,
  PREGUNTA_BLOQUEO_MINUTOS,
  PREGUNTA_MAX_INTENTOS,
  PREGUNTA_RESPUESTA_MIN,
  PREGUNTA_TOKEN_TTL_MINUTOS,
  normalizarRespuestaSeguridad,
} from './pregunta-seguridad.constants';
import { PreguntaSeguridadRepository } from './pregunta-seguridad.repository';

const RESPUESTA_BCRYPT_ROUNDS = 10;

/**
 * Mensaje único para cualquier fallo de verificación (identificador
 * inexistente, cuenta no activa, sin pregunta, respuesta incorrecta o método
 * bloqueado), para no revelar qué cuentas existen.
 */
export const MENSAJE_VERIFICACION_FALLIDA =
  'No fue posible verificar la respuesta. Revisa tus datos; si fallaste varias veces, espera 30 minutos o recupera tu contraseña por correo.';

@Injectable()
export class PreguntaSeguridadService {
  private hashSenueloPromise?: Promise<string>;

  constructor(
    private readonly preguntaRepository: PreguntaSeguridadRepository,
    private readonly usersRepository: UsersRepository,
    private readonly passwordResetRepository: PasswordResetRepository,
    private readonly mfaRepository: MfaRepository,
    private readonly mfaService: MfaService,
    private readonly logsRepository: LogsRepository,
    private readonly configService: ConfigService<Env, true>,
  ) {}

  /** Estado de la pregunta del usuario autenticado (nunca la respuesta). */
  async obtenerEstado(
    actor: Pick<AuthenticatedUser, 'id'>,
  ): Promise<PreguntaSeguridadEstadoDto> {
    const registro = await this.preguntaRepository.findByUsuarioId(actor.id);
    return {
      configurada: Boolean(registro),
      pregunta: registro?.pregunta ?? null,
      catalogo: [...CATALOGO_PREGUNTAS_SEGURIDAD],
    };
  }

  /** Crea o reemplaza la pregunta tras confirmar la contraseña actual. */
  async configurar(
    actor: Pick<AuthenticatedUser, 'id'>,
    dto: ConfigurarPreguntaSeguridadDto,
    meta: RequestMetadata = {},
  ): Promise<PreguntaSeguridadEstadoDto> {
    const usuario = await this.usersRepository.findById(actor.id);
    if (!usuario) {
      throw new UnauthorizedException('Sesión inválida o usuario inexistente.');
    }

    const passwordValida = await bcrypt.compare(
      dto.passwordActual,
      usuario.passwordHash,
    );
    if (!passwordValida) {
      await this.log(
        usuario,
        'SEGURIDAD',
        'PREGUNTA_SEGURIDAD_PASSWORD_INCORRECTA',
        'Contraseña actual incorrecta al configurar la pregunta de seguridad.',
        meta,
      );
      throw new BadRequestException('La contraseña actual es incorrecta.');
    }

    const respuesta = normalizarRespuestaSeguridad(dto.respuesta);
    if (respuesta.length < PREGUNTA_RESPUESTA_MIN) {
      throw new BadRequestException(
        `La respuesta debe tener al menos ${PREGUNTA_RESPUESTA_MIN} caracteres.`,
      );
    }

    await this.preguntaRepository.guardar({
      usuarioId: usuario.id,
      pregunta: dto.pregunta,
      respuestaHash: await bcrypt.hash(respuesta, RESPUESTA_BCRYPT_ROUNDS),
    });
    await this.log(
      usuario,
      'SEGURIDAD',
      'PREGUNTA_SEGURIDAD_CONFIGURADA',
      'Se configuró la pregunta de seguridad para recuperar la contraseña.',
      meta,
    );

    return {
      configurada: true,
      pregunta: dto.pregunta,
      catalogo: [...CATALOGO_PREGUNTAS_SEGURIDAD],
    };
  }

  /**
   * Devuelve la pregunta de la cuenta si existe, está ACTIVA y tiene una
   * configurada; si no, una pregunta señuelo determinista con la misma forma.
   */
  async obtenerPreguntaRecuperacion(
    dto: ObtenerPreguntaRecuperacionDto,
  ): Promise<PreguntaRecuperacionResponseDto> {
    const usuario = await this.usersRepository.findByEmailOrIdentifier(
      dto.identifier,
    );
    if (usuario && usuario.estado === 'ACTIVO') {
      const registro = await this.preguntaRepository.findByUsuarioId(
        usuario.id,
      );
      if (registro) {
        return { pregunta: registro.pregunta };
      }
    }
    return { pregunta: this.preguntaSenuelo(usuario?.id ?? dto.identifier) };
  }

  /**
   * Verifica la respuesta (y el segundo factor del personal con MFA) y emite
   * un token de un solo uso para `POST /auth/password/restablecer`.
   */
  async verificarRespuesta(
    dto: VerificarPreguntaRecuperacionDto,
    meta: RequestMetadata = {},
  ): Promise<TokenRecuperacionResponseDto> {
    const respuesta = normalizarRespuestaSeguridad(dto.respuesta);
    const usuario = await this.usersRepository.findByEmailOrIdentifier(
      dto.identifier,
    );
    const registro =
      usuario && usuario.estado === 'ACTIVO'
        ? await this.preguntaRepository.findByUsuarioId(usuario.id)
        : undefined;

    if (!usuario || !registro) {
      // Mismo costo que una comparación real para no filtrar por tiempo.
      await bcrypt.compare(respuesta, await this.hashSenuelo());
      await this.logFallo(
        usuario ?? null,
        usuario
          ? `Cuenta sin pregunta de seguridad o en estado ${usuario.estado}.`
          : `Identificador no registrado: ${dto.identifier}`,
        meta,
      );
      throw new BadRequestException(MENSAJE_VERIFICACION_FALLIDA);
    }

    const ahora = new Date();
    if (registro.bloqueadaHasta && registro.bloqueadaHasta > ahora) {
      await bcrypt.compare(respuesta, await this.hashSenuelo());
      await this.logFallo(
        usuario,
        `Intento con el método bloqueado hasta ${registro.bloqueadaHasta.toISOString()}.`,
        meta,
      );
      throw new BadRequestException(MENSAJE_VERIFICACION_FALLIDA);
    }

    if (!(await bcrypt.compare(respuesta, registro.respuestaHash))) {
      const bloqueada = await this.preguntaRepository.registrarFallo(
        usuario.id,
        PREGUNTA_MAX_INTENTOS,
        new Date(ahora.getTime() + PREGUNTA_BLOQUEO_MINUTOS * 60_000),
      );
      await this.logFallo(usuario, 'Respuesta incorrecta.', meta);
      if (bloqueada) {
        await this.log(
          usuario,
          'CRITICO',
          'PREGUNTA_SEGURIDAD_BLOQUEO',
          `Recuperación por pregunta bloqueada ${PREGUNTA_BLOQUEO_MINUTOS} minutos tras ${PREGUNTA_MAX_INTENTOS} respuestas incorrectas.`,
          meta,
        );
      }
      throw new BadRequestException(MENSAJE_VERIFICACION_FALLIDA);
    }

    await this.preguntaRepository.reiniciarIntentos(usuario.id);

    const credencialMfa = await this.mfaRepository.findCredencial(usuario.id);
    const conMfa = Boolean(credencialMfa?.habilitado);
    if (conMfa) {
      if (!dto.codigo && !dto.codigoRespaldo) {
        throw new ForbiddenException({
          statusCode: 403,
          code: 'MFA_REQUIRED',
          message:
            'Tu cuenta tiene verificación en dos pasos: además de la respuesta, ingresa el código de tu app autenticadora o un código de respaldo.',
        });
      }
      await this.mfaService.verificarSegundoFactor(
        usuario.id,
        { codigo: dto.codigo, codigoRespaldo: dto.codigoRespaldo },
        meta,
      );
    }

    const token = randomBytes(32).toString('hex');
    await this.passwordResetRepository.reemplazarTokenUsuarioTx({
      usuarioId: usuario.id,
      tokenHash: createHash('sha256').update(token).digest('hex'),
      expiraEn: new Date(ahora.getTime() + PREGUNTA_TOKEN_TTL_MINUTOS * 60_000),
      ipSolicitud: meta.ip ?? null,
      ahora,
    });
    await this.log(
      usuario,
      'SEGURIDAD',
      'PREGUNTA_SEGURIDAD_VERIFICADA',
      `Respuesta de seguridad correcta${conMfa ? ' y segundo factor MFA válido' : ''}; se emitió un token de recuperación.`,
      meta,
    );

    return { token, expiresIn: PREGUNTA_TOKEN_TTL_MINUTOS * 60 };
  }

  /**
   * Pregunta señuelo estable por cuenta o identificador. Usa HMAC con el
   * secreto del servidor para que no se pueda calcular desde fuera y así
   * distinguir señuelos de preguntas reales.
   */
  private preguntaSenuelo(semilla: string): string {
    const digest = createHmac(
      'sha256',
      this.configService.get('JWT_SECRET', { infer: true }),
    )
      .update(`pregunta-senuelo:${semilla.trim().toLowerCase()}`)
      .digest();
    return CATALOGO_PREGUNTAS_SEGURIDAD[
      digest.readUInt32BE(0) % CATALOGO_PREGUNTAS_SEGURIDAD.length
    ];
  }

  private hashSenuelo(): Promise<string> {
    this.hashSenueloPromise ??= bcrypt.hash(
      randomBytes(16).toString('hex'),
      RESPUESTA_BCRYPT_ROUNDS,
    );
    return this.hashSenueloPromise;
  }

  private async logFallo(
    usuario: UsuarioRecord | null,
    detalle: string,
    meta: RequestMetadata,
  ): Promise<void> {
    await this.log(
      usuario,
      'SEGURIDAD',
      'PREGUNTA_SEGURIDAD_FALLIDA',
      detalle,
      meta,
    );
  }

  private async log(
    usuario: UsuarioRecord | null,
    nivel: NivelLog,
    accion: string,
    detalle: string,
    meta: RequestMetadata,
  ): Promise<void> {
    await this.logsRepository.create({
      usuarioId: usuario?.id ?? null,
      rolEnMomento: usuario?.rol ?? null,
      nivel,
      modulo: 'AUTH',
      accion,
      entidadAfectada: 'preguntas_seguridad_usuario',
      entidadId: usuario?.id ?? null,
      detallesAdicionales: detalle,
      direccionIp: meta.ip ?? null,
      userAgent: meta.userAgent ?? null,
    });
  }
}
