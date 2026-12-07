import { PgDialect } from 'drizzle-orm/pg-core';
import { libros } from '../schema/books.schema';
import {
  ACENTOS_SQL_DESTINO,
  ACENTOS_SQL_ORIGEN,
  escaparPatronLike,
  normalizarIsbnBusqueda,
  normalizarTextoBusqueda,
  sqlIsbnNormalizado,
  sqlTextoNormalizado,
  tokenizarBusqueda,
} from './sql-search.util';

describe('sql-search.util', () => {
  const dialect = new PgDialect();

  it('debe mantener mapeo posicional 1 a 1 entre caracteres acentuados y destino ASCII', () => {
    expect(ACENTOS_SQL_ORIGEN.length).toBe(ACENTOS_SQL_DESTINO.length);
  });

  it('debe normalizar acentos, espacios múltiples y mayúsculas', () => {
    expect(normalizarTextoBusqueda('  Programación   Básica Ñandú  ')).toBe(
      'programacion basica nandu',
    );
  });

  it('debe escapar caracteres especiales de LIKE/ILIKE', () => {
    expect(escaparPatronLike('100%_test\\path')).toBe('100\\%\\_test\\\\path');
  });

  it('debe tokenizar consultas en términos únicos normalizados', () => {
    expect(tokenizarBusqueda('Clean   Code  Martín  clean')).toEqual([
      'clean',
      'code',
      'martin',
    ]);
    expect(tokenizarBusqueda('   ')).toEqual([]);
  });

  it('debe normalizar ISBN y códigos removiendo guiones y espacios', () => {
    expect(normalizarIsbnBusqueda(' 978-013 235-0884 ')).toBe('9780132350884');
  });

  it('debe compilar SQL de texto normalizado con TRANSLATE sin requerir unaccent', () => {
    const consulta = dialect.sqlToQuery(sqlTextoNormalizado(libros.titulo));
    expect(consulta.sql).toContain(
      'LOWER(TRANSLATE(COALESCE("libros"."titulo", \'\')',
    );
    expect(consulta.sql).not.toContain('unaccent');
  });

  it('debe compilar SQL de ISBN normalizado removiendo guiones y espacios', () => {
    const consulta = dialect.sqlToQuery(sqlIsbnNormalizado(libros.isbn));
    expect(consulta.sql).toBe(
      "LOWER(REPLACE(REPLACE(COALESCE(\"libros\".\"isbn\", ''), '-', ''), ' ', ''))",
    );
  });
});
