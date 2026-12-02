import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  estadoCuentaEnum,
  rolUsuarioEnum,
  type CredencialQrRecord,
  type EstadoCuenta,
  type RolUsuario,
  type UsuarioPublicoRecord,
} from '../../../database/schema/usuarios.schema';

export class FiltroUsuariosDto {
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
   * Filtro opcional por estado de la cuenta ('PENDIENTE', 'ACTIVO', 'RECHAZADO', 'SUSPENDIDO', 'INACTIVO').
   * @example 'PENDIENTE'
   */
  @IsOptional()
  @IsIn(estadoCuentaEnum.enumValues, {
    message:
      'El filtro estado debe ser PENDIENTE, ACTIVO, RECHAZADO, SUSPENDIDO o INACTIVO.',
  })
  estado?: EstadoCuenta;

  /**
   * Filtro opcional por rol operativo del usuario ('ADMIN', 'BIBLIOTECARIO', 'LECTOR').
   * @example 'LECTOR'
   */
  @IsOptional()
  @IsIn(rolUsuarioEnum.enumValues, {
    message: 'El filtro rol debe ser ADMIN, BIBLIOTECARIO o LECTOR.',
  })
  rol?: RolUsuario;

  /**
   * Término de búsqueda parcial por nombre, apellidos, matrícula/identificador o correo electrónico.
   * @example '202614098'
   */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'El parámetro search debe ser una cadena de texto.' })
  @MaxLength(150, {
    message: 'El término de búsqueda no puede exceder 150 caracteres.',
  })
  search?: string;
}

export class CredencialQrDto implements CredencialQrRecord {
  /**
   * Identificador único UUID del registro en `public.credenciales_qr`.
   * @example '880e8400-e29b-41d4-a716-446655440011'
   */
  id!: string;

  /**
   * Identificador UUID del usuario titular de la credencial.
   * @example '550e8400-e29b-41d4-a716-446655440000'
   */
  usuarioId!: string;

  /**
   * Token criptográfico único de 64 caracteres hexadecimales codificado en el código QR.
   * @example '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08'
   */
  qrTokenHash!: string;

  /**
   * Indica si la credencial digital QR se encuentra habilitada para operar en mostrador o kiosco.
   * @example true
   */
  estaActiva!: boolean;

  /**
   * Fecha y hora de emisión o última reactivación del código QR.
   */
  fechaEmision!: Date;

  /**
   * Fecha límite de vigencia de la credencial digital (null si no tiene vencimiento fijo).
   */
  fechaExpiracion!: Date | null;

  /**
   * Fecha de última modificación del registro de credencial.
   */
  updatedAt!: Date;
}

export class UsuarioPublicoDto implements UsuarioPublicoRecord {
  /**
   * Identificador único UUID del usuario.
   * @example '550e8400-e29b-41d4-a716-446655440000'
   */
  id!: string;

  /**
   * Matrícula escolar o identificador institucional único.
   * @example '202614098'
   */
  matriculaOIdentificador!: string;

  /**
   * Nombre(s) de pila del usuario.
   * @example 'María Fernanda'
   */
  nombre!: string;

  /**
   * Apellidos paterno y materno del usuario.
   * @example 'González Rojas'
   */
  apellidos!: string;

  /**
   * Correo electrónico registrado.
   * @example 'mfernanda.gonzalez@universidad.edu.mx'
   */
  email!: string;

  /**
   * Teléfono de contacto (null si no fue proporcionado).
   * @example '+525512345678'
   */
  telefono!: string | null;

  /**
   * URL o ruta de la fotografía de perfil para la credencial digital.
   * @example 'https://storage.bibliotk.edu.mx/perfiles/202614098.webp'
   */
  fotografiaUrl!: string | null;

  /**
   * Programa educativo o área de adscripción.
   * @example 'Ingeniería en Sistemas Computacionales'
   */
  carreraOArea!: string | null;

  /**
   * Nivel de acceso asignado ('ADMIN', 'BIBLIOTECARIO', 'LECTOR').
   * @example 'LECTOR'
   */
  rol: RolUsuario = rolUsuarioEnum.enumValues[2];

  /**
   * Estado actual de la cuenta ('PENDIENTE', 'ACTIVO', 'RECHAZADO', 'SUSPENDIDO', 'INACTIVO').
   * @example 'ACTIVO'
   */
  estado: EstadoCuenta = estadoCuentaEnum.enumValues[0];

  /**
   * Cantidad máxima de libros permitidos en préstamo simultáneo.
   * @example 3
   */
  limiteLibros!: number;

  /**
   * Plazo máximo en días autorizado para préstamos de este usuario.
   * @example 14
   */
  diasPrestamo!: number;

