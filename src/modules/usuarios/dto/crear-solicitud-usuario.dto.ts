import { Transform } from 'class-transformer';
import {
  Equals,
  IsBoolean,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  IsStrongUsuarioPassword,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from './usuario-validators.decorator';

export class CrearSolicitudUsuarioDto {
  /**
   * Matrícula escolar del estudiante o número de nómina/identificador institucional (único).
   * @example '202614098'
   */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsString({
    message: 'La matrícula o identificador debe ser una cadena de texto.',
  })
  @IsNotEmpty({
    message: 'La matrícula o identificador institucional es obligatorio.',
  })
  @MaxLength(50, {
    message: 'La matrícula o identificador no puede exceder 50 caracteres.',
  })
  matriculaOIdentificador!: string;

  /**
   * Nombre(s) de pila del solicitante.
   * @example 'María Fernanda'
   */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'El nombre debe ser una cadena de texto.' })
  @IsNotEmpty({ message: 'El nombre del solicitante es obligatorio.' })
  @MaxLength(100, {
    message: 'El nombre no puede exceder 100 caracteres.',
  })
  nombre!: string;

  /**
   * Apellidos paterno y materno del solicitante.
   * @example 'González Rojas'
   */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'Los apellidos deben ser una cadena de texto.' })
  @IsNotEmpty({ message: 'Los apellidos del solicitante son obligatorios.' })
  @MaxLength(100, {
    message: 'Los apellidos no pueden exceder 100 caracteres.',
  })
  apellidos!: string;

  /**
   * Correo electrónico institucional o personal único para notificaciones y acceso.
   * @example 'mfernanda.gonzalez@universidad.edu.mx'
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
   * Contraseña de acceso en texto plano (se almacena encriptada mediante bcrypt; mínimo 8 caracteres, 1 mayúscula, 1 minúscula, 1 número y 1 carácter especial).
   * @example 'BiblioTK#2026'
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
   * Número telefónico de contacto del solicitante (opcional).
   * @example '+525512345678'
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
   * Ruta o URL de la fotografía de perfil para la credencial digital QR (opcional).
   * @example 'https://storage.bibliotk.edu.mx/perfiles/202614098.webp'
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
   * Carrera, programa educativo o área académica/administrativa de adscripción (opcional).
   * @example 'Ingeniería en Sistemas Computacionales'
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
   * Conformidad explícita del solicitante autorizando la integración de su fotografía en la credencial digital y controles de acceso (Sección 16.5).
   * @example true
   */
  @IsBoolean({
    message:
      'El campo aceptaTerminos debe ser un valor booleano verdadero (true).',
  })
  @Equals(true, {
    message:
      'Debe aceptar el aviso de privacidad y el consentimiento para el uso de su fotografía y datos personales.',
  })
  aceptaTerminos!: boolean;

  /**
   * Token de verificación anti-bot generado por Google reCAPTCHA en el cliente.
   * @example '03AFcWeA7-token-ejemplo-recaptcha'
   */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({
    message: 'El token de verificación reCAPTCHA debe ser una cadena de texto.',
  })
  @IsNotEmpty({
    message: 'Debe completar la verificación anti-bot (reCAPTCHA).',
  })
  recaptchaToken!: string;
}
