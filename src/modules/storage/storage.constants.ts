export const STORAGE_S3_CLIENT = Symbol('STORAGE_S3_CLIENT');

export const STORAGE_FOLDERS = ['usuarios', 'portadas', 'documentos'] as const;

export type StorageFolder = (typeof STORAGE_FOLDERS)[number];

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const ALLOWED_DOCUMENT_MIME_TYPES = [
  'application/pdf',
  'application/epub+zip',
] as const;

export const MIME_TO_EXTENSION: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
  'application/epub+zip': 'epub',
};

export const MAX_USER_PHOTO_SIZE_BYTES = 2 * 1024 * 1024;
export const MAX_IMAGE_UPLOAD_SIZE_BYTES = 5 * 1024 * 1024;
export const MAX_DOCUMENT_SIZE_BYTES = 10 * 1024 * 1024;

export const MIN_EXTERNAL_COVER_SIZE_BYTES = 1024;
export const MAX_EXTERNAL_COVER_REDIRECTS = 5;

export const ALLOWED_EXTERNAL_COVER_HOSTS = [
  'books.google.com',
  'books.googleusercontent.com',
  'covers.openlibrary.org',
  'archive.org',
] as const;
