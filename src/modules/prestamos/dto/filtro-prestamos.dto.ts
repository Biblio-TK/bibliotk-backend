import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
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
  estadoPrestamoEnum,
  type EstadoPrestamo,
} from '../../../database/schema/circulacion.schema';

export class FiltroPrestamosDto {
  /**
   * Número de página para la paginación (inicia en 1).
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
   * Filtrar por estado del préstamo (ACTIVO, DEVUELTO, VENCIDO, PERDIDO).
   * @example 'ACTIVO'
   */
  @IsOptional()
  @IsIn(estadoPrestamoEnum.enumValues)
  estado?: EstadoPrestamo;

  /**
   * Filtrar préstamos pertenecientes a un usuario específico (UUID).
   * @example '550e8400-e29b-41d4-a716-446655440000'
   */
  @IsOptional()
  @IsUUID()
  usuarioId?: string;

  /**
   * Si es true, devuelve únicamente los préstamos que presentan retraso respecto a su fecha límite.
   * @example false
   */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') return value.toLowerCase() === 'true';
    return undefined;
  })
  @IsBoolean()
  soloVencidos?: boolean;

  /**
   * Término de búsqueda libre por matrícula, nombre del lector, código de inventario, título del libro o ISBN.
   * @example 'Clean Code'
   */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  search?: string;
}
