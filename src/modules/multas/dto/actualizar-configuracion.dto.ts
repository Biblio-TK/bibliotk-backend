import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import type { TipoDatoConfiguracion } from '../../../database/schema/multas-auditoria.schema';

export const CLAVES_CONFIGURACION_PERMITIDAS = [
  'MONTO_MULTA_DIARIA',
  'DIAS_PRESTAMO_DEFAULT',
  'LIMITE_LIBROS_DEFAULT',
  'MAX_LIBROS_DEFAULT',
  'MAX_RENOVACIONES',
] as const;

export type ClaveConfiguracionPermitida =
  (typeof CLAVES_CONFIGURACION_PERMITIDAS)[number];

export class ClaveConfiguracionParamDto {
  /**
   * Clave del parámetro a modificar.
   * @example 'MONTO_MULTA_DIARIA'
   */
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsIn(CLAVES_CONFIGURACION_PERMITIDAS, {
    message:
      'La clave solicitada no pertenece a los parámetros de negocio permitidos en configuracion_sistema.',
  })
  clave!: ClaveConfiguracionPermitida;
}

export class ActualizarConfiguracionDto {
  /**
   * Nuevo valor del parámetro.
   * @example '20.00'
   */
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  valor!: string;

  /**
   * ID del administrador que actualiza el valor.
   * @example '660e8400-e29b-41d4-a716-446655440001'
   */
  @IsOptional()
  @IsUUID()
  actualizadoPorId?: string;
}

export class ParametroConfiguracionDto {
  /**
   * Clave del parámetro.
   * @example 'MONTO_MULTA_DIARIA'
   */
  clave!: string;

  /**
   * Valor actual del parámetro.
   * @example '15.00'
   */
  valor!: string;

  /**
   * Tipo de dato del parámetro (STRING, NUMBER, BOOLEAN, JSON).
   * @example 'NUMBER'
   */
  tipoDato!: TipoDatoConfiguracion;

  /**
   * Descripción del parámetro.
   * @example 'Tarifa económica en MXN cobrada por cada día natural de retraso.'
   */
  descripcion!: string;

  /**
   * ID del último administrador que lo modificó.
   * @example null
   */
  actualizadoPorId!: string | null;

  /**
   * Fecha de última modificación.
   * @example '2026-11-17T22:00:00.000Z'
   */
  updatedAt!: string;
}
