import { ApiProperty } from '@nestjs/swagger';
import {
  estadoEjemplarEnum,
  formatoMaterialEnum,
  tipoAdquisicionEnum,
  type EjemplarRecord,
  type EstadoEjemplar,
  type FormatoMaterial,
  type TipoAdquisicion,
} from '../../../database/schema/books.schema';
import type {
  IsbnLookupResult,
  IsbnMetadataSource,
  NormalizedBookMetadata,
} from '../interfaces/external-isbn.interface';
import type {
  BookLocationsResult,
  BookSummaryRecord,
  CreatedBookBatchResult,
  InventoryBookItem,
  PhysicalLocationItem,
} from '../repositories/books.repository';

export class BookMetadataDto implements NormalizedBookMetadata {
  /**
   * Código ISBN-10 o ISBN-13 normalizado.
   * @example '9780132350884'
   */
  isbn!: string;

  /**
   * Título principal del libro (`libros.titulo`).
   * @example 'Clean Code'
   */
  titulo!: string;

  /**
   * Subtítulo complementario del libro (`libros.subtitulo`).
   * @example 'A Handbook of Agile Software Craftsmanship'
   */
  subtitulo!: string | null;

  /**
   * Autor o autores principales (`autores.nombre_completo`).
   * @example 'Robert C. Martin'
   */
  autor!: string;

  /**
   * Editorial de la edición (`libros.editorial`).
   * @example 'Prentice Hall'
   */
  editorial!: string | null;

  /**
   * Categoría temática (`categorias.nombre`).
   * @example 'Tecnología'
   */
  categoria!: string | null;

  /**
   * Año de publicación (`libros.anio_publicacion`).
   * @example 2008
   */
  anioPublicacion!: number | null;

  /**
   * Idioma principal del libro (`libros.idioma`).
   * @example 'Español'
   */
  idioma!: string | null;

  /**
   * Cantidad total de páginas (`libros.numero_paginas`).
   * @example 464
   */
  numeroPaginas!: number | null;

  /**
   * Sinopsis o descripción del libro (`libros.descripcion`).
   * @example 'Manual de desarrollo ágil y código limpio.'
   */
  descripcion!: string | null;

  /**
   * URL de la imagen de portada del libro (`libros.portada_url`).
   * @example 'https://covers.openlibrary.org/b/isbn/9780132350884-L.jpg'
   */
  portadaUrl!: string | null;

  /**
   * Costo estimado de reposición registrado en catálogo local (`libros.costo_estimado`).
   * @example '450.00'
   */
  costoEstimado?: string | null;
}

export class IsbnLookupResponseDto implements IsbnLookupResult {
  /**
   * Indica si se encontraron metadatos para el ISBN consultado.
   * @example true
   */
  found!: boolean;

  /**
   * Origen de los metadatos encontrados ('LOCAL_DB', 'GOOGLE_BOOKS', 'OPEN_LIBRARY', 'CROSSREF' o 'NONE').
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

export class BookDto implements BookSummaryRecord {
  /**
   * Identificador único UUID de la obra bibliográfica (`libros.id`).
   * @example '550e8400-e29b-41d4-a716-446655440000'
   */
  id!: string;

  /**
   * Código ISBN-10 o ISBN-13 del libro (`libros.isbn`).
   * @example '9780132350884'
   */
  isbn!: string | null;

  /**
   * Título principal de la obra (`libros.titulo`).
   * @example 'Clean Code'
   */
  titulo!: string;

  /**
   * Subtítulo complementario del libro (`libros.subtitulo`).
   * @example 'A Handbook of Agile Software Craftsmanship'
   */
  subtitulo!: string | null;

  /**
   * Autor o autores asociados (`autores.nombre_completo`).
   * @example 'Robert C. Martin'
   */
  autor!: string;

  /**
   * Casa editorial (`libros.editorial`).
   * @example 'Prentice Hall'
   */
  editorial!: string | null;

  /**
   * Año de publicación (`libros.anio_publicacion`).
   * @example 2008
   */
  anioPublicacion!: number | null;

