import { Inject, Injectable } from '@nestjs/common';
import { eq, or, sql } from 'drizzle-orm';
import {
  DRIZZLE_DB,
  type DrizzleDatabase,
} from '../database/database.provider';
import { usuarios, type UsuarioRecord } from '../database/schema';

@Injectable()
export class UsersRepository {
  constructor(@Inject(DRIZZLE_DB) private readonly db: DrizzleDatabase) {}

  async findById(id: string): Promise<UsuarioRecord | undefined> {
    const [user] = await this.db
      .select()
      .from(usuarios)
      .where(eq(usuarios.id, id))
      .limit(1);
    return user;
  }

  async findByEmail(email: string): Promise<UsuarioRecord | undefined> {
    const normalized = email.trim();
    const [user] = await this.db
      .select()
      .from(usuarios)
      .where(sql`LOWER(${usuarios.email}) = LOWER(${normalized})`)
      .limit(1);
    return user;
  }

  async findByEmailOrIdentifier(
    identifier: string,
  ): Promise<UsuarioRecord | undefined> {
    const normalized = identifier.trim();
    const [user] = await this.db
      .select()
      .from(usuarios)
      .where(
        or(
          sql`LOWER(${usuarios.email}) = LOWER(${normalized})`,
          sql`LOWER(${usuarios.matriculaOIdentificador}) = LOWER(${normalized})`,
        ),
      )
      .limit(1);
    return user;
  }

  async updateLastAccess(id: string): Promise<Date> {
    const now = new Date();
    await this.db
      .update(usuarios)
      .set({ ultimoAcceso: now })
      .where(eq(usuarios.id, id));
    return now;
  }
}
