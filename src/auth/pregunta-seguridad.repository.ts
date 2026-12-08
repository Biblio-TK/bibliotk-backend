import { Inject, Injectable } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import {
  DRIZZLE_DB,
  type DrizzleDatabase,
} from '../database/database.provider';
import {
  preguntasSeguridadUsuario,
  type PreguntaSeguridadRecord,
} from '../database/schema';

@Injectable()
export class PreguntaSeguridadRepository {
  constructor(@Inject(DRIZZLE_DB) private readonly db: DrizzleDatabase) {}

  async findByUsuarioId(
    usuarioId: string,
  ): Promise<PreguntaSeguridadRecord | undefined> {
    const [row] = await this.db
      .select()
      .from(preguntasSeguridadUsuario)
      .where(eq(preguntasSeguridadUsuario.usuarioId, usuarioId))
      .limit(1);
    return row;
  }

  /**
   * Crea o reemplaza la pregunta del usuario. Reiniciar intentos y bloqueo es
   * intencional: la respuesta anterior deja de existir.
   */
  async guardar(input: {
    usuarioId: string;
    pregunta: string;
    respuestaHash: string;
  }): Promise<void> {
    await this.db
      .insert(preguntasSeguridadUsuario)
      .values({
        usuarioId: input.usuarioId,
        pregunta: input.pregunta,
        respuestaHash: input.respuestaHash,
      })
      .onConflictDoUpdate({
        target: preguntasSeguridadUsuario.usuarioId,
        set: {
          pregunta: input.pregunta,
          respuestaHash: input.respuestaHash,
          intentosFallidos: 0,
          bloqueadaHasta: null,
        },
      });
  }

  /**
   * Suma un intento fallido de forma atómica; al llegar al máximo bloquea el
   * método hasta `bloqueoHasta` y reinicia el contador.
   * @returns `true` si este intento provocó el bloqueo.
   */
  async registrarFallo(
    usuarioId: string,
    maxIntentos: number,
    bloqueoHasta: Date,
  ): Promise<boolean> {
    const alcanzaMaximo = sql`${preguntasSeguridadUsuario.intentosFallidos} + 1 >= ${maxIntentos}`;
    const [row] = await this.db
      .update(preguntasSeguridadUsuario)
      .set({
        bloqueadaHasta: sql`CASE WHEN ${alcanzaMaximo} THEN ${bloqueoHasta.toISOString()}::timestamptz ELSE ${preguntasSeguridadUsuario.bloqueadaHasta} END`,
        intentosFallidos: sql`CASE WHEN ${alcanzaMaximo} THEN 0 ELSE ${preguntasSeguridadUsuario.intentosFallidos} + 1 END`,
      })
      .where(eq(preguntasSeguridadUsuario.usuarioId, usuarioId))
      .returning({ bloqueadaHasta: preguntasSeguridadUsuario.bloqueadaHasta });
    return Boolean(row?.bloqueadaHasta && row.bloqueadaHasta > new Date());
  }

  async reiniciarIntentos(usuarioId: string): Promise<void> {
    await this.db
      .update(preguntasSeguridadUsuario)
      .set({ intentosFallidos: 0, bloqueadaHasta: null })
      .where(eq(preguntasSeguridadUsuario.usuarioId, usuarioId));
  }
}
