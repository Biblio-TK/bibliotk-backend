import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, gte, ilike, lte, sql, type SQL } from 'drizzle-orm';
import {
  DRIZZLE_DB,
  type DrizzleDatabase,
} from '../../../database/database.provider';
import {
  colaSincronizacionOffline,
  usuarios,
  type ColaSincronizacionOfflineRecord,
  type TipoOperacionSyncOffline,
} from '../../../database/schema';
import type { FiltroHistorialSyncDto } from '../dto/sync-historial-query.dto';

export interface RegistrarColaSyncInput {
  idTransaccionLocal: string;
  terminalOrigen: string;
  bibliotecarioId: string;
  tipoOperacion: TipoOperacionSyncOffline;
  payloadDatos: Record<string, unknown>;
  timestampEventoLocal: Date;
  sincronizadoExitosamente: boolean;
  mensajeErrorConflicto: string | null;
}

export interface HistorialSyncConOperadorRow {
  registro: ColaSincronizacionOfflineRecord;
  bibliotecario: {
    id: string;
    nombre: string;
    apellidos: string;
  } | null;
}

@Injectable()
export class SyncOfflineRepository {
  constructor(@Inject(DRIZZLE_DB) private readonly db: DrizzleDatabase) {}

  async findByIdTransaccionLocal(
    idTransaccionLocal: string,
  ): Promise<ColaSincronizacionOfflineRecord | undefined> {
    const [existing] = await this.db
      .select()
      .from(colaSincronizacionOffline)
      .where(
        eq(colaSincronizacionOffline.idTransaccionLocal, idTransaccionLocal),
      )
      .limit(1);

    return existing;
  }

  async registrarEnCola(
    input: RegistrarColaSyncInput,
  ): Promise<ColaSincronizacionOfflineRecord> {
    try {
      const [inserted] = await this.db
        .insert(colaSincronizacionOffline)
        .values({
          idTransaccionLocal: input.idTransaccionLocal,
          terminalOrigen: input.terminalOrigen,
          bibliotecarioId: input.bibliotecarioId,
          tipoOperacion: input.tipoOperacion,
          payloadDatos: input.payloadDatos,
          timestampEventoLocal: input.timestampEventoLocal,
          sincronizadoExitosamente: input.sincronizadoExitosamente,
          mensajeErrorConflicto: input.mensajeErrorConflicto,
        })
        .returning();

      return inserted;
    } catch (error: unknown) {
      if (this.isUniqueConstraintError(error)) {
        const existing = await this.findByIdTransaccionLocal(
          input.idTransaccionLocal,
        );
        if (existing) {
          return existing;
        }
      }

      throw error;
    }
  }

  async findHistorialPaginado(filtro: FiltroHistorialSyncDto): Promise<{
    items: HistorialSyncConOperadorRow[];
    totalItems: number;
  }> {
    const page = filtro.page ?? 1;
    const limit = filtro.limit ?? 20;
    const offset = (page - 1) * limit;

    const conditions: SQL[] = [];

    if (filtro.tipoOperacion) {
      conditions.push(
        eq(colaSincronizacionOffline.tipoOperacion, filtro.tipoOperacion),
      );
    }

    if (filtro.sincronizadoExitosamente !== undefined) {
      conditions.push(
        eq(
          colaSincronizacionOffline.sincronizadoExitosamente,
          filtro.sincronizadoExitosamente,
        ),
      );
    }

    if (filtro.terminalOrigen && filtro.terminalOrigen.length > 0) {
      conditions.push(
        ilike(
          colaSincronizacionOffline.terminalOrigen,
          `%${filtro.terminalOrigen}%`,
        ),
      );
    }

    if (filtro.bibliotecarioId) {
      conditions.push(
        eq(colaSincronizacionOffline.bibliotecarioId, filtro.bibliotecarioId),
      );
    }

    if (filtro.fechaDesde) {
      conditions.push(
        gte(colaSincronizacionOffline.createdAt, new Date(filtro.fechaDesde)),
      );
    }

    if (filtro.fechaHasta) {
      conditions.push(
        lte(colaSincronizacionOffline.createdAt, new Date(filtro.fechaHasta)),
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [countRow] = await this.db
      .select({
        count: sql<number>`CAST(COUNT(${colaSincronizacionOffline.id}) AS INTEGER)`,
      })
      .from(colaSincronizacionOffline)
      .where(whereClause);

    const totalItems = Number(countRow?.count ?? 0);

    const rows = await this.db
      .select({
        registro: colaSincronizacionOffline,
        bibliotecario: {
          id: usuarios.id,
          nombre: usuarios.nombre,
          apellidos: usuarios.apellidos,
        },
      })
      .from(colaSincronizacionOffline)
      .leftJoin(
        usuarios,
        eq(colaSincronizacionOffline.bibliotecarioId, usuarios.id),
      )
      .where(whereClause)
      .orderBy(
        desc(colaSincronizacionOffline.createdAt),
        desc(colaSincronizacionOffline.timestampEventoLocal),
      )
      .limit(limit)
      .offset(offset);

    const items: HistorialSyncConOperadorRow[] = rows.map((row) => ({
      registro: row.registro,
      bibliotecario: row.bibliotecario?.id ? row.bibliotecario : null,
    }));

    return {
      items,
      totalItems,
    };
  }

  private isUniqueConstraintError(error: unknown): boolean {
    if (typeof error !== 'object' || error === null) {
      return false;
    }

    const record = error as Record<string, unknown>;
    if (record.code === '23505') {
      return true;
    }

    if (typeof record.cause === 'object' && record.cause !== null) {
      return (record.cause as Record<string, unknown>).code === '23505';
    }

    return false;
  }
}
