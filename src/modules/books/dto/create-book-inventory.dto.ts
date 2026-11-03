import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  estadoFisicoCopiaEnum,
  tipoAdquisicionEnum,
  type EstadoFisicoCopia,
  type TipoAdquisicion,
} from '../../../database/schema/books.schema';

export class CreateBookInventoryDto {
  /**
   * Código ISBN-10 o ISBN-13 del libro. Es opcional o nulo para libros antiguos, donaciones o ejemplares sin código de barras (RF-07).
   * @example '9780132350884'
   */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (value === null || value === undefined) {
      return null;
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
   * Título completo de la obra bibliográfica.
   * @example 'Clean Code: A Handbook of Agile Software Craftsmanship'
   */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'El título del libro debe ser una cadena de texto.' })
  @IsNotEmpty({ message: 'El título del libro es obligatorio.' })
  @MaxLength(255)
  titulo!: string;

  /**
   * Nombre completo del autor o autores principales separados por coma.
   * @example 'Robert C. Martin'
   */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'El autor debe ser una cadena de texto.' })
  @IsNotEmpty({ message: 'El autor del libro es obligatorio.' })
  @MaxLength(255)
  autor!: string;

  /**
   * Casa editorial que publica la edición.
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
  @MaxLength(150)
  editorial?: string | null;

  /**
   * Categoría o género literario/académico del libro.
   * @example 'Ingeniería de Software'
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
  @MaxLength(100)
  genero?: string | null;

  /**
   * Año de publicación de la edición (4 dígitos).
   * @example 2008
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'El año de publicación debe ser un número entero.' })
  @Min(1000)
  @Max(2100)
  anioPublicacion?: number | null;

  /**
   * URL o ruta de la imagen de portada del libro. Si se omite, se asigna automáticamente '/assets/images/book-placeholder.webp'.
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
   * Modalidad de ingreso del lote de ejemplares al acervo ('PURCHASE' para compra institucional o 'DONATION' para donación).
   * @example 'PURCHASE'
   */
  @IsIn(tipoAdquisicionEnum.enumValues, {
    message: 'El tipo de adquisición debe ser PURCHASE o DONATION.',
  })
  tipoAdquisicion!: TipoAdquisicion;

  /**
   * Identificador del pasillo físico dentro de la biblioteca donde se ubicará el lote.
   * @example 'Pasillo A-2'
   */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'La ubicación de pasillo es obligatoria.' })
  @MaxLength(50)
  ubicacionPasillo!: string;

  /**
   * Identificador del estante o repisa física donde se colocarán los ejemplares.
   * @example 'Estante 4, Nivel B'
   */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'La ubicación de estante es obligatoria.' })
  @MaxLength(50)
  ubicacionEstante!: string;

  /**
   * Condición física inicial de los ejemplares registrados ('NEW', 'GOOD', 'FAIR', 'DAMAGED').
   * @example 'NEW'
   */
  @IsIn(estadoFisicoCopiaEnum.enumValues, {
    message: 'El estado físico debe ser NEW, GOOD, FAIR o DAMAGED.',
  })
  estadoFisico!: EstadoFisicoCopia;

  /**
   * Cantidad de ejemplares físicos a generar e ingresar en este lote (entre 1 y 100 copias).
   * @example 3
   */
  @Type(() => Number)
  @IsInt({ message: 'La cantidad de copias debe ser un número entero.' })
  @Min(1, { message: 'Debe registrar al menos 1 ejemplar físico.' })
  @Max(100, {
    message: 'No se pueden generar más de 100 copias en un mismo lote.',
  })
  cantidadCopias!: number;

  /**
   * Observaciones administrativas opcionales sobre la adquisición, donante o estado físico del lote.
   * @example 'Lote adquirido mediante fondo anual de actualización bibliográfica 2026.'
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
