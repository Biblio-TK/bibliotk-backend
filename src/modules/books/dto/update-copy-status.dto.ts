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
  estadoEjemplarEnum,
  type EstadoEjemplar,
} from '../../../database/schema/books.schema';

export class CopyIdParamDto {
  /**
   * Identificador único UUID del ejemplar físico (`ejemplares.id`).
   * @example '550e8400-e29b-41d4-a716-446655440000'
   */
  @IsUUID('4', {
    message: 'El identificador de la copia debe ser un UUID v4 válido.',
  })
  id!: string;
}

export class UpdateCopyStatusDto {
  /**
   * Disponibilidad actual de la copia (`ejemplares.estado`: 'DISPONIBLE', 'PRESTADO', 'SOLO_SALA', 'EN_REPARACION', 'EXTRAVIADO', 'BAJA').
   * @example 'EN_REPARACION'
   */
  @IsOptional()
  @IsIn(estadoEjemplarEnum.enumValues, {
    message:
      'El estado del ejemplar debe ser DISPONIBLE, PRESTADO, SOLO_SALA, EN_REPARACION, EXTRAVIADO o BAJA.',
  })
  estado?: EstadoEjemplar;

  /**
   * Código de clasificación bibliotecaria actualizado (`ejemplares.signatura_topografica`).
   * @example 'QA76.73.C153 M37'
   */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({
    message: 'La signatura topográfica no puede ser una cadena vacía.',
  })
  @MaxLength(60)
  signaturaTopografica?: string;

  /**
   * Pasillo físico actualizado donde se ubica el ejemplar (`ejemplares.pasillo`).
   * @example 'Pasillo B-1'
   */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'El pasillo no puede ser una cadena vacía.' })
  @MaxLength(30)
  pasillo?: string;

  /**
   * Anaquel o mueble específico actualizado dentro del pasillo (`ejemplares.estante`).
   * @example 'Estante 2'
   */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'El estante no puede ser una cadena vacía.' })
  @MaxLength(30)
  estante?: string;

  /**
   * Nivel o fila de la repisa actualizado (`ejemplares.nivel_repisa`).
   * @example 'Nivel C'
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
  @MaxLength(30)
  nivelRepisa?: string | null;

  /**
   * Notas actualizadas sobre el estado físico de la pasta, hojas o lomo (`ejemplares.observaciones_condicion`).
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
  observacionesCondicion?: string | null;
}
