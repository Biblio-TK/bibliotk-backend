import { Inject, Injectable } from '@nestjs/common';
import {
  and,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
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
  configuracionSistema,
  ejemplares,
  libros,
  logsSistema,
  multas,
  prestamos,
  usuarios,
  type ConfiguracionSistemaRecord,
  type EjemplarRecord,
  type EstadoPrestamo,
  type LibroRecord,
  type MultaRecord,
  type PrestamoRecord,
  type RolUsuario,
} from '../../../database/schema';
import type { ContextoAuditoriaRequest } from '../../auditoria/interfaces/auditoria.interface';
import type { MotivoSancionMaterial } from '../dto/crear-multa-material.dto';
import type { FiltroMultasDto } from '../dto/filtro-multas.dto';

export interface LectorPublicoMultaRow {
  id: string;
  nombre: string;
  apellidos: string;
  matriculaOIdentificador: string;
  email: string;
}

export interface PrestamoResumenMultaRow {
  id: string;
  estado: EstadoPrestamo;
  fechaPrestamo: Date;
  fechaLimite: Date;
  fechaDevolucionReal: Date | null;
}

export interface MaterialResumenMultaRow {
  ejemplarId: string;
  codigoInventario: string;
  signaturaTopografica: string;
  libroId: string;
  titulo: string;
  isbn: string | null;
}

export interface MultaDetalladaRow {
  multa: MultaRecord;
  lector: LectorPublicoMultaRow;
  prestamo: PrestamoResumenMultaRow;
  material: MaterialResumenMultaRow;
}

export interface CalculoRetrasoPrestamoItem {
  prestamoId: string;
  usuarioId: string;
  estabaActivo: boolean;
  diasRetraso: number;
  monto: string;
}

export interface RegistrarSancionMaterialTxInput {
  prestamo: PrestamoRecord;
  ejemplar: EjemplarRecord;
  motivo: MotivoSancionMaterial;
  monto: string;
  gestionadaPorId: string | null;
  rolOperador: RolUsuario | null;
  detallesAdicionales: string | null;
  direccionIp: string | null;
  userAgent: string | null;
}

export interface PagarMultaEfectivoTxInput {
  multaAnterior: MultaRecord;
  gestionadaPorId: string | null;
  rolOperador: RolUsuario | null;
  folioReciboEfectivo: string;
  direccionIp: string | null;
  userAgent: string | null;
}

export interface CondonarMultaTxInput {
  multaAnterior: MultaRecord;
  gestionadaPorId: string | null;
  rolOperador: RolUsuario | null;
  justificacionCondonacion: string;
  direccionIp: string | null;
  userAgent: string | null;
}

export interface ActualizarConfiguracionTxInput {
  parametroAnterior: ConfiguracionSistemaRecord;
  nuevoValor: string;
  actualizadoPorId: string | null;
  rolOperador: RolUsuario | null;
  direccionIp: string | null;
  userAgent: string | null;
}

@Injectable()
export class MultasRepository {
  constructor(@Inject(DRIZZLE_DB) private readonly db: DrizzleDatabase) {}

  async obtenerParametroConfiguracion(
    clave: string,
  ): Promise<ConfiguracionSistemaRecord | undefined> {
    const [row] = await this.db
      .select()
      .from(configuracionSistema)
      .where(eq(configuracionSistema.clave, clave))
      .limit(1);

    return row;
  }

  async listarConfiguracionesPermitidas(
    claves: readonly string[],
  ): Promise<ConfiguracionSistemaRecord[]> {
    return this.db
      .select()
      .from(configuracionSistema)
      .where(inArray(configuracionSistema.clave, [...claves]))
      .orderBy(configuracionSistema.clave);
  }

  async findPrestamosVencidosSinDevolver(
    ahora: Date,
  ): Promise<PrestamoRecord[]> {
    return this.db
      .select()
      .from(prestamos)
      .where(
        and(
          inArray(prestamos.estado, ['ACTIVO', 'VENCIDO']),
          isNull(prestamos.fechaDevolucionReal),
          lt(prestamos.fechaLimite, ahora),
        ),
      );
  }

