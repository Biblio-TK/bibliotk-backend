import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import {
  DRIZZLE_DB,
  type DrizzleDatabase,
} from '../../../database/database.provider';
import {
  autores,
  ejemplares,
  libros,
  librosAutores,
  multas,
  prestamos,
  usuarios,
} from '../../../database/schema';

export interface PrestamoLectorRecord {
  id: string;
  titulo: string;
  autor: string;
  fechaPrestamo: Date;
  fechaLimite: Date;
}

/**
 * Consultas de solo lectura sobre la circulación del lector autenticado.
 */
@Injectable()
export class CirculacionRepository {
  constructor(@Inject(DRIZZLE_DB) private readonly db: DrizzleDatabase) {}

  async findLimiteLibros(usuarioId: string): Promise<number> {
    const [row] = await this.db
      .select({ limiteLibros: usuarios.limiteLibros })
      .from(usuarios)
      .where(eq(usuarios.id, usuarioId))
      .limit(1);

    return row?.limiteLibros ?? 0;
  }

  async findPrestamosActivos(
    usuarioId: string,
  ): Promise<PrestamoLectorRecord[]> {
    return this.db
      .select({
        id: prestamos.id,
        titulo: libros.titulo,
        autor: sql<string>`COALESCE((
          SELECT STRING_AGG(${autores.nombreCompleto}, ', ' ORDER BY ${autores.nombreCompleto})
          FROM ${librosAutores}
          INNER JOIN ${autores} ON ${autores.id} = ${librosAutores.autorId}
          WHERE ${librosAutores.libroId} = ${libros.id}
        ), 'Autor no disponible')`,
        fechaPrestamo: prestamos.fechaPrestamo,
        fechaLimite: prestamos.fechaLimite,
      })
      .from(prestamos)
      .innerJoin(ejemplares, eq(prestamos.ejemplarId, ejemplares.id))
      .innerJoin(libros, eq(ejemplares.libroId, libros.id))
      .where(
        and(
          eq(prestamos.usuarioId, usuarioId),
          inArray(prestamos.estado, ['ACTIVO', 'VENCIDO']),
        ),
      )
      .orderBy(desc(prestamos.fechaLimite));
  }

  async countPrestamosActivos(usuarioId: string): Promise<number> {
    const [row] = await this.db
      .select({
        total: sql<number>`CAST(COUNT(*) AS INTEGER)`,
      })
      .from(prestamos)
      .where(
        and(
          eq(prestamos.usuarioId, usuarioId),
          inArray(prestamos.estado, ['ACTIVO', 'VENCIDO']),
        ),
      );

    return Number(row?.total ?? 0);
  }

  async sumMultasPendientes(usuarioId: string): Promise<number> {
    const [row] = await this.db
      .select({
        total: sql<string>`COALESCE(SUM(${multas.monto}), '0')`,
      })
      .from(multas)
      .where(
        and(eq(multas.usuarioId, usuarioId), eq(multas.estado, 'PENDIENTE')),
      );

    return Number(row?.total ?? 0);
  }
}
