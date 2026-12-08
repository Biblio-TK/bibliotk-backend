import type { EstadoEjemplar } from '../../../database/schema/books.schema';
import type {
  EstadoMulta,
  EstadoPrestamo,
  MotivoMulta,
} from '../../../database/schema/circulacion.schema';

export type EstatusVigenciaPrestamo =
  'EN_TIEMPO' | 'POR_VENCER' | 'VENCIDO' | 'DEVUELTO';

export class PrestamoLectorResumenDto {
  /**
   * Identificador UUID del lector.
   * @example '550e8400-e29b-41d4-a716-446655440000'
   */
  id!: string;

  /**
   * Matrícula escolar o identificador institucional del lector.
   * @example '20260001'
   */
  matriculaOIdentificador!: string;

  /**
   * Nombre completo del lector.
   * @example 'Carlos Eduardo Ramírez Treviño'
   */
  nombreCompleto!: string;

  /**
   * Correo electrónico del lector.
   * @example 'lector@bibliotk.utt.edu.mx'
   */
  email!: string;

  /**
   * Carrera o área de adscripción del lector.
   * @example 'Ingeniería en Desarrollo y Gestión de Software'
   */
  carreraOArea!: string | null;
}

export class PrestamoEjemplarResumenDto {
  /**
   * Identificador UUID del ejemplar físico.
   * @example '660e8400-e29b-41d4-a716-446655440001'
   */
  id!: string;

  /**
   * Código de inventario único adherido al ejemplar.
   * @example 'BTK-2026-CC0001'
   */
  codigoInventario!: string;

  /**
   * Signatura topográfica del ejemplar.
   * @example 'QA76.73.C153 M37'
   */
  signaturaTopografica!: string;

  /**
   * Pasillo físico de ubicación.
   * @example 'Pasillo A-1'
   */
  pasillo!: string;

  /**
   * Estante o anaquel físico de ubicación.
   * @example 'Estante 2'
   */
  estante!: string;

  /**
   * Estado actual del ejemplar físico.
   * @example 'PRESTADO'
   */
  estado!: EstadoEjemplar;

  /**
   * Identificador UUID de la ficha bibliográfica (libro).
   * @example '770e8400-e29b-41d4-a716-446655440002'
   */
  libroId!: string;

  /**
   * Título de la obra bibliográfica.
   * @example 'Clean Code: Manual de desarrollo ágil de software'
   */
  titulo!: string;

  /**
   * Autor(es) de la obra.
   * @example 'Robert C. Martin'
   */
  autor!: string;

  /**
   * Código ISBN-10 o ISBN-13 del libro.
   * @example '9780132350884'
   */
  isbn!: string | null;

  /**
   * URL de la imagen de portada del libro.
   * @example 'https://covers.openlibrary.org/b/isbn/9780132350884-L.jpg'
   */
  portadaUrl!: string;
}

export class MultaGeneradaResumenDto {
  /**
   * Identificador único UUID de la multa.
   * @example '880e8400-e29b-41d4-a716-446655440003'
   */
  id!: string;

  /**
   * Motivo que originó la sanción económica.
   * @example 'RETRASO'
   */
  motivo!: MotivoMulta;

  /**
   * Días naturales de demora contabilizados.
   * @example 3
   */
  diasRetraso!: number;

  /**
   * Monto económico del cargo en MXN.
   * @example 45
   */
  monto!: number;

  /**
   * Estado actual de la multa.
   * @example 'PENDIENTE'
   */
  estado!: EstadoMulta;
}

export class PrestamoDetalladoDto {
  /**
   * Identificador único UUID del préstamo.
   * @example '550e8400-e29b-41d4-a716-446655440000'
   */
  id!: string;

  /**
   * Estado transaccional del préstamo.
   * @example 'ACTIVO'
   */
  estado!: EstadoPrestamo;

  /**
   * Etiqueta de seguimiento visual para la interfaz ("EN_TIEMPO", "POR_VENCER", "VENCIDO", "DEVUELTO").
   * @example 'EN_TIEMPO'
   */
  estatusVigencia!: EstatusVigenciaPrestamo;

  /**
   * Fecha y hora en que se registró la salida del ejemplar (ISO 8601).
   * @example '2026-11-10T18:00:00.000Z'
   */
  fechaPrestamo!: string;

