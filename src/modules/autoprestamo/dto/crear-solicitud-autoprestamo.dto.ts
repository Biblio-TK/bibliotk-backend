import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class CrearSolicitudAutoprestamoDto {
  /**
   * Lista de códigos de inventario (`BTK-...`), UUID de ejemplar o ISBN solicitados en el kiosco/portal.
   * @example ['BTK-2026-CC0001']
   */
  @Transform(({ value }: { value: unknown }) =>
    Array.isArray(value)
      ? (value as unknown[]).map((item: unknown) =>
          typeof item === 'string' ? item.trim() : item,
        )
      : value,
  )
  @IsArray({ message: 'ejemplares debe ser un arreglo de identificadores.' })
  @ArrayMinSize(1, {
    message:
      'Debe incluir al menos un ejemplar en la solicitud de autopréstamo.',
  })
  @ArrayMaxSize(10, {
    message:
      'No es posible solicitar más de 10 ejemplares en una misma solicitud.',
  })
  @IsString({
    each: true,
    message: 'Cada identificador de ejemplar debe ser una cadena de texto.',
  })
  @IsNotEmpty({
    each: true,
    message: 'Los identificadores de ejemplares no pueden estar vacíos.',
  })
  @MaxLength(100, {
    each: true,
    message: 'Cada identificador de ejemplar no puede exceder 100 caracteres.',
  })
  ejemplares!: string[];

  /**
   * Notas u observaciones opcionales asociadas a la solicitud.
   * @example 'Solicitud generada desde kiosco de planta baja'
   */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value === 'string') {
      const trimmed = value.trim();
      return trimmed.length > 0 ? trimmed : null;
    }
    return value;
  })
  @IsString({ message: 'Las notas deben ser una cadena de texto.' })
  @MaxLength(300, { message: 'Las notas no pueden exceder 300 caracteres.' })
  notas?: string | null;
}
