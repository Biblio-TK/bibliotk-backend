import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import {
  estadoDisponibilidadCopiaEnum,
  estadoFisicoCopiaEnum,
  type EstadoDisponibilidadCopia,
  type EstadoFisicoCopia,
} from '../../../database/schema/books.schema';

export class CopyIdParamDto {
  /**
   * Identificador único UUID del ejemplar físico (`book_copies.id`).
   * @example '550e8400-e29b-41d4-a716-446655440000'
   */
  @IsUUID('4', {
    message: 'El identificador de la copia debe ser un UUID v4 válido.',
  })
  id!: string;
}

export class UpdateCopyStatusDto {
  /**
   * Nuevo estado físico del ejemplar ('NEW', 'GOOD', 'FAIR', 'DAMAGED').
   * @example 'FAIR'
   */
  @IsOptional()
  @IsIn(estadoFisicoCopiaEnum.enumValues, {
    message: 'El estado físico debe ser NEW, GOOD, FAIR o DAMAGED.',
  })
  estadoFisico?: EstadoFisicoCopia;

  /**
   * Nuevo estado de disponibilidad operativa del ejemplar ('AVAILABLE', 'LOANED', 'MAINTENANCE', 'LOST', 'RETIRED').
   * @example 'MAINTENANCE'
   */
  @IsOptional()
  @IsIn(estadoDisponibilidadCopiaEnum.enumValues, {
    message:
      'El estado de disponibilidad debe ser AVAILABLE, LOANED, MAINTENANCE, LOST o RETIRED.',
  })
  estadoDisponibilidad?: EstadoDisponibilidadCopia;

  /**
   * Nueva ubicación de pasillo en caso de reubicación física del ejemplar.
   * @example 'Pasillo B-1'
   */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'El pasillo no puede ser una cadena vacía.' })
  @MaxLength(50)
  ubicacionPasillo?: string;

  /**
   * Nueva ubicación de estante en caso de reubicación física del ejemplar.
   * @example 'Estante 2, Nivel C'
   */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'El estante no puede ser una cadena vacía.' })
  @MaxLength(50)
  ubicacionEstante?: string;

  /**
   * Notas administrativas actualizadas sobre mantenimiento, deterioro o baja del ejemplar.
   * @example 'Enviado a encuadernación por desprendimiento parcial de lomo.'
   */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value === 'string') {
      const trimmed = value.trim();
      return trimmed.length > 0 ? trimmed : null;
    }
    return value;
  })
  @IsString()
  @MaxLength(1000)
  notasAdministrativas?: string | null;
}
