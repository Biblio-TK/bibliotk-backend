import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import { randomUUID } from 'node:crypto';
import { isIP } from 'node:net';
import { LogsRepository } from '../database/logs.repository';
import type { RolUsuario, SesionUsuarioRecord } from '../database/schema';
import type { RequestMetadata } from './auth.service';
import type {
  SesionActivaDto,
  SesionesRevocadasResponseDto,
} from './dto/sesion.dto';
import type { AuthenticatedUser } from './interfaces/jwt-payload.interface';
import { SesionesRepository } from './sesiones.repository';
import { describirDispositivo } from './utils/describir-dispositivo.util';

/** Intervalo mínimo entre escrituras de `ultima_actividad_en` por sesión. */
export const INTERVALO_ACTIVIDAD_MS = 60_000;
const LONGITUD_MAXIMA_USER_AGENT = 512;

const MENSAJE_SESION_INVALIDA =
  'La sesión no es válida. Inicia sesión nuevamente.';
const MENSAJE_SESION_CERRADA =
  'La sesión fue cerrada. Inicia sesión nuevamente.';
const MENSAJE_SESION_EXPIRADA = 'La sesión expiró. Inicia sesión nuevamente.';

export type ActorSesion = Pick<AuthenticatedUser, 'id' | 'rol' | 'sesionId'>;

export interface RevocarTodasOpciones {
  /** Quien ordena el cierre; `null` cuando lo hace el sistema. */
  actor: { id: string; rol: RolUsuario } | null;
  /** Rol del dueño de las sesiones, para la bitácora cuando no hay actor. */
  rolUsuario?: RolUsuario;
  motivo: string;
  meta?: RequestMetadata;
}

@Injectable()
export class SesionesService {
  constructor(
    private readonly sesionesRepository: SesionesRepository,
    private readonly logsRepository: LogsRepository,
  ) {}

  /** Registra la sesión de un login exitoso y devuelve el `jti` del JWT. */
  async registrar(
    usuarioId: string,
    duracionSegundos: number,
    meta: RequestMetadata = {},
  ): Promise<string> {
    const jti = randomUUID();
    const ahora = new Date();
    const userAgent = meta.userAgent?.trim() || null;

    await this.sesionesRepository.crear({
      usuarioId,
      jti,
      userAgent: userAgent?.slice(0, LONGITUD_MAXIMA_USER_AGENT) ?? null,
      ip: meta.ip && isIP(meta.ip) !== 0 ? meta.ip : null,
      dispositivo: describirDispositivo(userAgent),
      creadaEn: ahora,
      ultimaActividadEn: ahora,
      expiraEn: new Date(
        ahora.getTime() + Math.max(1, duracionSegundos) * 1000,
      ),
    });

    return jti;
  }

  /**
   * Comprueba que el `jti` del token pertenezca a una sesión vigente del usuario
   * y devuelve el id de la sesión. Marca la actividad como máximo una vez por minuto.
   */
  async validar(jti: string | undefined, usuarioId: string): Promise<string> {
    if (!jti || !isUUID(jti)) {
      throw new UnauthorizedException(MENSAJE_SESION_INVALIDA);
    }

    const sesion = await this.sesionesRepository.findByJti(jti);
    if (!sesion || sesion.usuarioId !== usuarioId) {
      throw new UnauthorizedException(MENSAJE_SESION_INVALIDA);
    }
    if (sesion.revocadaEn) {
      throw new UnauthorizedException(MENSAJE_SESION_CERRADA);
    }

    const ahora = new Date();
    if (sesion.expiraEn.getTime() <= ahora.getTime()) {
      throw new UnauthorizedException(MENSAJE_SESION_EXPIRADA);
    }

    if (
      ahora.getTime() - sesion.ultimaActividadEn.getTime() >=
      INTERVALO_ACTIVIDAD_MS
    ) {
      await this.sesionesRepository.registrarActividad(
        sesion.id,
        ahora,
        new Date(ahora.getTime() - INTERVALO_ACTIVIDAD_MS),
      );
    }

    return sesion.id;
  }

  async listar(actor: ActorSesion): Promise<SesionActivaDto[]> {
    const sesiones = await this.sesionesRepository.listarVigentes(
      actor.id,
      new Date(),
    );
    return sesiones.map((sesion) => this.toDto(sesion, actor.sesionId));
  }

