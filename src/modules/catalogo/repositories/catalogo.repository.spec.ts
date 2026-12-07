import { PgDialect } from 'drizzle-orm/pg-core';
import {
  condicionPorEtiquetaDisponibilidad,
  construirCondicionBusquedaCatalogo,
  construirRelevanciaBusquedaCatalogo,
} from './catalogo.repository';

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

describe('búsqueda tolerante a acentos, multi-palabra y relevancia en CatalogoRepository', () => {
  it('debe retornar undefined si el término de búsqueda está vacío', () => {
    expect(construirCondicionBusquedaCatalogo('   ')).toBeUndefined();
  });

  it('debe buscar sin acentos en título, subtítulo, editorial, categoría, autor e ISBN', () => {
    const condicion = construirCondicionBusquedaCatalogo('Programación');
    expect(condicion).toBeDefined();

    const query = dialect.sqlToQuery(condicion!);
    expect(query.sql).toContain('TRANSLATE(');
    expect(query.sql).not.toContain('unaccent');
    expect(query.sql).toContain('"libros"."titulo"');
    expect(query.sql).toContain('"libros"."subtitulo"');
    expect(query.sql).toContain('"libros"."editorial"');
    expect(query.sql).toContain('"categorias"."nombre"');
    expect(query.sql).toContain('"autores"."nombre_completo"');
    expect(query.sql).toContain('"libros"."isbn"');
    expect(query.params).toContain('%programacion%');
  });

  it('debe requerir todos los tokens (AND) para búsquedas multi-palabra como título + autor', () => {
    const condicion = construirCondicionBusquedaCatalogo('clean martin');
    expect(condicion).toBeDefined();

    const query = dialect.sqlToQuery(condicion!);
    expect(query.params).toContain('%clean%');
    expect(query.params).toContain('%martin%');
  });

  it('debe normalizar guiones al buscar por ISBN', () => {
    const condicion = construirCondicionBusquedaCatalogo('978-013-235-0884');
    expect(condicion).toBeDefined();

    const query = dialect.sqlToQuery(condicion!);
    expect(query.sql).toContain('REPLACE(');
    expect(query.params).toContain('%9780132350884%');
  });

  it('debe construir expresión CASE de relevancia normalizada para ordenamiento', () => {
    const relevancia = construirRelevanciaBusquedaCatalogo('Cálculo');
    const query = dialect.sqlToQuery(relevancia);

    expect(query.sql).toContain('CASE');
    expect(query.sql).toContain('TRANSLATE(');
    expect(query.params).toContain('calculo');
    expect(query.params).toContain('calculo%');
    expect(query.params).toContain('%calculo%');
  });
});
