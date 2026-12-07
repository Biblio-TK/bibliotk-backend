import {
  estadoSolicitudAutoprestamoEnum,
  type EstadoSolicitudAutoprestamo,
} from '../../../database/schema/autoprestamo.schema';
import {
  estadoEjemplarEnum,
  type EstadoEjemplar,
} from '../../../database/schema/books.schema';
import {
  PrestamoDetalladoDto,
  PrestamoLectorResumenDto,
} from '../../prestamos/dto/prestamos-response.dto';

export class EjemplarSolicitudAutoprestamoDto {
  /**
   * Identificador UUID del registro detalle de solicitud.
   * @example '880e8400-e29b-41d4-a716-446655440001'
   */
  id!: string;

  /**
   * Identificador UUID del ejemplar físico solicitado.
   * @example '660e8400-e29b-41d4-a716-446655440001'
   */
  ejemplarId!: string;

  /**
   * Código de inventario único del ejemplar (`BTK-...`).
   * @example 'BTK-2026-CC0001'
   */
  codigoInventario!: string;

  /**
   * Signatura topográfica de localización.
   * @example 'QA76.73.C153 M37'
   */
  signaturaTopografica!: string;

  /**
   * Pasillo físico donde se ubica el ejemplar.
   * @example 'Pasillo A-1'
   */
  pasillo!: string;

  /**
   * Estante físico donde se ubica el ejemplar.
   * @example 'Estante 2'
   */
  estante!: string;

  /**
   * Estado actual del ejemplar físico en inventario.
   * @example 'DISPONIBLE'
   */
  estadoEjemplar: EstadoEjemplar = estadoEjemplarEnum.enumValues[0];

  /**
   * Identificador UUID del libro padre.
   * @example '550e8400-e29b-41d4-a716-446655440000'
   */
  libroId!: string;

  /**
   * Título de la obra bibliográfica.
   * @example 'Clean Code'
   */
  titulo!: string;

  /**
   * Autor o autores de la obra.
   * @example 'Robert C. Martin'
   */
  autor!: string;

  /**
   * Código ISBN-10 o ISBN-13 del libro.
   * @example '9780132350884'
   */
  isbn!: string | null;

  /**
   * URL o ruta pública de la portada del libro.
   * @example '/images/book-placeholder.svg'
   */
  portadaUrl!: string;

  /**
   * Indica si el ejemplar fue confirmado y autorizado en mostrador.
   * @example false
   */
  autorizado!: boolean;

  /**
   * Identificador UUID del préstamo creado al autorizar este ejemplar, o null si aún no se autoriza.
   * @example null
   */
  prestamoId!: string | null;
}

export class SolicitudAutoprestamoDetalladaDto {
  /**
   * Identificador único UUID de la solicitud de autopréstamo.
   * @example '770e8400-e29b-41d4-a716-446655440000'
   */
  id!: string;

  /**
   * Folio visible de ticket para validación en mostrador.
   * @example 'AP-A1B2C3D4'
   */
  folio!: string;

  /**
   * Estado del ciclo de vida de la solicitud ('PENDIENTE', 'AUTORIZADA', 'CANCELADA', 'EXPIRADA').
   * @example 'PENDIENTE'
   */
  estado: EstadoSolicitudAutoprestamo =
    estadoSolicitudAutoprestamoEnum.enumValues[0];

  /**
   * Fecha y hora límite (ISO 8601) antes de expirar automáticamente si no se autoriza.
   * @example '2026-12-06T23:30:00.000Z'
   */
  expiraEn!: string;

  /**
   * Fecha y hora de creación de la solicitud (ISO 8601).
   * @example '2026-12-06T23:00:00.000Z'
   */
  createdAt!: string;

  /**
   * Fecha y hora en que fue autorizada por un bibliotecario (ISO 8601), o null.
   * @example null
   */
  autorizadaEn!: string | null;

  /**
   * Fecha y hora en que fue cancelada (ISO 8601), o null.
   * @example null
   */
  canceladaEn!: string | null;

  /**
   * Motivo de cancelación si aplica.
   * @example null
   */
  motivoCancelacion!: string | null;

  /**
   * UUID del bibliotecario o administrador que autorizó la salida, o null si sigue pendiente.
   * @example null
   */
  bibliotecarioAutorizadorId!: string | null;

  /**
   * Resumen del lector solicitante.
   */
  lector!: PrestamoLectorResumenDto;

  /**
   * Lista de ejemplares físicos incluidos en la solicitud.
   */
  ejemplares!: EjemplarSolicitudAutoprestamoDto[];
}

export class ListaSolicitudesAutoprestamoResponseDto {
  /**
   * Listado de solicitudes de autopréstamo encontradas.
   */
  items!: SolicitudAutoprestamoDetalladaDto[];

  /**
   * Total de solicitudes retornadas.
   * @example 1
   */
  total!: number;
}

export class ResultadoAutorizacionAutoprestamoDto {
  /**
   * Solicitud de autopréstamo actualizada a estado AUTORIZADA.
   */
  solicitud!: SolicitudAutoprestamoDetalladaDto;

  /**
   * Préstamos activos generados tras la autorización del bibliotecario.
   */
  prestamos!: PrestamoDetalladoDto[];
}