  /**
   * Fecha y hora máxima autorizada para devolver el ejemplar sin sanción (ISO 8601).
   * @example '2026-11-24T18:00:00.000Z'
   */
  fechaLimite!: string;

  /**
   * Fecha y hora real de devolución en mostrador (ISO 8601) o null si continúa en préstamo.
   * @example null
   */
  fechaDevolucionReal!: string | null;

  /**
   * Días restantes antes del vencimiento (0 si ya venció o fue devuelto).
   * @example 14
   */
  diasRestantes!: number;

  /**
   * Días naturales de retraso acumulados (0 si está en tiempo).
   * @example 0
   */
  diasRetraso!: number;

  /**
   * Número de renovaciones utilizadas en este préstamo.
   * @example 0
   */
  renovacionesUsadas!: number;

  /**
   * Número de renovaciones restantes disponibles para este préstamo.
   * @example 1
   */
  renovacionesDisponibles!: number;

  /**
   * Indica si el préstamo puede renovarse en este momento (estado ACTIVO, dentro de los últimos 3 días previos al vencimiento y con renovaciones disponibles).
   * @example false
   */
  puedeRenovarse!: boolean;

  /**
   * Fecha y hora (ISO 8601) a partir de la cual se habilita la ventana de renovación (3 días antes de `fechaLimite`), o null si ya venció, finalizó o agotó renovaciones.
   * @example '2026-11-21T18:00:00.000Z'
   */
  fechaHabilitacionRenovacion!: string | null;

  /**
   * Explicación legible de por qué el préstamo no es renovable actualmente, o null cuando `puedeRenovarse` es true.
   * @example 'Disponible a partir del 21/11/2026 (últimos 3 días previos al vencimiento).'
   */
  motivoNoRenovable!: string | null;

  /**
   * Indica si el ejemplar presentó daños físicos al momento de su devolución.
   * @example false
   */
  devueltoConDanos!: boolean;

  /**
   * Notas registradas por el bibliotecario durante la inspección física de devolución.
   * @example null
   */
  notasDevolucion!: string | null;

  /**
   * Indica si el préstamo fue originado en modo offline desde IndexedDB.
   * @example false
   */
  creadoOffline!: boolean;

  /**
   * UUID del bibliotecario que registró la salida (null si fue en kiosco de autopréstamo).
   * @example '550e8400-e29b-41d4-a716-446655440000'
   */
  bibliotecarioSalidaId!: string | null;

  /**
   * UUID del bibliotecario que inspeccionó y recibió el ejemplar en la devolución.
   * @example null
   */
  bibliotecarioRecepcionId!: string | null;

  /**
   * Información resumida del lector titular del préstamo.
   */
  lector!: PrestamoLectorResumenDto;

  /**
   * Información resumida del ejemplar físico y su ficha bibliográfica.
   */
  ejemplar!: PrestamoEjemplarResumenDto;
}

export class ResultadoDevolucionDto {
  /**
   * Datos actualizados del préstamo devuelto.
   */
  prestamo!: PrestamoDetalladoDto;

  /**
   * Lista de multas generadas automáticamente durante la devolución (por retraso o daño físico).
   */
  multasGeneradas!: MultaGeneradaResumenDto[];

  /**
   * Mensaje descriptivo del resultado de la inspección y recepción.
   * @example 'Devolución registrada en tiempo y sin daños físicos. El ejemplar ha quedado DISPONIBLE.'
   */
  mensajeResumen!: string;
}

export class PanelLectorPrestamosDto {
  /**
   * Límite máximo de libros simultáneos autorizados para el lector.
   * @example 3
   */
  cupoMaximo!: number;

  /**
   * Cantidad de libros actualmente en posesión del lector (ACTIVOS o VENCIDOS).
   * @example 2
   */
  prestamosActivosCount!: number;

  /**
   * Cantidad de préstamos activos próximos a vencer (3 días o menos).
   * @example 1
   */
  proximosAVencerCount!: number;

  /**
   * Cantidad de préstamos vencidos no devueltos.
   * @example 0
   */
  vencidosCount!: number;

