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
  estadoDisponibilidadCopiaEnum,
  tipoAdquisicionEnum,
  type EstadoDisponibilidadCopia,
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
   * Término de búsqueda libre por título, autor, editorial o código ISBN.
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
   * Filtro opcional por género o categoría bibliográfica.
   * @example 'Ingeniería de Software'
   */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(100)
  genero?: string;

  /**
   * Filtro opcional por modalidad de adquisición de los ejemplares ('PURCHASE' o 'DONATION').
   * @example 'PURCHASE'
   */
  @IsOptional()
  @IsIn(tipoAdquisicionEnum.enumValues, {
    message: 'El filtro tipoAdquisicion debe ser PURCHASE o DONATION.',
  })
  tipoAdquisicion?: TipoAdquisicion;

  /**
   * Filtro opcional para listar libros que posean copias en un estado de disponibilidad específico.
   * @example 'AVAILABLE'
   */
  @IsOptional()
  @IsIn(estadoDisponibilidadCopiaEnum.enumValues, {
    message:
      'El filtro estadoDisponibilidad debe ser AVAILABLE, LOANED, MAINTENANCE, LOST o RETIRED.',
  })
  estadoDisponibilidad?: EstadoDisponibilidadCopia;
}
