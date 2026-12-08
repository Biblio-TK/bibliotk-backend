import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, gt, isNull, lt, ne } from 'drizzle-orm';
import {
  DRIZZLE_DB,
  type DrizzleDatabase,
} from '../database/database.provider';
import {
  sesionesUsuario,
  type NuevaSesionUsuarioRecord,
  type SesionUsuarioRecord,
} from '../database/schema';

export interface RevocarSesionesInput {
  usuarioId: string;
  /** Usuario que ejecuta el cierre; `null` cuando lo hace el sistema. */
  revocadaPor: string | null;
  ahora: Date;
  /** Sesión que se conserva (p. ej. la actual en "cerrar otras"). */
  exceptoSesionId?: string;
}

@Injectable()
export class SesionesRepository {
  constructor(@Inject(DRIZZLE_DB) private readonly db: DrizzleDatabase) {}

  async crear(sesion: NuevaSesionUsuarioRecord): Promise<SesionUsuarioRecord> {
    const [creada] = await this.db
      .insert(sesionesUsuario)
      .values(sesion)
      .returning();
    return creada;
  }

  async findByJti(jti: string): Promise<SesionUsuarioRecord | undefined> {
    const [sesion] = await this.db
      .select()
      .from(sesionesUsuario)
      .where(eq(sesionesUsuario.jti, jti))
      .limit(1);
    return sesion;
  }

  /** Actualiza `ultima_actividad_en` solo si la última marca es anterior a `umbral`. */
  async registrarActividad(
    sesionId: string,
    ahora: Date,
    umbral: Date,
  ): Promise<void> {
    await this.db
      .update(sesionesUsuario)
      .set({ ultimaActividadEn: ahora })
      .where(
        and(
          eq(sesionesUsuario.id, sesionId),
          lt(sesionesUsuario.ultimaActividadEn, umbral),
        ),
      );
  }

  async listarVigentes(
    usuarioId: string,
    ahora: Date,
  ): Promise<SesionUsuarioRecord[]> {
    return this.db
      .select()
      .from(sesionesUsuario)
      .where(
        and(
          eq(sesionesUsuario.usuarioId, usuarioId),
          isNull(sesionesUsuario.revocadaEn),
          gt(sesionesUsuario.expiraEn, ahora),
        ),
      )
      .orderBy(desc(sesionesUsuario.ultimaActividadEn));
  }

  /**
   * Revoca una sesión vigente del usuario indicado. Devuelve `undefined` si no
   * existe, pertenece a otro usuario o ya no está vigente.
   */
  async revocarSesionDeUsuario(
    sesionId: string,
    usuarioId: string,
    revocadaPor: string,
    ahora: Date,
  ): Promise<SesionUsuarioRecord | undefined> {
    const [revocada] = await this.db
      .update(sesionesUsuario)
      .set({ revocadaEn: ahora, revocadaPor })
      .where(
        and(
          eq(sesionesUsuario.id, sesionId),
          eq(sesionesUsuario.usuarioId, usuarioId),
          isNull(sesionesUsuario.revocadaEn),
          gt(sesionesUsuario.expiraEn, ahora),
        ),
      )
      .returning();
    return revocada;
  }

  /** Revoca todas las sesiones vigentes del usuario y devuelve cuántas cerró. */
  async revocarTodas(input: RevocarSesionesInput): Promise<number> {
    const condiciones = [
      eq(sesionesUsuario.usuarioId, input.usuarioId),
      isNull(sesionesUsuario.revocadaEn),
      gt(sesionesUsuario.expiraEn, input.ahora),
    ];
    if (input.exceptoSesionId) {
      condiciones.push(ne(sesionesUsuario.id, input.exceptoSesionId));
    }

    const revocadas = await this.db
      .update(sesionesUsuario)
      .set({ revocadaEn: input.ahora, revocadaPor: input.revocadaPor })
      .where(and(...condiciones))
      .returning({ id: sesionesUsuario.id });
    return revocadas.length;
  }
}
