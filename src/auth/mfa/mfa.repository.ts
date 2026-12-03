import { Inject, Injectable } from '@nestjs/common';
import { and, eq, isNull, lt, sql } from 'drizzle-orm';
import {
  DRIZZLE_DB,
  type DrizzleDatabase,
} from '../../database/database.provider';
import {
  mfaCodigosRespaldo,
  mfaCredenciales,
  mfaPruebasConsumidas,
  type MfaCodigoRespaldoRecord,
  type MfaCredencialRecord,
} from '../../database/schema';

@Injectable()
export class MfaRepository {
  constructor(@Inject(DRIZZLE_DB) private readonly db: DrizzleDatabase) {}

  async findCredencial(
    usuarioId: string,
  ): Promise<MfaCredencialRecord | undefined> {
    const [row] = await this.db
      .select()
      .from(mfaCredenciales)
      .where(eq(mfaCredenciales.usuarioId, usuarioId))
      .limit(1);
    return row;
  }

  /** Crea o reemplaza un enrolamiento aún no activado. */
  async guardarSecretoPendiente(
    usuarioId: string,
    secretoCifrado: string,
  ): Promise<void> {
    await this.db
      .insert(mfaCredenciales)
      .values({ usuarioId, secretoCifrado, habilitado: false })
      .onConflictDoUpdate({
        target: mfaCredenciales.usuarioId,
        set: {
          secretoCifrado,
          habilitado: false,
          ultimoPasoTotp: null,
          intentosFallidos: 0,
          bloqueadoHasta: null,
          fechaActivacion: null,
        },
        setWhere: eq(mfaCredenciales.habilitado, false),
      });
  }

  async habilitar(usuarioId: string, paso: number): Promise<void> {
    await this.db
      .update(mfaCredenciales)
      .set({
        habilitado: true,
        ultimoPasoTotp: paso,
        intentosFallidos: 0,
        bloqueadoHasta: null,
        fechaActivacion: new Date(),
      })
      .where(eq(mfaCredenciales.usuarioId, usuarioId));
  }

  async registrarExito(usuarioId: string, paso: number | null): Promise<void> {
    await this.db
      .update(mfaCredenciales)
      .set({
        intentosFallidos: 0,
        bloqueadoHasta: null,
        ...(paso === null ? {} : { ultimoPasoTotp: paso }),
      })
      .where(eq(mfaCredenciales.usuarioId, usuarioId));
  }

  /**
   * Incrementa atómicamente los intentos fallidos y bloquea al alcanzar el máximo.
   * @returns `true` si la cuenta MFA quedó bloqueada por este intento.
   */
  async registrarFallo(
    usuarioId: string,
    maxIntentos: number,
    bloqueoHasta: Date,
  ): Promise<boolean> {
    const [row] = await this.db
      .update(mfaCredenciales)
      .set({
        bloqueadoHasta: sql`CASE WHEN ${mfaCredenciales.intentosFallidos} + 1 >= ${maxIntentos} THEN ${bloqueoHasta.toISOString()}::timestamptz ELSE ${mfaCredenciales.bloqueadoHasta} END`,
        intentosFallidos: sql`CASE WHEN ${mfaCredenciales.intentosFallidos} + 1 >= ${maxIntentos} THEN 0 ELSE ${mfaCredenciales.intentosFallidos} + 1 END`,
      })
      .where(eq(mfaCredenciales.usuarioId, usuarioId))
      .returning({ bloqueadoHasta: mfaCredenciales.bloqueadoHasta });
    return Boolean(row?.bloqueadoHasta && row.bloqueadoHasta > new Date());
  }

  async reemplazarCodigosRespaldo(
    usuarioId: string,
    hashes: string[],
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .delete(mfaCodigosRespaldo)
        .where(eq(mfaCodigosRespaldo.usuarioId, usuarioId));
      if (hashes.length > 0) {
        await tx
          .insert(mfaCodigosRespaldo)
          .values(hashes.map((codigoHash) => ({ usuarioId, codigoHash })));
      }
    });
  }

  async findCodigosRespaldoVigentes(
    usuarioId: string,
  ): Promise<MfaCodigoRespaldoRecord[]> {
    return this.db
      .select()
      .from(mfaCodigosRespaldo)
      .where(
        and(
          eq(mfaCodigosRespaldo.usuarioId, usuarioId),
          isNull(mfaCodigosRespaldo.usadoEn),
        ),
      );
  }

  /** Marca un código como usado; `false` si otro request lo consumió antes. */
  async consumirCodigoRespaldo(id: string): Promise<boolean> {
    const rows = await this.db
      .update(mfaCodigosRespaldo)
      .set({ usadoEn: new Date() })
      .where(
        and(eq(mfaCodigosRespaldo.id, id), isNull(mfaCodigosRespaldo.usadoEn)),
      )
      .returning({ id: mfaCodigosRespaldo.id });
    return rows.length > 0;
  }

  async eliminarMfaDeUsuario(usuarioId: string): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      await tx
        .delete(mfaCodigosRespaldo)
        .where(eq(mfaCodigosRespaldo.usuarioId, usuarioId));
      const rows = await tx
        .delete(mfaCredenciales)
        .where(eq(mfaCredenciales.usuarioId, usuarioId))
        .returning({ id: mfaCredenciales.id });
      return rows.length > 0;
    });
  }

  /** Registra el uso de una prueba; `false` si ya había sido consumida. */
  async consumirPrueba(
    jti: string,
    usuarioId: string,
    expiraEn: Date,
  ): Promise<boolean> {
    const rows = await this.db
      .insert(mfaPruebasConsumidas)
      .values({ jti, usuarioId, expiraEn })
      .onConflictDoNothing()
      .returning({ jti: mfaPruebasConsumidas.jti });
    return rows.length > 0;
  }

  async purgarPruebasExpiradas(): Promise<number> {
    const rows = await this.db
      .delete(mfaPruebasConsumidas)
      .where(lt(mfaPruebasConsumidas.expiraEn, new Date()))
      .returning({ jti: mfaPruebasConsumidas.jti });
    return rows.length;
  }
}
