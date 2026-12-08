import { Injectable, NotFoundException } from '@nestjs/common';
import type { AuthenticatedUser } from '../../auth/interfaces/jwt-payload.interface';
import { assertPropietarioORPersonal } from '../../auth/utils/assert-propietario.util';
import {
  DEFAULT_BOOK_COVER_PLACEHOLDER,
  type FormatoMaterial,
} from '../../database/schema/books.schema';
import type { FiltroCatalogoPublicoDto } from './dto/filtro-catalogo-publico.dto';
import type { LimiteRecomendacionesDto } from './dto/limite-recomendaciones.dto';
import type {
  CategoriaCatalogoInterface,
  DisponibilidadTiempoRealInterface,
  EtiquetaDisponibilidad,
  FichaDetalladaLibroInterface,
  LibroRecomendadoInterface,
  MotivoRecomendacionLector,
  MotivoRecomendacionLibro,
  RespuestaPaginadaCatalogoInterface,
  TarjetaLibroCatalogoInterface,
  UbicacionTopograficaPublicaInterface,
} from './interfaces/catalogo-publico.interface';
import {
  CatalogoRepository,
  type CandidatoRecomendacionRow,
  type EjemplarOperativoPublicoRow,
  type LibroCatalogoHidratadoRow,
} from './repositories/catalogo.repository';

@Injectable()
export class CatalogoService {
  constructor(private readonly catalogoRepository: CatalogoRepository) {}

  /**
   * Busca libros en el catálogo público con filtros por facetas y disponibilidad en tiempo real.
   */
  async buscarLibros(
    filtro: FiltroCatalogoPublicoDto,
  ): Promise<
    RespuestaPaginadaCatalogoInterface<TarjetaLibroCatalogoInterface>
  > {
    const page = filtro.page ?? 1;
    const limit = filtro.limit ?? 12;

    const { items, totalItems } =
      await this.catalogoRepository.buscarLibrosPaginados(filtro);
    const totalPages = totalItems > 0 ? Math.ceil(totalItems / limit) : 0;

    return {
      items: items.map((row) => this.mapearATarjetaCatalogo(row)),
      meta: {
        page,
        limit,
        totalItems,
        totalPages,
        hasPreviousPage: page > 1,
        hasNextPage: page < totalPages,
      },
    };
  }

  /**
   * Obtiene la ficha completa de un libro junto con sus ejemplares operativos y ubicación física exacta.
   */
  async obtenerDetalleLibro(
    libroId: string,
  ): Promise<FichaDetalladaLibroInterface> {
    const registro =
      await this.catalogoRepository.obtenerFichaLibroPorId(libroId);

    if (!registro) {
      throw new NotFoundException(
        `No se encontró ningún libro en el catálogo con el identificador ${libroId}.`,
      );
    }

    const { libro, autores, ejemplares } = registro;
    const disponibilidad = this.calcularDisponibilidadTiempoReal(
      libro.formato,
      ejemplares,
    );
    const ubicacionesDisponibles =
      this.extraerUbicacionesDisponiblesUnicas(ejemplares);

    return {
      id: libro.id,
      isbn: libro.isbn,
      titulo: libro.titulo,
      subtitulo: libro.subtitulo,
      editorial: libro.editorial,
      anioPublicacion: libro.anioPublicacion,
      edicion: libro.edicion,
      idioma: libro.idioma,
      numeroPaginas: libro.numeroPaginas,
      descripcion: libro.descripcion,
      portadaUrl: this.resolverPortadaPublica(libro.portadaUrl),
      formato: libro.formato,
      urlRecursoDigital: libro.urlRecursoDigital,
      categoriaId: libro.categoriaId,
      categoria: libro.categoria,
      autores,
      disponibilidad,
      ubicacionesDisponibles,
      ejemplares: ejemplares.map((ej) => ({
        id: ej.id,
        codigoInventario: ej.codigoInventario,
        signaturaTopografica: ej.signaturaTopografica,
        pasillo: ej.pasillo,
        estante: ej.estante,
        nivelRepisa: ej.nivelRepisa,
        estado: ej.estado,
      })),
    };
  }

  /**
   * Genera recomendaciones relacionales basadas en autores compartidos y categoría del libro consultado.
   */
  async obtenerRecomendacionesPorLibro(
    libroId: string,
    query: LimiteRecomendacionesDto,
  ): Promise<LibroRecomendadoInterface<MotivoRecomendacionLibro>[]> {
    const baseLibro =
      await this.catalogoRepository.obtenerBaseRelacionalLibro(libroId);

    if (!baseLibro) {
      throw new NotFoundException(
        `No se encontró ningún libro en el catálogo con el identificador ${libroId}.`,
      );
    }

    const limit = query.limit ?? 6;
    const candidatos =
      await this.catalogoRepository.obtenerRecomendacionesPorLibro({
        libroBaseId: baseLibro.id,
        categoriaId: baseLibro.categoriaId,
        autorIds: baseLibro.autorIds,
        limit,
      });

    return candidatos.map((candidato) => ({
      ...this.mapearATarjetaCatalogo(candidato),
      motivoRecomendacion: this.resolverMotivoLibro(candidato),
    }));
  }

