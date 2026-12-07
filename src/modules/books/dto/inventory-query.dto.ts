import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  estadoEjemplarEnum,
  formatoMaterialEnum,
  tipoAdquisicionEnum,
  type EstadoEjemplar,
  type FormatoMaterial,
  type TipoAdquisicion,
} from '../../../database/schema/books.schema';

export class InventoryQueryDto {
  /**
   * Número de página a consultar (comenzando desde 1).
   * @example 1
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'El número de página debe ser un entero.' })
  @Min(1)
  page?: number = 1;

  /**
   * Cantidad de títulos por página (máximo 100).
   * @example 10
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'El límite por página debe ser un entero.' })
  @Min(1)
  @Max(100)
  limit?: number = 10;

  /**
   * Término de búsqueda libre por título, subtítulo, autor, editorial, categoría, código ISBN o código de barras de ejemplar (ej. BTK-2026-0001).
   * @example 'Clean Code'
   */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(150)
  search?: string;

  /**
   * Filtro opcional por categoría temática (`categorias.nombre`).
   * @example 'Tecnología'
   */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(80)
  categoria?: string;

  /**
   * Filtro opcional por formato del material (`libros.formato`: 'FISICO' o 'DIGITAL').
   * @example 'FISICO'
   */
  @IsOptional()
  @IsIn(formatoMaterialEnum.enumValues, {
    message: 'El filtro formato debe ser FISICO o DIGITAL.',
  })
  formato?: FormatoMaterial;

  /**
   * Filtro opcional por modalidad de adquisición de los ejemplares (`ejemplares.adquisicion`: 'COMPRA', 'DONACION' u 'OTRO').
   * @example 'COMPRA'
   */
  @IsOptional()
  @IsIn(tipoAdquisicionEnum.enumValues, {
    message: 'El filtro adquisicion debe ser COMPRA, DONACION u OTRO.',
  })
  adquisicion?: TipoAdquisicion;

  /**
   * Filtro opcional para listar libros que posean ejemplares en un estado específico (`ejemplares.estado`).
   * @example 'DISPONIBLE'
   */
  @IsOptional()
  @IsIn(estadoEjemplarEnum.enumValues, {
    message:
      'El filtro estado debe ser DISPONIBLE, PRESTADO, SOLO_SALA, EN_REPARACION, EXTRAVIADO o BAJA.',
  })
  estado?: EstadoEjemplar;
}
