import {
  BadRequestException,
  HttpException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../../auth/interfaces/jwt-payload.interface';
import { AuditoriaService } from '../auditoria/auditoria.service';
import type { MetadatosForensesRequest } from '../auditoria/utils/contexto-auditoria.util';
import type { RegistrarDevolucionDto } from '../prestamos/dto/registrar-devolucion.dto';
import { PrestamosService } from '../prestamos/prestamos.service';
import type {
  SyncBatchDto,
  SyncOperacionItemDto,
  SyncOperacionPayloadDto,
} from './dto/sync-batch.dto';
import type { FiltroHistorialSyncDto } from './dto/sync-historial-query.dto';
import type {
  HistorialSyncItemDto,
  PaginatedHistorialSyncResponseDto,
  SyncBatchResponseDto,
  SyncOperacionResultadoDto,
} from './dto/sync-response.dto';
import {
  SyncOfflineRepository,
  type HistorialSyncConOperadorRow,
} from './repositories/sync-offline.repository';

const TERMINAL_ORIGEN_DEFAULT = 'TERMINAL-PWA';

@Injectable()
export class SyncOfflineService {
  constructor(
    private readonly syncOfflineRepository: SyncOfflineRepository,
    private readonly prestamosService: PrestamosService,
    private readonly auditoriaService: AuditoriaService,
  ) {}

  /**
   * Procesa en orden cronológico un lote de operaciones capturadas en modo offline (RF-18..20).
   */
  async sincronizarLote(
    dto: SyncBatchDto,
    actor: AuthenticatedUser,
    meta?: MetadatosForensesRequest,
  ): Promise<SyncBatchResponseDto> {
    const terminalDefault = dto.terminalOrigen ?? TERMINAL_ORIGEN_DEFAULT;
    const operacionesOrdenadas = this.ordenarOperacionesCronologicamente(
      dto.operaciones,
    );

    const prestamosResueltosPorTransaccionLocal = new Map<string, string>();
    const procesadosEnLote = new Map<
      string,
      { colaId: string | null; prestamoId: string | null }
    >();
    const resultados: SyncOperacionResultadoDto[] = [];

    for (const item of operacionesOrdenadas) {
      const resultado = await this.procesarOperacionIndividual(
        item,
        terminalDefault,
        actor,
        meta,
        prestamosResueltosPorTransaccionLocal,
        procesadosEnLote,
      );
      resultados.push(resultado);
    }

    const resumen = {
      totalRecibidas: resultados.length,
      sincronizadas: resultados.filter((r) => r.estado === 'SINCRONIZADO')
        .length,
      duplicadasOmitidas: resultados.filter(
        (r) => r.estado === 'DUPLICADO_OMITIDO',
      ).length,
      conflictos: resultados.filter((r) => r.estado === 'CONFLICTO').length,
    };

    await this.auditoriaService.registrarLog({
      usuarioId: actor.id,
      rolEnMomento: actor.rol,
      nivel: 'SYNC_OFFLINE',
      modulo: 'SYNC',
      accion: 'SINCRONIZAR_LOTE_OFFLINE',
      entidadAfectada: 'cola_sincronizacion_offline',
      entidadId: null,
      datosNuevos: {
        terminalOrigen: terminalDefault,
        resumen,
        transacciones: resultados.map((r) => ({
          idTransaccionLocal: r.idTransaccionLocal,
          tipoOperacion: r.tipoOperacion,
          estado: r.estado,
        })),
      },
      detallesAdicionales: `Lote offline procesado desde terminal ${terminalDefault}: ${resumen.sincronizadas} sincronizada(s), ${resumen.duplicadasOmitidas} duplicada(s), ${resumen.conflictos} conflicto(s).`,
      direccionIp: meta?.direccionIp ?? null,
      userAgent: meta?.userAgent ?? null,
    });

    return {
      terminalOrigen: terminalDefault,
      fechaSincronizacion: new Date().toISOString(),
      resumen,
      resultados,
    };
  }

  /**
   * Devuelve el historial paginado de sincronizaciones y conflictos offline (RF-19).
   */
  async listarHistorial(
    filtro: FiltroHistorialSyncDto,
  ): Promise<PaginatedHistorialSyncResponseDto> {
    if (filtro.fechaDesde && filtro.fechaHasta) {
      const desde = new Date(filtro.fechaDesde);
      const hasta = new Date(filtro.fechaHasta);
      if (desde.getTime() > hasta.getTime()) {
        throw new BadRequestException(
          'La fecha inicial (fechaDesde) no puede ser posterior a la fecha final (fechaHasta).',
        );
      }
    }

    const page = filtro.page ?? 1;
    const limit = filtro.limit ?? 20;

    const { items, totalItems } =
      await this.syncOfflineRepository.findHistorialPaginado(filtro);
    const totalPages = totalItems > 0 ? Math.ceil(totalItems / limit) : 0;

    return {
      items: items.map((row) => this.mapToHistorialItemDto(row)),
      meta: {
        page,
        limit,
        totalItems,
        totalPages,
        hasPreviousPage: page > 1,
        hasNextPage: page < totalPages,
      },
    };
  }

  private async procesarOperacionIndividual(
    item: SyncOperacionItemDto,
    terminalDefault: string,
    actor: AuthenticatedUser,
    meta: MetadatosForensesRequest | undefined,
    prestamosResueltosPorTransaccionLocal: Map<string, string>,
    procesadosEnLote: Map<
      string,
      { colaId: string | null; prestamoId: string | null }
    >,
  ): Promise<SyncOperacionResultadoDto> {
    const yaProcesadoEnLote = procesadosEnLote.get(item.idTransaccionLocal);
    if (yaProcesadoEnLote) {
      return {
        idTransaccionLocal: item.idTransaccionLocal,
        tipoOperacion: item.tipoOperacion,
        timestampEventoLocal: item.timestampEventoLocal,
        estado: 'DUPLICADO_OMITIDO',
        mensaje:
          'Operación repetida dentro del mismo lote; omitida por idempotencia.',
        prestamoId: yaProcesadoEnLote.prestamoId,
        colaId: yaProcesadoEnLote.colaId,
      };
    }

    const registroPrevio =
      await this.syncOfflineRepository.findByIdTransaccionLocal(
        item.idTransaccionLocal,
      );
    if (registroPrevio) {
      let prestamoIdPrevio: string | null = null;
      if (item.tipoOperacion === 'PRESTAMO') {
        prestamoIdPrevio =
          await this.prestamosService.obtenerPrestamoIdPorTransaccionLocal(
            item.idTransaccionLocal,
          );
        if (prestamoIdPrevio) {
          prestamosResueltosPorTransaccionLocal.set(
            item.idTransaccionLocal,
            prestamoIdPrevio,
          );
        }
      }

      procesadosEnLote.set(item.idTransaccionLocal, {
        colaId: registroPrevio.id,
        prestamoId: prestamoIdPrevio,
      });

      return {
        idTransaccionLocal: item.idTransaccionLocal,
        tipoOperacion: item.tipoOperacion,
        timestampEventoLocal: item.timestampEventoLocal,
        estado: 'DUPLICADO_OMITIDO',
        mensaje: registroPrevio.sincronizadoExitosamente
          ? 'La transacción ya había sido sincronizada previamente.'
          : `La transacción ya había sido registrada con conflicto previo: ${registroPrevio.mensajeErrorConflicto ?? 'sin detalle'}.`,
        prestamoId: prestamoIdPrevio,
        colaId: registroPrevio.id,
      };
    }

    const terminalOrigen = item.terminalOrigen ?? terminalDefault;
    const payloadSerializado = this.serializarPayload(item.payload);
    const fechaEvento = new Date(item.timestampEventoLocal);

    if (item.tipoOperacion === 'PRESTAMO') {
      const prestamoExistenteId =
        await this.prestamosService.obtenerPrestamoIdPorTransaccionLocal(
          item.idTransaccionLocal,
        );
      if (prestamoExistenteId) {
        const cola = await this.syncOfflineRepository.registrarEnCola({
          idTransaccionLocal: item.idTransaccionLocal,
          terminalOrigen,
          bibliotecarioId: actor.id,
          tipoOperacion: item.tipoOperacion,
          payloadDatos: payloadSerializado,
          timestampEventoLocal: fechaEvento,
          sincronizadoExitosamente: true,
          mensajeErrorConflicto: null,
        });
        prestamosResueltosPorTransaccionLocal.set(
          item.idTransaccionLocal,
          prestamoExistenteId,
        );
        procesadosEnLote.set(item.idTransaccionLocal, {
          colaId: cola.id,
          prestamoId: prestamoExistenteId,
        });

        return {
          idTransaccionLocal: item.idTransaccionLocal,
          tipoOperacion: item.tipoOperacion,
          timestampEventoLocal: item.timestampEventoLocal,
          estado: 'DUPLICADO_OMITIDO',
          mensaje:
            'El préstamo ya se encontraba sincronizado en la base de datos.',
          prestamoId: prestamoExistenteId,
          colaId: cola.id,
        };
      }
    }

    try {
      const { prestamoId, mensaje } =
        item.tipoOperacion === 'PRESTAMO'
          ? await this.ejecutarPrestamoOffline(
              item,
              actor,
              meta,
              prestamosResueltosPorTransaccionLocal,
            )
          : await this.ejecutarDevolucionOffline(
              item,
              actor,
              meta,
              prestamosResueltosPorTransaccionLocal,
            );

      const cola = await this.syncOfflineRepository.registrarEnCola({
        idTransaccionLocal: item.idTransaccionLocal,
        terminalOrigen,
        bibliotecarioId: actor.id,
        tipoOperacion: item.tipoOperacion,
        payloadDatos: payloadSerializado,
        timestampEventoLocal: fechaEvento,
        sincronizadoExitosamente: true,
        mensajeErrorConflicto: null,
      });

      procesadosEnLote.set(item.idTransaccionLocal, {
        colaId: cola.id,
        prestamoId,
      });

      return {
        idTransaccionLocal: item.idTransaccionLocal,
        tipoOperacion: item.tipoOperacion,
        timestampEventoLocal: item.timestampEventoLocal,
        estado: 'SINCRONIZADO',
        mensaje,
        prestamoId,
        colaId: cola.id,
      };
    } catch (error: unknown) {
      const mensajeConflicto = this.extraerMensajeError(error);

      const cola = await this.syncOfflineRepository.registrarEnCola({
        idTransaccionLocal: item.idTransaccionLocal,
        terminalOrigen,
        bibliotecarioId: actor.id,
        tipoOperacion: item.tipoOperacion,
        payloadDatos: payloadSerializado,
        timestampEventoLocal: fechaEvento,
        sincronizadoExitosamente: false,
        mensajeErrorConflicto: mensajeConflicto,
      });

      procesadosEnLote.set(item.idTransaccionLocal, {
        colaId: cola.id,
        prestamoId: null,
      });

      return {
        idTransaccionLocal: item.idTransaccionLocal,
        tipoOperacion: item.tipoOperacion,
        timestampEventoLocal: item.timestampEventoLocal,
        estado: 'CONFLICTO',
        mensaje: mensajeConflicto,
        prestamoId: null,
        colaId: cola.id,
      };
    }
  }

  private async ejecutarPrestamoOffline(
    item: SyncOperacionItemDto,
    actor: AuthenticatedUser,
    meta: MetadatosForensesRequest | undefined,
    prestamosResueltosPorTransaccionLocal: Map<string, string>,
  ): Promise<{ prestamoId: string; mensaje: string }> {
    const { identificadorUsuario, identificadorEjemplar } = item.payload;

    if (!identificadorUsuario || identificadorUsuario.length === 0) {
      throw new BadRequestException(
        'El payload de PRESTAMO requiere identificadorUsuario.',
      );
    }

    if (!identificadorEjemplar || identificadorEjemplar.length === 0) {
      throw new BadRequestException(
        'El payload de PRESTAMO requiere identificadorEjemplar.',
      );
    }

    const prestamo = await this.prestamosService.registrarPrestamo(
      {
        identificadorUsuario,
        identificadorEjemplar,
        creadoOffline: true,
        idTransaccionLocal: item.idTransaccionLocal,
        timestampEventoLocal: item.timestampEventoLocal,
      },
      actor,
      meta,
    );

    prestamosResueltosPorTransaccionLocal.set(
      item.idTransaccionLocal,
      prestamo.id,
    );

    return {
      prestamoId: prestamo.id,
      mensaje: 'Préstamo offline sincronizado correctamente.',
    };
  }

  private async ejecutarDevolucionOffline(
    item: SyncOperacionItemDto,
    actor: AuthenticatedUser,
    meta: MetadatosForensesRequest | undefined,
    prestamosResueltosPorTransaccionLocal: Map<string, string>,
  ): Promise<{ prestamoId: string; mensaje: string }> {
    const { payload } = item;

    const devolucionDto: RegistrarDevolucionDto = {
      devueltoConDanos: payload.devueltoConDanos ?? false,
      notasDevolucion: payload.notasDevolucion,
      estadoEjemplarDestino: payload.estadoEjemplarDestino,
      montoMultaDano: payload.montoMultaDano,
      creadoOffline: true,
      idTransaccionLocal: item.idTransaccionLocal,
      timestampEventoLocal: item.timestampEventoLocal,
    };

    if (payload.prestamoId) {
      const resultado = await this.prestamosService.registrarDevolucionPorId(
        payload.prestamoId,
        devolucionDto,
        actor,
        meta,
      );
      return {
        prestamoId: resultado.prestamo.id,
        mensaje: resultado.mensajeResumen,
      };
    }

    if (payload.prestamoIdTransaccionLocal) {
      const prestamoIdResuelto =
        prestamosResueltosPorTransaccionLocal.get(
          payload.prestamoIdTransaccionLocal,
        ) ??
        (await this.prestamosService.obtenerPrestamoIdPorTransaccionLocal(
          payload.prestamoIdTransaccionLocal,
        ));

      if (!prestamoIdResuelto) {
        throw new NotFoundException(
          `No existe un préstamo sincronizado para la transacción local ${payload.prestamoIdTransaccionLocal}.`,
        );
      }

      const resultado = await this.prestamosService.registrarDevolucionPorId(
        prestamoIdResuelto,
        devolucionDto,
        actor,
        meta,
      );
      return {
        prestamoId: resultado.prestamo.id,
        mensaje: resultado.mensajeResumen,
      };
    }

    if (payload.identificadorEjemplar) {
      const resultado =
        await this.prestamosService.registrarDevolucionPorEjemplar(
          {
            ...devolucionDto,
            identificadorEjemplar: payload.identificadorEjemplar,
          },
          actor,
          meta,
        );
      return {
        prestamoId: resultado.prestamo.id,
        mensaje: resultado.mensajeResumen,
      };
    }

    throw new BadRequestException(
      'El payload de DEVOLUCION requiere prestamoId, prestamoIdTransaccionLocal o identificadorEjemplar.',
    );
  }

  private ordenarOperacionesCronologicamente(
    operaciones: SyncOperacionItemDto[],
  ): SyncOperacionItemDto[] {
    return [...operaciones].sort((a, b) => {
      const diff =
        new Date(a.timestampEventoLocal).getTime() -
        new Date(b.timestampEventoLocal).getTime();
      if (diff !== 0) {
        return diff;
      }
      if (a.tipoOperacion === b.tipoOperacion) {
        return 0;
      }
      return a.tipoOperacion === 'PRESTAMO' ? -1 : 1;
    });
  }

  private serializarPayload(
    payload: SyncOperacionPayloadDto,
  ): Record<string, unknown> {
    const entries = Object.entries(payload).filter(
      ([, value]) => value !== undefined,
    );
    return Object.fromEntries(entries);
  }

  private extraerMensajeError(error: unknown): string {
    if (error instanceof HttpException) {
      const response = error.getResponse();
      if (typeof response === 'string') {
        return response;
      }
      if (
        typeof response === 'object' &&
        response !== null &&
        'message' in response
      ) {
        const msg = response.message;
        if (Array.isArray(msg)) {
          return msg.join('; ');
        }
        if (typeof msg === 'string') {
          return msg;
        }
      }
      return error.message;
    }

    if (error instanceof Error) {
      return error.message;
    }

    return 'Error desconocido al sincronizar la operación offline.';
  }

  private mapToHistorialItemDto(
    row: HistorialSyncConOperadorRow,
  ): HistorialSyncItemDto {
    const { registro, bibliotecario } = row;
    return {
      id: registro.id,
      idTransaccionLocal: registro.idTransaccionLocal,
      terminalOrigen: registro.terminalOrigen,
      bibliotecarioId: registro.bibliotecarioId,
      bibliotecarioNombre: bibliotecario
        ? `${bibliotecario.nombre} ${bibliotecario.apellidos}`.trim()
        : null,
      tipoOperacion: registro.tipoOperacion,
      payloadDatos: registro.payloadDatos,
      timestampEventoLocal: registro.timestampEventoLocal.toISOString(),
      sincronizadoExitosamente: registro.sincronizadoExitosamente,
      mensajeErrorConflicto: registro.mensajeErrorConflicto,
      createdAt: registro.createdAt.toISOString(),
    };
  }
}
