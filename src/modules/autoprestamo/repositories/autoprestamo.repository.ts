import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  and,
  desc,
  eq,
  gte,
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
  ejemplares,
  libros,
  librosAutores,
  logsSistema,
  prestamos,
  solicitudesAutoprestamo,
  solicitudesAutoprestamoEjemplares,
  usuarios,
  type EjemplarRecord,
  type LibroRecord,
  type PrestamoRecord,
  type RolUsuario,
  type SolicitudAutoprestamoEjemplarRecord,
  type SolicitudAutoprestamoRecord,
  type UsuarioRecord,
} from '../../../database/schema';
import {
  escaparPatronLike,
  normalizarTextoBusqueda,
  sqlTextoNormalizado,
  tokenizarBusqueda,
} from '../../../database/utils/sql-search.util';
import type { FiltroSolicitudesAutoprestamoDto } from '../dto/filtro-solicitudes-autoprestamo.dto';

export interface EjemplarSolicitudAutoprestamoRow {
  detalle: SolicitudAutoprestamoEjemplarRecord;
  ejemplar: EjemplarRecord;
  libro: LibroRecord;
  autor: string;
}

export interface SolicitudAutoprestamoDetalladaRow {
  solicitud: SolicitudAutoprestamoRecord;
  lector: UsuarioRecord;
  ejemplares: EjemplarSolicitudAutoprestamoRow[];
}

export interface CrearSolicitudAutoprestamoTxInput {
  folio: string;
  usuarioId: string;
  expiraEn: Date;
  ejemplarIds: string[];
  actorRol: RolUsuario;
  notas?: string | null;
  direccionIp?: string | null;
  userAgent?: string | null;
}

export interface AutorizarSolicitudAutoprestamoTxInput {
  solicitudId: string;
  bibliotecarioId: string;
  actorRol: RolUsuario;
  ejemplarIds: string[];
  fechaPrestamo: Date;
  fechaLimite: Date;
  direccionIp?: string | null;
  userAgent?: string | null;
}

export interface CancelarSolicitudAutoprestamoTxInput {
  solicitudId: string;
  actorId: string;
  actorRol: RolUsuario;
  motivo: string | null;
  direccionIp?: string | null;
  userAgent?: string | null;
}

@Injectable()
export class AutoprestamoRepository {
  constructor(@Inject(DRIZZLE_DB) private readonly db: DrizzleDatabase) {}

  /**
   * Marca automáticamente como EXPIRADA cualquier solicitud PENDIENTE cuya fecha límite ya venció.
   */
  async expirarSolicitudesVencidas(referencia = new Date()): Promise<number> {
    const expiradas = await this.db
      .update(solicitudesAutoprestamo)
      .set({
        estado: 'EXPIRADA',
        updatedAt: referencia,
      })
      .where(
        and(
          eq(solicitudesAutoprestamo.estado, 'PENDIENTE'),
          lt(solicitudesAutoprestamo.expiraEn, referencia),
        ),
      )
      .returning({ id: solicitudesAutoprestamo.id });

    return expiradas.length;
  }

