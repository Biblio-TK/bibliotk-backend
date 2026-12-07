import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import { MfaGuard } from '../../auth/mfa/guards/mfa.guard';
import { RequireMfa } from '../../auth/mfa/decorators/require-mfa.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import type { AuthenticatedUser } from '../../auth/interfaces/jwt-payload.interface';
import { extraerContextoAuditoria } from '../auditoria/utils/contexto-auditoria.util';
import { BooksService } from './books.service';
import {
  BookCopiesAdminResponseDto,
  BookCopyDto,
  BookDto,
  BookLocationsResponseDto,
  CreatedBookBatchResponseDto,
  IsbnLookupResponseDto,
  PaginatedInventoryResponseDto,
  RetireBookResponseDto,
} from './dto/books-response.dto';
import { CreateBookInventoryDto } from './dto/create-book-inventory.dto';
import { InventoryQueryDto } from './dto/inventory-query.dto';
import { IsbnParamDto } from './dto/isbn-param.dto';
import { BookIdParamDto, UpdateBookDto } from './dto/update-book.dto';
import {
  CopyIdParamDto,
  UpdateCopyStatusDto,
} from './dto/update-copy-status.dto';

const ROLES_GESTION_INVENTARIO = ['ADMIN', 'BIBLIOTECARIO'] as const;

@ApiTags('Libros')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard, MfaGuard)
@Roles(...ROLES_GESTION_INVENTARIO)
@Controller('libros')
export class BooksController {
  constructor(private readonly booksService: BooksService) {}

