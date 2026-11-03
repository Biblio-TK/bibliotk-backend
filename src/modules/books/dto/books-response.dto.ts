import {
  estadoDisponibilidadCopiaEnum,
  estadoFisicoCopiaEnum,
  tipoAdquisicionEnum,
  type BookCopyRecord,
  type BookRecord,
  type EstadoDisponibilidadCopia,
  type EstadoFisicoCopia,
  type TipoAdquisicion,
} from '../../../database/schema/books.schema';
import type {
  IsbnLookupResult,
  IsbnMetadataSource,
  NormalizedBookMetadata,
} from '../interfaces/external-isbn.interface';
import type {
  CreatedBookBatchResult,
  InventoryBookItem,
} from '../repositories/books.repository';

export class BookMetadataDto implements NormalizedBookMetadata {
  /**
   * Código ISBN-10 o ISBN-13 normalizado.
   * @example '9780132350884'
   */
  isbn!: string;

  /**
   * Título completo del libro.
   * @example 'Clean Code: A Handbook of Agile Software Craftsmanship'
   */
  titulo!: string;

  /**
   * Autor o autores principales.
   * @example 'Robert C. Martin'
   */
  autor!: string;

  /**
   * Editorial de la edición.
   * @example 'Prentice Hall'
   */
  editorial!: string | null;

  /**
   * Género o categoría bibliográfica.
   * @example 'Ingeniería de Software'
   */
  genero!: string | null;

  /**
   * Año de publicación (4 dígitos).
   * @example 2008
   */
  anioPublicacion!: number | null;

  /**
   * URL de la imagen de portada del libro.
   * @example 'https://covers.openlibrary.org/b/isbn/9780132350884-L.jpg'
   */
  portadaUrl!: string | null;
}

export class IsbnLookupResponseDto implements IsbnLookupResult {
  /**
   * Indica si se encontraron metadatos para el ISBN consultado.
   * @example true
   */
  found!: boolean;

  /**
   * Origen de los metadatos encontrados ('LOCAL_DB', 'GOOGLE_BOOKS', 'OPEN_LIBRARY' o 'NONE').
   * @example 'GOOGLE_BOOKS'
   */
  source!: IsbnMetadataSource;

  /**
   * Código ISBN consultado sin guiones ni espacios.
   * @example '9780132350884'
   */
  isbn!: string;

  /**
   * UUID del libro si ya se encontraba registrado en el catálogo local, o null si proviene de API externa.
   * @example '550e8400-e29b-41d4-a716-446655440000'
   */
  existingBookId!: string | null;

  /**
   * Metadatos bibliográficos normalizados del libro, o null cuando found es false.
   */
  metadata!: BookMetadataDto | null;
}

export class BookDto implements BookRecord {
  /**
   * Identificador único UUID del título bibliográfico.
   * @example '550e8400-e29b-41d4-a716-446655440000'
   */
  id!: string;

  /**
   * Código ISBN-10 o ISBN-13 del libro (null en libros sin código de barras).
   * @example '9780132350884'
   */
  isbn!: string | null;

  /**
   * Título completo de la obra.
   * @example 'Clean Code: A Handbook of Agile Software Craftsmanship'
   */
  titulo!: string;

  /**
   * Autor o autores principales.
   * @example 'Robert C. Martin'
   */
  autor!: string;

  /**
   * Casa editorial.
   * @example 'Prentice Hall'
   */
  editorial!: string | null;

  /**
   * Género o categoría bibliográfica.
   * @example 'Ingeniería de Software'
   */
  genero!: string | null;

  /**
   * Año de publicación.
   * @example 2008
   */
  anioPublicacion!: number | null;

  /**
   * URL o ruta de la portada (incluye placeholder por defecto cuando no tiene portada externa).
   * @example '/assets/images/book-placeholder.webp'
   */
  portadaUrl!: string;

  /**
   * Fecha de registro inicial en el catálogo.
   */
  createdAt!: Date;

  /**
   * Fecha de última actualización del registro.
   */
  updatedAt!: Date;
}

