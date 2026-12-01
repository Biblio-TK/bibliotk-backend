import { PgDialect } from 'drizzle-orm/pg-core';
import { condicionPorEtiquetaDisponibilidad } from './catalogo.repository';

const dialect = new PgDialect();
const aTexto = (
  etiqueta: Parameters<typeof condicionPorEtiquetaDisponibilidad>[0],
) => {
  const { sql, params } = dialect.sqlToQuery(
    condicionPorEtiquetaDisponibilidad(etiqueta),
  );
  return { sql: sql.replace(/\s+/g, ' '), params };
};

describe('condicionPorEtiquetaDisponibilidad', () => {
  it('DISPONIBLE_AHORA: libro digital o con algún ejemplar DISPONIBLE', () => {
    const { sql, params } = aTexto('DISPONIBLE_AHORA');

    expect(sql).toMatch(/"libros"\."formato" = \$\d/);
    expect(sql).toMatch(/ or exists/i);
    expect(params).toEqual(expect.arrayContaining(['DIGITAL', 'DISPONIBLE']));
    expect(params).not.toContain('SOLO_SALA');
  });

  it('PRESTAMO_EN_SALA: físico, sin ejemplares DISPONIBLE y con alguno SOLO_SALA', () => {
    const { sql, params } = aTexto('PRESTAMO_EN_SALA');

    expect(sql).toMatch(/not exists/i);
    expect(sql).toMatch(/ and exists/i);
    expect(params).toEqual(
      expect.arrayContaining(['FISICO', 'DISPONIBLE', 'SOLO_SALA']),
    );
  });

  it('NO_DISPONIBLE: físico, sin ejemplares DISPONIBLE ni SOLO_SALA', () => {
    const { sql, params } = aTexto('NO_DISPONIBLE');

    expect(sql.match(/not exists/gi)).toHaveLength(2);
    expect(params).toEqual(
      expect.arrayContaining(['FISICO', 'DISPONIBLE', 'SOLO_SALA']),
    );
  });
});