  async sincronizarRetrasosEnTransaccion(
    items: CalculoRetrasoPrestamoItem[],
    tarifaDiaria: number,
    ahora: Date,
    contexto?: ContextoAuditoriaRequest,
  ): Promise<{
    prestamosMarcadosVencidos: number;
    multasCreadas: number;
    multasActualizadas: number;
  }> {
    return this.db.transaction(async (tx) => {
      let prestamosMarcadosVencidos = 0;
      let multasCreadas = 0;
      let multasActualizadas = 0;

      for (const item of items) {
        if (item.estabaActivo) {
          await tx
            .update(prestamos)
            .set({
              estado: 'VENCIDO',
              updatedAt: ahora,
            })
            .where(eq(prestamos.id, item.prestamoId));

          prestamosMarcadosVencidos += 1;
        }

        const [multaExistente] = await tx
          .select()
          .from(multas)
          .where(
            and(
              eq(multas.prestamoId, item.prestamoId),
              eq(multas.motivo, 'RETRASO'),
              eq(multas.estado, 'PENDIENTE'),
            ),
          )
          .limit(1);

        if (multaExistente) {
          if (
            multaExistente.diasRetraso !== item.diasRetraso ||
            Number(multaExistente.monto) !== Number(item.monto)
          ) {
            await tx
              .update(multas)
              .set({
                diasRetraso: item.diasRetraso,
                monto: item.monto,
                updatedAt: ahora,
              })
              .where(eq(multas.id, multaExistente.id));

            multasActualizadas += 1;
          }
        } else {
          await tx.insert(multas).values({
            prestamoId: item.prestamoId,
            usuarioId: item.usuarioId,
            motivo: 'RETRASO',
            diasRetraso: item.diasRetraso,
            monto: item.monto,
            estado: 'PENDIENTE',
            updatedAt: ahora,
          });

          multasCreadas += 1;
        }
      }

      if (
        prestamosMarcadosVencidos > 0 ||
        multasCreadas > 0 ||
        multasActualizadas > 0 ||
        contexto?.usuarioId
      ) {
        await tx.insert(logsSistema).values({
          usuarioId: contexto?.usuarioId ?? null,
          rolEnMomento: contexto?.rolEnMomento ?? null,
          nivel: 'INFO',
          modulo: 'MULTAS',
          accion: 'SINCRONIZAR_RETRASOS',
          entidadAfectada: 'multas',
          entidadId: null,
          datosAnteriores: null,
          datosNuevos: {
            tarifaDiariaAplicada: tarifaDiaria,
            prestamosVencidosProcesados: items.length,
            prestamosMarcadosVencidos,
            multasCreadas,
            multasActualizadas,
          },
          detallesAdicionales: `Sincronización de retrasos ejecutada con tarifa diaria de $${tarifaDiaria.toFixed(2)} MXN.`,
          direccionIp: contexto?.direccionIp ?? null,
          userAgent: contexto?.userAgent ?? null,
        });
      }

      return {
        prestamosMarcadosVencidos,
        multasCreadas,
        multasActualizadas,
      };
    });
  }

  async findPrestamoConEjemplar(prestamoId: string): Promise<
    | {
        prestamo: PrestamoRecord;
        ejemplar: EjemplarRecord;
        libro?: Pick<LibroRecord, 'id' | 'costoEstimado'>;
      }
    | undefined
  > {
    const [row] = await this.db
      .select({
        prestamo: prestamos,
        ejemplar: ejemplares,
        libro: {
          id: libros.id,
          costoEstimado: libros.costoEstimado,
        },
      })
      .from(prestamos)
      .innerJoin(ejemplares, eq(prestamos.ejemplarId, ejemplares.id))
      .innerJoin(libros, eq(ejemplares.libroId, libros.id))
      .where(eq(prestamos.id, prestamoId))
      .limit(1);

    return row;
  }

