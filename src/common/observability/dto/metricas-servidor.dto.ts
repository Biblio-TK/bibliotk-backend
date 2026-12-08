import { ApiProperty } from '@nestjs/swagger';

export class MetricasPeticionesDto {
  /**
   * Peticiones HTTP atendidas desde el arranque del proceso.
   * @example 1284
   */
  total!: number;

  /**
   * Peticiones agrupadas por código de estado HTTP.
   * @example { "200": 1200, "401": 60, "429": 4 }
   */
  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'number' },
  })
  porStatus!: Record<string, number>;

  /**
   * Peticiones agrupadas por clase de estado (2xx, 4xx, 5xx).
   * @example { "2xx": 1200, "4xx": 64 }
   */
  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'number' },
  })
  porClase!: Record<string, number>;
}

export class MetricasLatenciaDto {
  /**
   * Percentil 50 de latencia en milisegundos (null si aún no hay muestras).
   * @example 12.4
   */
  @ApiProperty({ type: Number, nullable: true })
  p50!: number | null;

  /**
   * Percentil 95 de latencia en milisegundos (null si aún no hay muestras).
   * @example 85.1
   */
  @ApiProperty({ type: Number, nullable: true })
  p95!: number | null;

  /**
   * Cantidad de peticiones recientes usadas para calcular los percentiles (máximo 1000).
   * @example 1000
   */
  muestras!: number;
}

export class MetricasBaseDeDatosDto {
  /**
   * Estado de la conexión con PostgreSQL.
   * @example 'up'
   */
  @ApiProperty({ enum: ['up', 'down'] })
  estado!: 'up' | 'down';

  /**
   * Tiempo de respuesta de `SELECT 1` en milisegundos (null si está caída).
   * @example 1.8
   */
  @ApiProperty({ type: Number, nullable: true })
  latenciaMs!: number | null;
}

export class MetricasServidorDto {
  /**
   * Fecha y hora de la consulta en formato ISO 8601.
   * @example '2026-12-08T16:00:00.000Z'
   */
  timestamp!: string;

  /**
   * Segundos transcurridos desde que arrancó el proceso.
   * @example 86400
   */
  uptimeSegundos!: number;

  peticiones!: MetricasPeticionesDto;

  latenciaMs!: MetricasLatenciaDto;

  baseDeDatos!: MetricasBaseDeDatosDto;
}
