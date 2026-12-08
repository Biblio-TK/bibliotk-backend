import { Transform, Type } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import type {
  EstadoCuenta,
  RolUsuario,
} from '../../../database/schema/usuarios.schema';
import {
  MetadatosPaginacionUsuariosDto,
  UsuarioPublicoDto,
} from './filtro-usuarios.dto';
import {
  IsStrongUsuarioPassword,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from './usuario-validators.decorator';

export const ROLES_PERSONAL = ['ADMIN', 'BIBLIOTECARIO'] as const;
export type RolPersonal = (typeof ROLES_PERSONAL)[number] & RolUsuario;

export const ESTADOS_PERSONAL = ['ACTIVO', 'SUSPENDIDO', 'INACTIVO'] as const;
export type EstadoPersonal = (typeof ESTADOS_PERSONAL)[number] & EstadoCuenta;

export class FiltroPersonalDto {
  /**
   * Número de página a consultar (comenzando desde 1).
   * @example 1
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'El número de página debe ser un número entero.' })
  @Min(1, { message: 'El número de página debe ser mayor o igual a 1.' })
  page?: number = 1;

  /**
   * Cantidad de registros por página (entre 1 y 100).
   * @example 10
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'El límite por página debe ser un número entero.' })
  @Min(1, { message: 'El límite por página debe ser al menos 1.' })
  @Max(100, { message: 'El límite por página no puede superar 100 registros.' })
  limit?: number = 10;

  /**
   * Filtro opcional por rol de personal ('ADMIN' o 'BIBLIOTECARIO').
   * @example 'BIBLIOTECARIO'
   */
  @IsOptional()
  @IsIn(ROLES_PERSONAL, {
    message: 'El rol de personal debe ser ADMIN o BIBLIOTECARIO.',
  })
  rol?: RolPersonal;

  /**
   * Filtro opcional por estado de la cuenta ('ACTIVO', 'SUSPENDIDO' o 'INACTIVO').
   * @example 'ACTIVO'
   */
  @IsOptional()
  @IsIn(ESTADOS_PERSONAL, {
    message: 'El estado del personal debe ser ACTIVO, SUSPENDIDO o INACTIVO.',
  })
  estado?: EstadoPersonal;

  /**
   * Búsqueda parcial por nombre, apellidos, identificador de empleado o correo electrónico.
   * @example 'BIB-0001'
   */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'El parámetro search debe ser una cadena de texto.' })
  @MaxLength(150)
  search?: string;
}

export class CrearPersonalDto {
  /**
   * Identificador o clave de empleado institucional única.
   * @example 'BIB-0002'
   */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsString({ message: 'El identificador debe ser una cadena de texto.' })
  @IsNotEmpty({ message: 'El identificador de empleado es obligatorio.' })
  @Length(3, 50, {
    message: 'El identificador debe tener entre 3 y 50 caracteres.',
  })
  matriculaOIdentificador!: string;