  /**
   * UUID del administrador o bibliotecario que dictaminó la cuenta.
   * @example '770e8400-e29b-41d4-a716-446655440099'
   */
  aprobadoPorId!: string | null;

  /**
   * Fecha y hora en que fue aprobada la cuenta.
   */
  fechaAprobacion!: Date | null;

  /**
   * Motivo registrado en caso de rechazo o suspensión de la cuenta.
   * @example null
   */
  motivoRechazoOSuspension!: string | null;

  /**
   * Indica si el usuario otorgó su consentimiento legal para protección de datos y uso de fotografía (Sección 16.5).
   * @example true
   */
  aceptoTerminos!: boolean;

  /**
   * Fecha y hora en que el usuario otorgó su consentimiento legal de protección de datos.
   */
  fechaConsentimientoDatos!: Date | null;

  /**
   * Fecha y hora del último inicio de sesión exitoso.
   */
  ultimoAcceso!: Date | null;

  /**
   * Fecha de creación de la solicitud o registro.
   */
  createdAt!: Date;

  /**
   * Fecha de última modificación del registro.
   */
  updatedAt!: Date;
}

export class UsuarioConCredencialDto extends UsuarioPublicoDto {
  /**
   * Datos de la credencial digital QR asociada al usuario (o null si aún no ha sido emitida).
   */
  credencialQr!: CredencialQrDto | null;

  /**
   * Indica si el alumno tiene al menos una multa pendiente de pago.
   * @example false
   */
  conMora!: boolean;

  /**
   * Monto total pendiente de pago por multas del alumno (MXN).
   * @example 0
   */
  montoMora!: number;
}

export class MetadatosPaginacionUsuariosDto {
  /**
   * Página actual consultada.
   * @example 1
   */
  page!: number;

  /**
   * Límite de registros por página.
   * @example 10
   */
  limit!: number;

  /**
   * Total de usuarios que coinciden con los criterios de búsqueda.
   * @example 25
   */
  totalItems!: number;

  /**
   * Total de páginas disponibles.
   * @example 3
   */
  totalPages!: number;
}

export class PaginatedUsuariosResponseDto {
  /**
   * Lista de usuarios de la página actual con el estado de su credencial QR.
   */
  data!: UsuarioConCredencialDto[];

  /**
   * Metadatos de paginación.
   */
  meta!: MetadatosPaginacionUsuariosDto;
}

export class DictamenUsuarioResponseDto {
  /**
   * Datos actualizados del usuario tras aplicar el dictamen administrativo.
   */
  usuario!: UsuarioPublicoDto;

  /**
   * Credencial digital QR emitida, reactivada o desactivada durante la transacción ACID (null si fue rechazado sin credencial previa).
   */
  credencialQr!: CredencialQrDto | null;
}

export class ExpedienteCredencialQrDto {
  /**
   * Datos del expediente del lector titular para renderizar el gafete digital en la PWA móvil.
   */
  usuario!: UsuarioPublicoDto;

  /**
   * Credencial digital activa con su `qrTokenHash` y vigencia.
   */
  credencialQr!: CredencialQrDto;
}

export class ValidacionQrMostradorDto {
  /**
   * Indica que el código QR escaneado y la cuenta del lector son válidos para operar préstamos.
   * @example true
   */
  valido!: boolean;

  /**
   * Expediente completo del lector validado (incluye `limiteLibros` y `diasPrestamo` para el módulo de préstamos).
   */
  usuario!: UsuarioPublicoDto;

  /**
   * Datos de la credencial QR escaneada en mostrador o kiosco.
   */
  credencialQr!: CredencialQrDto;
}

export class KpisUsuariosDto {
  /**
   * Total de alumnos registrados en el padrón.
   * @example 1420
   */
  totalUsuarios!: number;

  /**
   * Alumnos sin adeudos pendientes.
   * @example 1385
   */
  usuariosSolventes!: number;

  /**
   * Porcentaje de alumnos solventes sobre el total del padrón.
   * @example 97.5
   */
  porcentajeSolvencia!: number;

  /**
   * Alumnos con al menos una multa pendiente de pago.
   * @example 28
   */
  conMora!: number;

  /**
   * Monto total pendiente de pago por concepto de multas.
   * @example 420.0
   */
  montoMoraTotal!: number;

  /**
   * Credenciales QR activas emitidas a alumnos del padrón.
   * @example 1310
   */
  credencialesEmitidas!: number;

  /**
   * Alumnos del padrón que aún no cuentan con una credencial QR activa.
   * @example 110
   */
  credencialesPendientes!: number;
}