  /**
   * Monto económico total de multas pendientes de pago en MXN.
   * @example 0
   */
  multasPendientesTotal!: number;

  /**
   * Listado de préstamos vigentes (ACTIVOS y VENCIDOS) del lector.
   */
  prestamosActivos!: PrestamoDetalladoDto[];

  /**
   * Historial completo de préstamos ya devueltos por el lector.
   */
  historialLectura!: PrestamoDetalladoDto[];
}

export class KpisCirculacionDto {
  /**
   * Total de préstamos que se encuentran actualmente fuera de estantería (ACTIVOS o VENCIDOS).
   * @example 12
   */
  prestamosActivos!: number;

  /**
   * Préstamos activos cuya fecha límite vence el día de hoy o en las próximas 24 horas.
   * @example 2
   */
  porVencerHoy!: number;

  /**
   * Préstamos con plazo vencido pendientes de devolución.
   * @example 1
   */
  vencidos!: number;

  /**
   * Salidas de material registradas durante el día en curso.
   * @example 5
   */
  prestadosHoy!: number;

  /**
   * Devoluciones manuales procesadas durante el día en curso.
   * @example 4
   */
  devueltosHoy!: number;
}

export class MetadatosPaginacionPrestamosDto {
  /**
   * Página actual consultada.
   * @example 1
   */
  page!: number;

  /**
   * Límite de elementos por página.
   * @example 10
   */
  limit!: number;

  /**
   * Total de registros que coinciden con los criterios de búsqueda.
   * @example 25
   */
  totalItems!: number;

  /**
   * Total de páginas disponibles.
   * @example 3
   */
  totalPages!: number;

  /**
   * Indica si existe una página previa.
   * @example false
   */
  hasPreviousPage!: boolean;

  /**
   * Indica si existe una página siguiente.
   * @example true
   */
  hasNextPage!: boolean;
}

export class PreviewEjemplarPrestamoDto {
  /**
   * Identificador UUID del ejemplar físico disponible.
   * @example '660e8400-e29b-41d4-a716-446655440001'
   */
  ejemplarId!: string;

  /**
   * Identificador UUID de la ficha bibliográfica (libro).
   * @example '770e8400-e29b-41d4-a716-446655440002'
   */
  libroId!: string;

  /**
   * Título de la obra bibliográfica.
   * @example 'Clean Code: Manual de desarrollo ágil de software'
   */
  titulo!: string;

  /**
   * Lista de autores de la obra bibliográfica.
   * @example ['Robert C. Martin']
   */
  autores!: string[];

  /**
   * Código ISBN-10 o ISBN-13 del libro, si cuenta con uno registrado.
   * @example '9780132350884'
   */
  isbn!: string | null;

  /**
   * URL pública de la imagen de portada del libro.
   * @example 'https://covers.openlibrary.org/b/isbn/9780132350884-L.jpg'
   */
  portadaUrl!: string;

  /**
   * Código de inventario único adherido al ejemplar físico disponible.
   * @example 'BTK-2026-CC0001'
   */
  codigoInventario!: string;

  /**
   * Signatura topográfica del ejemplar.
   * @example 'QA76.73.C153 M37'
   */
  signaturaTopografica!: string;

  /**
   * Pasillo físico de ubicación del ejemplar.
   * @example 'Pasillo A-1'
   */
  pasillo!: string;

  /**
   * Estante o anaquel físico de ubicación del ejemplar.
   * @example 'Estante 2'
   */
  estante!: string;

  /**
   * Nivel de repisa donde se encuentra el ejemplar, si está especificado.
   * @example 'Nivel 1'
   */
  nivelRepisa!: string | null;

  /**
   * Estado operativo actual del ejemplar físico.
   * @example 'DISPONIBLE'
   */
  estado!: EstadoEjemplar;

  /**
   * Indica si el ejemplar está disponible para préstamo a domicilio / autopréstamo.
   * @example true
   */
  disponibleParaPrestamo!: boolean;
}

export class PaginatedPrestamosResponseDto {
  /**
   * Arreglo de préstamos detallados para la página solicitada.
   */
  items!: PrestamoDetalladoDto[];

  /**
   * Metadatos de paginación.
   */
  meta!: MetadatosPaginacionPrestamosDto;
}
