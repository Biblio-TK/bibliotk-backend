import { IsUUID } from 'class-validator';

export class SesionActivaDto {
  /**
   * Identificador de la sesión; se usa para cerrarla de forma remota.
   * @example '7c9e6679-7425-40de-944b-e07fc1f90ae7'
   */
  id!: string;

  /**
   * Navegador y sistema operativo en forma legible.
   * @example 'Chrome en Windows'
   */
  dispositivo!: string | null;

  /**
   * User-Agent original del cliente.
   * @example 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
   */
  userAgent!: string | null;

  /**
   * Dirección IP desde la que se inició la sesión.
   * @example '192.168.1.10'
   */
  ip!: string | null;

  /**
   * Fecha y hora de inicio de la sesión (ISO 8601).
   * @example '2026-12-08T15:30:00.000Z'
   */
  creadaEn!: string;

  /**
   * Última petición autenticada de la sesión (ISO 8601, precisión de un minuto).
   * @example '2026-12-08T16:05:00.000Z'
   */
  ultimaActividadEn!: string;

  /**
   * Fecha y hora en que expira el token de la sesión (ISO 8601).
   * @example '2026-12-08T23:30:00.000Z'
   */
  expiraEn!: string;

  /**
   * Indica si es la sesión del token con el que se hace la consulta.
   * @example true
   */
  actual!: boolean;
}

export class SesionesRevocadasResponseDto {
  /**
   * Número de sesiones cerradas por la operación.
   * @example 2
   */
  revocadas!: number;
}

export class SesionIdParamDto {
  /**
   * Identificador de la sesión a cerrar.
   * @example '7c9e6679-7425-40de-944b-e07fc1f90ae7'
   */
  @IsUUID('4', {
    message: 'El identificador de sesión debe ser un UUID válido.',
  })
  id!: string;
}
