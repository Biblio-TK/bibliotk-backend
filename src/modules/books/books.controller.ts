import {
  Body,
  Controller,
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
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import type { AuthenticatedUser } from '../../auth/interfaces/jwt-payload.interface';
import { extraerContextoAuditoria } from '../auditoria/utils/contexto-auditoria.util';
import { BooksService } from './books.service';
import {
  BookCopyDto,
  CreatedBookBatchResponseDto,
  IsbnLookupResponseDto,
  PaginatedInventoryResponseDto,
} from './dto/books-response.dto';
import { CreateBookInventoryDto } from './dto/create-book-inventory.dto';
import { InventoryQueryDto } from './dto/inventory-query.dto';
import { IsbnParamDto } from './dto/isbn-param.dto';
import {
  CopyIdParamDto,
  UpdateCopyStatusDto,
} from './dto/update-copy-status.dto';

const ROLES_GESTION_INVENTARIO = ['ADMIN', 'BIBLIOTECARIO'] as const;

@ApiTags('Libros')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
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
      'Consulta los metadatos bibliográficos de un libro por su código ISBN-10 o ISBN-13 en el catálogo local, Google Books API y OpenLibrary API.',
  })
  @ApiOkResponse({
    description:
      'Resultado de la búsqueda de metadatos (incluye indicador found y fuente LOCAL_DB, GOOGLE_BOOKS, OPEN_LIBRARY o NONE).',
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
   * Actualiza el estado, ubicación o condición física de un ejemplar específico.
   */
  @Patch('ejemplares/:id/estado')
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
}
