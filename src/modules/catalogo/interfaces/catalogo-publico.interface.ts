import type {
  EstadoEjemplar,
  FormatoMaterial,
} from '../../../database/schema/books.schema';

export const ETIQUETAS_DISPONIBILIDAD = [
  'DISPONIBLE_AHORA',
  'PRESTAMO_EN_SALA',
  'NO_DISPONIBLE',
] as const;

export type EtiquetaDisponibilidad = (typeof ETIQUETAS_DISPONIBILIDAD)[number];

export const ORDENES_CATALOGO_PUBLICO = [
  'RELEVANCIA',
  'TITULO_ASC',
  'ANIO_DESC',
  'MAS_RECIENTES',
] as const;

export type OrdenCatalogoPublico = (typeof ORDENES_CATALOGO_PUBLICO)[number];

export type MotivoRecomendacionLibro =
  'MISMO_AUTOR' | 'MISMA_CATEGORIA' | 'AUTOR_Y_CATEGORIA';

export type MotivoRecomendacionLector =
  MotivoRecomendacionLibro | 'DESTACADO_CATALOGO';

export type EstadoEjemplarOperativoPublico = Exclude<
  EstadoEjemplar,
  'BAJA' | 'EXTRAVIADO'
>;

export interface CategoriaCatalogoInterface {
  id: number;
  nombre: string;
  descripcion: string | null;
  totalLibros: number;
}

export interface CategoriaResumenLibroInterface {
  id: number;
  nombre: string;
  descripcion: string | null;
}

export interface AutorResumenCatalogoInterface {
  id: number;
  nombreCompleto: string;
  esAutorPrincipal: boolean;
}

export interface AutorDetalleCatalogoInterface extends AutorResumenCatalogoInterface {
  biografia: string | null;
}

export interface DisponibilidadTiempoRealInterface {
  copiasTotales: number;
  copiasDisponibles: number;
  copiasSoloSala: number;
  copiasPrestadas: number;
  copiasEnReparacion: number;
  etiquetaDisponibilidad: EtiquetaDisponibilidad;
}

export interface UbicacionTopograficaPublicaInterface {
  pasillo: string;
  estante: string;
  nivelRepisa: string | null;
  signaturaTopografica: string;
}

export interface EjemplarPublicoDetalleInterface {
  id: string;
  codigoInventario: string;
  signaturaTopografica: string;
  pasillo: string;
  estante: string;
  nivelRepisa: string | null;
  estado: EstadoEjemplarOperativoPublico;
}

export interface TarjetaLibroCatalogoInterface {
  id: string;
  isbn: string | null;
  titulo: string;
  subtitulo: string | null;
  editorial: string | null;
  anioPublicacion: number | null;
  edicion: string | null;
  idioma: string | null;
  numeroPaginas: number | null;
  descripcion: string | null;
  portadaUrl: string;
  formato: FormatoMaterial;
  urlRecursoDigital: string | null;
  categoriaId: number | null;
  categoria: CategoriaResumenLibroInterface | null;
  autores: AutorResumenCatalogoInterface[];
  disponibilidad: DisponibilidadTiempoRealInterface;
  ubicacionesDisponibles: UbicacionTopograficaPublicaInterface[];
}

export interface FichaDetalladaLibroInterface extends Omit<
  TarjetaLibroCatalogoInterface,
  'autores'
> {
  autores: AutorDetalleCatalogoInterface[];
  ejemplares: EjemplarPublicoDetalleInterface[];
}

export interface LibroRecomendadoInterface<
  TMotivo extends string = MotivoRecomendacionLector,
> extends TarjetaLibroCatalogoInterface {
  motivoRecomendacion: TMotivo;
}

export interface MetadatosPaginacionCatalogoInterface {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
  hasPreviousPage: boolean;
  hasNextPage: boolean;
}

export interface RespuestaPaginadaCatalogoInterface<T> {
  items: T[];
  meta: MetadatosPaginacionCatalogoInterface;
}
