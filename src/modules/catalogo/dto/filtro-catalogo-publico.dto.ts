import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  formatoMaterialEnum,
  type FormatoMaterial,
} from '../../../database/schema/books.schema';
import {
  ETIQUETAS_DISPONIBILIDAD,
  ORDENES_CATALOGO_PUBLICO,
  type EtiquetaDisponibilidad,
  type OrdenCatalogoPublico,
} from '../interfaces/catalogo-publico.interface';

export class FiltroCatalogoPublicoDto {
  /**
   * Número de página a consultar (inicia en 1).
   * @example 1
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  /**
   * Cantidad de libros por página (máximo 50).
   * @example 12
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number = 12;

  /**
   * Texto para buscar por título, subtítulo, editorial, categoría, ISBN o nombre del autor (insensible a tildes y con soporte multi-palabra).
   * @example 'Clean Code'
   */
  @IsOptional()
  @IsString()
  @MaxLength(150)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  busqueda?: string;

  /**
   * ID de la categoría temática para filtrar los resultados.
   * @example 1
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  categoriaId?: number;

  /**
   * Formato del material ('FISICO' o 'DIGITAL').
   * @example 'FISICO'
   */
  @IsOptional()
  @IsIn(formatoMaterialEnum.enumValues)
  formato?: FormatoMaterial;

  /**
   * Si es true, muestra únicamente libros digitales o con ejemplares disponibles para préstamo.
   * @example true
   */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (normalized === 'true' || normalized === '1') return true;
      if (normalized === 'false' || normalized === '0') return false;
    }
    return value;
  })
  @IsBoolean()
  soloDisponibles?: boolean;

  /**
   * Filtra por la etiqueta de disponibilidad que muestra cada tarjeta
   * ('DISPONIBLE_AHORA', 'PRESTAMO_EN_SALA' o 'NO_DISPONIBLE'). Usa la misma regla
   * que `disponibilidad.etiquetaDisponibilidad`: un libro digital siempre está disponible.
   * @example 'PRESTAMO_EN_SALA'
   */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsIn(ETIQUETAS_DISPONIBILIDAD)
  disponibilidad?: EtiquetaDisponibilidad;

  /**
   * Criterio de ordenamiento de los resultados ('RELEVANCIA', 'TITULO_ASC', 'ANIO_DESC', 'MAS_RECIENTES').
   * @example 'RELEVANCIA'
   */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsIn(ORDENES_CATALOGO_PUBLICO)
  orden?: OrdenCatalogoPublico = 'RELEVANCIA';
}