export class BookCopyDto implements BookCopyRecord {
  /**
   * Identificador único UUID del ejemplar físico.
   * @example '660e8400-e29b-41d4-a716-446655440001'
   */
  id!: string;

  /**
   * UUID del libro al que pertenece el ejemplar.
   * @example '550e8400-e29b-41d4-a716-446655440000'
   */
  bookId!: string;

  /**
   * Código interno único de inventario generado automáticamente para etiqueta física.
   * @example 'BTK-2026-AB12CD'
   */
  codigoInterno!: string;

  /**
   * Modalidad de adquisición ('PURCHASE' o 'DONATION').
   * @example 'PURCHASE'
   */
  tipoAdquisicion: TipoAdquisicion = tipoAdquisicionEnum.enumValues[0];

  /**
   * Estado físico del ejemplar ('NEW', 'GOOD', 'FAIR', 'DAMAGED').
   * @example 'NEW'
   */
  estadoFisico: EstadoFisicoCopia = estadoFisicoCopiaEnum.enumValues[0];

  /**
   * Estado de disponibilidad ('AVAILABLE', 'LOANED', 'MAINTENANCE', 'LOST', 'RETIRED').
   * @example 'AVAILABLE'
   */
  estadoDisponibilidad: EstadoDisponibilidadCopia =
    estadoDisponibilidadCopiaEnum.enumValues[0];

  /**
   * Pasillo físico asignado en la biblioteca.
   * @example 'Pasillo A-2'
   */
  ubicacionPasillo!: string;

  /**
   * Estante o repisa asignada en la biblioteca.
   * @example 'Estante 4, Nivel B'
   */
  ubicacionEstante!: string;

  /**
   * Observaciones administrativas del ejemplar.
   * @example 'Adquisición anual 2026'
   */
  notasAdministrativas!: string | null;

  /**
   * Fecha de alta del ejemplar físico.
   */
  createdAt!: Date;

  /**
   * Fecha de última modificación del ejemplar físico.
   */
  updatedAt!: Date;
}

export class CreatedBookBatchResponseDto implements CreatedBookBatchResult {
  /**
   * Datos del título bibliográfico creado o reutilizado.
   */
  book!: BookDto;

  /**
   * Lista de ejemplares físicos creados en la transacción con sus códigos internos.
   */
  copies!: BookCopyDto[];

  /**
   * Indica si se reutilizó un registro existente en `books` con el mismo ISBN (true) o si se creó un nuevo título (false).
   * @example false
   */
  reusedExistingBook!: boolean;
}

export class InventoryBookItemDto extends BookDto implements InventoryBookItem {
  /**
   * Cantidad total de copias físicas registradas para este título.
   * @example 5
   */
  totalCopies!: number;

  /**
   * Cantidad de copias físicas disponibles actualmente para préstamo ('AVAILABLE').
   * @example 3
   */
  availableCopies!: number;

  /**
   * Cantidad de copias físicas actualmente en préstamo activo ('LOANED').
   * @example 2
   */
  loanedCopies!: number;

  /**
   * Cantidad de copias en mantenimiento, extraviadas o dadas de baja ('MAINTENANCE', 'LOST', 'RETIRED').
   * @example 0
   */
  unavailableCopies!: number;
}

export class PaginationMetadataDto {
  /**
   * Página actual consultada.
   * @example 1
   */
  page!: number;

  /**
   * Límite de registros por página.
   * @example 10
   */
  limit!: number;

  /**
   * Total de títulos que coinciden con los filtros aplicados.
   * @example 42
   */
  totalItems!: number;

  /**
   * Total de páginas disponibles.
   * @example 5
   */
  totalPages!: number;
}

export class PaginatedInventoryResponseDto {
  /**
   * Lista de libros con el resumen de disponibilidad de sus copias físicas.
   */
  data!: InventoryBookItemDto[];

  /**
   * Metadatos de paginación de la consulta.
   */
  meta!: PaginationMetadataDto;
}
