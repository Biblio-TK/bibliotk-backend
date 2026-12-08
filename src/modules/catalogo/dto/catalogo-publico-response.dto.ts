import type { FormatoMaterial } from '../../../database/schema/books.schema';
import type {
  AutorDetalleCatalogoInterface,
  AutorResumenCatalogoInterface,
  CategoriaCatalogoInterface,
  CategoriaResumenLibroInterface,
  DisponibilidadTiempoRealInterface,
  EjemplarPublicoDetalleInterface,
  EstadoEjemplarOperativoPublico,
  EtiquetaDisponibilidad,
  FichaDetalladaLibroInterface,
  LibroRecomendadoInterface,
  MetadatosPaginacionCatalogoInterface,
  MotivoRecomendacionLector,
  MotivoRecomendacionLibro,
  RespuestaPaginadaCatalogoInterface,
  TarjetaLibroCatalogoInterface,
  UbicacionTopograficaPublicaInterface,
} from '../interfaces/catalogo-publico.interface';

export class CategoriaCatalogoDto implements CategoriaCatalogoInterface {
  /**
   * ID de la categoría.
   * @example 1
   */
  id!: number;

  /**
   * Nombre de la categoría temática.
   * @example 'Ingeniería de Software'
   */
  nombre!: string;

  /**
   * Descripción de los temas que abarca la categoría.
   * @example 'Libros sobre desarrollo, arquitectura y calidad de software.'
   */
  descripcion!: string | null;

  /**
   * Cantidad total de libros registrados en esta categoría.
   * @example 14
   */
  totalLibros!: number;
}

export class CategoriaResumenLibroDto implements CategoriaResumenLibroInterface {
  /**
   * ID de la categoría.
   * @example 1
   */
  id!: number;

  /**
   * Nombre de la categoría.
   * @example 'Ingeniería de Software'
   */
  nombre!: string;

  /**
   * Descripción de la categoría.
   * @example 'Libros sobre desarrollo y arquitectura de software.'
   */
  descripcion!: string | null;
}

export class AutorResumenCatalogoDto implements AutorResumenCatalogoInterface {
  /**
   * ID del autor.
   * @example 1
   */
  id!: number;

  /**
   * Nombre completo del autor.
   * @example 'Robert C. Martin'
   */
  nombreCompleto!: string;

  /**
   * Indica si es el autor principal de la obra.
   * @example true
   */
  esAutorPrincipal!: boolean;
}

export class AutorDetalleCatalogoDto
  extends AutorResumenCatalogoDto
  implements AutorDetalleCatalogoInterface
{
  /**
   * Reseña biográfica del autor.
   * @example 'Ingeniero de software y autor especializado en código limpio.'
   */
  biografia!: string | null;
}

export class DisponibilidadTiempoRealDto implements DisponibilidadTiempoRealInterface {
  /**
   * Total de ejemplares operativos del libro (excluye bajas y extravíos).
   * @example 3
   */
  copiasTotales!: number;

  /**
   * Cantidad de ejemplares listos para préstamo a domicilio.
   * @example 2
   */
  copiasDisponibles!: number;

  /**
   * Cantidad de ejemplares reservados para lectura en sala.
   * @example 0
   */
  copiasSoloSala!: number;

  /**
   * Cantidad de ejemplares prestados actualmente.
   * @example 1
   */
  copiasPrestadas!: number;

  /**
   * Cantidad de ejemplares en reparación o mantenimiento físico.
   * @example 0
   */
  copiasEnReparacion!: number;

  /**
   * Etiqueta de disponibilidad para mostrar en pantalla ('DISPONIBLE_AHORA', 'PRESTAMO_EN_SALA', 'NO_DISPONIBLE').
   * @example 'DISPONIBLE_AHORA'
   */
  etiquetaDisponibilidad!: EtiquetaDisponibilidad;
}

export class UbicacionTopograficaPublicaDto implements UbicacionTopograficaPublicaInterface {
  /**
   * Pasillo donde se encuentra el ejemplar.
   * @example 'Pasillo A-1'
   */
  pasillo!: string;

  /**
   * Estante o mueble donde se ubica el ejemplar.
   * @example 'Estante 2'
   */
  estante!: string;

