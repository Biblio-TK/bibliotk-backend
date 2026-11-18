import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  estadoMultaEnum,
  motivoMultaEnum,
  type EstadoMulta,
  type EstadoPrestamo,
  type MotivoMulta,
} from '../../../database/schema/multas-auditoria.schema';

export class UsuarioIdMultasParamDto {
  /**
   * ID del usuario a consultar.
   * @example '550e8400-e29b-41d4-a716-446655440000'
   */
  @IsUUID()
  usuarioId!: string;
}

export class FiltroMultasDto {
  /**
   * Número de página (inicia en 1).
   * @example 1
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  /**
   * Cantidad de registros por página (máximo 100).
   * @example 10
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 10;

  /**
   * Estado de la multa (PENDIENTE, PAGADA_EFECTIVO, CONDONADA).
   * @example 'PENDIENTE'
   */
  @IsOptional()
  @IsIn(estadoMultaEnum.enumValues)
  estado?: EstadoMulta;

  /**
   * Motivo de la multa (RETRASO, DANO_MATERIAL, PERDIDA_MATERIAL).
   * @example 'RETRASO'
   */
  @IsOptional()
  @IsIn(motivoMultaEnum.enumValues)
  motivo?: MotivoMulta;

  /**
   * Filtrar por ID de usuario.
   * @example '550e8400-e29b-41d4-a716-446655440000'
   */
  @IsOptional()
  @IsUUID()
  usuarioId?: string;

  /**
   * Búsqueda por nombre, apellidos o matrícula del lector.
   * @example '20260001'
   */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  busqueda?: string;
}

export class MultaLectorPublicoDto {
  /**
   * ID del lector.
   * @example '550e8400-e29b-41d4-a716-446655440000'
   */
  id!: string;

  /**
   * Nombre del lector.
   * @example 'Carlos Eduardo'
   */
  nombre!: string;

  /**
   * Apellidos del lector.
   * @example 'Ramírez Treviño'
   */
  apellidos!: string;

  /**
   * Nombre completo del lector.
   * @example 'Carlos Eduardo Ramírez Treviño'
   */
  nombreCompleto!: string;

  /**
   * Matrícula o identificador del lector.
   * @example '20260001'
   */
  matriculaOIdentificador!: string;

  /**
   * Correo electrónico del lector.
   * @example 'lector@bibliotk.utt.edu.mx'
   */
  email!: string;
}

export class MultaPrestamoResumenDto {
  /**
   * ID del préstamo asociado.
   * @example '770e8400-e29b-41d4-a716-446655440002'
   */
  id!: string;

  /**
   * Estado del préstamo.
   * @example 'VENCIDO'
   */
  estado!: EstadoPrestamo;

  /**
   * Fecha de préstamo.
   * @example '2026-11-01T18:00:00.000Z'
   */
  fechaPrestamo!: string;

  /**
   * Fecha límite de devolución.
   * @example '2026-11-15T18:00:00.000Z'
   */
  fechaLimite!: string;

  /**
   * Fecha real de devolución (null si no se ha devuelto).
   * @example null
   */
  fechaDevolucionReal!: string | null;
}

export class MultaMaterialResumenDto {
  /**
   * ID del ejemplar físico.
   * @example '880e8400-e29b-41d4-a716-446655440003'
   */
  ejemplarId!: string;

  /**
   * Código de inventario del ejemplar.
   * @example 'BTK-2026-CC0003'
   */
  codigoInventario!: string;

  /**
   * Signatura topográfica del ejemplar.
   * @example 'GENERAL'
   */
  signaturaTopografica!: string;

  /**
   * ID del libro.
   * @example '990e8400-e29b-41d4-a716-446655440004'
   */
  libroId!: string;

  /**
   * Título del libro.
   * @example 'Clean Code: Manual de desarrollo ágil de software'
   */
  titulo!: string;

  /**
   * Código ISBN del libro.
   * @example '9780132350884'
   */
  isbn!: string | null;
}

export class MultaDetalladaDto {
  /**
   * ID de la multa.
   * @example '550e8400-e29b-41d4-a716-446655440000'
   */
  id!: string;

  /**
   * ID del préstamo asociado.
   * @example '770e8400-e29b-41d4-a716-446655440002'
   */
  prestamoId!: string;