  async registrarSancionMaterialEnTransaccion(
    input: RegistrarSancionMaterialTxInput,
  ): Promise<MultaRecord> {
    return this.db.transaction(async (tx) => {
      const ahora = new Date();

      const [multaCreada] = await tx
        .insert(multas)
        .values({
          prestamoId: input.prestamo.id,
          usuarioId: input.prestamo.usuarioId,
          motivo: input.motivo,
          diasRetraso: 0,
          monto: input.monto,
          estado: 'PENDIENTE',
          gestionadaPorId: input.gestionadaPorId,
          updatedAt: ahora,
        })
        .returning();

      const estadoEjemplarNuevo =
        input.motivo === 'PERDIDA_MATERIAL' ? 'EXTRAVIADO' : 'EN_REPARACION';

      if (input.motivo === 'PERDIDA_MATERIAL') {
        await tx
          .update(prestamos)
          .set({
            estado: 'PERDIDO',
            notasDevolucion:
              input.detallesAdicionales ?? input.prestamo.notasDevolucion,
            updatedAt: ahora,
          })
          .where(eq(prestamos.id, input.prestamo.id));

        await tx
          .update(ejemplares)
          .set({
            estado: 'EXTRAVIADO',
            observacionesCondicion:
              input.detallesAdicionales ??
              input.ejemplar.observacionesCondicion,
            updatedAt: ahora,
          })
          .where(eq(ejemplares.id, input.ejemplar.id));
      } else {
        await tx
          .update(prestamos)
          .set({
            devueltoConDanos: true,
            notasDevolucion:
              input.detallesAdicionales ?? input.prestamo.notasDevolucion,
            updatedAt: ahora,
          })
          .where(eq(prestamos.id, input.prestamo.id));

        await tx
          .update(ejemplares)
          .set({
            estado: 'EN_REPARACION',
            observacionesCondicion:
              input.detallesAdicionales ??
              input.ejemplar.observacionesCondicion,
            updatedAt: ahora,
          })
          .where(eq(ejemplares.id, input.ejemplar.id));
      }

      await tx.insert(logsSistema).values({
        usuarioId: input.gestionadaPorId,
        rolEnMomento: input.rolOperador,
        nivel: 'WARNING',
        modulo: 'MULTAS',
        accion: 'REGISTRAR_SANCION_MATERIAL',
        entidadAfectada: 'multas',
        entidadId: multaCreada.id,
        datosAnteriores: {
          prestamoId: input.prestamo.id,
          estadoPrestamoAnterior: input.prestamo.estado,
          devueltoConDanosAnterior: input.prestamo.devueltoConDanos,
          ejemplarId: input.ejemplar.id,
          estadoEjemplarAnterior: input.ejemplar.estado,
        },
        datosNuevos: {
          multaId: multaCreada.id,
          prestamoId: multaCreada.prestamoId,
          usuarioId: multaCreada.usuarioId,
          motivo: multaCreada.motivo,
          monto: multaCreada.monto,
          estadoMulta: multaCreada.estado,
          estadoPrestamoNuevo:
            input.motivo === 'PERDIDA_MATERIAL'
              ? 'PERDIDO'
              : input.prestamo.estado,
          estadoEjemplarNuevo,
        },
        detallesAdicionales:
          input.detallesAdicionales ??
          `Sanción económica por ${input.motivo} registrada por $${input.monto} MXN.`,
        direccionIp: input.direccionIp,
        userAgent: input.userAgent,
      });

      return multaCreada;
    });
  }

  async findMultaById(multaId: string): Promise<MultaRecord | undefined> {
    const [row] = await this.db
      .select()
      .from(multas)
      .where(eq(multas.id, multaId))
      .limit(1);

    return row;
  }

  async pagarMultaEfectivoEnTransaccion(
    input: PagarMultaEfectivoTxInput,
  ): Promise<MultaRecord> {
    return this.db.transaction(async (tx) => {
      const ahora = new Date();
      const { multaAnterior } = input;

      const datosAnteriores: Record<string, unknown> = {
        id: multaAnterior.id,
        prestamoId: multaAnterior.prestamoId,
        usuarioId: multaAnterior.usuarioId,
        motivo: multaAnterior.motivo,
        diasRetraso: multaAnterior.diasRetraso,
        monto: multaAnterior.monto,
        estado: multaAnterior.estado,
        gestionadaPorId: multaAnterior.gestionadaPorId,
        folioReciboEfectivo: multaAnterior.folioReciboEfectivo,
        fechaResolucion: multaAnterior.fechaResolucion
          ? multaAnterior.fechaResolucion.toISOString()
          : null,
      };

      const [multaActualizada] = await tx
        .update(multas)
        .set({
          estado: 'PAGADA_EFECTIVO',
          gestionadaPorId: input.gestionadaPorId,
          folioReciboEfectivo: input.folioReciboEfectivo,
          fechaResolucion: ahora,
          updatedAt: ahora,
        })
        .where(eq(multas.id, multaAnterior.id))
        .returning();

      const datosNuevos: Record<string, unknown> = {
        id: multaActualizada.id,
        prestamoId: multaActualizada.prestamoId,
        usuarioId: multaActualizada.usuarioId,
        motivo: multaActualizada.motivo,
        diasRetraso: multaActualizada.diasRetraso,
        monto: multaActualizada.monto,
        estado: multaActualizada.estado,
        gestionadaPorId: multaActualizada.gestionadaPorId,
        folioReciboEfectivo: multaActualizada.folioReciboEfectivo,
        fechaResolucion: multaActualizada.fechaResolucion
          ? multaActualizada.fechaResolucion.toISOString()
          : ahora.toISOString(),
      };

      await tx.insert(logsSistema).values({
        usuarioId: input.gestionadaPorId,
        rolEnMomento: input.rolOperador,
        nivel: 'INFO',
        modulo: 'MULTAS',
        accion: 'PAGAR_MULTA_EFECTIVO',
        entidadAfectada: 'multas',
        entidadId: multaActualizada.id,
        datosAnteriores,
        datosNuevos,
        detallesAdicionales: `Liquidación de multa en efectivo en mostrador con folio ${input.folioReciboEfectivo} por $${multaActualizada.monto} MXN.`,
        direccionIp: input.direccionIp,
        userAgent: input.userAgent,
      });

      return multaActualizada;
    });
  }

