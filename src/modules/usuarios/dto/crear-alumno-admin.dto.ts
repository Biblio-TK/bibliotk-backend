import { Type, Transform } from 'class-transformer';
import {
  IsEmail,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  IsFutureIsoDate,
  IsStrongUsuarioPassword,
  MAX_DIAS_PRESTAMO,
  MAX_LIMITE_LIBROS,
  MIN_DIAS_PRESTAMO,
  MIN_LIMITE_LIBROS,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from './usuario-validators.decorator';

export class CrearAlumnoAdminDto {
  /**
   * Matrícula escolar única del alumno.
   * @example '2021-0492'
   */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsString({ message: 'La matrícula debe ser una cadena de texto.' })
  @IsNotEmpty({ message: 'La matrícula es obligatoria.' })
  @Length(3, 50, {
    message: 'La matrícula debe tener entre 3 y 50 caracteres.',
  })
  matriculaOIdentificador!: string;

  /**
   * Nombre(s) de pila del alumno.
   * @example 'Alejandro'
   */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'El nombre debe ser una cadena de texto.' })
  @IsNotEmpty({ message: 'El nombre es obligatorio.' })
  @Length(2, 100, {
    message: 'El nombre debe tener entre 2 y 100 caracteres.',
  })
  nombre!: string;

  /**
   * Apellidos paterno y materno del alumno.
   * @example 'Morales Méndez'
   */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'Los apellidos deben ser una cadena de texto.' })
  @IsNotEmpty({ message: 'Los apellidos son obligatorios.' })
  @Length(2, 100, {
    message: 'Los apellidos deben tener entre 2 y 100 caracteres.',
  })
  apellidos!: string;

  /**
   * Correo electrónico institucional único del alumno.
   * @example 'alejandro.morales@universidad.edu.mx'
   */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail(
    {},
    { message: 'Debe proporcionar un correo electrónico con formato válido.' },
  )
  @IsNotEmpty({ message: 'El correo electrónico es obligatorio.' })
  @MaxLength(150, {
    message: 'El correo electrónico no puede exceder 150 caracteres.',
  })
  email!: string;

  /**
   * Contraseña de acceso en texto plano (obligatoria; mínimo 8 caracteres, 1 mayúscula, 1 minúscula, 1 número y 1 carácter especial).
   * @example 'AlumnoPass2026!'
   */
  @IsString({ message: 'La contraseña debe ser una cadena de texto.' })
  @IsNotEmpty({ message: 'La contraseña es obligatoria.' })
  @MinLength(PASSWORD_MIN_LENGTH, {
    message: 'La contraseña debe tener al menos 8 caracteres.',
  })
  @MaxLength(PASSWORD_MAX_LENGTH, {
    message: 'La contraseña no puede exceder 72 caracteres.',
  })
  @IsStrongUsuarioPassword()
  password!: string;

  /**
   * Número telefónico de contacto del alumno (opcional).
   * @example '8712345678'
   */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value === 'string') {
      const trimmed = value.trim();
      return trimmed.length > 0 ? trimmed : null;
    }
    return value;
  })
  @IsString({ message: 'El teléfono debe ser una cadena de texto.' })
  @MaxLength(20, {
    message: 'El teléfono no puede exceder 20 caracteres.',
  })
  telefono?: string | null;

  /**
   * Ruta o URL de la fotografía de perfil para la credencial digital (opcional).
   * @example 'https://cdn.bibliotk.com/fotos/20210492.jpg'
   */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value === 'string') {
      const trimmed = value.trim();
      return trimmed.length > 0 ? trimmed : null;
    }
    return value;
  })
  @IsString({
    message: 'La URL de la fotografía debe ser una cadena de texto.',
  })
  @MaxLength(2048, {
    message: 'La URL de la fotografía no puede exceder 2048 caracteres.',
  })
  fotografiaUrl?: string | null;

  /**
   * Carrera, programa educativo o área de adscripción del alumno (opcional).
   * @example 'Ingeniería en Tecnologías de la Información'
   */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value === 'string') {
      const trimmed = value.trim();
      return trimmed.length > 0 ? trimmed : null;
    }
    return value;
  })
  @IsString({ message: 'La carrera o área debe ser una cadena de texto.' })
  @MaxLength(120, {
    message: 'La carrera o área no puede exceder 120 caracteres.',
  })
  carreraOArea?: string | null;

  /**
   * Cantidad máxima de libros permitidos en préstamo simultáneo (entre 0 y 10).
   * @example 3
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'El límite de libros debe ser un número entero.' })
  @Min(MIN_LIMITE_LIBROS, {
    message: 'El límite de libros no puede ser negativo.',
  })
  @Max(MAX_LIMITE_LIBROS, {
    message: 'El límite de libros no puede exceder 10.',
  })
  limiteLibros?: number;

  /**
   * Plazo máximo en días autorizado para préstamos del alumno (entre 1 y 30).
   * @example 14
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Los días de préstamo deben ser un número entero.' })
  @Min(MIN_DIAS_PRESTAMO, {
    message: 'Los días de préstamo deben ser al menos 1.',
  })
  @Max(MAX_DIAS_PRESTAMO, {
    message: 'Los días de préstamo no pueden exceder 30.',
  })
  diasPrestamo?: number;

  /**
   * Fecha límite de vigencia futura para la credencial digital QR en formato ISO 8601 (opcional).
   * @example '2028-12-31T23:59:59.000Z'
   */
  @IsOptional()
  @IsISO8601(
    {},
    {
      message:
        'La fecha de expiración de la credencial debe tener un formato ISO 8601 válido.',
    },
  )
  @IsFutureIsoDate()
  fechaExpiracionCredencial?: string | null;
}
