import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  registerDecorator,
  ValidateIf,
  ValidateNested,
  type ValidationArguments,
  type ValidationOptions,
} from 'class-validator';
import {
  formatoMaterialEnum,
  tipoAdquisicionEnum,
  type FormatoMaterial,
  type TipoAdquisicion,
} from '../../../database/schema/books.schema';
import {
  IsCostoEstimadoValido,
  transformarCostoEstimado,
} from './costo-estimado.validator';

function CoincideConCantidadCopias(validationOptions?: ValidationOptions) {
  return (target: object, propertyName: string): void => {
    registerDecorator({
      name: 'coincideConCantidadCopias',
      target: target.constructor,
      propertyName,
      options: {
        message:
          'La cantidad de elementos en ubicacionesEjemplares debe coincidir exactamente con cantidadCopias.',
        ...validationOptions,
      },
      validator: {
        validate(value: unknown, args: ValidationArguments): boolean {
          const objeto = args.object as { cantidadCopias?: unknown };
          return (
            Array.isArray(value) &&
            typeof objeto.cantidadCopias === 'number' &&
            value.length === objeto.cantidadCopias
          );
        },
      },
    });
  };
}

export class CopyLocationItemDto {
  /**
   * Pasillo físico asignado al ejemplar individual (`ejemplares.pasillo`).
   * @example 'Pasillo A-2'
   */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({
    message: 'El pasillo de cada ejemplar debe ser una cadena de texto.',
  })
  @IsNotEmpty({ message: 'El pasillo de cada ejemplar es obligatorio.' })
  @MaxLength(30)
  pasillo!: string;

  /**
   * Estante o mueble asignado al ejemplar individual (`ejemplares.estante`).
   * @example 'Estante 4'
   */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({
    message: 'El estante de cada ejemplar debe ser una cadena de texto.',
  })
  @IsNotEmpty({ message: 'El estante de cada ejemplar es obligatorio.' })
  @MaxLength(30)
  estante!: string;

