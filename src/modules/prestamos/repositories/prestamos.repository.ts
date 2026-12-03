import { ConflictException, Inject, Injectable } from '@nestjs/common';
import {
  and,
  desc,
  eq,
  exists,
  ilike,
  inArray,
  lt,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import {
  DRIZZLE_DB,
  type DrizzleDatabase,
} from '../../../database/database.provider';
import {
  autores,
  credencialesQr,
  DEFAULT_BOOK_COVER_PLACEHOLDER,
  ejemplares,
  libros,
  librosAutores,
  logsSistema,
  multas,
  prestamos,
  usuarios,
  type CredencialQrRecord,
  type EjemplarRecord,
  type EstadoEjemplar,
  type LibroRecord,
  type MultaRecord,
  type MotivoMulta,
  type PrestamoRecord,
  type RolUsuario,
  type UsuarioRecord,
} from '../../../database/schema';
import { configuracionSistema } from '../../../database/schema/circulacion.schema';
import type { FiltroPrestamosDto } from '../dto/filtro-prestamos.dto';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface UsuarioResueltoPrestamo {
  usuario: UsuarioRecord;
  credencialQr: CredencialQrRecord | null;
  resueltoPorQr: boolean;
}

export interface EjemplarResueltoPrestamo {
  ejemplar: EjemplarRecord;
  libro: LibroRecord;
  autor: string;
  autores?: string[];
}

export interface EstadoCirculacionUsuario {
  prestamosVigentesCount: number;
  prestamosVencidosCount: number;
  multasPendientesCount: number;
  montoMultasPendientes: number;
}

export interface ParametrosCirculacionSistema {
  montoMultaDiaria: number;
  diasPrestamoDefault: number;
  maxLibrosDefault: number;
  maxRenovaciones: number;
}

export interface CrearPrestamoTxInput {
  usuarioId: string;
  ejemplarId: string;
  bibliotecarioSalidaId: string | null;
  actorId: string;
  actorRol: RolUsuario;
  fechaPrestamo: Date;
  fechaLimite: Date;
  creadoOffline: boolean;
  idTransaccionLocal: string | null;
  fechaSincronizacion: Date | null;
  direccionIp?: string | null;
  userAgent?: string | null;
}

export interface MultaCrearInput {
  motivo: MotivoMulta;
  diasRetraso: number;
  monto: string;
}

export interface DevolverPrestamoTxInput {
  prestamoId: string;
  ejemplarId: string;
  usuarioId: string;
  bibliotecarioRecepcionId: string;
  actorRol: RolUsuario;
  fechaDevolucionReal: Date;
  devueltoConDanos: boolean;
  notasDevolucion: string | null;
  estadoEjemplarDestino: EstadoEjemplar;
  multasACrear: MultaCrearInput[];
  creadoOffline?: boolean;
  direccionIp?: string | null;
  userAgent?: string | null;
}

export interface RenovarPrestamoTxInput {
  prestamoId: string;
  actorId: string;
  actorRol: RolUsuario;
  nuevaFechaLimite: Date;
  nuevasRenovacionesUsadas: number;
  direccionIp?: string | null;
  userAgent?: string | null;
}

export interface PrestamoDetalladoRow {
  prestamo: PrestamoRecord;
  lector: UsuarioRecord;
  ejemplar: EjemplarRecord;
  libro: LibroRecord;
  autor: string;
}

export interface KpisCirculacionRow {
  prestamosActivos: number;
  porVencerHoy: number;
  vencidos: number;
  prestadosHoy: number;
  devueltosHoy: number;
}

@Injectable()
export class PrestamosRepository {
  constructor(@Inject(DRIZZLE_DB) private readonly db: DrizzleDatabase) {}

  async marcarPrestamosVencidos(): Promise<void> {
    const now = new Date();
    await this.db
      .update(prestamos)
      .set({
        estado: 'VENCIDO',
        updatedAt: now,
      })
      .where(
        and(eq(prestamos.estado, 'ACTIVO'), lt(prestamos.fechaLimite, now)),
      );
  }

  async findUsuarioByIdentifier(
    identifier: string,
  ): Promise<UsuarioResueltoPrestamo | undefined> {
    const trimmed = identifier.trim();

    const [byQr] = await this.db
      .select({
        usuario: usuarios,
        credencialQr: credencialesQr,
      })
      .from(credencialesQr)
      .innerJoin(usuarios, eq(credencialesQr.usuarioId, usuarios.id))
      .where(sql`LOWER(${credencialesQr.qrTokenHash}) = LOWER(${trimmed})`)
      .limit(1);

    if (byQr) {
      return {
        usuario: byQr.usuario,
        credencialQr: byQr.credencialQr,
        resueltoPorQr: true,
      };
    }

    const userCondition = UUID_REGEX.test(trimmed)
      ? or(
          eq(usuarios.id, trimmed),
          sql`LOWER(${usuarios.matriculaOIdentificador}) = LOWER(${trimmed})`,
        )
      : sql`LOWER(${usuarios.matriculaOIdentificador}) = LOWER(${trimmed})`;

    const [byUser] = await this.db
      .select({
        usuario: usuarios,
        credencialQr: credencialesQr,
      })
      .from(usuarios)
      .leftJoin(credencialesQr, eq(credencialesQr.usuarioId, usuarios.id))
      .where(userCondition)
      .limit(1);

    if (!byUser) {
      return undefined;
    }

    return {
      usuario: byUser.usuario,
      credencialQr: byUser.credencialQr ?? null,
      resueltoPorQr: false,
    };
  }

  async findEjemplarByIdentifier(
    identifier: string,
  ): Promise<EjemplarResueltoPrestamo | undefined> {
    const trimmed = identifier.trim();
    const normalizedIsbn = trimmed.replace(/[-\s]/g, '');

    if (UUID_REGEX.test(trimmed)) {
      const byUuid = await this.selectEjemplarConLibro(
        eq(ejemplares.id, trimmed),
      );
      if (byUuid) {
        return byUuid;
      }
    }

    const byCodigoInventario = await this.selectEjemplarConLibro(
      sql`LOWER(${ejemplares.codigoInventario}) = LOWER(${trimmed})`,
    );
    if (byCodigoInventario) {
      return byCodigoInventario;
    }

    const isbnCondition = or(
      sql`LOWER(${libros.isbn}) = LOWER(${trimmed})`,
      sql`REPLACE(REPLACE(LOWER(${libros.isbn}), '-', ''), ' ', '') = LOWER(${normalizedIsbn})`,
    );

    const availableByIsbn = await this.selectEjemplarConLibro(
      and(isbnCondition, eq(ejemplares.estado, 'DISPONIBLE')),
    );
    if (availableByIsbn) {
      return availableByIsbn;
    }

    return this.selectEjemplarConLibro(isbnCondition);
  }

  async findByIdTransaccionLocal(
    idTransaccionLocal: string,
  ): Promise<PrestamoRecord | undefined> {
    const [existing] = await this.db
      .select()
      .from(prestamos)
      .where(eq(prestamos.idTransaccionLocal, idTransaccionLocal))
      .limit(1);

    return existing;
  }

  async getEstadoCirculacionUsuario(
    usuarioId: string,
  ): Promise<EstadoCirculacionUsuario> {
    const [[prestamosRow], [multasRow]] = await Promise.all([
      this.db
        .select({
          vigentes: sql<number>`CAST(COUNT(CASE WHEN ${prestamos.estado} IN ('ACTIVO', 'VENCIDO') THEN 1 END) AS INTEGER)`,
          vencidos: sql<number>`CAST(COUNT(CASE WHEN ${prestamos.estado} = 'VENCIDO' OR (${prestamos.estado} = 'ACTIVO' AND ${prestamos.fechaLimite} < NOW()) THEN 1 END) AS INTEGER)`,
        })
        .from(prestamos)
        .where(eq(prestamos.usuarioId, usuarioId)),
      this.db
        .select({
          pendientes: sql<number>`CAST(COUNT(${multas.id}) AS INTEGER)`,
          montoTotal: sql<string>`COALESCE(SUM(${multas.monto}), 0)`,
        })
        .from(multas)
        .where(
          and(eq(multas.usuarioId, usuarioId), eq(multas.estado, 'PENDIENTE')),
        ),
    ]);

    return {
      prestamosVigentesCount: Number(prestamosRow?.vigentes ?? 0),
      prestamosVencidosCount: Number(prestamosRow?.vencidos ?? 0),
      multasPendientesCount: Number(multasRow?.pendientes ?? 0),
      montoMultasPendientes: Number(multasRow?.montoTotal ?? 0),
    };
  }

  async getConfiguracionParametros(): Promise<ParametrosCirculacionSistema> {
    const defaults: ParametrosCirculacionSistema = {
      montoMultaDiaria: 15,
      diasPrestamoDefault: 14,
      maxLibrosDefault: 3,
      maxRenovaciones: 2,
    };

    const rows = await this.db
      .select()
      .from(configuracionSistema)
      .where(
        inArray(configuracionSistema.clave, [
          'MONTO_MULTA_DIARIA',
          'DIAS_PRESTAMO_DEFAULT',
          'MAX_LIBROS_DEFAULT',
          'MAX_RENOVACIONES',
        ]),
      );

    for (const row of rows) {
      const parsed = Number(row.valor);
      if (!Number.isFinite(parsed)) continue;

      if (row.clave === 'MONTO_MULTA_DIARIA' && parsed >= 0) {
        defaults.montoMultaDiaria = parsed;
      } else if (row.clave === 'DIAS_PRESTAMO_DEFAULT' && parsed > 0) {
        defaults.diasPrestamoDefault = Math.trunc(parsed);
      } else if (row.clave === 'MAX_LIBROS_DEFAULT' && parsed >= 0) {
        defaults.maxLibrosDefault = Math.trunc(parsed);
      } else if (row.clave === 'MAX_RENOVACIONES' && parsed >= 0) {
        defaults.maxRenovaciones = Math.trunc(parsed);
      }
    }

    return defaults;
  }

  async findLimiteLibrosUsuario(
    usuarioId: string,
  ): Promise<number | undefined> {
    const [row] = await this.db
      .select({ limiteLibros: usuarios.limiteLibros })
      .from(usuarios)
      .where(eq(usuarios.id, usuarioId))
      .limit(1);

    return row?.limiteLibros;
  }

  async crearPrestamoEnTransaccion(
    input: CrearPrestamoTxInput,
  ): Promise<PrestamoRecord> {
    try {
      return await this.db.transaction(async (tx) => {
        const now = new Date();

        const updatedCopies = await tx
          .update(ejemplares)
          .set({
            estado: 'PRESTADO',
            updatedAt: now,
          })
          .where(
            and(
              eq(ejemplares.id, input.ejemplarId),
              eq(ejemplares.estado, 'DISPONIBLE'),
            ),
          )
          .returning({ id: ejemplares.id });

        if (updatedCopies.length === 0) {
          throw new ConflictException(
            'El ejemplar ya no se encuentra disponible para préstamo.',
          );
        }

        const [prestamoCreado] = await tx
          .insert(prestamos)
          .values({
            usuarioId: input.usuarioId,
            ejemplarId: input.ejemplarId,
            bibliotecarioSalidaId: input.bibliotecarioSalidaId,
            fechaPrestamo: input.fechaPrestamo,
            fechaLimite: input.fechaLimite,
            renovacionesUsadas: 0,
            estado: 'ACTIVO',
            devueltoConDanos: false,
            creadoOffline: input.creadoOffline,
            idTransaccionLocal: input.idTransaccionLocal,
            fechaSincronizacion: input.fechaSincronizacion,
            updatedAt: now,
          })
          .returning();

        await tx.insert(logsSistema).values({
          usuarioId: input.actorId,
          rolEnMomento: input.actorRol,
          nivel: input.creadoOffline ? 'SYNC_OFFLINE' : 'INFO',
          modulo: 'PRESTAMOS',
          accion: 'REGISTRAR_PRESTAMO',
          entidadAfectada: 'prestamos',
          entidadId: prestamoCreado.id,
          datosAnteriores: {
            ejemplarId: input.ejemplarId,
            estadoEjemplar: 'DISPONIBLE',
          },
          datosNuevos: {
            prestamoId: prestamoCreado.id,
            usuarioId: prestamoCreado.usuarioId,
            ejemplarId: prestamoCreado.ejemplarId,
            fechaPrestamo: prestamoCreado.fechaPrestamo,
            fechaLimite: prestamoCreado.fechaLimite,
            estado: prestamoCreado.estado,
            estadoEjemplar: 'PRESTADO',
          },
          direccionIp: input.direccionIp ?? null,
          userAgent: input.userAgent ?? null,
          detallesAdicionales:
            'Salida de material registrada y disponibilidad del ejemplar actualizada a PRESTADO.',
        });

        return prestamoCreado;
      });
    } catch (error: unknown) {
      const pgError = this.extractPostgresErrorInfo(error);
      if (pgError.code === '23505') {
        if (pgError.constraint?.includes('id_transaccion_local')) {
          throw new ConflictException(
            'La transacción local offline indicada ya fue sincronizada previamente.',
          );
        }

        throw new ConflictException(
          'El ejemplar ya cuenta con un préstamo vigente registrado de forma concurrente.',
        );
      }

      throw error;
    }
  }

  async devolverPrestamoEnTransaccion(input: DevolverPrestamoTxInput): Promise<{
    prestamo: PrestamoRecord;
    multasGeneradas: MultaRecord[];
  }> {
    return this.db.transaction(async (tx) => {
      const now = input.fechaDevolucionReal;

      const [prestamoAnterior] = await tx
        .select()
        .from(prestamos)
        .where(eq(prestamos.id, input.prestamoId))
        .limit(1);

      const [prestamoActualizado] = await tx
        .update(prestamos)
        .set({
          estado: 'DEVUELTO',
          fechaDevolucionReal: now,
          bibliotecarioRecepcionId: input.bibliotecarioRecepcionId,
          devueltoConDanos: input.devueltoConDanos,
          notasDevolucion: input.notasDevolucion,
          fechaSincronizacion: input.creadoOffline
            ? new Date()
            : (prestamoAnterior?.fechaSincronizacion ?? null),
          updatedAt: now,
        })
        .where(eq(prestamos.id, input.prestamoId))
        .returning();

      const updateEjemplarPayload: {
        estado: EstadoEjemplar;
        updatedAt: Date;
        observacionesCondicion?: string;
      } = {
        estado: input.estadoEjemplarDestino,
        updatedAt: now,
      };

      if (input.notasDevolucion && input.devueltoConDanos) {
        updateEjemplarPayload.observacionesCondicion = input.notasDevolucion;
      }

      await tx
        .update(ejemplares)
        .set(updateEjemplarPayload)
        .where(eq(ejemplares.id, input.ejemplarId));

      const multasProcesadas: MultaRecord[] = [];

      for (const multaItem of input.multasACrear) {
        if (multaItem.motivo === 'RETRASO') {
          const [multaRetrasoExistente] = await tx
            .select()
            .from(multas)
            .where(
              and(
                eq(multas.prestamoId, input.prestamoId),
                eq(multas.motivo, 'RETRASO'),
                eq(multas.estado, 'PENDIENTE'),
              ),
            )
            .limit(1);

          if (multaRetrasoExistente) {
            const [multaActualizada] = await tx
              .update(multas)
              .set({
                diasRetraso: multaItem.diasRetraso,
                monto: multaItem.monto,
                updatedAt: now,
              })
              .where(eq(multas.id, multaRetrasoExistente.id))
              .returning();

            multasProcesadas.push(multaActualizada);
            continue;
          }
        }

        const [multaCreada] = await tx
          .insert(multas)
          .values({
            prestamoId: input.prestamoId,
            usuarioId: input.usuarioId,
            motivo: multaItem.motivo,
            diasRetraso: multaItem.diasRetraso,
            monto: multaItem.monto,
            estado: 'PENDIENTE',
            updatedAt: now,
          })
          .returning();

        multasProcesadas.push(multaCreada);
      }

      const huboIncidencia =
        input.devueltoConDanos || multasProcesadas.length > 0;

      await tx.insert(logsSistema).values({
        usuarioId: input.bibliotecarioRecepcionId,
        rolEnMomento: input.actorRol,
        nivel: input.creadoOffline
          ? 'SYNC_OFFLINE'
          : huboIncidencia
            ? 'WARNING'
            : 'INFO',
        modulo: 'PRESTAMOS',
        accion: 'REGISTRAR_DEVOLUCION',
        entidadAfectada: 'prestamos',
        entidadId: input.prestamoId,
        datosAnteriores: prestamoAnterior
          ? {
              estado: prestamoAnterior.estado,
              devueltoConDanos: prestamoAnterior.devueltoConDanos,
            }
          : null,
        datosNuevos: {
          estado: prestamoActualizado.estado,
          fechaDevolucionReal: prestamoActualizado.fechaDevolucionReal,
          devueltoConDanos: prestamoActualizado.devueltoConDanos,
          estadoEjemplarDestino: input.estadoEjemplarDestino,
          multasGeneradasIds: multasProcesadas.map((m) => m.id),
        },
        direccionIp: input.direccionIp ?? null,
        userAgent: input.userAgent ?? null,
        detallesAdicionales: `Devolución manual registrada en mostrador. Daños físicos: ${input.devueltoConDanos ? 'SÍ' : 'NO'}. Multas generadas o actualizadas: ${multasProcesadas.length}.`,
      });

      return {
        prestamo: prestamoActualizado,
        multasGeneradas: multasProcesadas,
      };
    });
  }

  async renovarPrestamoEnTransaccion(
    input: RenovarPrestamoTxInput,
  ): Promise<PrestamoRecord> {
    return this.db.transaction(async (tx) => {
      const now = new Date();

      const [prestamoAnterior] = await tx
        .select()
        .from(prestamos)
        .where(eq(prestamos.id, input.prestamoId))
        .limit(1);

      const [prestamoActualizado] = await tx
        .update(prestamos)
        .set({
          fechaLimite: input.nuevaFechaLimite,
          renovacionesUsadas: input.nuevasRenovacionesUsadas,
          updatedAt: now,
        })
        .where(eq(prestamos.id, input.prestamoId))
        .returning();

      await tx.insert(logsSistema).values({
        usuarioId: input.actorId,
        rolEnMomento: input.actorRol,
        nivel: 'INFO',
        modulo: 'PRESTAMOS',
        accion: 'RENOVAR_PRESTAMO',
        entidadAfectada: 'prestamos',
        entidadId: input.prestamoId,
        datosAnteriores: prestamoAnterior
          ? {
              fechaLimite: prestamoAnterior.fechaLimite,
              renovacionesUsadas: prestamoAnterior.renovacionesUsadas,
            }
          : null,
        datosNuevos: {
          fechaLimite: prestamoActualizado.fechaLimite,
          renovacionesUsadas: prestamoActualizado.renovacionesUsadas,
        },
        direccionIp: input.direccionIp ?? null,
        userAgent: input.userAgent ?? null,
        detallesAdicionales: `Préstamo renovado exitosamente (${prestamoActualizado.renovacionesUsadas} renovación(es) utilizada(s)).`,
      });

      return prestamoActualizado;
    });
  }

  async findDetailedById(
    prestamoId: string,
  ): Promise<PrestamoDetalladoRow | undefined> {
    await this.marcarPrestamosVencidos();

    const [row] = await this.db
      .select({
        prestamo: prestamos,
        lector: usuarios,
        ejemplar: ejemplares,
        libro: libros,
        autor: sql<string>`COALESCE((
          SELECT STRING_AGG(a.nombre_completo, ', ')
          FROM libros_autores la
          JOIN autores a ON a.id = la.autor_id
          WHERE la.libro_id = ${libros.id}
        ), 'Autor Desconocido')`,
      })
      .from(prestamos)
      .innerJoin(usuarios, eq(prestamos.usuarioId, usuarios.id))
      .innerJoin(ejemplares, eq(prestamos.ejemplarId, ejemplares.id))
      .innerJoin(libros, eq(ejemplares.libroId, libros.id))
      .where(eq(prestamos.id, prestamoId))
      .limit(1);

    return row;
  }

  async findPrestamosVigentesByEjemplarIdentifier(
    identifier: string,
  ): Promise<PrestamoDetalladoRow[]> {
    await this.marcarPrestamosVencidos();

    const trimmed = identifier.trim();
    const normalizedIsbn = trimmed.replace(/[-\s]/g, '');
    const estadoVigenteCondition = inArray(prestamos.estado, [
      'ACTIVO',
      'VENCIDO',
    ]);

    const queryByCondition = (condition: SQL | undefined) =>
      this.db
        .select({
          prestamo: prestamos,
          lector: usuarios,
          ejemplar: ejemplares,
          libro: libros,
          autor: sql<string>`COALESCE((
            SELECT STRING_AGG(a.nombre_completo, ', ')
            FROM libros_autores la
            JOIN autores a ON a.id = la.autor_id
            WHERE la.libro_id = ${libros.id}
          ), 'Autor Desconocido')`,
        })
        .from(prestamos)
        .innerJoin(usuarios, eq(prestamos.usuarioId, usuarios.id))
        .innerJoin(ejemplares, eq(prestamos.ejemplarId, ejemplares.id))
        .innerJoin(libros, eq(ejemplares.libroId, libros.id))
        .where(and(estadoVigenteCondition, condition))
        .orderBy(desc(prestamos.fechaPrestamo))
        .limit(2);

    if (UUID_REGEX.test(trimmed)) {
      const byUuid = await queryByCondition(eq(ejemplares.id, trimmed));
      if (byUuid.length > 0) {
        return byUuid;
      }
    }

    const byCodigo = await queryByCondition(
      sql`LOWER(${ejemplares.codigoInventario}) = LOWER(${trimmed})`,
    );
    if (byCodigo.length > 0) {
      return byCodigo;
    }

    const isbnCondition = or(
      sql`LOWER(${libros.isbn}) = LOWER(${trimmed})`,
      sql`REPLACE(REPLACE(LOWER(${libros.isbn}), '-', ''), ' ', '') = LOWER(${normalizedIsbn})`,
    );

    return queryByCondition(isbnCondition);
  }

  async findPaginated(
    filtro: FiltroPrestamosDto,
  ): Promise<{ items: PrestamoDetalladoRow[]; totalItems: number }> {
    await this.marcarPrestamosVencidos();

    const page = filtro.page ?? 1;
    const limit = filtro.limit ?? 10;
    const offset = (page - 1) * limit;

    const conditions: SQL[] = [];

    if (filtro.estado) {
      conditions.push(eq(prestamos.estado, filtro.estado));
    }

    if (filtro.usuarioId) {
      conditions.push(eq(prestamos.usuarioId, filtro.usuarioId));
    }

    if (filtro.soloVencidos === true) {
      conditions.push(eq(prestamos.estado, 'VENCIDO'));
    }

    if (filtro.search && filtro.search.trim().length > 0) {
      const pattern = `%${filtro.search.trim()}%`;
      const searchCond = or(
        ilike(usuarios.matriculaOIdentificador, pattern),
        ilike(usuarios.nombre, pattern),
        ilike(usuarios.apellidos, pattern),
        sql`${usuarios.nombre} || ' ' || ${usuarios.apellidos} ILIKE ${pattern}`,
        ilike(ejemplares.codigoInventario, pattern),
        ilike(libros.titulo, pattern),
        ilike(libros.isbn, pattern),
      );
      if (searchCond) {
        conditions.push(searchCond);
      }
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [countRow] = await this.db
      .select({
        count: sql<number>`CAST(COUNT(${prestamos.id}) AS INTEGER)`,
      })
      .from(prestamos)
      .innerJoin(usuarios, eq(prestamos.usuarioId, usuarios.id))
      .innerJoin(ejemplares, eq(prestamos.ejemplarId, ejemplares.id))
      .innerJoin(libros, eq(ejemplares.libroId, libros.id))
      .where(whereClause);

    const totalItems = Number(countRow?.count ?? 0);

    const rows = await this.db
      .select({
        prestamo: prestamos,
        lector: usuarios,
        ejemplar: ejemplares,
        libro: libros,
        autor: sql<string>`COALESCE((
          SELECT STRING_AGG(a.nombre_completo, ', ')
          FROM libros_autores la
          JOIN autores a ON a.id = la.autor_id
          WHERE la.libro_id = ${libros.id}
        ), 'Autor Desconocido')`,
      })
      .from(prestamos)
      .innerJoin(usuarios, eq(prestamos.usuarioId, usuarios.id))
      .innerJoin(ejemplares, eq(prestamos.ejemplarId, ejemplares.id))
      .innerJoin(libros, eq(ejemplares.libroId, libros.id))
      .where(whereClause)
      .orderBy(desc(prestamos.fechaPrestamo))
      .limit(limit)
      .offset(offset);

    return {
      items: rows,
      totalItems,
    };
  }

  async findPrestamosByUsuario(
    usuarioId: string,
  ): Promise<PrestamoDetalladoRow[]> {
    await this.marcarPrestamosVencidos();

    return this.db
      .select({
        prestamo: prestamos,
        lector: usuarios,
        ejemplar: ejemplares,
        libro: libros,
        autor: sql<string>`COALESCE((
          SELECT STRING_AGG(a.nombre_completo, ', ')
          FROM libros_autores la
          JOIN autores a ON a.id = la.autor_id
          WHERE la.libro_id = ${libros.id}
        ), 'Autor Desconocido')`,
      })
      .from(prestamos)
      .innerJoin(usuarios, eq(prestamos.usuarioId, usuarios.id))
      .innerJoin(ejemplares, eq(prestamos.ejemplarId, ejemplares.id))
      .innerJoin(libros, eq(ejemplares.libroId, libros.id))
      .where(eq(prestamos.usuarioId, usuarioId))
      .orderBy(desc(prestamos.fechaPrestamo));
  }

  async findKpisCirculacion(): Promise<KpisCirculacionRow> {
    await this.marcarPrestamosVencidos();

    const [row] = await this.db
      .select({
        prestamosActivos: sql<number>`CAST(COUNT(CASE WHEN ${prestamos.estado} IN ('ACTIVO', 'VENCIDO') THEN 1 END) AS INTEGER)`,
        porVencerHoy: sql<number>`CAST(COUNT(CASE WHEN ${prestamos.estado} = 'ACTIVO' AND ${prestamos.fechaLimite} >= NOW() AND ${prestamos.fechaLimite} <= NOW() + INTERVAL '24 hours' THEN 1 END) AS INTEGER)`,
        vencidos: sql<number>`CAST(COUNT(CASE WHEN ${prestamos.estado} = 'VENCIDO' THEN 1 END) AS INTEGER)`,
        prestadosHoy: sql<number>`CAST(COUNT(CASE WHEN DATE(${prestamos.fechaPrestamo}) = CURRENT_DATE THEN 1 END) AS INTEGER)`,
        devueltosHoy: sql<number>`CAST(COUNT(CASE WHEN ${prestamos.estado} = 'DEVUELTO' AND DATE(${prestamos.fechaDevolucionReal}) = CURRENT_DATE THEN 1 END) AS INTEGER)`,
      })
      .from(prestamos);

    return {
      prestamosActivos: Number(row?.prestamosActivos ?? 0),
      porVencerHoy: Number(row?.porVencerHoy ?? 0),
      vencidos: Number(row?.vencidos ?? 0),
      prestadosHoy: Number(row?.prestadosHoy ?? 0),
      devueltosHoy: Number(row?.devueltosHoy ?? 0),
    };
  }

  private async selectEjemplarConLibro(
    condition: SQL | undefined,
  ): Promise<EjemplarResueltoPrestamo | undefined> {
    const [row] = await this.db
      .select({
        ejemplar: ejemplares,
        libro: libros,
        autor: sql<string>`COALESCE((
          SELECT STRING_AGG(a.nombre_completo, ', ' ORDER BY la.es_autor_principal DESC, a.nombre_completo ASC)
          FROM libros_autores la
          JOIN autores a ON a.id = la.autor_id
          WHERE la.libro_id = ${libros.id}
        ), 'Autor Desconocido')`,
        autores: sql<string[]>`COALESCE((
          SELECT ARRAY_AGG(a.nombre_completo ORDER BY la.es_autor_principal DESC, a.nombre_completo ASC)
          FROM libros_autores la
          JOIN autores a ON a.id = la.autor_id
          WHERE la.libro_id = ${libros.id}
        ), ARRAY[]::text[])`,
      })
      .from(ejemplares)
      .innerJoin(libros, eq(ejemplares.libroId, libros.id))
      .where(condition)
      .limit(1);

    if (!row) {
      return undefined;
    }

    const autoresLista =
      Array.isArray(row.autores) && row.autores.length > 0
        ? row.autores
        : [row.autor];

    return {
      ejemplar: row.ejemplar,
      libro: {
        ...row.libro,
        portadaUrl: row.libro.portadaUrl ?? DEFAULT_BOOK_COVER_PLACEHOLDER,
      },
      autor: row.autor,
      autores: autoresLista,
    };
  }

  private extractPostgresErrorInfo(error: unknown): {
    code?: string;
    constraint?: string;
  } {
    if (!error || typeof error !== 'object') {
      return {};
    }

    const record = error as Record<string, unknown>;
    const directCode =
      typeof record['code'] === 'string' ? record['code'] : undefined;
    const directConstraint =
      typeof record['constraint'] === 'string'
        ? record['constraint']
        : undefined;

    if (directCode) {
      return { code: directCode, constraint: directConstraint };
    }

    const cause = record['cause'];
    if (cause && typeof cause === 'object') {
      const causeRecord = cause as Record<string, unknown>;
      return {
        code:
          typeof causeRecord['code'] === 'string'
            ? causeRecord['code']
            : undefined,
        constraint:
          typeof causeRecord['constraint'] === 'string'
            ? causeRecord['constraint']
            : undefined,
      };
    }

    return {};
  }
}

export { exists, librosAutores, autores };
