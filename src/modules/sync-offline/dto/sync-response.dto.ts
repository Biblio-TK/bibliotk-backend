import { ApiProperty } from '@nestjs/swagger';
import type { TipoOperacionSyncOffline } from '../../../database/schema';

export const ESTADOS_RESULTADO_SYNC = [
  'SINCRONIZADO',
  'DUPLICADO_OMITIDO',
  'CONFLICTO',
] as const;

export type EstadoResultadoSync = (typeof ESTADOS_RESULTADO_SYNC)[number];

export class SyncOperacionResultadoDto {
  /**
   * UUID local de la operación procesada.
   * @example '550e8400-e29b-41d4-a716-446655440000'
   */
  idTransaccionLocal!: string;

  /**
   * Tipo de operación ejecutada (`PRESTAMO` o `DEVOLUCION`).
   * @example 'PRESTAMO'
   */
  tipoOperacion!: TipoOperacionSyncOffline;

  /**
   * Marca de tiempo del evento original en la terminal offline.
   * @example '2026-11-29T18:30:00.000Z'
   */
  timestampEventoLocal!: string;

  /**
   * Resultado individual de la sincronización (`SINCRONIZADO`, `DUPLICADO_OMITIDO` o `CONFLICTO`).
   * @example 'SINCRONIZADO'
   */
  estado!: EstadoResultadoSync;

  /**
   * Detalle descriptivo del resultado o motivo del conflicto.
   * @example 'Préstamo sincronizado correctamente.'
   */
  mensaje!: string;

  /**
   * Identificador UUID del préstamo creado o devuelto (nulo si hubo conflicto).
   * @example '66666666-6666-4666-8666-666666666666'
   */
  prestamoId!: string | null;

  /**
   * Identificador UUID del registro en `cola_sincronizacion_offline`.
   * @example '77777777-7777-4777-8777-777777777777'
   */
  colaId!: string | null;
}

export class SyncBatchResumenDto {
  /**
   * Total de operaciones recibidas en el lote.
   * @example 3
   */
  totalRecibidas!: number;

  /**
   * Operaciones sincronizadas exitosamente en esta ejecución.
   * @example 2
   */
  sincronizadas!: number;

  /**
   * Operaciones ya procesadas previamente y omitidas por idempotencia.
   * @example 1
   */
  duplicadasOmitidas!: number;

  /**
   * Operaciones que presentaron conflicto y quedaron registradas para revisión.
   * @example 0
   */
  conflictos!: number;
}

export class SyncBatchResponseDto {
  /**
   * Terminal origen asignada al lote.
   * @example 'MOSTRADOR-PWA-01'
   */
  terminalOrigen!: string;

  /**
   * Marca de tiempo ISO 8601 en la que el servidor procesó el lote.
   * @example '2026-11-29T20:00:00.000Z'
   */
  fechaSincronizacion!: string;

  /**
   * Conteo agregado por resultado del lote.
   */
  resumen!: SyncBatchResumenDto;

  /**
   * Resultado detallado por cada operación ordenada cronológicamente.
   */
  resultados!: SyncOperacionResultadoDto[];
}

export class HistorialSyncItemDto {
  /**
   * UUID del registro en `cola_sincronizacion_offline`.
   * @example '77777777-7777-4777-8777-777777777777'
   */
  id!: string;

  /**
   * UUID local único de la transacción originada offline.
   * @example '550e8400-e29b-41d4-a716-446655440000'
   */
  idTransaccionLocal!: string;

  /**
   * Terminal o dispositivo PWA origen.
   * @example 'MOSTRADOR-PWA-01'
   */
  terminalOrigen!: string;

  /**
   * UUID del bibliotecario o administrador que sincronizó la operación.
   * @example '11111111-1111-4111-8111-111111111111'
   */
  bibliotecarioId!: string | null;

  /**
   * Nombre completo del operador que sincronizó la operación.
   * @example 'Ana Sofía Mendoza'
   */
  bibliotecarioNombre!: string | null;

  /**
   * Tipo de operación (`PRESTAMO` o `DEVOLUCION`).
   * @example 'PRESTAMO'
   */
  tipoOperacion!: TipoOperacionSyncOffline;

  /**
   * Carga útil JSON almacenada de la operación offline.
   */
  @ApiProperty({ type: 'object', additionalProperties: true })
  payloadDatos!: Record<string, unknown>;

  /**
   * Marca de tiempo ISO 8601 del evento original en la terminal offline.
   * @example '2026-11-29T18:30:00.000Z'
   */
  timestampEventoLocal!: string;

  /**
   * Indica si la operación se sincronizó sin conflictos.
   * @example true
   */
  sincronizadoExitosamente!: boolean;

  /**
   * Mensaje descriptivo del error o conflicto cuando `sincronizadoExitosamente` es `false`.
   * @example null
   */
  mensajeErrorConflicto!: string | null;

  /**
   * Fecha y hora en que se registró la entrada en la cola del servidor.
   * @example '2026-11-29T20:00:00.000Z'
   */
  createdAt!: string;
}

export class SyncPaginationMetaDto {
  /**
   * Página actual.
   * @example 1
   */
  page!: number;

  /**
   * Cantidad de registros por página.
   * @example 20
   */
  limit!: number;

  /**
   * Total de registros encontrados.
   * @example 12
   */
  totalItems!: number;

  /**
   * Total de páginas disponibles.
   * @example 1
   */
  totalPages!: number;

  /**
   * Indica si existe una página anterior.
   * @example false
   */
  hasPreviousPage!: boolean;

  /**
   * Indica si existe una página siguiente.
   * @example false
   */
  hasNextPage!: boolean;
}

export class PaginatedHistorialSyncResponseDto {
  /**
   * Listado paginado de registros de sincronización offline.
   */
  items!: HistorialSyncItemDto[];

  /**
   * Metadatos de paginación.
   */
  meta!: SyncPaginationMetaDto;
}
