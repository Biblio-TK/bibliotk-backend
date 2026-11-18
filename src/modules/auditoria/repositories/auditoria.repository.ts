import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, gte, ilike, lte, sql, type SQL } from 'drizzle-orm';
import {
  DRIZZLE_DB,
  type DrizzleDatabase,
} from '../../../database/database.provider';
import {
  logsSistema,
  usuarios,
  type LogSistemaRecord,
  type NuevoLogRecord,
  type RolUsuario,
} from '../../../database/schema';
import type { FiltroLogsAuditoriaDto } from '../dto/filtro-logs-auditoria.dto';

export interface OperadorPublicoRow {
  id: string;
  nombre: string;
  apellidos: string;
  matriculaOIdentificador: string;
  email: string;
  rol: RolUsuario;
}

export interface LogAuditoriaConOperadorRow {
  log: LogSistemaRecord;
  operador: OperadorPublicoRow | null;
}

@Injectable()
export class AuditoriaRepository {
  constructor(@Inject(DRIZZLE_DB) private readonly db: DrizzleDatabase) {}

  async registrarLog(entry: NuevoLogRecord): Promise<LogSistemaRecord> {
    const [inserted] = await this.db
      .insert(logsSistema)
      .values(entry)
      .returning();

    return inserted;
  }

  async findPaginated(filtro: FiltroLogsAuditoriaDto): Promise<{
    items: LogAuditoriaConOperadorRow[];
    totalItems: number;
  }> {
    const page = filtro.page ?? 1;
    const limit = filtro.limit ?? 20;
    const offset = (page - 1) * limit;

    const conditions: SQL[] = [];

    if (filtro.modulo && filtro.modulo.length > 0) {
      conditions.push(ilike(logsSistema.modulo, filtro.modulo));
    }

    if (filtro.nivel) {
      conditions.push(eq(logsSistema.nivel, filtro.nivel));
    }

    if (filtro.usuarioId) {
      conditions.push(eq(logsSistema.usuarioId, filtro.usuarioId));
    }

    if (filtro.entidadAfectada && filtro.entidadAfectada.length > 0) {
      conditions.push(
        ilike(logsSistema.entidadAfectada, filtro.entidadAfectada),
      );
    }

    if (filtro.accion && filtro.accion.length > 0) {
      conditions.push(ilike(logsSistema.accion, `%${filtro.accion}%`));
    }

    if (filtro.fechaDesde) {
      conditions.push(gte(logsSistema.createdAt, new Date(filtro.fechaDesde)));
    }

    if (filtro.fechaHasta) {
      conditions.push(lte(logsSistema.createdAt, new Date(filtro.fechaHasta)));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [countRow] = await this.db
      .select({
        count: sql<number>`CAST(COUNT(${logsSistema.id}) AS INTEGER)`,
      })
      .from(logsSistema)
      .where(whereClause);

    const totalItems = Number(countRow?.count ?? 0);

    const rows = await this.db
      .select({
        log: logsSistema,
        operador: {
          id: usuarios.id,
          nombre: usuarios.nombre,
          apellidos: usuarios.apellidos,
          matriculaOIdentificador: usuarios.matriculaOIdentificador,
          email: usuarios.email,
          rol: usuarios.rol,
        },
      })
      .from(logsSistema)
      .leftJoin(usuarios, eq(logsSistema.usuarioId, usuarios.id))
      .where(whereClause)
      .orderBy(desc(logsSistema.createdAt), desc(logsSistema.id))
      .limit(limit)
      .offset(offset);

    const items: LogAuditoriaConOperadorRow[] = rows.map((row) => ({
      log: row.log,
      operador: row.operador?.id ? row.operador : null,
    }));

    return {
      items,
      totalItems,
    };
  }

  async findById(id: number): Promise<LogAuditoriaConOperadorRow | undefined> {
    const [row] = await this.db
      .select({
        log: logsSistema,
        operador: {
          id: usuarios.id,
          nombre: usuarios.nombre,
          apellidos: usuarios.apellidos,
          matriculaOIdentificador: usuarios.matriculaOIdentificador,
          email: usuarios.email,
          rol: usuarios.rol,
        },
      })
      .from(logsSistema)
      .leftJoin(usuarios, eq(logsSistema.usuarioId, usuarios.id))
      .where(eq(logsSistema.id, id))
      .limit(1);

    if (!row) {
      return undefined;
    }

    return {
      log: row.log,
      operador: row.operador?.id ? row.operador : null,
    };
  }
}