  /**
   * Nivel o repisa opcional del ejemplar individual (`ejemplares.nivel_repisa`).
   * @example 'Nivel B'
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
   * Signatura topográfica específica para el ejemplar (opcional; si se omite se usa la general).
   * @example 'QA76.73.C153 M37'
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
  @MaxLength(60)
  signaturaTopografica?: string | null;
}

export class CreateBookInventoryDto {
  /**
   * Código ISBN-10 o ISBN-13 del libro (`libros.isbn`). Es opcional o nulo para obras antiguas o donaciones sin código de barras.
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
   * Título principal de la obra bibliográfica (`libros.titulo`).
   * @example 'Clean Code'
   */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'El título del libro debe ser una cadena de texto.' })
  @IsNotEmpty({ message: 'El título del libro es obligatorio.' })
  @MaxLength(255)
  titulo!: string;

  /**
   * Subtítulo complementario del libro (`libros.subtitulo`).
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
   * Nombre completo del autor o autores separados por coma (`autores.nombre_completo`).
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
   * Casa editorial responsable de la publicación (`libros.editorial`).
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
   * Año de publicación validado dentro de un rango lógico (`libros.anio_publicacion`).
   * @example 2008
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'El año de publicación debe ser un número entero.' })
  @Min(1001)
  @Max(new Date().getFullYear() + 1)
  anioPublicacion?: number | null;

  /**
   * Número o nombre de la edición (`libros.edicion`).
   * @example '1ra Edición'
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
   * Idioma principal en el que está escrito el material (`libros.idioma`).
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
   * Cantidad total de páginas de la obra (`libros.numero_paginas`).
   * @example 464
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'El número de páginas debe ser un número entero.' })
  @Min(1, { message: 'El número de páginas debe ser mayor a 0.' })
  numeroPaginas?: number | null;

  /**
   * Sinopsis o resumen del contenido del libro (`libros.descripcion`).
   * @example 'Manual de buenas prácticas de desarrollo ágil y código limpio.'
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
   * Enlace a la imagen de portada (`libros.portada_url`).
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
   * Tipo de material (`libros.formato`: 'FISICO' o 'DIGITAL').
   * @example 'FISICO'
   */
  @IsOptional()
  @IsIn(formatoMaterialEnum.enumValues, {
    message: 'El formato del material debe ser FISICO o DIGITAL.',
  })
  formato?: FormatoMaterial;

  /**
   * Enlace de acceso o descarga en caso de ser un recurso digital (`libros.url_recurso_digital`).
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
   * Categoría temática principal asignada al libro (`categorias.nombre`).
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
   * Indica si los metadatos provinieron de la API externa (true) o captura manual (false) (`libros.extraido_de_api`).
   * @example true
   */
  @IsOptional()
  @IsBoolean()
  extraidoDeApi?: boolean;

  /**
   * Código de clasificación bibliotecaria (`ejemplares.signatura_topografica`). Opcional solo cuando todos los ítems de `ubicacionesEjemplares` incluyen `signaturaTopografica`.
   * @example 'QA76.73.C153 M37'
   */
  @ValidateIf((obj: CreateBookInventoryDto) => {
    if (
      !Array.isArray(obj.ubicacionesEjemplares) ||
      obj.ubicacionesEjemplares.length === 0
    ) {
      return true;
    }
    return !obj.ubicacionesEjemplares.every(
      (item) =>
        typeof item?.signaturaTopografica === 'string' &&
        item.signaturaTopografica.trim().length > 0,
    );
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'La signatura topográfica es obligatoria.' })
  @MaxLength(60)
  signaturaTopografica?: string;

  /**
   * Pasillo físico donde se ubican los ejemplares (`ejemplares.pasillo`). Obligatorio si no se envía `ubicacionesEjemplares`.
   * @example 'Pasillo A-2'
   */
  @ValidateIf(
    (obj: CreateBookInventoryDto) =>
      !Array.isArray(obj.ubicacionesEjemplares) ||
      obj.ubicacionesEjemplares.length === 0,
  )
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'El pasillo es obligatorio.' })
  @MaxLength(30)
  pasillo?: string;

  /**
   * Anaquel o mueble específico dentro del pasillo (`ejemplares.estante`). Obligatorio si no se envía `ubicacionesEjemplares`.
   * @example 'Estante 4'
   */
  @ValidateIf(
    (obj: CreateBookInventoryDto) =>
      !Array.isArray(obj.ubicacionesEjemplares) ||
      obj.ubicacionesEjemplares.length === 0,
  )
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'El estante es obligatorio.' })
  @MaxLength(30)
  estante?: string;

  /**
   * Nivel o fila de la repisa para localización exacta (`ejemplares.nivel_repisa`).
   * @example 'Nivel B'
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
   * Modalidad de ingreso del ejemplar (`ejemplares.adquisicion`: 'COMPRA', 'DONACION' u 'OTRO').
   * @example 'COMPRA'
   */
  @IsIn(tipoAdquisicionEnum.enumValues, {
    message: 'La modalidad de adquisición debe ser COMPRA, DONACION u OTRO.',
  })
  adquisicion!: TipoAdquisicion;

  /**
   * Valor económico de reposición o avalúo por libro (`libros.costo_estimado`), acotado entre $0.00 y $50,000.00 MXN con máximo 2 decimales.
   * @example '450.00'
   */
  @IsOptional()
  @Transform(transformarCostoEstimado)
  @IsCostoEstimadoValido()
  costoEstimado?: string | null;

  /**
   * Nombre de la editorial proveedora o persona que donó el ejemplar (`ejemplares.donador_o_proveedor`).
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
  donadorOProveedor?: string | null;

  /**
   * Notas sobre el estado físico de la pasta, hojas o lomo (`ejemplares.observaciones_condicion`).
   * @example 'Ejemplar nuevo en pasta dura sin detalles físicos.'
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
   * Ubicaciones físicas individuales por ejemplar. Cuando se envía, debe tener exactamente tantos elementos como `cantidadCopias`.
   */
  @IsOptional()
  @IsArray({
    message: 'ubicacionesEjemplares debe ser un arreglo de ubicaciones.',
  })
  @ArrayMinSize(1, {
    message: 'ubicacionesEjemplares debe contener al menos una ubicación.',
  })
  @ArrayMaxSize(100, {
    message: 'ubicacionesEjemplares no puede exceder 100 elementos.',
  })
  @ValidateNested({ each: true })
  @Type(() => CopyLocationItemDto)
  @CoincideConCantidadCopias()
  ubicacionesEjemplares?: CopyLocationItemDto[];
}
