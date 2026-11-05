import { Transform } from 'class-transformer';
import {
  IsIn,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import type { EstadoCuenta } from '../../../database/schema/usuarios.schema';

export const ESTADOS_DICTAMEN = ['ACTIVO', 'RECHAZADO', 'SUSPENDIDO'] as const;
export type EstadoDictamen = Extract<
  EstadoCuenta,
  (typeof ESTADOS_DICTAMEN)[number]
>;

export class UsuarioIdParamDto {
  /**
   * Identificador único UUID v4 del usuario en `public.usuarios`.
   * @example '550e8400-e29b-41d4-a716-446655440000'
   */
  @IsUUID('4', {
    message: 'El identificador del usuario debe ser un UUID v4 válido.',
  })
  id!: string;
}

export class QrTokenParamDto {
  /**
   * Token criptográfico único (`qr_token_hash`) codificado en la credencial digital QR del lector.
   * @example '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08'
   */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'El token QR debe ser una cadena de texto.' })
  @IsNotEmpty({ message: 'El token QR es obligatorio.' })
  @MaxLength(128, {
    message: 'El token QR no puede exceder 128 caracteres.',
  })
  token!: string;
}

export class DictaminarUsuarioDto {
  /**
   * Nuevo estado de la cuenta tras la revisión administrativa ('ACTIVO', 'RECHAZADO' o 'SUSPENDIDO').
   * @example 'ACTIVO'
   */
  @IsIn(ESTADOS_DICTAMEN, {
    message:
      'El nuevoEstado de dictaminación debe ser ACTIVO, RECHAZADO o SUSPENDIDO.',
  })
  nuevoEstado!: EstadoDictamen;

  /**
   * Identificador UUID del administrador o bibliotecario que ejecuta el dictamen.
   * @example '770e8400-e29b-41d4-a716-446655440099'
   */
  @IsUUID('4', {
    message: 'El campo aprobadoPorId debe ser un UUID v4 válido.',
  })
  aprobadoPorId!: string;

  /**
   * Motivo o justificación administrativa (obligatorio cuando nuevoEstado es 'RECHAZADO' o 'SUSPENDIDO').
   * @example 'Comprobante de inscripción ilegible o matrícula no vigente en el semestre actual.'
   */
  @ValidateIf(
    (dto: DictaminarUsuarioDto) =>
      dto.nuevoEstado === 'RECHAZADO' || dto.nuevoEstado === 'SUSPENDIDO',
  )
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value === 'string') {
      const trimmed = value.trim();
      return trimmed.length > 0 ? trimmed : undefined;
    }
    return value;
  })
  @IsString({
    message: 'El motivo de rechazo o suspensión debe ser una cadena de texto.',
  })
  @IsNotEmpty({
    message:
      'El motivo de rechazo o suspensión es obligatorio cuando el estado es RECHAZADO o SUSPENDIDO.',
  })
  @MaxLength(1000, {
    message:
      'El motivo de rechazo o suspensión no puede exceder 1000 caracteres.',
  })
  motivoRechazoOSuspension?: string | null;

  /**
   * Fecha límite opcional de vigencia para la credencial digital QR en formato ISO 8601 (aplicable al aprobar a 'ACTIVO').
   * @example '2027-06-30T23:59:59.000Z'
   */
  @IsOptional()
  @IsISO8601(
    {},
    {
      message:
        'La fecha de expiración de la credencial debe tener un formato de fecha ISO 8601 válido.',
    },
  )
  fechaExpiracionCredencial?: string | null;
}