  async condonarMultaEnTransaccion(
    input: CondonarMultaTxInput,
  ): Promise<MultaRecord> {
    return this.db.transaction(async (tx) => {
      const ahora = new Date();
      const { multaAnterior } = input;

      const datosAnteriores: Record<string, unknown> = {
        id: multaAnterior.id,
        prestamoId: multaAnterior.prestamoId,
        usuarioId: multaAnterior.usuarioId,
        motivo: multaAnterior.motivo,
        diasRetraso: multaAnterior.diasRetraso,
        monto: multaAnterior.monto,
        estado: multaAnterior.estado,
        gestionadaPorId: multaAnterior.gestionadaPorId,
        justificacionCondonacion: multaAnterior.justificacionCondonacion,
        fechaResolucion: multaAnterior.fechaResolucion
          ? multaAnterior.fechaResolucion.toISOString()
          : null,
      };

      const [multaActualizada] = await tx
        .update(multas)
        .set({
          estado: 'CONDONADA',
          gestionadaPorId: input.gestionadaPorId,
          justificacionCondonacion: input.justificacionCondonacion,
          fechaResolucion: ahora,
          updatedAt: ahora,
        })
        .where(eq(multas.id, multaAnterior.id))
        .returning();

      const datosNuevos: Record<string, unknown> = {
        id: multaActualizada.id,
        prestamoId: multaActualizada.prestamoId,
        usuarioId: multaActualizada.usuarioId,
        motivo: multaActualizada.motivo,
        diasRetraso: multaActualizada.diasRetraso,
        monto: multaActualizada.monto,
        estado: multaActualizada.estado,
        gestionadaPorId: multaActualizada.gestionadaPorId,
        justificacionCondonacion: multaActualizada.justificacionCondonacion,
        fechaResolucion: multaActualizada.fechaResolucion
          ? multaActualizada.fechaResolucion.toISOString()
          : ahora.toISOString(),
      };

      await tx.insert(logsSistema).values({
        usuarioId: input.gestionadaPorId,
        rolEnMomento: input.rolOperador,
        nivel: 'WARNING',
        modulo: 'MULTAS',
        accion: 'CONDONAR_MULTA',
        entidadAfectada: 'multas',
        entidadId: multaActualizada.id,
        datosAnteriores,
        datosNuevos,
        detallesAdicionales: `Condonación administrativa de multa ($${multaActualizada.monto} MXN). Justificación: ${input.justificacionCondonacion}`,
        direccionIp: input.direccionIp,
        userAgent: input.userAgent,
      });

      return multaActualizada;
    });
  }

  async findMultaDetalladaById(
    multaId: string,
  ): Promise<MultaDetalladaRow | undefined> {
    const rows = await this.selectMultasDetalladas(
      eq(multas.id, multaId),
      1,
      0,
    );
    return rows[0];
  }

