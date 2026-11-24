import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CatalogoService } from './catalogo.service';
import {
  CategoriaCatalogoDto,
  FichaDetalladaLibroDto,
  PaginatedCatalogoLibrosDto,
  RecomendacionPorLectorDto,
  RecomendacionPorLibroDto,
} from './dto/catalogo-publico-response.dto';
import { FiltroCatalogoPublicoDto } from './dto/filtro-catalogo-publico.dto';
import { LibroIdParamDto } from './dto/libro-id-param.dto';
import { LimiteRecomendacionesDto } from './dto/limite-recomendaciones.dto';
import { UsuarioIdParamDto } from './dto/usuario-id-param.dto';
import type {
  CategoriaCatalogoInterface,
  FichaDetalladaLibroInterface,
  LibroRecomendadoInterface,
  MotivoRecomendacionLector,
  MotivoRecomendacionLibro,
  RespuestaPaginadaCatalogoInterface,
  TarjetaLibroCatalogoInterface,
} from './interfaces/catalogo-publico.interface';

@ApiTags('Catalogo')
@Controller('catalogo')
export class CatalogoController {
  constructor(private readonly catalogoService: CatalogoService) {}

  /**
   * Busca libros en el catálogo público con filtros y disponibilidad en tiempo real.
   */
  @Get('libros')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'buscarLibrosCatalogo',
    summary: 'Buscar libros en el catálogo',
    description:
      'Consulta paginada de libros con búsqueda por texto, filtros por categoría, formato, disponibilidad y ubicaciones físicas.',
  })
  @ApiOkResponse({
    description: 'Listado paginado de libros del catálogo.',
    type: PaginatedCatalogoLibrosDto,
  })
  @ApiBadRequestResponse({
    description: 'Parámetros de búsqueda o paginación inválidos.',
  })
  async buscarLibros(
    @Query() filtro: FiltroCatalogoPublicoDto,
  ): Promise<
    RespuestaPaginadaCatalogoInterface<TarjetaLibroCatalogoInterface>
  > {
    return this.catalogoService.buscarLibros(filtro);
  }

  /**
   * Obtiene el detalle completo de un libro y la ubicación exacta de sus ejemplares.
   */
  @Get('libros/:id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'obtenerDetalleLibroCatalogo',
    summary: 'Ver detalle y ubicación de un libro',
    description:
      'Devuelve la ficha bibliográfica completa, autores, disponibilidad actual y la ubicación exacta en pasillo y estante de cada ejemplar.',
  })
  @ApiOkResponse({
    description: 'Ficha detallada del libro.',
    type: FichaDetalladaLibroDto,
  })
  @ApiBadRequestResponse({
    description: 'El ID del libro no tiene un formato UUID válido.',
  })
  @ApiNotFoundResponse({
    description: 'Libro no encontrado en el catálogo.',
  })
  async obtenerDetalleLibro(
    @Param() params: LibroIdParamDto,
  ): Promise<FichaDetalladaLibroInterface> {
    return this.catalogoService.obtenerDetalleLibro(params.id);
  }

  /**
   * Obtiene libros recomendados relacionados por autor o categoría con el libro consultado.
   */
  @Get('libros/:id/recomendaciones')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'obtenerRecomendacionesPorLibro',
    summary: 'Ver libros recomendados similares',
    description:
      'Sugiere otros títulos del catálogo que comparten el mismo autor o categoría temática, dando prioridad a los ejemplares disponibles.',
  })
  @ApiOkResponse({
    description: 'Lista de libros recomendados.',
    type: [RecomendacionPorLibroDto],
  })
  @ApiBadRequestResponse({
    description: 'ID de libro o límite inválido.',
  })
  @ApiNotFoundResponse({
    description: 'Libro base no encontrado.',
  })
  async obtenerRecomendacionesPorLibro(
    @Param() params: LibroIdParamDto,
    @Query() query: LimiteRecomendacionesDto,
  ): Promise<LibroRecomendadoInterface<MotivoRecomendacionLibro>[]> {
    return this.catalogoService.obtenerRecomendacionesPorLibro(
      params.id,
      query,
    );
  }

  /**
   * Obtiene recomendaciones de lectura basadas en el historial de préstamos de un lector.
   */
  @Get('recomendaciones/lector/:usuarioId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'obtenerRecomendacionesPorLector',
    summary: 'Ver recomendaciones para un lector',
    description:
      'Sugiere libros disponibles que el lector aún no ha pedido, basándose en los autores y categorías de sus préstamos anteriores.',
  })
  @ApiOkResponse({
    description: 'Lista de recomendaciones para el lector.',
    type: [RecomendacionPorLectorDto],
  })
  @ApiBadRequestResponse({
    description: 'ID de lector o límite inválido.',
  })
  @ApiNotFoundResponse({
    description: 'Lector no encontrado.',
  })
  async obtenerRecomendacionesPorLector(
    @Param() params: UsuarioIdParamDto,
    @Query() query: LimiteRecomendacionesDto,
  ): Promise<LibroRecomendadoInterface<MotivoRecomendacionLector>[]> {
    return this.catalogoService.obtenerRecomendacionesPorLector(
      params.usuarioId,
      query,
    );
  }

  /**
   * Lista todas las categorías del catálogo con su cantidad de libros.
   */
  @Get('categorias')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'listarCategoriasCatalogo',
    summary: 'Listar categorías del catálogo',
    description:
      'Devuelve todas las categorías ordenadas alfabéticamente junto con el total de libros registrados en cada una.',
  })
  @ApiOkResponse({
    description: 'Lista de categorías con conteo de libros.',
    type: [CategoriaCatalogoDto],
  })
  async listarCategorias(): Promise<CategoriaCatalogoInterface[]> {
    return this.catalogoService.listarCategorias();
  }
}