  /**
   * Número o nombre de la edición (`libros.edicion`).
   * @example '1ra Edición'
   */
  edicion!: string | null;

  /**
   * Idioma principal del material (`libros.idioma`).
   * @example 'Español'
   */
  idioma!: string | null;

  /**
   * Cantidad total de páginas (`libros.numero_paginas`).
   * @example 464
   */
  numeroPaginas!: number | null;

  /**
   * Sinopsis o resumen del contenido (`libros.descripcion`).
   * @example 'Manual de buenas prácticas de desarrollo ágil.'
   */
  descripcion!: string | null;

  /**
   * Enlace a la imagen de portada (`libros.portada_url`).
   * @example '/images/book-placeholder.svg'
   */
  portadaUrl!: string;

  /**
   * Tipo de material (`libros.formato`: 'FISICO' o 'DIGITAL').
   * @example 'FISICO'
   */
  formato: FormatoMaterial = formatoMaterialEnum.enumValues[0];

  /**
   * Enlace de acceso o descarga para recursos digitales (`libros.url_recurso_digital`).
   * @example null
   */
  urlRecursoDigital!: string | null;

  /**
   * ID de la categoría temática asignada (`libros.categoria_id`).
   * @example 1
   */
  categoriaId!: number | null;

  /**
   * Nombre de la categoría temática asignada (`categorias.nombre`).
   * @example 'Tecnología'
   */
  categoria!: string | null;

  /**
   * Costo estimado de reposición por libro (`libros.costo_estimado`).
   * @example '450.00'
   */
  costoEstimado!: string | null;

  /**
   * Indica si los metadatos provinieron de la API externa (`libros.extraido_de_api`).
   * @example true
   */
  extraidoDeApi!: boolean;

  /**
   * UUID del bibliotecario o administrador que dio de alta la ficha (`libros.registrado_por_id`).
   * @example null
   */
  registradoPorId!: string | null;

  /**
   * Fecha de registro inicial del libro (`libros.created_at`).
   */
  createdAt!: Date;

  /**
   * Fecha de última modificación de la ficha (`libros.updated_at`).
   */
  updatedAt!: Date;
}

export class BookCopyDto implements EjemplarRecord {
  /**
   * Identificador único UUID del ejemplar físico.
   * @example '660e8400-e29b-41d4-a716-446655440001'
   */
  id!: string;

  /**
   * UUID del libro al que pertenece el ejemplar (`ejemplares.libro_id`).
   * @example '550e8400-e29b-41d4-a716-446655440000'
   */
  libroId!: string;

  /**
   * Código de inventario único generado automáticamente para etiqueta física (`ejemplares.codigo_inventario`).
   * @example 'BTK-2026-AB12CD'
   */
  codigoInventario!: string;

  /**
   * Signatura topográfica de clasificación bibliotecaria (`ejemplares.signatura_topografica`).
   * @example 'QA76.73.C153 M37'
   */
  signaturaTopografica!: string;

  /**
   * Pasillo físico asignado en la biblioteca (`ejemplares.pasillo`).
   * @example 'Pasillo A-2'
   */
  pasillo!: string;

  /**
   * Estante o mueble asignado en la biblioteca (`ejemplares.estante`).
   * @example 'Estante 4'
   */
  estante!: string;

  /**
   * Nivel o fila de la repisa (`ejemplares.nivel_repisa`).
   * @example 'Nivel B'
   */
  nivelRepisa!: string | null;

  /**
   * Modalidad de adquisición ('COMPRA', 'DONACION' u 'OTRO').
   * @example 'COMPRA'
   */
  adquisicion: TipoAdquisicion = tipoAdquisicionEnum.enumValues[0];

  /**
   * Fecha de adquisición del ejemplar (`ejemplares.fecha_adquisicion`).
   * @example '2026-11-04'
   */
  fechaAdquisicion!: string;

  /**
   * Costo estimado o avalúo del ejemplar (`ejemplares.costo_estimado`).
   * @example '450.00'
   */
  costoEstimado!: string | null;

  /**
   * Donador o proveedor del ejemplar (`ejemplares.donador_o_proveedor`).
   * @example 'Prentice Hall'
   */
  donadorOProveedor!: string | null;

