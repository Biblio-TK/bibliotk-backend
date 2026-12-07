import { getTableConfig } from 'drizzle-orm/pg-core';
import {
  estadoSolicitudAutoprestamoEnum,
  solicitudesAutoprestamo,
  solicitudesAutoprestamoEjemplares,
} from './autoprestamo.schema';

describe('autoprestamo.schema (Drizzle ORM)', () => {
  it('debe declarar el enum estado_solicitud_autoprestamo con los 4 estados oficiales', () => {
    expect(estadoSolicitudAutoprestamoEnum.enumValues).toEqual([
      'PENDIENTE',
      'AUTORIZADA',
      'CANCELADA',
      'EXPIRADA',
    ]);
  });

  it('debe definir solicitudes_autoprestamo y sus índices sincronizados con V7__solicitudes_autoprestamo.sql', () => {
    const config = getTableConfig(solicitudesAutoprestamo);
    const colFolio = config.columns.find((col) => col.name === 'folio');

    expect(colFolio?.isUnique).toBe(true);

    const indicesPorNombre = new Map(
      config.indexes.map((idx) => [idx.config.name, idx]),
    );
    expect(
      indicesPorNombre.has('idx_solicitudes_autoprestamo_estado_expira'),
    ).toBe(true);
    expect(
      indicesPorNombre.has('idx_solicitudes_autoprestamo_usuario_estado'),
    ).toBe(true);
    expect(
      indicesPorNombre.has('idx_solicitudes_autoprestamo_created_at'),
    ).toBe(true);
  });

  it('debe definir solicitudes_autoprestamo_ejemplares con unicidad (solicitud_id, ejemplar_id) e índices', () => {
    const config = getTableConfig(solicitudesAutoprestamoEjemplares);
    const indicesPorNombre = new Map(
      config.indexes.map((idx) => [idx.config.name, idx]),
    );

    expect(indicesPorNombre.has('uq_solicitud_autoprestamo_ejemplar')).toBe(
      true,
    );
    expect(
      indicesPorNombre.get('uq_solicitud_autoprestamo_ejemplar')?.config.unique,
    ).toBe(true);
    expect(
      indicesPorNombre.has('idx_solicitudes_autoprestamo_ejemplares_solicitud'),
    ).toBe(true);
    expect(
      indicesPorNombre.has('idx_solicitudes_autoprestamo_ejemplares_ejemplar'),
    ).toBe(true);
  });
});