  /**
   * Nivel o fila de la repisa.
   * @example 'Repisa 3'
   */
  nivelRepisa!: string | null;

  /**
   * Código de clasificación topográfica.
   * @example 'QA76.73.C153 M37'
   */
  signaturaTopografica!: string;
}

export class EjemplarPublicoDetalleDto implements EjemplarPublicoDetalleInterface {
  /**
   * ID único del ejemplar físico.
   * @example '660e8400-e29b-41d4-a716-446655440001'
   */
  id!: string;

  /**
   * Código de barras o número de inventario del ejemplar.
   * @example 'BTK-2026-CC0001'
   */
  codigoInventario!: string;

  /**
   * Código de clasificación topográfica.
   * @example 'QA76.73.C153 M37'
   */
  signaturaTopografica!: string;

  /**
   * Pasillo físico de ubicación.
   * @example 'Pasillo A-1'
   */
  pasillo!: string;

  /**
   * Estante o anaquel físico.
   * @example 'Estante 2'
   */
  estante!: string;

  /**
   * Nivel o fila de repisa.
   * @example 'Repisa 3'
   */
  nivelRepisa!: string | null;

  /**
   * Estado actual del ejemplar ('DISPONIBLE', 'PRESTADO', 'SOLO_SALA', 'EN_REPARACION').
   * @example 'DISPONIBLE'
   */
  estado!: EstadoEjemplarOperativoPublico;
}

export class TarjetaLibroCatalogoDto implements TarjetaLibroCatalogoInterface {
  /**
   * ID único del libro.
   * @example '550e8400-e29b-41d4-a716-446655440000'
   */
  id!: string;

  /**
   * Código ISBN-10 o ISBN-13 del libro.
   * @example '9780132350884'
   */
  isbn!: string | null;

  /**
   * Título principal de la obra.
   * @example 'Clean Code: Manual de desarrollo ágil de software'
   */
  titulo!: string;

  /**
   * Subtítulo complementario.
   * @example null
   */
  subtitulo!: string | null;

  /**
   * Editorial de publicación.
   * @example 'Prentice Hall'
   */
  editorial!: string | null;

  /**
   * Año de publicación.
   * @example 2008
   */
  anioPublicacion!: number | null;

  /**
   * Edición de la obra.
   * @example '1ra Edición'
   */
  edicion!: string | null;

  /**
   * Idioma principal del libro.
   * @example 'Español'
   */
  idioma!: string | null;

  /**
   * Cantidad total de páginas.
   * @example 464
   */
  numeroPaginas!: number | null;

  /**
   * Sinopsis o resumen del contenido.
   * @example 'Guía práctica para escribir código limpio y mantenible.'
   */
  descripcion!: string | null;

  /**
   * URL de la portada del libro (usa imagen por defecto si no tiene portada).
   * @example 'https://covers.openlibrary.org/b/isbn/9780132350884-L.jpg'
   */
  portadaUrl!: string;

  /**
   * Formato del material ('FISICO' o 'DIGITAL').
   * @example 'FISICO'
   */
  formato!: FormatoMaterial;

  /**
   * Enlace de acceso cuando el libro es digital.
   * @example null
   */
  urlRecursoDigital!: string | null;

  /**
   * ID de la categoría asignada.
   * @example 1
   */
  categoriaId!: number | null;

  /**
   * Información de la categoría del libro.
   */
  categoria!: CategoriaResumenLibroDto | null;

  /**
   * Lista de autores ordenados empezando por el autor principal.
   */
  autores!: AutorResumenCatalogoDto[];

  /**
   * Resumen de disponibilidad en tiempo real.
   */
  disponibilidad!: DisponibilidadTiempoRealDto;

  /**
   * Ubicaciones físicas disponibles en estantería.
   */
  ubicacionesDisponibles!: UbicacionTopograficaPublicaDto[];
}

export class FichaDetalladaLibroDto implements FichaDetalladaLibroInterface {
  /**
   * ID único del libro.
   * @example '550e8400-e29b-41d4-a716-446655440000'
   */
  id!: string;

  /**
   * Código ISBN del libro.
   * @example '9780132350884'
   */
  isbn!: string | null;