  /** Cierra una sesión propia (la actual u otra). 404 si no es del usuario. */
  async cerrar(
    actor: ActorSesion,
    sesionId: string,
    meta: RequestMetadata = {},
  ): Promise<void> {
    const revocada = await this.sesionesRepository.revocarSesionDeUsuario(
      sesionId,
      actor.id,
      actor.id,
      new Date(),
    );
    if (!revocada) {
      throw new NotFoundException('Sesión no encontrada o ya cerrada.');
    }

    await this.registrarLog(
      actor,
      actor.id,
      'SESION_REVOCADA',
      sesionId === actor.sesionId
        ? 'El usuario cerró su sesión actual.'
        : `El usuario cerró de forma remota la sesión ${sesionId} (${revocada.dispositivo ?? 'dispositivo desconocido'}).`,
      meta,
      'sesiones_usuario',
      sesionId,
    );
  }

  async cerrarOtras(
    actor: ActorSesion,
    meta: RequestMetadata = {},
  ): Promise<SesionesRevocadasResponseDto> {
    const revocadas = await this.sesionesRepository.revocarTodas({
      usuarioId: actor.id,
      revocadaPor: actor.id,
      ahora: new Date(),
      exceptoSesionId: actor.sesionId,
    });

    await this.registrarLog(
      actor,
      actor.id,
      'SESIONES_OTRAS_REVOCADAS',
      `El usuario cerró ${revocadas} sesión(es) distintas a la actual.`,
      meta,
    );

    return { revocadas };
  }

  /** Cierra la sesión del token actual. */
  async logout(actor: ActorSesion, meta: RequestMetadata = {}): Promise<void> {
    if (!actor.sesionId) {
      throw new UnauthorizedException(MENSAJE_SESION_INVALIDA);
    }

    await this.sesionesRepository.revocarSesionDeUsuario(
      actor.sesionId,
      actor.id,
      actor.id,
      new Date(),
    );

    await this.registrarLog(
      actor,
      actor.id,
      'LOGOUT',
      'Cierre de sesión desde el dispositivo actual.',
      meta,
      'sesiones_usuario',
      actor.sesionId,
    );
  }

  /** Revoca todas las sesiones vigentes de un usuario y lo deja en bitácora. */
  async revocarTodasDeUsuario(
    usuarioId: string,
    opciones: RevocarTodasOpciones,
  ): Promise<number> {
    const revocadas = await this.sesionesRepository.revocarTodas({
      usuarioId,
      revocadaPor: opciones.actor?.id ?? null,
      ahora: new Date(),
    });

    await this.logsRepository.create({
      usuarioId: opciones.actor?.id ?? usuarioId,
      rolEnMomento: opciones.actor?.rol ?? opciones.rolUsuario ?? null,
      nivel: 'SEGURIDAD',
      modulo: 'AUTH',
      accion: 'SESIONES_REVOCADAS',
      entidadAfectada: 'usuarios',
      entidadId: usuarioId,
      detallesAdicionales: `${revocadas} sesión(es) cerrada(s). Motivo: ${opciones.motivo}`,
      direccionIp: opciones.meta?.ip ?? null,
      userAgent: opciones.meta?.userAgent ?? null,
    });

    return revocadas;
  }

  private toDto(
    sesion: SesionUsuarioRecord,
    sesionActualId: string | undefined,
  ): SesionActivaDto {
    return {
      id: sesion.id,
      dispositivo: sesion.dispositivo,
      userAgent: sesion.userAgent,
      ip: sesion.ip,
      creadaEn: sesion.creadaEn.toISOString(),
      ultimaActividadEn: sesion.ultimaActividadEn.toISOString(),
      expiraEn: sesion.expiraEn.toISOString(),
      actual: sesion.id === sesionActualId,
    };
  }

  private async registrarLog(
    actor: ActorSesion,
    usuarioAfectadoId: string,
    accion: string,
    detalle: string,
    meta: RequestMetadata,
    entidadAfectada = 'usuarios',
    entidadId: string = usuarioAfectadoId,
  ): Promise<void> {
    await this.logsRepository.create({
      usuarioId: actor.id,
      rolEnMomento: actor.rol,
      nivel: 'SEGURIDAD',
      modulo: 'AUTH',
      accion,
      entidadAfectada,
      entidadId,
      detallesAdicionales: detalle,
      direccionIp: meta.ip ?? null,
      userAgent: meta.userAgent ?? null,
    });
  }
}
