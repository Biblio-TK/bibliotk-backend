import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

export class LimiteRecomendacionesDto {
  /**
   * Cantidad máxima de recomendaciones a devolver (entre 1 y 12).
   * @example 6
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  limit?: number = 6;
}