  /**
   * Consulta metadatos bibliográficos por código ISBN-10 o ISBN-13.
   */
  @Get('isbn/:isbn')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'lookupBookByIsbn',
    summary: 'Autocompletar metadatos por ISBN',
    description:
      'Consulta los metadatos bibliográficos de un libro por su código ISBN-10 o ISBN-13 (y su equivalente convertido) en el catálogo local, Google Books, OpenLibrary (Books, Edition y Search) y Crossref, fusionando campos faltantes.',
  })
  @ApiOkResponse({
    description:
      'Resultado de la búsqueda de metadatos (incluye indicador found y fuente LOCAL_DB, GOOGLE_BOOKS, OPEN_LIBRARY, CROSSREF o NONE).',
    type: IsbnLookupResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'El formato del ISBN proporcionado no es válido.',
  })
  @ApiUnauthorizedResponse({
    description: 'Sesión no válida o expirada.',
  })
  @ApiForbiddenResponse({
    description: 'Sin permisos para gestionar el inventario bibliográfico.',
  })
  async lookupByIsbn(
    @Param() params: IsbnParamDto,
  ): Promise<IsbnLookupResponseDto> {
    return this.booksService.lookupByIsbn(params.isbn);
  }

  /**
   * Registra un libro y su lote de ejemplares físicos en el inventario.
   */
  @Post('inventario')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    operationId: 'createBookInventoryBatch',
    summary: 'Registrar libro y lote de ejemplares',
    description:
      'Registra una ficha bibliográfica y su lote de ejemplares físicos en el inventario mediante una transacción ACID.',
  })
  @ApiCreatedResponse({
    description:
      'Libro y lote de ejemplares físicos registrados exitosamente con sus códigos de inventario.',
    type: CreatedBookBatchResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Datos de entrada inválidos en el formulario de inventario.',
  })
  @ApiUnauthorizedResponse({
    description: 'Sesión no válida o expirada.',
  })
  @ApiForbiddenResponse({
    description: 'Sin permisos para gestionar el inventario bibliográfico.',
  })
  @ApiConflictResponse({
    description:
      'Conflicto de unicidad en el código ISBN o en los códigos de inventario generados.',
  })
  async createInventoryBatch(
    @Body() createDto: CreateBookInventoryDto,
    @CurrentUser() actor?: AuthenticatedUser,
    @Req() req?: Request,
  ): Promise<CreatedBookBatchResponseDto> {
    return this.booksService.createInventoryBatch(
      createDto,
      extraerContextoAuditoria(req, actor),
    );
  }

  /**
   * Obtiene el listado paginado del inventario general de libros.
   */
  @Get('inventario')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'getBooksInventory',
    summary: 'Listar inventario de libros',
    description:
      'Obtiene el listado paginado del inventario general con conteo de ejemplares totales, disponibles, prestados y no disponibles.',
  })
  @ApiOkResponse({
    description: 'Listado paginado del inventario bibliográfico.',
    type: PaginatedInventoryResponseDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Sesión no válida o expirada.',
  })
  @ApiForbiddenResponse({
    description: 'Sin permisos para gestionar el inventario bibliográfico.',
  })
  async getInventory(
    @Query() query: InventoryQueryDto,
  ): Promise<PaginatedInventoryResponseDto> {
    return this.booksService.getInventory(query);
  }

  /**
   * Obtiene las ubicaciones físicas distintas (pasillos, estantes y niveles) registradas en inventario.
   */
  @Get('ubicaciones')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'getBookLocations',
    summary: 'Consultar ubicaciones físicas registradas',
    description:
      'Retorna en una sola consulta SQL los pasillos, estantes agrupados por pasillo, niveles y combinaciones exactas existentes para autocompletado y filtrado.',
  })
  @ApiOkResponse({
    description:
      'Catálogo deduplicado y ordenado de ubicaciones físicas del inventario.',
    type: BookLocationsResponseDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Sesión no válida o expirada.',
  })
  @ApiForbiddenResponse({
    description: 'Sin permisos para consultar ubicaciones de inventario.',
  })
  async getLocations(): Promise<BookLocationsResponseDto> {
    return this.booksService.getLocations();
  }

  /**
   * Actualiza el estado, ubicación o condición física de un ejemplar específico.
   */
  @Patch('ejemplares/:id/estado')
  @RequireMfa('EJEMPLAR_ESTADO')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'updateBookCopyStatus',
    summary: 'Actualizar estado o ubicación de ejemplar',
    description:
      'Actualiza el estado de disponibilidad, ubicación topográfica o condición física de un ejemplar específico.',
  })
  @ApiOkResponse({
    description: 'Ejemplar físico actualizado correctamente.',
    type: BookCopyDto,
  })
  @ApiBadRequestResponse({
    description: 'Identificador UUID inválido o cuerpo de actualización vacío.',
  })
  @ApiUnauthorizedResponse({
    description: 'Sesión no válida o expirada.',
  })
  @ApiForbiddenResponse({
    description: 'Sin permisos para gestionar el inventario bibliográfico.',
  })
  @ApiNotFoundResponse({
    description: 'No existe un ejemplar físico con el ID especificado.',
  })
  async updateCopyStatus(
    @Param() params: CopyIdParamDto,
    @Body() updateDto: UpdateCopyStatusDto,
    @CurrentUser() actor?: AuthenticatedUser,
    @Req() req?: Request,
  ): Promise<BookCopyDto> {
    return this.booksService.updateCopyStatus(
      params.id,
      updateDto,
      extraerContextoAuditoria(req, actor),
    );
  }

  /**
   * Obtiene el listado administrativo completo de ejemplares físicos de un libro.
   */
  @Get(':id/ejemplares')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'getBookCopiesAdmin',
    summary: 'Listar ejemplares físicos de un libro',
    description:
      'Retorna la ficha bibliográfica y todos los ejemplares físicos asociados, incluyendo copias en estado BAJA o EXTRAVIADO y datos administrativos internos.',
  })
  @ApiOkResponse({
    description: 'Ficha bibliográfica y listado completo de ejemplares.',
    type: BookCopiesAdminResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'El identificador UUID del libro no es válido.',
  })
  @ApiUnauthorizedResponse({
    description: 'Sesión no válida o expirada.',
  })
  @ApiForbiddenResponse({
    description: 'Sin permisos para consultar ejemplares administrativos.',
  })
  @ApiNotFoundResponse({
    description: 'No existe un libro con el identificador especificado.',
  })
  async getBookCopies(
    @Param() params: BookIdParamDto,
  ): Promise<BookCopiesAdminResponseDto> {
    return this.booksService.getBookCopies(params.id);
  }

  /**
   * Actualiza los metadatos de la ficha bibliográfica de un libro.
   */
  @Patch(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'updateBookMetadata',
    summary: 'Actualizar ficha bibliográfica de un libro',
    description:
      'Actualiza los metadatos bibliográficos de un libro existente (título, ISBN, autor, editorial, categoría, portada, entre otros) y registra el cambio en auditoría.',
  })
  @ApiOkResponse({
    description: 'Ficha bibliográfica actualizada correctamente.',
    type: BookDto,
  })
  @ApiBadRequestResponse({
    description: 'Identificador UUID inválido o cuerpo de actualización vacío.',
  })
  @ApiUnauthorizedResponse({
    description: 'Sesión no válida o expirada.',
  })
  @ApiForbiddenResponse({
    description: 'Sin permisos para editar fichas bibliográficas.',
  })
  @ApiNotFoundResponse({
    description: 'No existe un libro con el identificador especificado.',
  })
  @ApiConflictResponse({
    description: 'El ISBN proporcionado ya pertenece a otro libro.',
  })
  async updateBook(
    @Param() params: BookIdParamDto,
    @Body() updateDto: UpdateBookDto,
    @CurrentUser() actor?: AuthenticatedUser,
    @Req() req?: Request,
  ): Promise<BookDto> {
    return this.booksService.updateBook(
      params.id,
      updateDto,
      extraerContextoAuditoria(req, actor),
    );
  }

  /**
   * Da de baja lógica un libro marcando sus ejemplares como BAJA si ninguno está prestado.
   */
  @Delete(':id')
  @RequireMfa('LIBRO_BAJA')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'retireBook',
    summary: 'Baja lógica de un libro y sus ejemplares',
    description:
      'Marca todos los ejemplares del título en estado BAJA y registra la operación en auditoría, siempre que ningún ejemplar se encuentre actualmente prestado.',
  })
  @ApiOkResponse({
    description: 'Libro dado de baja lógica correctamente.',
    type: RetireBookResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'El identificador UUID del libro no es válido.',
  })
  @ApiUnauthorizedResponse({
    description: 'Sesión no válida o expirada.',
  })
  @ApiForbiddenResponse({
    description: 'Sin permisos para dar de baja libros.',
  })
  @ApiNotFoundResponse({
    description: 'No existe un libro con el identificador especificado.',
  })
  @ApiConflictResponse({
    description:
      'El libro cuenta con ejemplares actualmente en préstamo y no puede darse de baja.',
  })
  async retireBook(
    @Param() params: BookIdParamDto,
    @CurrentUser() actor?: AuthenticatedUser,
    @Req() req?: Request,
  ): Promise<RetireBookResponseDto> {
    return this.booksService.retireBook(
      params.id,
      extraerContextoAuditoria(req, actor),
    );
  }
}
