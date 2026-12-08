import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from '../../auth/decorators/public.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import {
  ObtenerArchivoParamsDto,
  UploadArchivoQueryDto,
  UploadArchivoResponseDto,
} from './dto/upload-archivo.dto';
import {
  ALLOWED_DOCUMENT_MIME_TYPES,
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_DOCUMENT_SIZE_BYTES,
} from './storage.constants';
import { StorageService } from './storage.service';
import { createMulterMemoryOptions } from './utils/file-validation.util';

const ROLES_PERSONAL_BIBLIOTECA = ['ADMIN', 'BIBLIOTECARIO'] as const;

@ApiTags('Almacenamiento')
@Controller()
export class StorageController {
  constructor(private readonly storageService: StorageService) {}

  /**
   * Sirve un archivo almacenado en MinIO/S3 (fotografías, portadas o documentos digitales).
   */
  @Get('uploads/:folder/:filename')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'obtenerArchivoSubido',
    summary: 'Obtener archivo almacenado',
    description:
      'Recupera y transmite un archivo público almacenado en el object storage (MinIO/S3) bajo /uploads/:folder/:filename.',
  })
  @ApiOkResponse({
    description: 'Flujo binario del archivo solicitado.',
  })
  @ApiBadRequestResponse({
    description: 'Ruta o nombre de archivo no válido.',
  })
  @ApiNotFoundResponse({
    description: 'Archivo no encontrado.',
  })
  async obtenerArchivo(
    @Param() params: ObtenerArchivoParamsDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const stored = await this.storageService.getObjectStream(
      params.folder,
      params.filename,
    );

    const cacheControl =
      params.folder === 'portadas'
        ? 'public, max-age=604800'
        : 'private, max-age=3600';

    res.set({
      'Content-Type': stored.contentType,
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'",
      'Access-Control-Allow-Origin': '*',
      ...(stored.contentLength !== undefined
        ? { 'Content-Length': String(stored.contentLength) }
        : {}),
      ...(stored.etag ? { ETag: stored.etag } : {}),
    });

    return new StreamableFile(stored.stream);
  }

  /**
   * Sube una imagen o documento digital (PDF/EPUB) al almacenamiento S3/MinIO (personal de biblioteca).
   */
  @Post('storage/upload')
  @Roles(...ROLES_PERSONAL_BIBLIOTECA)
  @UseInterceptors(
    FileInterceptor(
      'file',
      createMulterMemoryOptions(
        [...ALLOWED_IMAGE_MIME_TYPES, ...ALLOWED_DOCUMENT_MIME_TYPES],
        MAX_DOCUMENT_SIZE_BYTES,
      ),
    ),
  )
  @HttpCode(HttpStatus.CREATED)
  @ApiBearerAuth()
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description:
            'Archivo a subir: JPEG/PNG/WebP (máx. 5 MB) para usuarios/portadas o PDF/EPUB (máx. 10 MB) para documentos.',
        },
      },
    },
  })
  @ApiOperation({
    operationId: 'subirArchivoStorage',
    summary: 'Subir imagen o documento digital',
    description:
      'Permite al personal autorizado almacenar imágenes (usuarios, portadas) o documentos digitales (PDF, EPUB) en MinIO/S3.',
  })
  @ApiCreatedResponse({
    description: 'Archivo validado y almacenado exitosamente.',
    type: UploadArchivoResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Archivo faltante, tipo MIME inválido o contenido corrupto.',
  })
  @ApiPayloadTooLargeResponse({
    description: 'El archivo excede el tamaño máximo permitido.',
  })
  @ApiUnauthorizedResponse({
    description: 'Sesión no válida o expirada.',
  })
  @ApiForbiddenResponse({
    description: 'Sin permisos para subir archivos al almacenamiento.',
  })
  async uploadArchivo(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Query() query: UploadArchivoQueryDto,
  ): Promise<UploadArchivoResponseDto> {
    return this.storageService.uploadForFolder(file, query.carpeta);
  }
}
