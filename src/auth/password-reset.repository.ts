import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gt, isNull } from 'drizzle-orm';
import {
  DRIZZLE_DB,
  type DrizzleDatabase,
} from '../database/database.provider';
import {
  tokensRecuperacionPassword,
  usuarios,
  type TokenRecuperacionPasswordRecord,
  type UsuarioRecord,
} from '../database/schema';

export interface ReemplazarTokenPasswordInput {
  usuarioId: string;
  tokenHash: string;
  expiraEn: Date;
  ipSolicitud: string | null;
  ahora: Date;
}

export interface CompletarRestablecimientoInput {
  tokenId: string;
  usuarioId: string;
  passwordHash: string;
  ahora: Date;
}

export interface TokenRecuperacionConUsuario {
  token: TokenRecuperacionPasswordRecord;
  usuario: UsuarioRecord;
}

@Injectable()
export class PasswordResetRepository {
  constructor(@Inject(DRIZZLE_DB) private readonly db: DrizzleDatabase) {}

  async reemplazarTokenUsuarioTx(
    input: ReemplazarTokenPasswordInput,
  ): Promise<TokenRecuperacionPasswordRecord> {
    return this.db.transaction(async (tx) => {
      await tx
        .update(tokensRecuperacionPassword)
        .set({ usadoEn: input.ahora })
        .where(
          and(
            eq(tokensRecuperacionPassword.usuarioId, input.usuarioId),
            isNull(tokensRecuperacionPassword.usadoEn),
          ),
        );

      const [creado] = await tx
        .insert(tokensRecuperacionPassword)
        .values({
          usuarioId: input.usuarioId,
          tokenHash: input.tokenHash,
          expiraEn: input.expiraEn,
          ipSolicitud: input.ipSolicitud,
        })
        .returning();

      return creado;
    });
  }

  async findByTokenHashConUsuario(
    tokenHash: string,
  ): Promise<TokenRecuperacionConUsuario | undefined> {
    const [row] = await this.db
      .select({
        token: tokensRecuperacionPassword,
        usuario: usuarios,
      })
      .from(tokensRecuperacionPassword)
      .innerJoin(
        usuarios,
        eq(tokensRecuperacionPassword.usuarioId, usuarios.id),
      )
      .where(eq(tokensRecuperacionPassword.tokenHash, tokenHash))
      .limit(1);

    return row;
  }

  async completarRestablecimientoTx(
    input: CompletarRestablecimientoInput,
  ): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const consumidos = await tx
        .update(tokensRecuperacionPassword)
        .set({ usadoEn: input.ahora })
        .where(
          and(
            eq(tokensRecuperacionPassword.id, input.tokenId),
            isNull(tokensRecuperacionPassword.usadoEn),
            gt(tokensRecuperacionPassword.expiraEn, input.ahora),
          ),
        )
        .returning({ id: tokensRecuperacionPassword.id });

      if (consumidos.length === 0) {
        return false;
      }

      await tx
        .update(usuarios)
        .set({
          passwordHash: input.passwordHash,
          passwordActualizadoEn: input.ahora,
        })
        .where(eq(usuarios.id, input.usuarioId));

      await tx
        .update(tokensRecuperacionPassword)
        .set({ usadoEn: input.ahora })
        .where(
          and(
            eq(tokensRecuperacionPassword.usuarioId, input.usuarioId),
            isNull(tokensRecuperacionPassword.usadoEn),
          ),
        );

      return true;
    });
  }
}
