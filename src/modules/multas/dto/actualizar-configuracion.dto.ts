import { Transform } from 'class-transformer';
import { IsIn, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import type { TipoDatoConfiguracion } from '../../../database/schema/multas-auditoria.schema';

export const CLAVES_CONFIGURACION_PERMITIDAS = [
  'MONTO_MULTA_DIARIA',
  'DIAS_PRESTAMO_DEFAULT',
  'MAX_LIBROS_DEFAULT',
  'MAX_RENOVACIONES',
] as const;

export type ClaveConfiguracionPermitida =
  (typeof CLAVES_CONFIGURACION_PERMITIDAS)[number];

export interface LimiteParametroConfiguracion {
  min: number;
  max: number | null;
  entero: boolean;
  maxDecimales: number;
  etiqueta: string;
}

/**
 * Topes operativos permitidos por clave para los parámetros globales en `configuracion_sistema`.
 */
export const LIMITES_CONFIGURACION: Readonly<
  Record<ClaveConfiguracionPermitida, LimiteParametroConfiguracion>
> = {
  DIAS_PRESTAMO_DEFAULT: {
    min: 1,
    max: 31,
    entero: true,
    maxDecimales: 0,
    etiqueta: 'días de préstamo',
  },
  MONTO_MULTA_DIARIA: {
    min: 0,
    max: 100,
    entero: false,
    maxDecimales: 2,
    etiqueta: 'pesos MXN',
  },
  MAX_LIBROS_DEFAULT: {
    min: 0,
    max: null,
    entero: true,
    maxDecimales: 0,
    etiqueta: 'libros',
  },
  MAX_RENOVACIONES: {
    min: 0,
    max: null,
    entero: true,
    maxDecimales: 0,
    etiqueta: 'renovaciones',
  },
};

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
