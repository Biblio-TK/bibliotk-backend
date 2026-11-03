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
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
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

@ApiTags('Books')
@Controller('books')
export class BooksController {
  constructor(private readonly booksService: BooksService) {}

  /**
   * Consulta metadatos bibliográficos por código ISBN-10 o ISBN-13 (RF-04, RF-05).
   * Busca primero en el catálogo local y, si no existe, consulta Google Books API y OpenLibrary API con fallback automático.
   */
  @Get('isbn/:isbn')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'lookupBookByIsbn',
    summary: 'Autocompletar metadatos de un libro mediante su código ISBN',
  })
  @ApiOkResponse({
    description:
      'Resultado de la búsqueda de metadatos (incluye indicador found y fuente LOCAL_DB, GOOGLE_BOOKS, OPEN_LIBRARY o NONE).',
    type: IsbnLookupResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'El formato del ISBN proporcionado no es válido.',
  })
  async lookupByIsbn(
    @Param() params: IsbnParamDto,
  ): Promise<IsbnLookupResponseDto> {
    return this.booksService.lookupByIsbn(params.isbn);
  }

  /**
   * Registra un lote de ejemplares físicos en el inventario mediante captura híbrida (ISBN) o 100% manual sin código de barras (RF-06, RF-07).
   */
  @Post('inventory')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    operationId: 'createBookInventoryBatch',
    summary:
      'Dar de alta un libro y su lote de copias físicas en transacción ACID',
  })
  @ApiCreatedResponse({
    description:
      'Libro y lote de copias físicas registrados exitosamente con sus códigos internos generados.',
    type: CreatedBookBatchResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Datos de entrada inválidos en el formulario de inventario.',
  })
  @ApiConflictResponse({
    description:
      'Conflicto de unicidad en el código ISBN o en los códigos internos generados.',
  })
  async createInventoryBatch(
    @Body() createDto: CreateBookInventoryDto,
  ): Promise<CreatedBookBatchResponseDto> {
    return this.booksService.createInventoryBatch(createDto);
  }

  /**
   * Obtiene el listado paginado del inventario general de libros junto con el conteo de copias totales, disponibles y prestadas.
   */
  @Get('inventory')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'getBooksInventory',
    summary:
      'Consultar inventario general paginado con conteo de copias totales, disponibles y prestadas',
  })
  @ApiOkResponse({
    description: 'Listado paginado del inventario bibliográfico.',
    type: PaginatedInventoryResponseDto,
  })
  async getInventory(
    @Query() query: InventoryQueryDto,
  ): Promise<PaginatedInventoryResponseDto> {
    return this.booksService.getInventory(query);
  }

  /**
   * Actualiza el estado físico, disponibilidad operativa o ubicación de un ejemplar específico del inventario.
   */
  @Patch('copies/:id/status')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'updateBookCopyStatus',
    summary:
      'Actualizar el estado físico o disponibilidad de una copia específica',
  })
  @ApiOkResponse({
    description: 'Ejemplar físico actualizado correctamente.',
    type: BookCopyDto,
  })
  @ApiBadRequestResponse({
    description: 'Identificador UUID inválido o cuerpo de actualización vacío.',
  })
  @ApiNotFoundResponse({
    description: 'No existe un ejemplar físico con el ID especificado.',
  })
  async updateCopyStatus(
    @Param() params: CopyIdParamDto,
    @Body() updateDto: UpdateCopyStatusDto,
  ): Promise<BookCopyDto> {
    return this.booksService.updateCopyStatus(params.id, updateDto);
  }
}
