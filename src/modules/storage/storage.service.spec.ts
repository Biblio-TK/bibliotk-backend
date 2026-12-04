import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  type S3Client,
} from '@aws-sdk/client-s3';
import {
  BadRequestException,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, type TestingModule } from '@nestjs/testing';
import { Readable } from 'node:stream';
import type { Env } from '../../config/env.validation';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_IMAGE_UPLOAD_SIZE_BYTES,
  MAX_USER_PHOTO_SIZE_BYTES,
  STORAGE_S3_CLIENT,
} from './storage.constants';
import { StorageService } from './storage.service';

function crearArchivoMock(
  overrides: Partial<Express.Multer.File> & { buffer: Buffer },
): Express.Multer.File {
  return {
    fieldname: 'foto',
    originalname: 'foto.png',
    encoding: '7bit',
    mimetype: 'image/png',
    size: overrides.buffer.length,
    stream: Readable.from(overrides.buffer),
    destination: '',
    filename: '',
    path: '',
    ...overrides,
  };
}

describe('StorageService', () => {
  let service: StorageService;
  let sendMock: jest.Mock<Promise<unknown>, [unknown]>;

  const PNG_HEADER = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
  ]);
  const JPEG_HEADER = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  const WEBP_HEADER = Buffer.from('RIFF\x24\x00\x00\x00WEBPVP8 ', 'latin1');
  const PDF_HEADER = Buffer.from('%PDF-1.7\n...', 'ascii');

  beforeEach(async () => {
    sendMock = jest.fn<Promise<unknown>, [unknown]>().mockResolvedValue({});

    const configValues: Record<string, unknown> = {
      S3_BUCKET: 'bibliotk-uploads',
      UPLOADS_PUBLIC_PREFIX: '/uploads',
      UPLOAD_MAX_FILE_SIZE_BYTES: MAX_IMAGE_UPLOAD_SIZE_BYTES,
      UPLOAD_MAX_DOCUMENT_SIZE_BYTES: 10 * 1024 * 1024,
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        StorageService,
        {
          provide: STORAGE_S3_CLIENT,
          useValue: {
            send: sendMock,
          } as Pick<S3Client, 'send'>,
        },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: keyof Env) => configValues[key]),
          },
        },
      ],
    }).compile();

    service = module.get<StorageService>(StorageService);
  });

  it('debe subir una imagen PNG/JPEG/WebP válida a MinIO con clave UUID y retornar URL relativa /uploads/...', async () => {
    for (const [mimeType, buffer, ext] of [
      ['image/png', PNG_HEADER, 'png'],
      ['image/jpeg', JPEG_HEADER, 'jpg'],
      ['image/webp', WEBP_HEADER, 'webp'],
    ] as const) {
      sendMock.mockClear();
      const file = crearArchivoMock({
        mimetype: mimeType,
        buffer: Buffer.from(buffer),
      });

      const result = await service.uploadFile({
        file,
        folder: 'usuarios',
        allowedMimeTypes: ALLOWED_IMAGE_MIME_TYPES,
        maxSizeBytes: MAX_USER_PHOTO_SIZE_BYTES,
      });

      expect(result.key).toMatch(new RegExp(`^usuarios/[a-f0-9-]+\\.${ext}$`));
      expect(result.url).toBe(`/uploads/${result.key}`);
      expect(result.mimeType).toBe(mimeType);
      expect(result.size).toBe(buffer.length);

      const commands = sendMock.mock.calls.map((call) => call[0]);
      expect(commands.some((cmd) => cmd instanceof PutObjectCommand)).toBe(
        true,
      );
    }
  });

  it('debe crear el bucket si HeadBucket responde 404 en la primera subida', async () => {
    sendMock
      .mockRejectedValueOnce({
        name: 'NotFound',
        $metadata: { httpStatusCode: 404 },
      })
      .mockResolvedValue({});

    const file = crearArchivoMock({
      mimetype: 'image/png',
      buffer: PNG_HEADER,
    });

    const result = await service.uploadFile({
      file,
      folder: 'usuarios',
      allowedMimeTypes: ALLOWED_IMAGE_MIME_TYPES,
      maxSizeBytes: MAX_USER_PHOTO_SIZE_BYTES,
    });

    expect(result.url).toMatch(/^\/uploads\/usuarios\/.+\.png$/);
    expect(sendMock.mock.calls[0][0]).toBeInstanceOf(HeadBucketCommand);
    expect(sendMock).toHaveBeenCalledTimes(3);
  });

  it('debe rechazar con BadRequestException cuando el archivo tiene MIME no permitido o firma binaria falsificada', async () => {
    const mimeInvalido = crearArchivoMock({
      mimetype: 'text/plain',
      buffer: Buffer.from('malicious script'),
    });

    await expect(
      service.uploadFile({
        file: mimeInvalido,
        folder: 'usuarios',
        allowedMimeTypes: ALLOWED_IMAGE_MIME_TYPES,
        maxSizeBytes: MAX_USER_PHOTO_SIZE_BYTES,
      }),
    ).rejects.toThrow(BadRequestException);

    const firmaFalsa = crearArchivoMock({
      mimetype: 'image/png',
      buffer: Buffer.from('not-actually-a-png'),
    });

    await expect(
      service.uploadFile({
        file: firmaFalsa,
        folder: 'usuarios',
        allowedMimeTypes: ALLOWED_IMAGE_MIME_TYPES,
        maxSizeBytes: MAX_USER_PHOTO_SIZE_BYTES,
      }),
    ).rejects.toThrow(BadRequestException);

    expect(sendMock).not.toHaveBeenCalled();
  });

  it('debe rechazar con PayloadTooLargeException cuando el archivo supera el tamaño máximo', async () => {
    const file = crearArchivoMock({
      mimetype: 'image/png',
      buffer: PNG_HEADER,
      size: MAX_USER_PHOTO_SIZE_BYTES + 1,
    });

    await expect(
      service.uploadFile({
        file,
        folder: 'usuarios',
        allowedMimeTypes: ALLOWED_IMAGE_MIME_TYPES,
        maxSizeBytes: MAX_USER_PHOTO_SIZE_BYTES,
      }),
    ).rejects.toThrow(PayloadTooLargeException);
  });

  it('debe permitir subir documentos PDF en la carpeta documentos mediante uploadForFolder', async () => {
    const file = crearArchivoMock({
      originalname: 'tesis.pdf',
      mimetype: 'application/pdf',
      buffer: PDF_HEADER,
    });

    const result = await service.uploadForFolder(file, 'documentos');
    expect(result.key).toMatch(/^documentos\/[a-f0-9-]+\.pdf$/);
    expect(result.url).toBe(`/uploads/${result.key}`);
  });

  it('debe aceptar portadas de hasta 5 MB y rechazar mayores en uploadForFolder', async () => {
    const validCover = crearArchivoMock({
      originalname: 'portada.png',
      mimetype: 'image/png',
      buffer: PNG_HEADER,
      size: 3 * 1024 * 1024,
    });

    const result = await service.uploadForFolder(validCover, 'portadas');
    expect(result.key).toMatch(/^portadas\/[a-f0-9-]+\.png$/);
    expect(result.url).toBe(`/uploads/${result.key}`);

    const oversizedCover = crearArchivoMock({
      originalname: 'portada-grande.png',
      mimetype: 'image/png',
      buffer: PNG_HEADER,
      size: MAX_IMAGE_UPLOAD_SIZE_BYTES + 1,
    });

    await expect(
      service.uploadForFolder(oversizedCover, 'portadas'),
    ).rejects.toThrow(PayloadTooLargeException);
  });

  it('deleteFileByUrl solo elimina objetos bajo /uploads/ e ignora URLs externas o placeholders', async () => {
    await service.deleteFileByUrl(null);
    await service.deleteFileByUrl('/assets/images/avatar-placeholder.webp');
    await service.deleteFileByUrl('https://cdn.externo.test/foto.jpg');
    expect(sendMock).not.toHaveBeenCalled();

    await service.deleteFileByUrl('/uploads/usuarios/foto-anterior.webp');
    expect(sendMock).toHaveBeenCalledTimes(1);
    expect(sendMock.mock.calls[0][0]).toBeInstanceOf(DeleteObjectCommand);
  });

  it('getObjectStream devuelve el stream cuando existe y lanza NotFoundException cuando MinIO responde NoSuchKey', async () => {
    sendMock.mockResolvedValueOnce({
      Body: Readable.from(PNG_HEADER),
      ContentType: 'image/png',
      ContentLength: PNG_HEADER.length,
      ETag: '"etag-123"',
    });

    const stored = await service.getObjectStream('usuarios', 'avatar.png');
    expect(sendMock.mock.calls[0][0]).toBeInstanceOf(GetObjectCommand);
    expect(stored.contentType).toBe('image/png');
    expect(stored.contentLength).toBe(PNG_HEADER.length);

    sendMock.mockRejectedValueOnce({
      name: 'NoSuchKey',
      $metadata: { httpStatusCode: 404 },
    });

    await expect(
      service.getObjectStream('usuarios', 'inexistente.png'),
    ).rejects.toThrow(NotFoundException);
  });
});