  async findPaginated(filtro: FiltroMultasDto): Promise<{
    items: MultaDetalladaRow[];
    totalItems: number;
  }> {
    const page = filtro.page ?? 1;
    const limit = filtro.limit ?? 10;
    const offset = (page - 1) * limit;

    const conditions: SQL[] = [];

    if (filtro.estado) {
      conditions.push(eq(multas.estado, filtro.estado));
    }

    if (filtro.motivo) {
      conditions.push(eq(multas.motivo, filtro.motivo));
    }

    if (filtro.usuarioId) {
      conditions.push(eq(multas.usuarioId, filtro.usuarioId));
    }

    if (filtro.busqueda && filtro.busqueda.length > 0) {
      const pattern = `%${filtro.busqueda}%`;
      const searchCond = or(
        ilike(usuarios.nombre, pattern),
        ilike(usuarios.apellidos, pattern),
        sql`${usuarios.nombre} || ' ' || ${usuarios.apellidos} ILIKE ${pattern}`,
        ilike(usuarios.matriculaOIdentificador, pattern),
      );
      if (searchCond) {
        conditions.push(searchCond);
      }
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [countRow] = await this.db
      .select({
        count: sql<number>`CAST(COUNT(${multas.id}) AS INTEGER)`,
      })
      .from(multas)
      .innerJoin(usuarios, eq(multas.usuarioId, usuarios.id))
      .innerJoin(prestamos, eq(multas.prestamoId, prestamos.id))
      .innerJoin(ejemplares, eq(prestamos.ejemplarId, ejemplares.id))
      .innerJoin(libros, eq(ejemplares.libroId, libros.id))
      .where(whereClause);

    const totalItems = Number(countRow?.count ?? 0);
    const items = await this.selectMultasDetalladas(whereClause, limit, offset);

    return {
      items,
      totalItems,
    };
  }

  async existeUsuario(usuarioId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: usuarios.id })
      .from(usuarios)
      .where(eq(usuarios.id, usuarioId))
      .limit(1);

    return Boolean(row);
  }

  async findMultasByUsuario(usuarioId: string): Promise<MultaDetalladaRow[]> {
    return this.selectMultasDetalladas(eq(multas.usuarioId, usuarioId));
  }

  async actualizarConfiguracionEnTransaccion(
    input: ActualizarConfiguracionTxInput,
  ): Promise<ConfiguracionSistemaRecord> {
    return this.db.transaction(async (tx) => {
      const ahora = new Date();
      const { parametroAnterior } = input;

      const [actualizado] = await tx
        .update(configuracionSistema)
        .set({
          valor: input.nuevoValor,
          actualizadoPorId: input.actualizadoPorId,
          updatedAt: ahora,
        })
        .where(eq(configuracionSistema.clave, parametroAnterior.clave))
        .returning();

      await tx.insert(logsSistema).values({
        usuarioId: input.actualizadoPorId,
        rolEnMomento: input.rolOperador,
        nivel: 'CRITICO',
        modulo: 'MULTAS',
        accion: 'ACTUALIZAR_CONFIGURACION_SISTEMA',
        entidadAfectada: 'configuracion_sistema',
        entidadId: null,
        datosAnteriores: {
          clave: parametroAnterior.clave,
          valor: parametroAnterior.valor,
          tipoDato: parametroAnterior.tipoDato,
          actualizadoPorId: parametroAnterior.actualizadoPorId,
        },
        datosNuevos: {
          clave: actualizado.clave,
          valor: actualizado.valor,
          tipoDato: actualizado.tipoDato,
          actualizadoPorId: actualizado.actualizadoPorId,
        },
        detallesAdicionales: `Parámetro de negocio '${actualizado.clave}' actualizado de '${parametroAnterior.valor}' a '${actualizado.valor}'.`,
        direccionIp: input.direccionIp,
        userAgent: input.userAgent,
      });

      return actualizado;
    });
  }

  private async selectMultasDetalladas(
    whereClause?: SQL,
    limit?: number,
    offset?: number,
  ): Promise<MultaDetalladaRow[]> {
    const baseQuery = this.db
      .select({
        multa: multas,
        lector: {
          id: usuarios.id,
          nombre: usuarios.nombre,
          apellidos: usuarios.apellidos,
          matriculaOIdentificador: usuarios.matriculaOIdentificador,
          email: usuarios.email,
        },
        prestamo: {
          id: prestamos.id,
          estado: prestamos.estado,
          fechaPrestamo: prestamos.fechaPrestamo,
          fechaLimite: prestamos.fechaLimite,
          fechaDevolucionReal: prestamos.fechaDevolucionReal,
        },
        material: {
          ejemplarId: ejemplares.id,
          codigoInventario: ejemplares.codigoInventario,
          signaturaTopografica: ejemplares.signaturaTopografica,
          libroId: libros.id,
          titulo: libros.titulo,
          isbn: libros.isbn,
        },
      })
      .from(multas)
      .innerJoin(usuarios, eq(multas.usuarioId, usuarios.id))
      .innerJoin(prestamos, eq(multas.prestamoId, prestamos.id))
      .innerJoin(ejemplares, eq(prestamos.ejemplarId, ejemplares.id))
      .innerJoin(libros, eq(ejemplares.libroId, libros.id))
      .where(whereClause)
      .orderBy(desc(multas.createdAt));

    if (typeof limit === 'number' && typeof offset === 'number') {
      return baseQuery.limit(limit).offset(offset);
    }

    return baseQuery;
  }
}