  /**
   * Título principal del libro.
   * @example 'Clean Code: Manual de desarrollo ágil de software'
   */
  titulo!: string;

  /**
   * Subtítulo del libro.
   * @example null
   */
  subtitulo!: string | null;

  /**
   * Editorial de publicación.
   * @example 'Prentice Hall'
   */
  editorial!: string | null;

  /**
   * Año de publicación.
   * @example 2008
   */
  anioPublicacion!: number | null;

  /**
   * Edición del libro.
   * @example '1ra Edición'
   */
  edicion!: string | null;

  /**
   * Idioma del libro.
   * @example 'Español'
   */
  idioma!: string | null;

  /**
   * Número de páginas.
   * @example 464
   */
  numeroPaginas!: number | null;

  /**
   * Sinopsis del libro.
   * @example 'Guía práctica para escribir código limpio y mantenible.'
   */
  descripcion!: string | null;

  /**
   * URL de la portada del libro.
   * @example 'https://covers.openlibrary.org/b/isbn/9780132350884-L.jpg'
   */
  portadaUrl!: string;

  /**
   * Formato del libro ('FISICO' o 'DIGITAL').
   * @example 'FISICO'
   */
  formato!: FormatoMaterial;

  /**
   * Enlace al recurso digital cuando aplica.
   * @example null
   */
  urlRecursoDigital!: string | null;

  /**
   * ID de la categoría asignada.
   * @example 1
   */
  categoriaId!: number | null;

  /**
   * Datos de la categoría.
   */
  categoria!: CategoriaResumenLibroDto | null;

  /**
   * Autores del libro con su biografía.
   */
  autores!: AutorDetalleCatalogoDto[];

  /**
   * Resumen de disponibilidad en tiempo real.
   */
  disponibilidad!: DisponibilidadTiempoRealDto;

  /**
   * Ubicaciones físicas disponibles.
   */
  ubicacionesDisponibles!: UbicacionTopograficaPublicaDto[];

  /**
   * Lista de ejemplares operativos con su ubicación exacta.
   */
  ejemplares!: EjemplarPublicoDetalleDto[];
}

export class RecomendacionPorLibroDto
  extends TarjetaLibroCatalogoDto
  implements LibroRecomendadoInterface<MotivoRecomendacionLibro>
{
  /**
   * Razón por la que se recomienda el libro ('MISMO_AUTOR', 'MISMA_CATEGORIA', 'AUTOR_Y_CATEGORIA').
   * @example 'MISMA_CATEGORIA'
   */
  motivoRecomendacion!: MotivoRecomendacionLibro;
}

export class RecomendacionPorLectorDto
  extends TarjetaLibroCatalogoDto
  implements LibroRecomendadoInterface<MotivoRecomendacionLector>
{
  /**
   * Razón por la que se sugiere al lector ('MISMO_AUTOR', 'MISMA_CATEGORIA', 'AUTOR_Y_CATEGORIA', 'DESTACADO_CATALOGO').
   * @example 'AUTOR_Y_CATEGORIA'
   */
  motivoRecomendacion!: MotivoRecomendacionLector;
}

export class MetadatosPaginacionCatalogoDto implements MetadatosPaginacionCatalogoInterface {
  /**
   * Página actual.
   * @example 1
   */
  page!: number;

  /**
   * Libros por página.
   * @example 12
   */
  limit!: number;

  /**
   * Total de libros encontrados.
   * @example 48
   */
  totalItems!: number;

  /**
   * Total de páginas disponibles.
   * @example 4
   */
  totalPages!: number;

  /**
   * Indica si existe una página anterior.
   * @example false
   */
  hasPreviousPage!: boolean;

  /**
   * Indica si existe una página siguiente.
   * @example true
   */
  hasNextPage!: boolean;
}

export class PaginatedCatalogoLibrosDto implements RespuestaPaginadaCatalogoInterface<TarjetaLibroCatalogoDto> {
  /**
   * Libros encontrados en la página solicitada.
   */
  items!: TarjetaLibroCatalogoDto[];

  /**
   * Información de paginación.
   */
  meta!: MetadatosPaginacionCatalogoDto;
}
