import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class SolicitudAutoprestamoIdParamDto {
  /**
   * Identificador UUID v4 de la solicitud de autopréstamo.
   * @example '770e8400-e29b-41d4-a716-446655440000'
   */
  @IsUUID('4', {
    message: 'El identificador de la solicitud debe ser un UUID v4 válido.',
  })
  id!: string;
}

export class AutorizarSolicitudAutoprestamoDto {
  /**
   * Subconjunto opcional de UUIDs de ejemplares confirmados físicamente en mostrador.
   * Si se omite, se autorizan todos los ejemplares incluidos en la solicitud.
   * @example ['660e8400-e29b-41d4-a716-446655440001']
   */
  @IsOptional()
  @IsArray({ message: 'ejemplarIds debe ser un arreglo de UUIDs.' })
  @ArrayMinSize(1, {
    message: 'Debe confirmar al menos un ejemplar al autorizar la solicitud.',
  })
  @ArrayMaxSize(10, {
    message: 'No se pueden confirmar más de 10 ejemplares por solicitud.',
  })
  @IsUUID('4', {
    each: true,
    message: 'Cada elemento de ejemplarIds debe ser un UUID v4 válido.',
  })
  ejemplarIds?: string[];
}

export class CancelarSolicitudAutoprestamoDto {
  /**
   * Motivo opcional de cancelación o rechazo de la solicitud de autopréstamo.
   * @example 'El lector decidió no llevar el material en mostrador'
   */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value === 'string') {
      const trimmed = value.trim();
      return trimmed.length > 0 ? trimmed : null;
    }
    return value;
  })
  @IsString({ message: 'El motivo debe ser una cadena de texto.' })
  @MaxLength(300, { message: 'El motivo no puede exceder 300 caracteres.' })
  motivo?: string | null;
}