  /**
   * ID del usuario sancionado.
   * @example '550e8400-e29b-41d4-a716-446655440000'
   */
  usuarioId!: string;

  /**
   * Motivo de la multa (RETRASO, DANO_MATERIAL, PERDIDA_MATERIAL).
   * @example 'RETRASO'
   */
  motivo!: MotivoMulta;

  /**
   * Días de retraso contabilizados.
   * @example 3
   */
  diasRetraso!: number;

  /**
   * Monto de la multa en MXN.
   * @example 45.00
   */
  monto!: number;

  /**
   * Estado de la multa (PENDIENTE, PAGADA_EFECTIVO, CONDONADA).
   * @example 'PENDIENTE'
   */
  estado!: EstadoMulta;

  /**
   * ID del operador que gestionó el pago o la condonación.
   * @example null
   */
  gestionadaPorId!: string | null;

  /**
   * Folio del recibo de pago en efectivo.
   * @example 'EFEC-2026-000145'
   */
  folioReciboEfectivo!: string | null;

  /**
   * Motivo registrado en caso de condonación.
   * @example null
   */
  justificacionCondonacion!: string | null;

  /**
   * Fecha de pago o condonación.
   * @example null
   */
  fechaResolucion!: string | null;

  /**
   * Fecha de creación de la multa.
   * @example '2026-11-17T06:00:00.000Z'
   */
  createdAt!: string;

  /**
   * Fecha de última actualización.
   * @example '2026-11-17T06:00:00.000Z'
   */
  updatedAt!: string;

  /**
   * Datos del lector.
   */
  lector!: MultaLectorPublicoDto;

  /**
   * Datos del préstamo.
   */
  prestamo!: MultaPrestamoResumenDto;

  /**
   * Datos del ejemplar y libro.
   */
  material!: MultaMaterialResumenDto;
}

export class MetadatosPaginacionMultasDto {
  /**
   * Página actual.
   * @example 1
   */
  page!: number;

  /**
   * Registros por página.
   * @example 10
   */
  limit!: number;

  /**
   * Total de registros encontrados.
   * @example 15
   */
  totalItems!: number;

  /**
   * Total de páginas.
   * @example 2
   */
  totalPages!: number;

  /**
   * Indica si hay página anterior.
   * @example false
   */
  hasPreviousPage!: boolean;

  /**
   * Indica si hay página siguiente.
   * @example true
   */
  hasNextPage!: boolean;
}

export class PaginatedMultasResponseDto {
  /**
   * Lista de multas de la página actual.
   */
  items!: MultaDetalladaDto[];

  /**
   * Información de paginación.
   */
  meta!: MetadatosPaginacionMultasDto;
}

export class ResumenAdeudosUsuarioDto {
  /**
   * ID del usuario consultado.
   * @example '550e8400-e29b-41d4-a716-446655440000'
   */
  usuarioId!: string;

  /**
   * Cantidad de multas pendientes.
   * @example 1
   */
  multasPendientesCount!: number;

  /**
   * Monto total pendiente de pago en MXN.
   * @example 45.00
   */
  montoTotalPendiente!: number;

  /**
   * Indica si el usuario tiene bloqueo para nuevos préstamos por multas pendientes.
   * @example true
   */
  tieneBloqueoPorAdeudo!: boolean;

  /**
   * Lista de multas del usuario.
   */
  multas!: MultaDetalladaDto[];
}

export class ResultadoSincronizacionRetrasosDto {
  /**
   * Fecha y hora de ejecución.
   * @example '2026-11-17T22:25:00.000Z'
   */
  fechaEjecucion!: string;

  /**
   * Tarifa por día de retraso aplicada en MXN.
   * @example 15.00
   */
  tarifaDiariaAplicada!: number;

  /**
   * Total de préstamos vencidos revisados.
   * @example 2
   */
  prestamosVencidosProcesados!: number;

  /**
   * Préstamos que cambiaron de ACTIVO a VENCIDO.
   * @example 1
   */
  prestamosMarcadosVencidos!: number;

  /**
   * Multas nuevas creadas.
   * @example 1
   */
  multasCreadas!: number;

  /**
   * Multas pendientes actualizadas.
   * @example 1
   */
  multasActualizadas!: number;
}