  /**
   * Inserta una solicitud en estado PENDIENTE y sus ejemplares asociados sin modificar prestamos ni inventario.
   */
  async crearSolicitudEnTransaccion(
    input: CrearSolicitudAutoprestamoTxInput,
  ): Promise<SolicitudAutoprestamoRecord> {
    return this.db.transaction(async (tx) => {
      const now = new Date();
      const [solicitudCreada] = await tx
        .insert(solicitudesAutoprestamo)
        .values({
          folio: input.folio,
          usuarioId: input.usuarioId,
          estado: 'PENDIENTE',
          expiraEn: input.expiraEn,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      await tx.insert(solicitudesAutoprestamoEjemplares).values(
        input.ejemplarIds.map((ejemplarId) => ({
          solicitudId: solicitudCreada.id,
          ejemplarId,
          autorizado: false,
          prestamoId: null,
          createdAt: now,
        })),
      );

      await tx.insert(logsSistema).values({
        usuarioId: input.usuarioId,
        rolEnMomento: input.actorRol,
        nivel: 'INFO',
        modulo: 'PRESTAMOS',
        accion: 'CREAR_SOLICITUD_AUTOPRESTAMO',
        entidadAfectada: 'solicitudes_autoprestamo',
        entidadId: solicitudCreada.id,
        datosAnteriores: null,
        datosNuevos: {
          folio: solicitudCreada.folio,
          estado: solicitudCreada.estado,
          expiraEn: solicitudCreada.expiraEn,
          ejemplarIds: input.ejemplarIds,
          notas: input.notas ?? null,
        },
        direccionIp: input.direccionIp ?? null,
        userAgent: input.userAgent ?? null,
        detallesAdicionales: `Solicitud de autopréstamo ${solicitudCreada.folio} creada con ${input.ejemplarIds.length} ejemplar(es) en espera de autorización.`,
      });

      return solicitudCreada;
    });
  }

  async findSolicitudDetalladaById(
    solicitudId: string,
  ): Promise<SolicitudAutoprestamoDetalladaRow | undefined> {
    const [cabecera] = await this.db
      .select({
        solicitud: solicitudesAutoprestamo,
        lector: usuarios,
      })
      .from(solicitudesAutoprestamo)
      .innerJoin(usuarios, eq(solicitudesAutoprestamo.usuarioId, usuarios.id))
      .where(eq(solicitudesAutoprestamo.id, solicitudId))
      .limit(1);

    if (!cabecera) {
      return undefined;
    }

    const hidratadas = await this.hidratarEjemplaresDeSolicitudes([cabecera]);
    return hidratadas[0];
  }

  async findSolicitudesPendientes(
    filtro: FiltroSolicitudesAutoprestamoDto,
  ): Promise<SolicitudAutoprestamoDetalladaRow[]> {
    const ahora = new Date();
    await this.expirarSolicitudesVencidas(ahora);

    const conditions: SQL[] = [eq(solicitudesAutoprestamo.estado, 'PENDIENTE')];

    if (filtro.folio) {
      const patronFolio = `%${escaparPatronLike(normalizarTextoBusqueda(filtro.folio))}%`;
      conditions.push(
        sql`${sqlTextoNormalizado(solicitudesAutoprestamo.folio)} LIKE ${patronFolio} ESCAPE '\\'`,
      );
    }

    if (filtro.matricula) {
      const patronMat = `%${escaparPatronLike(normalizarTextoBusqueda(filtro.matricula))}%`;
      conditions.push(
        sql`${sqlTextoNormalizado(usuarios.matriculaOIdentificador)} LIKE ${patronMat} ESCAPE '\\'`,
      );
    }

    if (filtro.busqueda) {
      const tokens = tokenizarBusqueda(filtro.busqueda);
      for (const token of tokens) {
        const patron = `%${escaparPatronLike(token)}%`;
        const condicionToken = or(
          sql`${sqlTextoNormalizado(solicitudesAutoprestamo.folio)} LIKE ${patron} ESCAPE '\\'`,
          sql`${sqlTextoNormalizado(usuarios.matriculaOIdentificador)} LIKE ${patron} ESCAPE '\\'`,
          sql`${sqlTextoNormalizado(sql`${usuarios.nombre} || ' ' || ${usuarios.apellidos}`)} LIKE ${patron} ESCAPE '\\'`,
        );
        if (condicionToken) {
          conditions.push(condicionToken);
        }
      }
    }

    if (filtro.soloHoy) {
      const inicioDia = new Date(ahora);
      inicioDia.setHours(0, 0, 0, 0);
      conditions.push(gte(solicitudesAutoprestamo.createdAt, inicioDia));
    }

    const cabeceras = await this.db
      .select({
        solicitud: solicitudesAutoprestamo,
        lector: usuarios,
      })
      .from(solicitudesAutoprestamo)
      .innerJoin(usuarios, eq(solicitudesAutoprestamo.usuarioId, usuarios.id))
      .where(and(...conditions))
      .orderBy(desc(solicitudesAutoprestamo.createdAt));

    return this.hidratarEjemplaresDeSolicitudes(cabeceras);
  }

  async findSolicitudesByUsuario(
    usuarioId: string,
  ): Promise<SolicitudAutoprestamoDetalladaRow[]> {
    await this.expirarSolicitudesVencidas();

    const cabeceras = await this.db
      .select({
        solicitud: solicitudesAutoprestamo,
        lector: usuarios,
      })
      .from(solicitudesAutoprestamo)
      .innerJoin(usuarios, eq(solicitudesAutoprestamo.usuarioId, usuarios.id))
      .where(eq(solicitudesAutoprestamo.usuarioId, usuarioId))
      .orderBy(desc(solicitudesAutoprestamo.createdAt))
      .limit(20);

    return this.hidratarEjemplaresDeSolicitudes(cabeceras);
  }

  /**
   * Autoriza atómicamente una solicitud pendiente creando préstamos activos con `bibliotecarioSalidaId`
   * y pasando únicamente los ejemplares confirmados a estado `PRESTADO`.
   */
  async autorizarSolicitudEnTransaccion(
    input: AutorizarSolicitudAutoprestamoTxInput,
  ): Promise<{
    solicitud: SolicitudAutoprestamoRecord;
    prestamosCreados: PrestamoRecord[];
  }> {
    try {
      return await this.db.transaction(async (tx) => {
        const now = input.fechaPrestamo;

        const [solicitudActual] = await tx
          .select()
          .from(solicitudesAutoprestamo)
          .where(eq(solicitudesAutoprestamo.id, input.solicitudId))
          .limit(1);

        if (!solicitudActual) {
          throw new NotFoundException(
            `No se encontró una solicitud de autopréstamo con el identificador ${input.solicitudId}.`,
          );
        }

        if (solicitudActual.estado !== 'PENDIENTE') {
          throw new ConflictException(
            `La solicitud ${solicitudActual.folio} no puede autorizarse porque su estado actual es ${solicitudActual.estado}.`,
          );
        }

        if (solicitudActual.expiraEn.getTime() < now.getTime()) {
          throw new ConflictException(
            `La solicitud ${solicitudActual.folio} ha expirado y no puede autorizarse.`,
          );
        }

        const prestamosCreados: PrestamoRecord[] = [];

        for (const ejemplarId of input.ejemplarIds) {
          const [ejemplarReservado] = await tx
            .update(ejemplares)
            .set({
              estado: 'PRESTADO',
              updatedAt: now,
            })
            .where(
              and(
                eq(ejemplares.id, ejemplarId),
                eq(ejemplares.estado, 'DISPONIBLE'),
              ),
            )
            .returning();

          if (!ejemplarReservado) {
            throw new ConflictException(
              `El ejemplar ${ejemplarId} ya no se encuentra disponible para préstamo.`,
            );
          }

          const [prestamoCreado] = await tx
            .insert(prestamos)
            .values({
              usuarioId: solicitudActual.usuarioId,
              ejemplarId,
              bibliotecarioSalidaId: input.bibliotecarioId,
              fechaPrestamo: now,
              fechaLimite: input.fechaLimite,
              renovacionesUsadas: 0,
              estado: 'ACTIVO',
              devueltoConDanos: false,
              creadoOffline: false,
              updatedAt: now,
            })
            .returning();

          await tx
            .update(solicitudesAutoprestamoEjemplares)
            .set({
              autorizado: true,
              prestamoId: prestamoCreado.id,
            })
            .where(
              and(
                eq(
                  solicitudesAutoprestamoEjemplares.solicitudId,
                  input.solicitudId,
                ),
                eq(solicitudesAutoprestamoEjemplares.ejemplarId, ejemplarId),
              ),
            );

          prestamosCreados.push(prestamoCreado);
        }

        const [solicitudAutorizada] = await tx
          .update(solicitudesAutoprestamo)
          .set({
            estado: 'AUTORIZADA',
            bibliotecarioAutorizadorId: input.bibliotecarioId,
            autorizadaEn: now,
            updatedAt: now,
          })
          .where(
            and(
              eq(solicitudesAutoprestamo.id, input.solicitudId),
              eq(solicitudesAutoprestamo.estado, 'PENDIENTE'),
            ),
          )
          .returning();

        if (!solicitudAutorizada) {
          throw new ConflictException(
            `La solicitud ${solicitudActual.folio} ya fue procesada concurrentemente.`,
          );
        }

        await tx.insert(logsSistema).values({
          usuarioId: input.bibliotecarioId,
          rolEnMomento: input.actorRol,
          nivel: 'INFO',
          modulo: 'PRESTAMOS',
          accion: 'AUTORIZAR_SOLICITUD_AUTOPRESTAMO',
          entidadAfectada: 'solicitudes_autoprestamo',
          entidadId: input.solicitudId,
          datosAnteriores: {
            folio: solicitudActual.folio,
            estado: solicitudActual.estado,
          },
          datosNuevos: {
            folio: solicitudAutorizada.folio,
            estado: solicitudAutorizada.estado,
            ejemplarIdsAutorizados: input.ejemplarIds,
            prestamosIds: prestamosCreados.map((p) => p.id),
          },
          direccionIp: input.direccionIp ?? null,
          userAgent: input.userAgent ?? null,
          detallesAdicionales: `Solicitud ${solicitudAutorizada.folio} autorizada por bibliotecario con ${prestamosCreados.length} préstamo(s) activo(s).`,
        });

        return {
          solicitud: solicitudAutorizada,
          prestamosCreados,
        };
      });
    } catch (error: unknown) {
      const pgError = this.extractPostgresErrorInfo(error);
      if (pgError.code === '23505') {
        throw new ConflictException(
          'Uno de los ejemplares ya cuenta con un préstamo vigente registrado de forma concurrente.',
        );
      }
      throw error;
    }
  }

  async cancelarSolicitudEnTransaccion(
    input: CancelarSolicitudAutoprestamoTxInput,
  ): Promise<SolicitudAutoprestamoRecord> {
    return this.db.transaction(async (tx) => {
      const now = new Date();

      const [solicitudCancelada] = await tx
        .update(solicitudesAutoprestamo)
        .set({
          estado: 'CANCELADA',
          canceladaEn: now,
          motivoCancelacion: input.motivo,
          updatedAt: now,
        })
        .where(
          and(
            eq(solicitudesAutoprestamo.id, input.solicitudId),
            eq(solicitudesAutoprestamo.estado, 'PENDIENTE'),
          ),
        )
        .returning();

      if (!solicitudCancelada) {
        throw new ConflictException(
          'La solicitud de autopréstamo ya no se encuentra pendiente y no puede cancelarse.',
        );
      }

      await tx.insert(logsSistema).values({
        usuarioId: input.actorId,
        rolEnMomento: input.actorRol,
        nivel: 'INFO',
        modulo: 'PRESTAMOS',
        accion: 'CANCELAR_SOLICITUD_AUTOPRESTAMO',
        entidadAfectada: 'solicitudes_autoprestamo',
        entidadId: input.solicitudId,
        datosAnteriores: { estado: 'PENDIENTE' },
        datosNuevos: {
          folio: solicitudCancelada.folio,
          estado: solicitudCancelada.estado,
          motivoCancelacion: input.motivo,
        },
        direccionIp: input.direccionIp ?? null,
        userAgent: input.userAgent ?? null,
        detallesAdicionales: `Solicitud ${solicitudCancelada.folio} cancelada sin generar préstamos.`,
      });

      return solicitudCancelada;
    });
  }

  private async hidratarEjemplaresDeSolicitudes(
    cabeceras: Array<{
      solicitud: SolicitudAutoprestamoRecord;
      lector: UsuarioRecord;
    }>,
  ): Promise<SolicitudAutoprestamoDetalladaRow[]> {
    if (cabeceras.length === 0) {
      return [];
    }

    const solicitudIds = cabeceras.map((item) => item.solicitud.id);

    const detalles = await this.db
      .select({
        detalle: solicitudesAutoprestamoEjemplares,
        ejemplar: ejemplares,
        libro: libros,
        autor: sql<string>`COALESCE((
          SELECT STRING_AGG(a.nombre_completo, ', ')
          FROM ${librosAutores} la
          JOIN ${autores} a ON a.id = la.autor_id
          WHERE la.libro_id = ${libros.id}
        ), 'Autor Desconocido')`,
      })
      .from(solicitudesAutoprestamoEjemplares)
      .innerJoin(
        ejemplares,
        eq(solicitudesAutoprestamoEjemplares.ejemplarId, ejemplares.id),
      )
      .innerJoin(libros, eq(ejemplares.libroId, libros.id))
      .where(
        inArray(solicitudesAutoprestamoEjemplares.solicitudId, solicitudIds),
      );

    const mapaPorSolicitud = new Map<
      string,
      EjemplarSolicitudAutoprestamoRow[]
    >();

    for (const fila of detalles) {
      const lista = mapaPorSolicitud.get(fila.detalle.solicitudId);
      if (lista) {
        lista.push(fila);
      } else {
        mapaPorSolicitud.set(fila.detalle.solicitudId, [fila]);
      }
    }

    return cabeceras.map((cabecera) => ({
      solicitud: cabecera.solicitud,
      lector: cabecera.lector,
      ejemplares: mapaPorSolicitud.get(cabecera.solicitud.id) ?? [],
    }));
  }

  private extractPostgresErrorInfo(error: unknown): {
    code?: string;
    constraint?: string;
  } {
    if (typeof error !== 'object' || error === null) {
      return {};
    }

    const err = error as Record<string, unknown>;
    const cause =
      typeof err.cause === 'object' && err.cause !== null
        ? (err.cause as Record<string, unknown>)
        : undefined;

    return {
      code:
        typeof err.code === 'string'
          ? err.code
          : typeof cause?.code === 'string'
            ? cause.code
            : undefined,
      constraint:
        typeof err.constraint === 'string'
          ? err.constraint
          : typeof cause?.constraint === 'string'
            ? cause.constraint
            : undefined,
    };
  }
}
