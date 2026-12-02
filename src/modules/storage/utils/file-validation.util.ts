import { BadRequestException } from '@nestjs/common';
import type { MulterOptions } from '@nestjs/platform-express/multer/interfaces/multer-options.interface';
import { memoryStorage } from 'multer';

export function validateFileMagicBytes(
  buffer: Buffer,
  mimeType: string,
): boolean {
  switch (mimeType) {
    case 'image/jpeg':
      return (
        buffer.length >= 3 &&
        buffer[0] === 0xff &&
        buffer[1] === 0xd8 &&
        buffer[2] === 0xff
      );

    case 'image/png':
      return (
        buffer.length >= 8 &&
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47 &&
        buffer[4] === 0x0d &&
        buffer[5] === 0x0a &&
        buffer[6] === 0x1a &&
        buffer[7] === 0x0a
      );

    case 'image/webp':
      return (
        buffer.length >= 12 &&
        buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buffer.subarray(8, 12).toString('ascii') === 'WEBP'
      );

    case 'application/pdf':
      return (
        buffer.length >= 5 &&
        buffer.subarray(0, 5).toString('ascii') === '%PDF-'
      );

    case 'application/epub+zip':
      return (
        buffer.length >= 4 &&
        buffer[0] === 0x50 &&
        buffer[1] === 0x4b &&
        (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07) &&
        (buffer[3] === 0x04 || buffer[3] === 0x06 || buffer[3] === 0x08)
      );

    default:
      return false;
  }
}

export function createMulterMemoryOptions(
  allowedMimeTypes: readonly string[],
  maxSizeBytes: number,
): MulterOptions {
  return {
    storage: memoryStorage(),
    limits: {
      fileSize: maxSizeBytes,
      files: 1,
    },
    fileFilter: (_req, file, callback) => {
      if (!allowedMimeTypes.includes(file.mimetype)) {
        callback(
          new BadRequestException(
            `Tipo de archivo no permitido (${file.mimetype}). Formatos válidos: ${allowedMimeTypes.join(', ')}.`,
          ),
          false,
        );
        return;
      }

      callback(null, true);
    },
  };
}
