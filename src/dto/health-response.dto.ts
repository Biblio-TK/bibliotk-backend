export class HealthCheckResponseDto {
  /**
   * Estado general del servidor ('ok').
   * @example 'ok'
   */
  status!: 'ok';

  /**
   * Estado de conectividad con PostgreSQL ('up').
   * @example 'up'
   */
  database!: 'up';

  /**
   * Fecha y hora de la verificación en formato ISO 8601.
   * @example '2026-11-29T21:20:00.000Z'
   */
  timestamp!: string;
}