  /**
   * Estado de disponibilidad ('DISPONIBLE', 'PRESTADO', 'SOLO_SALA', 'EN_REPARACION', 'EXTRAVIADO', 'BAJA').
   * @example 'DISPONIBLE'
   */
  estado: EstadoEjemplar = estadoEjemplarEnum.enumValues[0];

  /**
   * Observaciones sobre la condición física del ejemplar (`ejemplares.observaciones_condicion`).
   * @example 'Adquisición anual 2026'
   */
  observacionesCondicion!: string | null;

  /**
   * UUID del personal que inventarió el ejemplar (`ejemplares.registrado_por_id`).
   * @example null
   */
  registradoPorId!: string | null;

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
   * Datos de la ficha bibliográfica creada o reutilizada (`libros`).
   */
  book!: BookDto;

  /**
   * Lista de ejemplares físicos creados en la transacción con sus códigos de inventario (`ejemplares`).
   */
  copies!: BookCopyDto[];

  /**
   * Indica si se reutilizó un registro existente en `libros` con el mismo ISBN (true) o si se creó un nuevo título (false).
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
   * Cantidad de copias físicas disponibles actualmente para préstamo ('DISPONIBLE').
   * @example 3
   */
  availableCopies!: number;

  /**
   * Cantidad de copias físicas actualmente en préstamo activo ('PRESTADO').
   * @example 2
   */
  loanedCopies!: number;

  /**
   * Cantidad de copias en consulta de sala, reparación, extraviadas o dadas de baja ('SOLO_SALA', 'EN_REPARACION', 'EXTRAVIADO', 'BAJA').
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

export class BookCopiesAdminResponseDto {
  /**
   * Ficha bibliográfica del libro consultado.
   */
  book!: BookDto;

  /**
   * Listado completo de ejemplares físicos del título, incluyendo estado BAJA, EXTRAVIADO y datos administrativos.
   */
  copies!: BookCopyDto[];
}

export class RetireBookResponseDto {
  /**
   * Ficha bibliográfica dada de baja.
   */
  book!: BookDto;

  /**
   * Cantidad de ejemplares físicos actualizados a estado BAJA.
   * @example 3
   */
  ejemplaresDadosDeBaja!: number;
}

export class PhysicalLocationItemDto implements PhysicalLocationItem {
  /**
   * Nombre del pasillo físico normalizado (`ejemplares.pasillo`).
   * @example 'Pasillo A-1'
   */
  pasillo!: string;

  /**
   * Identificador del estante dentro del pasillo (`ejemplares.estante`).
   * @example 'Estante 2'
   */
  estante!: string;

  /**
   * Nivel o fila de la repisa cuando existe (`ejemplares.nivel_repisa`).
   * @example 'Nivel B'
   */
  nivelRepisa!: string | null;

  /**
   * Cantidad de ejemplares ubicados en esa combinación exacta.
   * @example 4
   */
  totalEjemplares!: number;
}

export class BookLocationsResponseDto implements BookLocationsResult {
  /**
   * Lista ordenada y sin duplicados de pasillos registrados.
   * @example ['Pasillo A-1', 'Pasillo B-3']
   */
  pasillos!: string[];

  /**
   * Lista global ordenada y sin duplicados de estantes registrados.
   * @example ['Estante 1', 'Estante 2']
   */
  estantes!: string[];

  /**
   * Mapa de estantes únicos agrupados por pasillo.
   */
  @ApiProperty({
    type: 'object',
    additionalProperties: {
      type: 'array',
      items: { type: 'string' },
    },
    example: { 'Pasillo A-1': ['Estante 1', 'Estante 2'] },
  })
  estantesPorPasillo!: Record<string, string[]>;

  /**
   * Lista ordenada y sin duplicados de niveles/repisas no vacíos.
   * @example ['Nivel A', 'Nivel B']
   */
  niveles!: string[];

  /**
   * Combinaciones distintas de pasillo, estante y nivel ordenadas alfabéticamente.
   */
  ubicaciones!: PhysicalLocationItemDto[];
}
