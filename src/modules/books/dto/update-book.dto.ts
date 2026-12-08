import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  formatoMaterialEnum,
  type FormatoMaterial,
} from '../../../database/schema/books.schema';
import {
  IsCostoEstimadoValido,
  transformarCostoEstimado,
} from './costo-estimado.validator';

export class BookIdParamDto {
  /**
   * Identificador único UUID del libro.
   * @example '550e8400-e29b-41d4-a716-446655440000'
   */
  @IsUUID('4', {
    message: 'El identificador del libro debe ser un UUID v4 válido.',
  })
  id!: string;
}

export class UpdateBookDto {
  /**
   * Código ISBN-10 o ISBN-13 del libro (o null para obras sin ISBN).
   * @example '9780132350884'
   */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (value === null || value === undefined) {
      return value;
    }
    if (typeof value === 'string') {
      const cleaned = value.replace(/[-\s]/g, '').trim().toUpperCase();
      return cleaned.length > 0 ? cleaned : null;
    }
    return value;
  })
  @IsString({ message: 'El ISBN debe ser una cadena de texto válida.' })
  @Matches(/^(?:\d{9}[\dX]|\d{13})$/, {
    message:
      'Cuando se proporciona un ISBN, debe cumplir con el formato ISBN-10 o ISBN-13.',
  })
  isbn?: string | null;

  /**
   * Título principal de la obra bibliográfica.
   * @example 'Clean Code'
   */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'El título del libro debe ser una cadena de texto.' })
  @IsNotEmpty({ message: 'El título del libro no puede estar vacío.' })
  @MaxLength(255)
  titulo?: string;

  /**
   * Subtítulo complementario del libro.
   * @example 'A Handbook of Agile Software Craftsmanship'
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
  @MaxLength(255)
  subtitulo?: string | null;

  /**
   * Nombre completo del autor o autores separados por coma.
   * @example 'Robert C. Martin'
   */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'El autor debe ser una cadena de texto.' })
  @IsNotEmpty({ message: 'El autor del libro no puede estar vacío.' })
  @MaxLength(255)
  autor?: string;

  /**
   * Casa editorial responsable de la publicación.
   * @example 'Prentice Hall'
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
  @MaxLength(120)
  editorial?: string | null;

  /**
   * Año de publicación del libro.
   * @example 2008
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'El año de publicación debe ser un número entero.' })
  @Min(1001)
  @Max(new Date().getFullYear() + 1)
  anioPublicacion?: number | null;

  /**
   * Número o nombre de la edición.
   * @example '2da Edición'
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
  @MaxLength(50)
  edicion?: string | null;

  /**
   * Idioma principal del material.
   * @example 'Español'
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
  @MaxLength(40)
  idioma?: string | null;

  /**
   * Cantidad total de páginas de la obra.
   * @example 464
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'El número de páginas debe ser un número entero.' })
  @Min(1, { message: 'El número de páginas debe ser mayor a 0.' })
  numeroPaginas?: number | null;

  /**
   * Sinopsis o descripción del contenido del libro.
   * @example 'Manual de buenas prácticas de ingeniería de software.'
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
  descripcion?: string | null;

  /**
   * Enlace a la imagen de portada del libro.
   * @example 'https://covers.openlibrary.org/b/isbn/9780132350884-L.jpg'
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
  @MaxLength(2048)
  portadaUrl?: string | null;

  /**
   * Formato del material ('FISICO' o 'DIGITAL').
   * @example 'FISICO'
   */
  @IsOptional()
  @IsIn(formatoMaterialEnum.enumValues, {
    message: 'El formato del material debe ser FISICO o DIGITAL.',
  })
  formato?: FormatoMaterial;

  /**
   * Enlace de acceso o descarga para recursos digitales.
   * @example null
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
  urlRecursoDigital?: string | null;

  /**
   * Categoría temática principal asignada al libro.
   * @example 'Tecnología'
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
  @MaxLength(80)
  categoria?: string | null;

  /**
   * Costo estimado de reposición del libro (`libros.costo_estimado`), acotado entre $0.00 y $50,000.00 MXN.
   * @example '450.00'
   */
  @IsOptional()
  @Transform(transformarCostoEstimado)
  @IsCostoEstimadoValido()
  costoEstimado?: string | null;
}
