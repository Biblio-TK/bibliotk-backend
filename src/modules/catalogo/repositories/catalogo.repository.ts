import { Inject, Injectable } from '@nestjs/common';
import {
  and,
  asc,
  desc,
  eq,
  exists,
  inArray,
  ne,
  notInArray,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import {
  DRIZZLE_DB,
  type DrizzleDatabase,
} from '../../../database/database.provider';
import {
  autores,
  categorias,
  ejemplares,
  libros,
  librosAutores,
  prestamos,
  usuarios,
  type FormatoMaterial,
} from '../../../database/schema';
import type { FiltroCatalogoPublicoDto } from '../dto/filtro-catalogo-publico.dto';
import type {
  AutorDetalleCatalogoInterface,
  AutorResumenCatalogoInterface,
  CategoriaCatalogoInterface,
  CategoriaResumenLibroInterface,
  EstadoEjemplarOperativoPublico,
  EtiquetaDisponibilidad,
} from '../interfaces/catalogo-publico.interface';

const ESTADOS_EXCLUIDOS_CATALOGO = ['BAJA', 'EXTRAVIADO'] as const;

/** `EXISTS` sobre los ejemplares del libro de la fila actual con el estado indicado. */
function existeEjemplarEnEstado(estado: 'DISPONIBLE' | 'SOLO_SALA'): SQL {
  return sql`EXISTS (SELECT 1 FROM ${ejemplares} WHERE ${ejemplares.libroId} = ${libros.id} AND ${ejemplares.estado} = ${estado})`;
}

function noExisteEjemplarEnEstado(estado: 'DISPONIBLE' | 'SOLO_SALA'): SQL {
  return sql`NOT ${existeEjemplarEnEstado(estado)}`;
}

/**
 * Condición SQL equivalente a la etiqueta que calcula `CatalogoService`:
 * - DISPONIBLE_AHORA: digital, o físico con algún ejemplar DISPONIBLE.
 * - PRESTAMO_EN_SALA: físico sin ejemplares DISPONIBLE y con alguno SOLO_SALA.
 * - NO_DISPONIBLE: físico sin ejemplares DISPONIBLE ni SOLO_SALA.
 */
export function condicionPorEtiquetaDisponibilidad(
  etiqueta: EtiquetaDisponibilidad,
): SQL {
  switch (etiqueta) {
    case 'DISPONIBLE_AHORA':
      return or(
        eq(libros.formato, 'DIGITAL'),
        existeEjemplarEnEstado('DISPONIBLE'),
      ) as SQL;
    case 'PRESTAMO_EN_SALA':
      return and(
        eq(libros.formato, 'FISICO'),
        noExisteEjemplarEnEstado('DISPONIBLE'),
        existeEjemplarEnEstado('SOLO_SALA'),
      ) as SQL;
    case 'NO_DISPONIBLE':
      return and(
        eq(libros.formato, 'FISICO'),
        noExisteEjemplarEnEstado('DISPONIBLE'),
        noExisteEjemplarEnEstado('SOLO_SALA'),
      ) as SQL;
  }
}

export interface LibroPublicoBaseRow {
  id: string;
  isbn: string | null;
  titulo: string;
  subtitulo: string | null;
  editorial: string | null;
  anioPublicacion: number | null;
  edicion: string | null;
  idioma: string | null;
  numeroPaginas: number | null;
  descripcion: string | null;
  portadaUrl: string | null;
  formato: FormatoMaterial;
  urlRecursoDigital: string | null;
  categoriaId: number | null;
  createdAt: Date;
  categoria: CategoriaResumenLibroInterface | null;
}

export interface EjemplarOperativoPublicoRow {
  id: string;
  libroId: string;
  codigoInventario: string;
  signaturaTopografica: string;
  pasillo: string;
  estante: string;
  nivelRepisa: string | null;
  estado: EstadoEjemplarOperativoPublico;
}

export interface LibroCatalogoHidratadoRow {
  libro: LibroPublicoBaseRow;
  autores: AutorResumenCatalogoInterface[];
  ejemplares: EjemplarOperativoPublicoRow[];
}

export interface FichaLibroCatalogoHidratadaRow {
  libro: LibroPublicoBaseRow;
  autores: AutorDetalleCatalogoInterface[];
  ejemplares: EjemplarOperativoPublicoRow[];
}

export interface CandidatoRecomendacionRow extends LibroCatalogoHidratadoRow {
  coincideAutor: boolean;
  coincideCategoria: boolean;
  esDestacado: boolean;
}

export interface BaseRelacionalLibroRow {
  id: string;
  categoriaId: number | null;
  autorIds: number[];
}

import {
  escaparPatronLike,
  normalizarIsbnBusqueda,
  normalizarTextoBusqueda,
  sqlIsbnNormalizado,
  sqlTextoNormalizado,
  tokenizarBusqueda,
} from '../../../database/utils/sql-search.util';

/**
 * Construye el predicado SQL de búsqueda para el catálogo público.
 * Soporta normalización sin tildes, múltiples palabras (`AND` entre tokens) y
 * búsqueda por título, subtítulo, editorial, categoría, ISBN (con/sin guiones) y autores.
 */
export function construirCondicionBusquedaCatalogo(
  terminoBusqueda: string,
): SQL | undefined {
  const tokens = tokenizarBusqueda(terminoBusqueda);
  if (tokens.length === 0) {
    return undefined;
  }

  const condicionesPorToken: SQL[] = tokens.map((token) => {
    const patron = `%${escaparPatronLike(token)}%`;
    return sql`(
      ${sqlTextoNormalizado(libros.titulo)} LIKE ${patron} ESCAPE '\\'
      OR ${sqlTextoNormalizado(libros.subtitulo)} LIKE ${patron} ESCAPE '\\'
      OR ${sqlTextoNormalizado(libros.editorial)} LIKE ${patron} ESCAPE '\\'
      OR ${sqlIsbnNormalizado(libros.isbn)} LIKE ${patron} ESCAPE '\\'
      OR EXISTS (
        SELECT 1
        FROM ${librosAutores}
        INNER JOIN ${autores} ON ${librosAutores.autorId} = ${autores.id}
        WHERE ${librosAutores.libroId} = ${libros.id}
          AND ${sqlTextoNormalizado(autores.nombreCompleto)} LIKE ${patron} ESCAPE '\\'
      )
      OR EXISTS (
        SELECT 1
        FROM ${categorias}
        WHERE ${categorias.id} = ${libros.categoriaId}
          AND ${sqlTextoNormalizado(categorias.nombre)} LIKE ${patron} ESCAPE '\\'
      )
    )`;
  });

  const condicionTokens =
    condicionesPorToken.length === 1
      ? condicionesPorToken[0]
      : and(...condicionesPorToken);

  const isbnNormalizado = normalizarIsbnBusqueda(terminoBusqueda);
  if (isbnNormalizado.length > 0) {
    const patronIsbn = `%${escaparPatronLike(isbnNormalizado)}%`;
    return or(
      condicionTokens,
      sql`${sqlIsbnNormalizado(libros.isbn)} LIKE ${patronIsbn} ESCAPE '\\'`,
    );
  }

  return condicionTokens;
}

/**
 * Construye la expresión `CASE` de ordenamiento por relevancia para búsquedas en el catálogo público.
 */
export function construirRelevanciaBusquedaCatalogo(
  terminoBusqueda: string,
): SQL {
  const fraseNormalizada = normalizarTextoBusqueda(terminoBusqueda);
  const isbnNormalizado = normalizarIsbnBusqueda(terminoBusqueda);
  const patronPrefijo = `${escaparPatronLike(fraseNormalizada)}%`;
  const patronContenido = `%${escaparPatronLike(fraseNormalizada)}%`;

  return sql`CASE
    WHEN ${isbnNormalizado.length > 0 ? sql`${sqlIsbnNormalizado(libros.isbn)} = ${isbnNormalizado}` : sql`FALSE`}
      OR ${sqlTextoNormalizado(libros.titulo)} = ${fraseNormalizada} THEN 0
    WHEN ${sqlTextoNormalizado(libros.titulo)} LIKE ${patronPrefijo} ESCAPE '\\' THEN 1
    WHEN ${sqlTextoNormalizado(libros.titulo)} LIKE ${patronContenido} ESCAPE '\\' THEN 2
    WHEN EXISTS (
      SELECT 1
      FROM ${librosAutores}
      INNER JOIN ${autores} ON ${librosAutores.autorId} = ${autores.id}
      WHERE ${librosAutores.libroId} = ${libros.id}
        AND ${sqlTextoNormalizado(autores.nombreCompleto)} LIKE ${patronContenido} ESCAPE '\\'
    ) THEN 3
    ELSE 4
  END`;
}

@Injectable()
export class CatalogoRepository {
  constructor(@Inject(DRIZZLE_DB) private readonly db: DrizzleDatabase) {}

  async buscarLibrosPaginados(filtro: FiltroCatalogoPublicoDto): Promise<{
    items: LibroCatalogoHidratadoRow[];
    totalItems: number;
  }> {
    const page = filtro.page ?? 1;
    const limit = filtro.limit ?? 12;
    const offset = (page - 1) * limit;
    const orden = filtro.orden ?? 'RELEVANCIA';

    const conditions: SQL[] = [];
    const terminoBusqueda = filtro.busqueda?.trim() ?? '';

    if (terminoBusqueda.length > 0) {
      const condicionBusqueda =
        construirCondicionBusquedaCatalogo(terminoBusqueda);
      if (condicionBusqueda) {
        conditions.push(condicionBusqueda);
      }
    }

    if (filtro.categoriaId !== undefined) {
      conditions.push(eq(libros.categoriaId, filtro.categoriaId));
    }

    if (filtro.formato) {
      conditions.push(eq(libros.formato, filtro.formato));
    }

    if (filtro.soloDisponibles === true) {
      conditions.push(condicionPorEtiquetaDisponibilidad('DISPONIBLE_AHORA'));
    }

    if (filtro.disponibilidad) {
      conditions.push(
        condicionPorEtiquetaDisponibilidad(filtro.disponibilidad),
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [countRow] = await this.db
      .select({
        count: sql<number>`CAST(COUNT(DISTINCT ${libros.id}) AS INTEGER)`,
      })
      .from(libros)
      .where(whereClause);

    const totalItems = Number(countRow?.count ?? 0);
    if (totalItems === 0) {
      return { items: [], totalItems: 0 };
    }

    const orderClauses = this.construirOrdenamientoCatalogo(
      orden,
      terminoBusqueda,
    );

    const baseRows = await this.seleccionarLibrosPublicosBase(
      whereClause,
      orderClauses,
      limit,
      offset,
    );

    const items = await this.hidratarLibrosPublicos(baseRows);

    return {
      items,
      totalItems,
    };
  }

  async obtenerFichaLibroPorId(
    libroId: string,
  ): Promise<FichaLibroCatalogoHidratadaRow | undefined> {
    const baseRows = await this.seleccionarLibrosPublicosBase(
      eq(libros.id, libroId),
      [asc(libros.titulo)],
      1,
      0,
    );

    const libroBase = baseRows[0];
    if (!libroBase) {
      return undefined;
    }

    const [autoresRows, ejemplaresRows] = await Promise.all([
      this.db
        .select({
          id: autores.id,
          nombreCompleto: autores.nombreCompleto,
          biografia: autores.biografia,
          esAutorPrincipal: librosAutores.esAutorPrincipal,
        })
        .from(librosAutores)
        .innerJoin(autores, eq(librosAutores.autorId, autores.id))
        .where(eq(librosAutores.libroId, libroId))
        .orderBy(
          desc(librosAutores.esAutorPrincipal),
          asc(autores.nombreCompleto),
        ),
      this.db
        .select({
          id: ejemplares.id,
          libroId: ejemplares.libroId,
          codigoInventario: ejemplares.codigoInventario,
          signaturaTopografica: ejemplares.signaturaTopografica,
          pasillo: ejemplares.pasillo,
          estante: ejemplares.estante,
          nivelRepisa: ejemplares.nivelRepisa,
          estado: ejemplares.estado,
        })
        .from(ejemplares)
        .where(
          and(
            eq(ejemplares.libroId, libroId),
            notInArray(ejemplares.estado, [...ESTADOS_EXCLUIDOS_CATALOGO]),
          ),
        )
        .orderBy(
          sql`CASE
            WHEN ${ejemplares.estado} = 'DISPONIBLE' THEN 0
            WHEN ${ejemplares.estado} = 'SOLO_SALA' THEN 1
            WHEN ${ejemplares.estado} = 'PRESTADO' THEN 2
            ELSE 3
          END`,
          asc(ejemplares.codigoInventario),
        ),
    ]);

    return {
      libro: libroBase,
      autores: autoresRows,
      ejemplares: ejemplaresRows.map((ej) => ({
        ...ej,
        estado: ej.estado as EstadoEjemplarOperativoPublico,
      })),
    };
  }

  async obtenerBaseRelacionalLibro(
    libroId: string,
  ): Promise<BaseRelacionalLibroRow | undefined> {
    const [libroRow] = await this.db
      .select({
        id: libros.id,
        categoriaId: libros.categoriaId,
      })
      .from(libros)
      .where(eq(libros.id, libroId))
      .limit(1);

    if (!libroRow) {
      return undefined;
    }

    const autoresRelacion = await this.db
      .select({
        autorId: librosAutores.autorId,
      })
      .from(librosAutores)
      .where(eq(librosAutores.libroId, libroId));

    return {
      id: libroRow.id,
      categoriaId: libroRow.categoriaId,
      autorIds: autoresRelacion.map((r) => r.autorId),
    };
  }

  async obtenerRecomendacionesPorLibro(params: {
    libroBaseId: string;
    categoriaId: number | null;
    autorIds: number[];
    limit: number;
  }): Promise<CandidatoRecomendacionRow[]> {
    const { libroBaseId, categoriaId, autorIds, limit } = params;

    if (categoriaId === null && autorIds.length === 0) {
      return [];
    }

    const coincideAutorSql =
      autorIds.length > 0
        ? exists(
            this.db
              .select({ autorId: librosAutores.autorId })
              .from(librosAutores)
              .where(
                and(
                  eq(librosAutores.libroId, libros.id),
                  inArray(librosAutores.autorId, autorIds),
                ),
              ),
          )
        : sql<boolean>`FALSE`;

    const coincideCategoriaSql =
      categoriaId !== null
        ? eq(libros.categoriaId, categoriaId)
        : sql<boolean>`FALSE`;

    const filtrosRelacionales: SQL[] = [];
    if (autorIds.length > 0) {
      filtrosRelacionales.push(coincideAutorSql);
    }
    if (categoriaId !== null) {
      filtrosRelacionales.push(coincideCategoriaSql);
    }

    const condicionCoincidencia =
      filtrosRelacionales.length === 1
        ? filtrosRelacionales[0]
        : or(...filtrosRelacionales);

    const whereClause = condicionCoincidencia
      ? and(ne(libros.id, libroBaseId), condicionCoincidencia)
      : ne(libros.id, libroBaseId);

    const copiasDisponiblesSubquery = sql<number>`(
      SELECT CAST(COUNT(e.id) AS INTEGER)
      FROM ejemplares e
      WHERE e.libro_id = ${libros.id}
        AND e.estado = 'DISPONIBLE'
    )`;

    const tieneDisponibilidadExpr = sql<number>`CASE
      WHEN ${libros.formato} = 'DIGITAL' OR (${copiasDisponiblesSubquery}) > 0 THEN 1
      ELSE 0
    END`;

    const puntajeRelacionalExpr = sql<number>`(
      CASE WHEN ${coincideAutorSql} THEN 3 ELSE 0 END +
      CASE WHEN ${coincideCategoriaSql} THEN 2 ELSE 0 END
    )`;

    const rows = await this.db
      .select({
        id: libros.id,
        isbn: libros.isbn,
        titulo: libros.titulo,
        subtitulo: libros.subtitulo,
        editorial: libros.editorial,
        anioPublicacion: libros.anioPublicacion,
        edicion: libros.edicion,
        idioma: libros.idioma,
        numeroPaginas: libros.numeroPaginas,
        descripcion: libros.descripcion,
        portadaUrl: libros.portadaUrl,
        formato: libros.formato,
        urlRecursoDigital: libros.urlRecursoDigital,
        categoriaId: libros.categoriaId,
        createdAt: libros.createdAt,
        catId: categorias.id,
        catNombre: categorias.nombre,
        catDescripcion: categorias.descripcion,
        coincideAutor: sql<boolean>`(${coincideAutorSql})`,
        coincideCategoria: sql<boolean>`(${coincideCategoriaSql})`,
      })
      .from(libros)
      .leftJoin(categorias, eq(libros.categoriaId, categorias.id))
      .where(whereClause)
      .orderBy(
        desc(tieneDisponibilidadExpr),
        desc(puntajeRelacionalExpr),
        desc(copiasDisponiblesSubquery),
        sql`${libros.anioPublicacion} DESC NULLS LAST`,
        asc(libros.titulo),
      )
      .limit(limit);

    if (rows.length === 0) {
      return [];
    }

    const baseRows: LibroPublicoBaseRow[] = rows.map((r) =>
      this.mapearFilaBaseLibro(r),
    );
    const hidratados = await this.hidratarLibrosPublicos(baseRows);

    const mapaBanderas = new Map<
      string,
      { coincideAutor: boolean; coincideCategoria: boolean }
    >();
    for (const r of rows) {
      mapaBanderas.set(r.id, {
        coincideAutor: Boolean(r.coincideAutor),
        coincideCategoria: Boolean(r.coincideCategoria),
      });
    }

    return hidratados.map((item) => {
      const banderas = mapaBanderas.get(item.libro.id);
      return {
        ...item,
        coincideAutor: banderas?.coincideAutor ?? false,
        coincideCategoria: banderas?.coincideCategoria ?? false,
        esDestacado: false,
      };
    });
  }

  async existeUsuario(usuarioId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: usuarios.id })
      .from(usuarios)
      .where(eq(usuarios.id, usuarioId))
      .limit(1);

    return Boolean(row);
  }

  async obtenerRecomendacionesPorHistorialLector(
    usuarioId: string,
    limit: number,
  ): Promise<CandidatoRecomendacionRow[]> {
    const historialLibros = await this.db
      .select({
        libroId: libros.id,
        categoriaId: libros.categoriaId,
      })
      .from(prestamos)
      .innerJoin(ejemplares, eq(prestamos.ejemplarId, ejemplares.id))
      .innerJoin(libros, eq(ejemplares.libroId, libros.id))
      .where(eq(prestamos.usuarioId, usuarioId));

    if (historialLibros.length === 0) {
      return this.obtenerDestacadosDisponibles(limit, []);
    }

    const libroIdsLeidos = Array.from(
      new Set(historialLibros.map((h) => h.libroId)),
    );

    const frecuenciaCategorias = new Map<number, number>();
    for (const item of historialLibros) {
      if (item.categoriaId !== null) {
        frecuenciaCategorias.set(
          item.categoriaId,
          (frecuenciaCategorias.get(item.categoriaId) ?? 0) + 1,
        );
      }
    }

    const autoresLeidosRows = await this.db
      .select({
        autorId: librosAutores.autorId,
      })
      .from(prestamos)
      .innerJoin(ejemplares, eq(prestamos.ejemplarId, ejemplares.id))
      .innerJoin(librosAutores, eq(ejemplares.libroId, librosAutores.libroId))
      .where(eq(prestamos.usuarioId, usuarioId));

    const frecuenciaAutores = new Map<number, number>();
    for (const row of autoresLeidosRows) {
      frecuenciaAutores.set(
        row.autorId,
        (frecuenciaAutores.get(row.autorId) ?? 0) + 1,
      );
    }

    const autorIdsFrecuentes = Array.from(frecuenciaAutores.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([id]) => id);

    const categoriaIdsFrecuentes = Array.from(frecuenciaCategorias.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([id]) => id);

    const condicionDisponibilidad = this.construirCondicionDisponibilidad();

    let recomendadosRelacionales: CandidatoRecomendacionRow[] = [];

    if (autorIdsFrecuentes.length > 0 || categoriaIdsFrecuentes.length > 0) {
      const coincideAutorSql =
        autorIdsFrecuentes.length > 0
          ? exists(
              this.db
                .select({ autorId: librosAutores.autorId })
                .from(librosAutores)
                .where(
                  and(
                    eq(librosAutores.libroId, libros.id),
                    inArray(librosAutores.autorId, autorIdsFrecuentes),
                  ),
                ),
            )
          : sql<boolean>`FALSE`;

      const coincideCategoriaSql =
        categoriaIdsFrecuentes.length > 0
          ? inArray(libros.categoriaId, categoriaIdsFrecuentes)
          : sql<boolean>`FALSE`;

      const filtrosAfinidad: SQL[] = [];
      if (autorIdsFrecuentes.length > 0) {
        filtrosAfinidad.push(coincideAutorSql);
      }
      if (categoriaIdsFrecuentes.length > 0) {
        filtrosAfinidad.push(coincideCategoriaSql);
      }

      const condicionAfinidad =
        filtrosAfinidad.length === 1
          ? filtrosAfinidad[0]
          : or(...filtrosAfinidad);

      const condicionesFinales: SQL[] = [notInArray(libros.id, libroIdsLeidos)];
      if (condicionDisponibilidad) {
        condicionesFinales.push(condicionDisponibilidad);
      }
      if (condicionAfinidad) {
        condicionesFinales.push(condicionAfinidad);
      }

      const copiasDisponiblesSubquery = sql<number>`(
        SELECT CAST(COUNT(e.id) AS INTEGER)
        FROM ejemplares e
        WHERE e.libro_id = ${libros.id}
          AND e.estado = 'DISPONIBLE'
      )`;

      const puntajeHistorialExpr = sql<number>`(
        CASE WHEN ${coincideAutorSql} THEN 3 ELSE 0 END +
        CASE WHEN ${coincideCategoriaSql} THEN 2 ELSE 0 END
      )`;

      const rows = await this.db
        .select({
          id: libros.id,
          isbn: libros.isbn,
          titulo: libros.titulo,
          subtitulo: libros.subtitulo,
          editorial: libros.editorial,
          anioPublicacion: libros.anioPublicacion,
          edicion: libros.edicion,
          idioma: libros.idioma,
          numeroPaginas: libros.numeroPaginas,
          descripcion: libros.descripcion,
          portadaUrl: libros.portadaUrl,
          formato: libros.formato,
          urlRecursoDigital: libros.urlRecursoDigital,
          categoriaId: libros.categoriaId,
          createdAt: libros.createdAt,
          catId: categorias.id,
          catNombre: categorias.nombre,
          catDescripcion: categorias.descripcion,
          coincideAutor: sql<boolean>`(${coincideAutorSql})`,
          coincideCategoria: sql<boolean>`(${coincideCategoriaSql})`,
        })
        .from(libros)
        .leftJoin(categorias, eq(libros.categoriaId, categorias.id))
        .where(and(...condicionesFinales))
        .orderBy(
          desc(puntajeHistorialExpr),
          desc(copiasDisponiblesSubquery),
          desc(libros.createdAt),
        )
        .limit(limit);

      if (rows.length > 0) {
        const baseRows = rows.map((r) => this.mapearFilaBaseLibro(r));
        const hidratados = await this.hidratarLibrosPublicos(baseRows);

        const mapaBanderas = new Map<
          string,
          { coincideAutor: boolean; coincideCategoria: boolean }
        >();
        for (const r of rows) {
          mapaBanderas.set(r.id, {
            coincideAutor: Boolean(r.coincideAutor),
            coincideCategoria: Boolean(r.coincideCategoria),
          });
        }

        recomendadosRelacionales = hidratados.map((item) => {
          const banderas = mapaBanderas.get(item.libro.id);
          return {
            ...item,
            coincideAutor: banderas?.coincideAutor ?? false,
            coincideCategoria: banderas?.coincideCategoria ?? false,
            esDestacado: false,
          };
        });
      }
    }

    if (recomendadosRelacionales.length >= limit) {
      return recomendadosRelacionales;
    }

    const faltantes = limit - recomendadosRelacionales.length;
    const idsExcluir = [
      ...libroIdsLeidos,
      ...recomendadosRelacionales.map((r) => r.libro.id),
    ];

    const destacadosComplementarios = await this.obtenerDestacadosDisponibles(
      faltantes,
      idsExcluir,
    );

    return [...recomendadosRelacionales, ...destacadosComplementarios];
  }

  async listarCategoriasConConteo(): Promise<CategoriaCatalogoInterface[]> {
    const rows = await this.db
      .select({
        id: categorias.id,
        nombre: categorias.nombre,
        descripcion: categorias.descripcion,
        totalLibros: sql<number>`CAST(COUNT(${libros.id}) AS INTEGER)`,
      })
      .from(categorias)
      .leftJoin(libros, eq(libros.categoriaId, categorias.id))
      .groupBy(categorias.id, categorias.nombre, categorias.descripcion)
      .orderBy(asc(categorias.nombre));

    return rows.map((row) => ({
      id: row.id,
      nombre: row.nombre,
      descripcion: row.descripcion,
      totalLibros: Number(row.totalLibros ?? 0),
    }));
  }

  private async obtenerDestacadosDisponibles(
    limit: number,
    excluirLibroIds: string[],
  ): Promise<CandidatoRecomendacionRow[]> {
    const conditions: SQL[] = [];
    const condicionDisponible = this.construirCondicionDisponibilidad();

    if (condicionDisponible) {
      conditions.push(condicionDisponible);
    }

    if (excluirLibroIds.length > 0) {
      conditions.push(notInArray(libros.id, excluirLibroIds));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const baseRows = await this.seleccionarLibrosPublicosBase(
      whereClause,
      [desc(libros.createdAt), asc(libros.titulo)],
      limit,
      0,
    );

    if (baseRows.length === 0) {
      return [];
    }

    const hidratados = await this.hidratarLibrosPublicos(baseRows);

    return hidratados.map((item) => ({
      ...item,
      coincideAutor: false,
      coincideCategoria: false,
      esDestacado: true,
    }));
  }

  private construirCondicionDisponibilidad(): SQL {
    return condicionPorEtiquetaDisponibilidad('DISPONIBLE_AHORA');
  }

  private construirOrdenamientoCatalogo(
    orden: NonNullable<FiltroCatalogoPublicoDto['orden']>,
    terminoBusqueda: string,
  ): SQL[] {
    switch (orden) {
      case 'TITULO_ASC':
        return [asc(libros.titulo), desc(libros.createdAt)];
      case 'ANIO_DESC':
        return [
          sql`${libros.anioPublicacion} DESC NULLS LAST`,
          asc(libros.titulo),
        ];
      case 'MAS_RECIENTES':
        return [desc(libros.createdAt), asc(libros.titulo)];
      case 'RELEVANCIA':
      default: {
        const disponibilidadPrioridad = sql`CASE
          WHEN ${libros.formato} = 'DIGITAL' OR EXISTS (
            SELECT 1 FROM ejemplares e
            WHERE e.libro_id = ${libros.id} AND e.estado = 'DISPONIBLE'
          ) THEN 0
          ELSE 1
        END`;

        if (terminoBusqueda.length > 0) {
          const coincidenciaExactaOPrefijo =
            construirRelevanciaBusquedaCatalogo(terminoBusqueda);
          return [
            coincidenciaExactaOPrefijo,
            disponibilidadPrioridad,
            asc(libros.titulo),
          ];
        }

        return [
          disponibilidadPrioridad,
          desc(libros.createdAt),
          asc(libros.titulo),
        ];
      }
    }
  }

  private async seleccionarLibrosPublicosBase(
    whereClause: SQL | undefined,
    orderClauses: SQL[],
    limit: number,
    offset: number,
  ): Promise<LibroPublicoBaseRow[]> {
    const rows = await this.db
      .select({
        id: libros.id,
        isbn: libros.isbn,
        titulo: libros.titulo,
        subtitulo: libros.subtitulo,
        editorial: libros.editorial,
        anioPublicacion: libros.anioPublicacion,
        edicion: libros.edicion,
        idioma: libros.idioma,
        numeroPaginas: libros.numeroPaginas,
        descripcion: libros.descripcion,
        portadaUrl: libros.portadaUrl,
        formato: libros.formato,
        urlRecursoDigital: libros.urlRecursoDigital,
        categoriaId: libros.categoriaId,
        createdAt: libros.createdAt,
        catId: categorias.id,
        catNombre: categorias.nombre,
        catDescripcion: categorias.descripcion,
      })
      .from(libros)
      .leftJoin(categorias, eq(libros.categoriaId, categorias.id))
      .where(whereClause)
      .orderBy(...orderClauses)
      .limit(limit)
      .offset(offset);

    return rows.map((row) => this.mapearFilaBaseLibro(row));
  }

  private mapearFilaBaseLibro(row: {
    id: string;
    isbn: string | null;
    titulo: string;
    subtitulo: string | null;
    editorial: string | null;
    anioPublicacion: number | null;
    edicion: string | null;
    idioma: string | null;
    numeroPaginas: number | null;
    descripcion: string | null;
    portadaUrl: string | null;
    formato: FormatoMaterial;
    urlRecursoDigital: string | null;
    categoriaId: number | null;
    createdAt: Date;
    catId: number | null;
    catNombre: string | null;
    catDescripcion: string | null;
  }): LibroPublicoBaseRow {
    return {
      id: row.id,
      isbn: row.isbn,
      titulo: row.titulo,
      subtitulo: row.subtitulo,
      editorial: row.editorial,
      anioPublicacion: row.anioPublicacion,
      edicion: row.edicion,
      idioma: row.idioma,
      numeroPaginas: row.numeroPaginas,
      descripcion: row.descripcion,
      portadaUrl: row.portadaUrl,
      formato: row.formato,
      urlRecursoDigital: row.urlRecursoDigital,
      categoriaId: row.categoriaId,
      createdAt: row.createdAt,
      categoria:
        row.catId !== null && row.catNombre !== null
          ? {
              id: row.catId,
              nombre: row.catNombre,
              descripcion: row.catDescripcion,
            }
          : null,
    };
  }

  private async hidratarLibrosPublicos(
    baseRows: LibroPublicoBaseRow[],
  ): Promise<LibroCatalogoHidratadoRow[]> {
    if (baseRows.length === 0) {
      return [];
    }

    const libroIds = baseRows.map((b) => b.id);

    const [autoresRows, ejemplaresRows] = await Promise.all([
      this.db
        .select({
          libroId: librosAutores.libroId,
          id: autores.id,
          nombreCompleto: autores.nombreCompleto,
          esAutorPrincipal: librosAutores.esAutorPrincipal,
        })
        .from(librosAutores)
        .innerJoin(autores, eq(librosAutores.autorId, autores.id))
        .where(inArray(librosAutores.libroId, libroIds))
        .orderBy(
          desc(librosAutores.esAutorPrincipal),
          asc(autores.nombreCompleto),
        ),
      this.db
        .select({
          id: ejemplares.id,
          libroId: ejemplares.libroId,
          codigoInventario: ejemplares.codigoInventario,
          signaturaTopografica: ejemplares.signaturaTopografica,
          pasillo: ejemplares.pasillo,
          estante: ejemplares.estante,
          nivelRepisa: ejemplares.nivelRepisa,
          estado: ejemplares.estado,
        })
        .from(ejemplares)
        .where(
          and(
            inArray(ejemplares.libroId, libroIds),
            notInArray(ejemplares.estado, [...ESTADOS_EXCLUIDOS_CATALOGO]),
          ),
        )
        .orderBy(asc(ejemplares.codigoInventario)),
    ]);

    const autoresPorLibro = new Map<string, AutorResumenCatalogoInterface[]>();
    for (const a of autoresRows) {
      const lista = autoresPorLibro.get(a.libroId) ?? [];
      lista.push({
        id: a.id,
        nombreCompleto: a.nombreCompleto,
        esAutorPrincipal: a.esAutorPrincipal,
      });
      autoresPorLibro.set(a.libroId, lista);
    }

    const ejemplaresPorLibro = new Map<string, EjemplarOperativoPublicoRow[]>();
    for (const ej of ejemplaresRows) {
      const lista = ejemplaresPorLibro.get(ej.libroId) ?? [];
      lista.push({
        ...ej,
        estado: ej.estado as EstadoEjemplarOperativoPublico,
      });
      ejemplaresPorLibro.set(ej.libroId, lista);
    }

    return baseRows.map((libro) => ({
      libro,
      autores: autoresPorLibro.get(libro.id) ?? [],
      ejemplares: ejemplaresPorLibro.get(libro.id) ?? [],
    }));
  }
}
