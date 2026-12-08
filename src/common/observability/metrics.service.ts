import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import {
  DRIZZLE_DB,
  type DrizzleDatabase,
} from '../../database/database.provider';
import type { MetricasServidorDto } from './dto/metricas-servidor.dto';

/** Cantidad de latencias recientes usadas para calcular p50/p95. */
export const VENTANA_LATENCIAS = 1000;

/**
 * Acumula métricas en memoria del proceso (peticiones por status y latencias
 * recientes) y las expone junto con el estado de PostgreSQL.
 *
 * Los contadores se reinician con cada despliegue: sirven para monitoreo
 * operativo inmediato, no como histórico.
 */
@Injectable()
export class MetricsService {
  private readonly iniciadoEn = Date.now();
  private totalPeticiones = 0;
  private readonly peticionesPorStatus = new Map<number, number>();
  private readonly latencias: number[] = [];
  private siguienteIndice = 0;

  constructor(@Inject(DRIZZLE_DB) private readonly db: DrizzleDatabase) {}

  registrarPeticion(status: number, duracionMs: number): void {
    this.totalPeticiones += 1;
    this.peticionesPorStatus.set(
      status,
      (this.peticionesPorStatus.get(status) ?? 0) + 1,
    );

    if (this.latencias.length < VENTANA_LATENCIAS) {
      this.latencias.push(duracionMs);
    } else {
      this.latencias[this.siguienteIndice] = duracionMs;
    }
    this.siguienteIndice = (this.siguienteIndice + 1) % VENTANA_LATENCIAS;
  }

  /**
   * Percentil por rango más cercano sobre la ventana de latencias recientes.
   */
  percentil(p: number): number | null {
    if (this.latencias.length === 0) {
      return null;
    }

    const ordenadas = [...this.latencias].sort((a, b) => a - b);
    const rango = Math.ceil((p / 100) * ordenadas.length);
    const indice = Math.min(Math.max(rango - 1, 0), ordenadas.length - 1);
    return redondear(ordenadas[indice]);
  }

  async obtenerMetricas(): Promise<MetricasServidorDto> {
    const porStatus: Record<string, number> = {};
    const porClase: Record<string, number> = {};

    for (const [status, total] of [...this.peticionesPorStatus].sort(
      ([a], [b]) => a - b,
    )) {
      porStatus[String(status)] = total;
      const clase = `${Math.floor(status / 100)}xx`;
      porClase[clase] = (porClase[clase] ?? 0) + total;
    }

    return {
      timestamp: new Date().toISOString(),
      uptimeSegundos: Math.floor((Date.now() - this.iniciadoEn) / 1000),
      peticiones: {
        total: this.totalPeticiones,
        porStatus,
        porClase,
      },
      latenciaMs: {
        p50: this.percentil(50),
        p95: this.percentil(95),
        muestras: this.latencias.length,
      },
      baseDeDatos: await this.verificarBaseDeDatos(),
    };
  }

  private async verificarBaseDeDatos(): Promise<
    MetricasServidorDto['baseDeDatos']
  > {
    const inicio = performance.now();

    try {
      await this.db.execute(sql`SELECT 1`);
      return {
        estado: 'up',
        latenciaMs: redondear(performance.now() - inicio),
      };
    } catch {
      return { estado: 'down', latenciaMs: null };
    }
  }
}

function redondear(valor: number): number {
  return Math.round(valor * 10) / 10;
}
