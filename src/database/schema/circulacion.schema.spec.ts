import { getTableConfig } from 'drizzle-orm/pg-core';
import { CLAVES_CONFIGURACION_PERMITIDAS } from '../../modules/multas/dto/actualizar-configuracion.dto';
import { prestamos } from './circulacion.schema';

describe('circulacion.schema (Drizzle ORM)', () => {
  it('debe declarar unique en id_transaccion_local y los índices sincronizados con V1__initial_schema.sql', () => {
    const config = getTableConfig(prestamos);

    const idTxLocalCol = config.columns.find(
      (col) => col.name === 'id_transaccion_local',
    );
    expect(idTxLocalCol?.isUnique).toBe(true);

    const indicesPorNombre = new Map(
      config.indexes.map((idx) => [idx.config.name, idx]),
    );

    expect(indicesPorNombre.has('idx_unico_ejemplar_prestado')).toBe(true);
    expect(
      indicesPorNombre.get('idx_unico_ejemplar_prestado')?.config.unique,
    ).toBe(true);
    expect(
      indicesPorNombre.get('idx_unico_ejemplar_prestado')?.config.where,
    ).toBeDefined();

    expect(indicesPorNombre.has('idx_prestamos_usuario_estado')).toBe(true);

    expect(indicesPorNombre.has('idx_prestamos_fecha_limite')).toBe(true);
    expect(
      indicesPorNombre.get('idx_prestamos_fecha_limite')?.config.where,
    ).toBeDefined();

    const checksPorNombre = new Set(config.checks.map((c) => c.name));
    expect(checksPorNombre.has('chk_prestamos_renovaciones_usadas')).toBe(true);
    expect(checksPorNombre.has('chk_fechas_prestamo')).toBe(true);
  });

  it('debe mantener únicamente las 4 claves oficiales en CLAVES_CONFIGURACION_PERMITIDAS sin duplicados', () => {
    expect([...CLAVES_CONFIGURACION_PERMITIDAS]).toEqual([
      'MONTO_MULTA_DIARIA',
      'DIAS_PRESTAMO_DEFAULT',
      'MAX_LIBROS_DEFAULT',
      'MAX_RENOVACIONES',
    ]);
  });
});
