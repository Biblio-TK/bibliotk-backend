import { getTableConfig } from 'drizzle-orm/pg-core';
import {
  autores,
  categorias,
  DEFAULT_BOOK_COVER_PLACEHOLDER,
  ejemplares,
  libros,
  librosAutores,
} from './books.schema';

describe('books.schema (Drizzle ORM)', () => {
  it('debe definir la ruta pública estándar del placeholder de portada', () => {
    expect(DEFAULT_BOOK_COVER_PLACEHOLDER).toBe('/images/book-placeholder.svg');
  });

  it('debe incluir los campos de ubicación topográfica (pasillo, estante) y categoría', () => {
    const ejemplaresConfig = getTableConfig(ejemplares);
    const librosConfig = getTableConfig(libros);
    const categoriasConfig = getTableConfig(categorias);

    const ejemplaresColumnNames = ejemplaresConfig.columns.map(
      (col) => col.name,
    );
    const librosColumnNames = librosConfig.columns.map((col) => col.name);
    const categoriasColumnNames = categoriasConfig.columns.map(
      (col) => col.name,
    );

    expect(ejemplaresColumnNames).toEqual(
      expect.arrayContaining(['pasillo', 'estante']),
    );
    expect(librosColumnNames).toEqual(
      expect.arrayContaining(['categoria_id', 'costo_estimado']),
    );
    expect(categoriasColumnNames).toContain('nombre');
  });

  it('debe declarar todos los índices GIN (pg_trgm) y B-Tree sincronizados con Flyway', () => {
    const categoriasConfig = getTableConfig(categorias);
    const autoresConfig = getTableConfig(autores);
    const librosConfig = getTableConfig(libros);
    const librosAutoresConfig = getTableConfig(librosAutores);
    const ejemplaresConfig = getTableConfig(ejemplares);

    const todosLosIndices = [
      ...categoriasConfig.indexes,
      ...autoresConfig.indexes,
      ...librosConfig.indexes,
      ...librosAutoresConfig.indexes,
      ...ejemplaresConfig.indexes,
    ];

    const indicesPorNombre = new Map(
      todosLosIndices.map((idx) => [idx.config.name, idx]),
    );

    const nombresEsperados = [
      'idx_categorias_nombre_trgm',
      'idx_autores_nombre_trgm',
      'idx_libros_isbn',
      'idx_libros_categoria',
      'idx_libros_categoria_formato',
      'idx_libros_titulo_trgm',
      'idx_libros_subtitulo_trgm',
      'idx_libros_isbn_trgm',
      'idx_libros_editorial_trgm',
      'idx_libros_autores_autor_id',
      'idx_ejemplares_libro_estado',
      'idx_ejemplares_ubicacion',
      'idx_ejemplares_disponibles_libro',
    ];

    expect(todosLosIndices).toHaveLength(13);
    for (const nombre of nombresEsperados) {
      expect(indicesPorNombre.has(nombre)).toBe(true);
    }

    const nombresGin = nombresEsperados.filter((n) => n.endsWith('_trgm'));
    for (const nombreGin of nombresGin) {
      expect(indicesPorNombre.get(nombreGin)?.config.method).toBe('gin');
    }

    const idxDisponibles = indicesPorNombre.get(
      'idx_ejemplares_disponibles_libro',
    );
    expect(idxDisponibles?.config.where).toBeDefined();
  });
});
