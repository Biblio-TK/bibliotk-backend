import type { DrizzleDatabase } from '../../database/database.provider';
import { MetricsService, VENTANA_LATENCIAS } from './metrics.service';

describe('MetricsService', () => {
  const crearServicio = (execute: jest.Mock) =>
    new MetricsService({ execute } as unknown as DrizzleDatabase);

  it('cuenta peticiones por status y por clase', async () => {
    const servicio = crearServicio(jest.fn().mockResolvedValue([]));

    servicio.registrarPeticion(200, 10);
    servicio.registrarPeticion(200, 20);
    servicio.registrarPeticion(401, 5);
    servicio.registrarPeticion(503, 40);

    const metricas = await servicio.obtenerMetricas();

    expect(metricas.peticiones).toEqual({
      total: 4,
      porStatus: { '200': 2, '401': 1, '503': 1 },
      porClase: { '2xx': 2, '4xx': 1, '5xx': 1 },
    });
  });

  it('calcula p50 y p95 por rango más cercano', () => {
    const servicio = crearServicio(jest.fn());

    for (let ms = 1; ms <= 100; ms += 1) {
      servicio.registrarPeticion(200, ms);
    }

    expect(servicio.percentil(50)).toBe(50);
    expect(servicio.percentil(95)).toBe(95);
  });

  it('devuelve percentiles null sin muestras', async () => {
    const servicio = crearServicio(jest.fn().mockResolvedValue([]));

    const metricas = await servicio.obtenerMetricas();

    expect(metricas.latenciaMs).toEqual({ p50: null, p95: null, muestras: 0 });
  });

  it('conserva solo las últimas latencias de la ventana', () => {
    const servicio = crearServicio(jest.fn());

    for (let i = 0; i < VENTANA_LATENCIAS; i += 1) {
      servicio.registrarPeticion(200, 1000);
    }
    for (let i = 0; i < VENTANA_LATENCIAS; i += 1) {
      servicio.registrarPeticion(200, 1);
    }

    expect(servicio.percentil(95)).toBe(1);
  });

  it('reporta la base de datos up con su latencia', async () => {
    const servicio = crearServicio(jest.fn().mockResolvedValue([]));

    const { baseDeDatos } = await servicio.obtenerMetricas();

    expect(baseDeDatos.estado).toBe('up');
    expect(typeof baseDeDatos.latenciaMs).toBe('number');
  });

  it('reporta la base de datos down sin lanzar error', async () => {
    const servicio = crearServicio(
      jest.fn().mockRejectedValue(new Error('ECONNREFUSED')),
    );

    const { baseDeDatos } = await servicio.obtenerMetricas();

    expect(baseDeDatos).toEqual({ estado: 'down', latenciaMs: null });
  });
});
