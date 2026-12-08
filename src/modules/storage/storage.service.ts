import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  type S3Client,
} from '@aws-sdk/client-s3';
import {
  BadRequestException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import type { Env } from '../../config/env.validation';
import type {
  StoredObjectStream,
  UploadedFileResult,
  UploadFileInput,
} from './interfaces/storage.interface';
import {
  ALLOWED_DOCUMENT_MIME_TYPES,
  ALLOWED_EXTERNAL_COVER_HOSTS,
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_EXTERNAL_COVER_REDIRECTS,
  MAX_IMAGE_UPLOAD_SIZE_BYTES,
  MIME_TO_EXTENSION,
  MIN_EXTERNAL_COVER_SIZE_BYTES,
  STORAGE_FOLDERS,
  STORAGE_S3_CLIENT,
  type StorageFolder,
} from './storage.constants';
import {
  normalizeImageMimeType,
  readResponseBufferWithLimit,
  validateExternalCoverUrl,
} from './utils/external-image.util';
import { validateFileMagicBytes } from './utils/file-validation.util';

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private bucketEnsured = false;
  private ensureBucketPromise: Promise<void> | null = null;

  constructor(
    @Inject(STORAGE_S3_CLIENT) private readonly s3Client: S3Client,
    private readonly configService: ConfigService<Env, true>,
  ) {}

  async uploadFile(input: UploadFileInput): Promise<UploadedFileResult> {
    const { file, folder, allowedMimeTypes, maxSizeBytes } = input;

    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException(
        'Debe adjuntar un archivo válido y no vacío.',
      );
    }

    if (!allowedMimeTypes.includes(file.mimetype)) {
      throw new BadRequestException(
        `Tipo de archivo no permitido (${file.mimetype}). Formatos válidos: ${allowedMimeTypes.join(', ')}.`,
      );
    }

    if (file.size > maxSizeBytes) {
      throw new PayloadTooLargeException(
        `El archivo excede el tamaño máximo permitido (${Math.round(maxSizeBytes / (1024 * 1024))} MB).`,
      );
    }

    if (!validateFileMagicBytes(file.buffer, file.mimetype)) {
      throw new BadRequestException(
        'El contenido binario del archivo no coincide con el tipo MIME declarado.',
      );
    }

    const extension = MIME_TO_EXTENSION[file.mimetype];
    if (!extension) {
      throw new BadRequestException(
        `No se reconoce una extensión segura para el tipo MIME ${file.mimetype}.`,
      );
    }

    const bucket = this.getBucketName();
    const key = `${folder}/${randomUUID()}.${extension}`;

    await this.ensureBucketExists(bucket);

    const cacheControl =
      folder === 'portadas'
        ? 'public, max-age=604800'
        : 'private, max-age=3600';

    try {
      await this.s3Client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: file.buffer,
          ContentType: file.mimetype,
          ContentLength: file.buffer.length,
          CacheControl: cacheControl,
        }),
      );
    } catch (error: unknown) {
      this.logger.error(
        `Error al subir objeto "${key}" al almacenamiento S3/MinIO: ${this.extractErrorMessage(error)}`,
      );
      throw new InternalServerErrorException(
        'No fue posible almacenar el archivo en el servicio de almacenamiento.',
      );
    }

    return {
      key,
      url: `${this.getPublicPrefix()}/${key}`,
      mimeType: file.mimetype,
      size: file.size,
    };
  }

  async uploadForFolder(
    file: Express.Multer.File | undefined,
    carpeta: StorageFolder,
  ): Promise<UploadedFileResult> {
    if (carpeta === 'documentos') {
      return this.uploadFile({
        file,
        folder: carpeta,
        allowedMimeTypes: ALLOWED_DOCUMENT_MIME_TYPES,
        maxSizeBytes: this.configService.get('UPLOAD_MAX_DOCUMENT_SIZE_BYTES', {
          infer: true,
        }),
      });
    }

    return this.uploadFile({
      file,
      folder: carpeta,
      allowedMimeTypes: ALLOWED_IMAGE_MIME_TYPES,
      maxSizeBytes: this.configService.get('UPLOAD_MAX_FILE_SIZE_BYTES', {
        infer: true,
      }),
    });
  }

  /**
   * Descarga una portada desde un proveedor externo permitido (con protección SSRF) y la sube a MinIO bajo `portadas/`.
   */
  async uploadExternalCover(rawUrl: string): Promise<UploadedFileResult> {
    const timeoutMs =
      this.configService.get('EXTERNAL_API_TIMEOUT_MS', { infer: true }) ??
      4000;
    const configuredMax =
      this.configService.get('UPLOAD_MAX_FILE_SIZE_BYTES', { infer: true }) ??
      MAX_IMAGE_UPLOAD_SIZE_BYTES;
    const maxSizeBytes = Math.min(configuredMax, MAX_IMAGE_UPLOAD_SIZE_BYTES);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      let currentUrl = rawUrl;
      let finalResponse: Response | null = null;

      for (
        let redirectCount = 0;
        redirectCount <= MAX_EXTERNAL_COVER_REDIRECTS;
        redirectCount += 1
      ) {
        const validatedUrl = await validateExternalCoverUrl(
          currentUrl,
          ALLOWED_EXTERNAL_COVER_HOSTS,
        );

        const response = await fetch(validatedUrl.toString(), {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            Accept: 'image/jpeg,image/png,image/webp;q=0.9,*/*;q=0.1',
            'User-Agent': 'Biblio-TK/1.0',
          },
        });

        if (response.status >= 300 && response.status < 400) {
          const location = response.headers.get('location');
          if (!location) {
            throw new BadRequestException(
              'Redirección sin cabecera Location al descargar portada externa.',
            );
          }
          currentUrl = new URL(location, validatedUrl).toString();
          continue;
        }

        if (!response.ok) {
          throw new BadRequestException(
            `El servidor remoto respondió con estado HTTP ${response.status} al descargar la portada.`,
          );
        }

        finalResponse = response;
        break;
      }

      if (!finalResponse) {
        throw new BadRequestException(
          'Se excedió el límite de redirecciones al descargar la portada externa.',
        );
      }

      const mimeType = normalizeImageMimeType(
        finalResponse.headers.get('content-type'),
      );
      if (
        !ALLOWED_IMAGE_MIME_TYPES.includes(
          mimeType as (typeof ALLOWED_IMAGE_MIME_TYPES)[number],
        )
      ) {
        throw new BadRequestException(
          `Tipo MIME no permitido en portada externa (${mimeType || 'desconocido'}).`,
        );
      }

      const buffer = await readResponseBufferWithLimit(
        finalResponse,
        maxSizeBytes,
      );
      if (buffer.length < MIN_EXTERNAL_COVER_SIZE_BYTES) {
        throw new BadRequestException(
          `La imagen descargada (${buffer.length} bytes) es demasiado pequeña y podría corresponder a un placeholder vacío.`,
        );
      }

      const extension = MIME_TO_EXTENSION[mimeType];
      const syntheticFile: Express.Multer.File = {
        fieldname: 'portada',
        originalname: `portada.${extension}`,
        encoding: '7bit',
        mimetype: mimeType,
        size: buffer.length,
        buffer,
        stream: Readable.from(buffer),
        destination: '',
        filename: '',
        path: '',
      };

      return await this.uploadFile({
        file: syntheticFile,
        folder: 'portadas',
        allowedMimeTypes: ALLOWED_IMAGE_MIME_TYPES,
        maxSizeBytes,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  async deleteFileByUrl(url: string | null | undefined): Promise<void> {
    if (!url) {
      return;
    }

    const prefix = `${this.getPublicPrefix()}/`;
    const trimmed = url.trim();
    if (!trimmed.startsWith(prefix)) {
      return;
    }

    const key = trimmed.slice(prefix.length).replace(/^\/+/, '');
    if (!key || key.includes('..')) {
      return;
    }

    try {
      await this.s3Client.send(
        new DeleteObjectCommand({
          Bucket: this.getBucketName(),
          Key: key,
        }),
      );
    } catch (error: unknown) {
      this.logger.warn(
        `No se pudo eliminar el objeto previo "${key}" en S3/MinIO: ${this.extractErrorMessage(error)}`,
      );
    }
  }

  async getObjectStream(
    folder: string,
    filename: string,
  ): Promise<StoredObjectStream> {
    if (!STORAGE_FOLDERS.includes(folder as StorageFolder)) {
      throw new BadRequestException('La carpeta solicitada no es válida.');
    }

    if (
      !filename ||
      filename.includes('..') ||
      !/^[a-zA-Z0-9._-]+$/.test(filename)
    ) {
      throw new BadRequestException(
        'El nombre del archivo contiene caracteres no permitidos.',
      );
    }

    const key = `${folder}/${filename}`;

    try {
      const response = await this.s3Client.send(
        new GetObjectCommand({
          Bucket: this.getBucketName(),
          Key: key,
        }),
      );

      const stream = this.toReadableStream(response.Body);
      if (!stream) {
        throw new NotFoundException(
          'El archivo solicitado no está disponible.',
        );
      }

      return {
        stream,
        contentType: response.ContentType ?? 'application/octet-stream',
        contentLength: response.ContentLength,
        etag: response.ETag,
      };
    } catch (error: unknown) {
      if (error instanceof NotFoundException) {
        throw error;
      }

      if (this.isNotFoundS3Error(error)) {
        throw new NotFoundException('Archivo no encontrado.');
      }

      this.logger.error(
        `Error al recuperar objeto "${key}" desde S3/MinIO: ${this.extractErrorMessage(error)}`,
      );
      throw new InternalServerErrorException(
        'No fue posible recuperar el archivo del servicio de almacenamiento.',
      );
    }
  }

  private async ensureBucketExists(bucket: string): Promise<void> {
    if (this.bucketEnsured) {
      return;
    }

    if (this.ensureBucketPromise) {
      return this.ensureBucketPromise;
    }

    this.ensureBucketPromise = (async () => {
      try {
        await this.s3Client.send(new HeadBucketCommand({ Bucket: bucket }));
        this.bucketEnsured = true;
      } catch (error: unknown) {
        if (!this.isNotFoundS3Error(error)) {
          this.logger.warn(
            `No se pudo verificar el bucket "${bucket}" vía HeadBucket: ${this.extractErrorMessage(error)}`,
          );
          return;
        }

        try {
          await this.s3Client.send(new CreateBucketCommand({ Bucket: bucket }));
          this.bucketEnsured = true;
        } catch (createError: unknown) {
          if (this.isBucketAlreadyExistsError(createError)) {
            this.bucketEnsured = true;
            return;
          }

          this.logger.error(
            `No fue posible crear el bucket "${bucket}": ${this.extractErrorMessage(createError)}`,
          );
          throw new InternalServerErrorException(
            'No fue posible inicializar el contenedor de archivos en S3/MinIO.',
          );
        }
      } finally {
        this.ensureBucketPromise = null;
      }
    })();

    return this.ensureBucketPromise;
  }

  private getBucketName(): string {
    return this.configService.get('S3_BUCKET', { infer: true });
  }

  private getPublicPrefix(): string {
    const raw = this.configService.get('UPLOADS_PUBLIC_PREFIX', {
      infer: true,
    });
    const normalized = raw.trim().replace(/\/+$/, '');
    return normalized.startsWith('/') ? normalized : `/${normalized}`;
  }

  private toReadableStream(body: unknown): Readable | null {
    if (body instanceof Readable) {
      return body;
    }

    if (
      typeof body === 'object' &&
      body !== null &&
      'pipe' in body &&
      typeof (body as { pipe?: unknown }).pipe === 'function'
    ) {
      return Readable.from(body as NodeJS.ReadableStream);
    }

    return null;
  }

  private isNotFoundS3Error(error: unknown): boolean {
    if (typeof error !== 'object' || error === null) {
      return false;
    }

    const record = error as {
      name?: unknown;
      Code?: unknown;
      $metadata?: { httpStatusCode?: unknown };
    };

    const status = record.$metadata?.httpStatusCode;
    return (
      status === 404 ||
      record.name === 'NotFound' ||
      record.name === 'NoSuchKey' ||
      record.name === 'NoSuchBucket' ||
      record.Code === 'NoSuchKey' ||
      record.Code === 'NoSuchBucket'
    );
  }

  private isBucketAlreadyExistsError(error: unknown): boolean {
    if (typeof error !== 'object' || error === null) {
      return false;
    }

    const record = error as { name?: unknown; Code?: unknown };
    return (
      record.name === 'BucketAlreadyOwnedByYou' ||
      record.name === 'BucketAlreadyExists' ||
      record.Code === 'BucketAlreadyOwnedByYou' ||
      record.Code === 'BucketAlreadyExists'
    );
  }

  private extractErrorMessage(error: unknown): string {
    return error instanceof Error ? error.message : 'Error desconocido';
  }
}