  /**
   * Nombre(s) de pila del integrante del personal.
   * @example 'Laura Sofía'
   */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'El nombre debe ser una cadena de texto.' })
  @IsNotEmpty({ message: 'El nombre es obligatorio.' })
  @Length(2, 100)
  nombre!: string;

  /**
   * Apellidos del integrante del personal.
   * @example 'Mendoza Herrera'
   */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'Los apellidos deben ser una cadena de texto.' })
  @IsNotEmpty({ message: 'Los apellidos son obligatorios.' })
  @Length(2, 100)
  apellidos!: string;

  /**
   * Correo electrónico institucional único del personal.
   * @example 'laura.mendoza@bibliotk.edu.mx'
   */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail({}, { message: 'Debe proporcionar un correo electrónico válido.' })
  @IsNotEmpty({ message: 'El correo electrónico es obligatorio.' })
  @MaxLength(150)
  email!: string;

  /**
   * Contraseña de acceso inicial del personal (mínimo 8 caracteres, 1 mayúscula, 1 minúscula, 1 número y 1 carácter especial).
   * @example 'BiblioStaff#2026'
   */
  @IsString({ message: 'La contraseña debe ser una cadena de texto.' })
  @IsNotEmpty({ message: 'La contraseña inicial es obligatoria.' })
  @MinLength(PASSWORD_MIN_LENGTH, {
    message: 'La contraseña debe tener al menos 8 caracteres.',
  })
  @MaxLength(PASSWORD_MAX_LENGTH, {
    message: 'La contraseña no puede exceder 72 caracteres.',
  })
  @IsStrongUsuarioPassword()
  password!: string;

  /**
   * Rol asignado dentro del personal de biblioteca ('ADMIN' o 'BIBLIOTECARIO').
   * @example 'BIBLIOTECARIO'
   */
  @IsIn(ROLES_PERSONAL, {
    message: 'El rol del personal debe ser ADMIN o BIBLIOTECARIO.',
  })
  rol!: RolPersonal;

  /**
   * Teléfono de contacto opcional.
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
  @IsString()
  @MaxLength(20)
  telefono?: string | null;

  /**
   * Área o departamento de adscripción opcional.
   * @example 'Dirección de Biblioteca'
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
  carreraOArea?: string | null;

  /**
   * URL o ruta de fotografía de perfil opcional.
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
  @MaxLength(2048)
  fotografiaUrl?: string | null;
}

export class ActualizarPersonalDto {
  /**
   * Nuevo identificador de empleado institucional (opcional).
   * @example 'BIB-0002'
   */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsString()
  @Length(3, 50)
  matriculaOIdentificador?: string;

  /**
   * Nombre(s) de pila actualizados (opcional).
   * @example 'Laura Sofía'
   */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(2, 100)
  nombre?: string;

  /**
   * Apellidos actualizados (opcional).
   * @example 'Mendoza Herrera'
   */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(2, 100)
  apellidos?: string;

  /**
   * Correo electrónico institucional actualizado (opcional).
   * @example 'laura.mendoza@bibliotk.edu.mx'
   */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(150)
  email?: string;

  /**
   * Nueva contraseña de acceso (opcional; si se envía debe tener mínimo 8 caracteres, 1 mayúscula, 1 minúscula, 1 número y 1 carácter especial).
   * @example 'NuevaClave#2026'
   */
  @IsOptional()
  @IsString({ message: 'La contraseña debe ser una cadena de texto.' })
  @MinLength(PASSWORD_MIN_LENGTH, {
    message: 'La contraseña debe tener al menos 8 caracteres.',
  })
  @MaxLength(PASSWORD_MAX_LENGTH, {
    message: 'La contraseña no puede exceder 72 caracteres.',
  })
  @IsStrongUsuarioPassword()
  password?: string;

  /**
   * Nuevo rol administrativo ('ADMIN' o 'BIBLIOTECARIO') (opcional).
   * @example 'ADMIN'
   */
  @IsOptional()
  @IsIn(ROLES_PERSONAL, {
    message: 'El rol del personal debe ser ADMIN o BIBLIOTECARIO.',
  })
  rol?: RolPersonal;

  /**
   * Nuevo estado operativo de la cuenta ('ACTIVO', 'SUSPENDIDO' o 'INACTIVO') (opcional).
   * @example 'SUSPENDIDO'
   */
  @IsOptional()
  @IsIn(ESTADOS_PERSONAL, {
    message: 'El estado del personal debe ser ACTIVO, SUSPENDIDO o INACTIVO.',
  })
  estado?: EstadoPersonal;

  /**
   * Motivo de suspensión o baja administrativa (opcional).
   * @example 'Cambio de adscripción laboral.'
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
  @MaxLength(500)
  motivoRechazoOSuspension?: string | null;

  /**
   * Teléfono de contacto actualizado (opcional).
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
  @IsString()
  @MaxLength(20)
  telefono?: string | null;

  /**
   * Área o departamento de adscripción actualizado (opcional).
   * @example 'Coordinación de Acervo'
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
  carreraOArea?: string | null;

  /**
   * URL o ruta de fotografía de perfil actualizada (opcional).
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
  @MaxLength(2048)
  fotografiaUrl?: string | null;
}

/**
 * Estado del segundo factor de autenticación (MFA TOTP) de una cuenta de personal.
 */
export class EstadoMfaPersonalDto {
  /**
   * Indica si el colaborador completó el enrolamiento y tiene MFA activo.
   * @example true
   */
  habilitado!: boolean;

  /**
   * Marca de tiempo ISO hasta la cual el MFA está bloqueado por intentos fallidos, o `null` si no tiene bloqueo activo.
   * @example null
   */
  bloqueadoHasta!: string | null;

  /**
   * Marca de tiempo ISO en que activó su MFA por última vez, o `null` si nunca lo ha activado.
   * @example "2026-11-15T18:30:00.000Z"
   */
  fechaActivacion!: string | null;
}

/**
 * Cuenta de personal administrativo o bibliotecario con el estado resumido de su MFA.
 */
export class PersonalConMfaDto extends UsuarioPublicoDto {
  /**
   * Estado actual del segundo factor de autenticación (MFA) del colaborador.
   */
  mfa!: EstadoMfaPersonalDto;
}

/**
 * Respuesta paginada del listado de personal administrativo y bibliotecario.
 */
export class PaginatedPersonalResponseDto {
  /**
   * Listado de cuentas de personal administrativo y bibliotecario con su estado MFA.
   */
  data!: PersonalConMfaDto[];

  /**
   * Metadatos de paginación de la consulta.
   */
  meta!: MetadatosPaginacionUsuariosDto;
}
