import type { Readable } from 'node:stream';
import type { StorageFolder } from '../storage.constants';

export interface UploadFileInput {
  file: Express.Multer.File | undefined;
  folder: StorageFolder;
  allowedMimeTypes: readonly string[];
  maxSizeBytes: number;
}

export interface UploadedFileResult {
  key: string;
  url: string;
  mimeType: string;
  size: number;
}

export interface StoredObjectStream {
  stream: Readable;
  contentType: string;
  contentLength?: number;
  etag?: string;
}
