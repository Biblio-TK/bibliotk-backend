import { sql, type SQL, type SQLWrapper } from 'drizzle-orm';

/**
 * Caracteres acentuados y diacríticos de entrada para normalización en PostgreSQL
 * mediante `TRANSLATE(...)` sin requerir la extensión `unaccent`.
 */
export const ACENTOS_SQL_ORIGEN =
  'ÁÀÄÂÃÅÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑÇÝáàäâãåéèëêíìïîóòöôõúùüûñçýÿ';

/**
 * Caracteres ASCII equivalentes (en minúsculas) posicionalmente alineados con `ACENTOS_SQL_ORIGEN`.
 */
export const ACENTOS_SQL_DESTINO =
  'aaaaaaeeeeiiiiooooouuuuncyaaaaaaeeeeiiiiooooouuuuncyy';

/**
 * Normaliza texto de búsqueda eliminando acentos/diacríticos, colapsando espacios
 * y pasando a minúsculas para comparaciones tolerantes a tildes.
 */
export function normalizarTextoBusqueda(valor: string): string {
  return valor
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Escapa comodines especiales de SQL `LIKE`/`ILIKE` (`\`, `%`, `_`) para búsqueda literal.
 */
export function escaparPatronLike(valor: string): string {
  return valor.replace(/[\\%_]/g, '\\$&');
}

/**
 * Divide una consulta en tokens individuales normalizados y sin vacíos para matching multi-palabra (`AND`).
 */
export function tokenizarBusqueda(consulta: string): string[] {
  const normalizado = normalizarTextoBusqueda(consulta);
  if (normalizado.length === 0) {
    return [];
  }
  return Array.from(new Set(normalizado.split(' ')));
}

/**
 * Normaliza un término de ISBN o código removiendo guiones, espacios y pasando a minúsculas.
 */
export function normalizarIsbnBusqueda(valor: string): string {
  return valor.replace(/[-\s]/g, '').toLowerCase().trim();
}

/**
 * Construye una expresión SQL en PostgreSQL equivalente a `normalizarTextoBusqueda`
 * sobre cualquier columna o expresión SQL, tolerante a valores `NULL`.
 */
export function sqlTextoNormalizado(expresion: SQL | SQLWrapper): SQL {
  return sql`LOWER(TRANSLATE(COALESCE(${expresion}, ''), ${sql.raw(`'${ACENTOS_SQL_ORIGEN}'`)}, ${sql.raw(`'${ACENTOS_SQL_DESTINO}'`)}))`;
}

/**
 * Construye una expresión SQL en PostgreSQL que normaliza ISBN o códigos de barras
 * eliminando guiones y espacios y convirtiendo a minúsculas.
 */
export function sqlIsbnNormalizado(expresion: SQL | SQLWrapper): SQL {
  return sql`LOWER(REPLACE(REPLACE(COALESCE(${expresion}, ''), '-', ''), ' ', ''))`;
}