  /**
   * Genera recomendaciones relacionales para un lector a partir de su historial de préstamos.
   */
  async obtenerRecomendacionesPorLector(
    usuarioId: string,
    query: LimiteRecomendacionesDto,
    actor: AuthenticatedUser,
  ): Promise<LibroRecomendadoInterface<MotivoRecomendacionLector>[]> {
    assertPropietarioORPersonal(
      actor,
      usuarioId,
      'Un lector únicamente puede consultar sus propias recomendaciones.',
    );

    const existe = await this.catalogoRepository.existeUsuario(usuarioId);

    if (!existe) {
      throw new NotFoundException(
        `No se encontró ningún lector registrado con el identificador ${usuarioId}.`,
      );
    }

    const limit = query.limit ?? 6;
    const candidatos =
      await this.catalogoRepository.obtenerRecomendacionesPorHistorialLector(
        usuarioId,
        limit,
      );

    return candidatos.map((candidato) => ({
      ...this.mapearATarjetaCatalogo(candidato),
      motivoRecomendacion: this.resolverMotivoLector(candidato),
    }));
  }

  /**
   * Lista todas las categorías alfabéticamente con el total de libros asociados.
   */
  async listarCategorias(): Promise<CategoriaCatalogoInterface[]> {
    return this.catalogoRepository.listarCategoriasConConteo();
  }

  private mapearATarjetaCatalogo(
    row: LibroCatalogoHidratadoRow,
  ): TarjetaLibroCatalogoInterface {
    const { libro, autores, ejemplares } = row;
    const disponibilidad = this.calcularDisponibilidadTiempoReal(
      libro.formato,
      ejemplares,
    );
    const ubicacionesDisponibles =
      this.extraerUbicacionesDisponiblesUnicas(ejemplares);

    return {
      id: libro.id,
      isbn: libro.isbn,
      titulo: libro.titulo,
      subtitulo: libro.subtitulo,
      editorial: libro.editorial,
      anioPublicacion: libro.anioPublicacion,
      edicion: libro.edicion,
      idioma: libro.idioma,
      numeroPaginas: libro.numeroPaginas,
      descripcion: libro.descripcion,
      portadaUrl: this.resolverPortadaPublica(libro.portadaUrl),
      formato: libro.formato,
      urlRecursoDigital: libro.urlRecursoDigital,
      categoriaId: libro.categoriaId,
      categoria: libro.categoria,
      autores,
      disponibilidad,
      ubicacionesDisponibles,
    };
  }

  private calcularDisponibilidadTiempoReal(
    formato: FormatoMaterial,
    ejemplares: EjemplarOperativoPublicoRow[],
  ): DisponibilidadTiempoRealInterface {
    let copiasDisponibles = 0;
    let copiasSoloSala = 0;
    let copiasPrestadas = 0;
    let copiasEnReparacion = 0;

    for (const ejemplar of ejemplares) {
      if (ejemplar.estado === 'DISPONIBLE') {
        copiasDisponibles += 1;
      } else if (ejemplar.estado === 'SOLO_SALA') {
        copiasSoloSala += 1;
      } else if (ejemplar.estado === 'PRESTADO') {
        copiasPrestadas += 1;
      } else if (ejemplar.estado === 'EN_REPARACION') {
        copiasEnReparacion += 1;
      }
    }

    const copiasTotales =
      copiasDisponibles + copiasSoloSala + copiasPrestadas + copiasEnReparacion;

    let etiquetaDisponibilidad: EtiquetaDisponibilidad = 'NO_DISPONIBLE';
    if (formato === 'DIGITAL' || copiasDisponibles > 0) {
      etiquetaDisponibilidad = 'DISPONIBLE_AHORA';
    } else if (copiasSoloSala > 0) {
      etiquetaDisponibilidad = 'PRESTAMO_EN_SALA';
    }

    return {
      copiasTotales,
      copiasDisponibles,
      copiasSoloSala,
      copiasPrestadas,
      copiasEnReparacion,
      etiquetaDisponibilidad,
    };
  }

  private extraerUbicacionesDisponiblesUnicas(
    ejemplares: EjemplarOperativoPublicoRow[],
  ): UbicacionTopograficaPublicaInterface[] {
    const mapaUnicas = new Map<string, UbicacionTopograficaPublicaInterface>();

    for (const ej of ejemplares) {
      if (ej.estado !== 'DISPONIBLE' && ej.estado !== 'SOLO_SALA') {
        continue;
      }

      const clave = `${ej.pasillo}|${ej.estante}|${ej.nivelRepisa ?? ''}|${ej.signaturaTopografica}`;
      if (!mapaUnicas.has(clave)) {
        mapaUnicas.set(clave, {
          pasillo: ej.pasillo,
          estante: ej.estante,
          nivelRepisa: ej.nivelRepisa,
          signaturaTopografica: ej.signaturaTopografica,
        });
      }
    }

    return Array.from(mapaUnicas.values());
  }

  private resolverPortadaPublica(portadaUrl: string | null): string {
    if (portadaUrl && portadaUrl.trim().length > 0) {
      return portadaUrl.trim();
    }
    return DEFAULT_BOOK_COVER_PLACEHOLDER;
  }

  private resolverMotivoLibro(
    candidato: CandidatoRecomendacionRow,
  ): MotivoRecomendacionLibro {
    if (candidato.coincideAutor && candidato.coincideCategoria) {
      return 'AUTOR_Y_CATEGORIA';
    }
    if (candidato.coincideAutor) {
      return 'MISMO_AUTOR';
    }
    return 'MISMA_CATEGORIA';
  }

  private resolverMotivoLector(
    candidato: CandidatoRecomendacionRow,
  ): MotivoRecomendacionLector {
    if (candidato.esDestacado) {
      return 'DESTACADO_CATALOGO';
    }
    return this.resolverMotivoLibro(candidato);
  }
}
