import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../../config/env.validation';
import type {
  ExternalProviderLookupResult,
  GoogleBooksApiResponse,
  GoogleBooksVolumeInfo,
  NormalizedBookMetadata,
  OpenLibraryBookData,
  OpenLibraryBooksApiResponse,
} from '../interfaces/external-isbn.interface';

@Injectable()
export class IsbnMetadataProvider {
  private readonly logger = new Logger(IsbnMetadataProvider.name);
  private readonly googleBooksApiUrl: string;
  private readonly openLibraryApiUrl: string;
  private readonly timeoutMs: number;

  constructor(private readonly configService: ConfigService<Env, true>) {
    this.googleBooksApiUrl = this.configService.get('GOOGLE_BOOKS_API_URL', {
      infer: true,
    });
    this.openLibraryApiUrl = this.configService.get('OPEN_LIBRARY_API_URL', {
      infer: true,
    });
    this.timeoutMs = this.configService.get('EXTERNAL_API_TIMEOUT_MS', {
      infer: true,
    });
  }

  async fetchByIsbn(
    isbn: string,
  ): Promise<ExternalProviderLookupResult | null> {
    const googleMetadata = await this.fetchFromGoogleBooks(isbn);
    if (googleMetadata) {
      return {
        source: 'GOOGLE_BOOKS',
        metadata: googleMetadata,
      };
    }

    const openLibraryMetadata = await this.fetchFromOpenLibrary(isbn);
    if (openLibraryMetadata) {
      return {
        source: 'OPEN_LIBRARY',
        metadata: openLibraryMetadata,
      };
    }
    return null;
  }

  private async fetchFromGoogleBooks(
    isbn: string,
  ): Promise<NormalizedBookMetadata | null> {
    const url = `${this.googleBooksApiUrl}?q=isbn:${encodeURIComponent(isbn)}`;
    const rawData = await this.fetchJsonWithTimeout(url, 'Google Books');

    if (!this.isGoogleBooksApiResponse(rawData)) {
      return null;
    }

    const firstVolume = rawData.items?.[0]?.volumeInfo;
    if (!firstVolume) {
      return null;
    }

    return this.normalizeGoogleVolume(isbn, firstVolume);
  }

  private async fetchFromOpenLibrary(
    isbn: string,
  ): Promise<NormalizedBookMetadata | null> {
    const bibKey = `ISBN:${isbn}`;
    const url = `${this.openLibraryApiUrl}?bibkeys=${encodeURIComponent(bibKey)}&format=json&jscmd=data`;
    const rawData = await this.fetchJsonWithTimeout(url, 'OpenLibrary');

    if (!this.isOpenLibraryBooksApiResponse(rawData)) {
      return null;
    }

    const bookData = rawData[bibKey];
    if (!bookData) {
      return null;
    }

    return this.normalizeOpenLibraryBook(isbn, bookData);
  }

  private async fetchJsonWithTimeout(
    url: string,
    providerName: string,
  ): Promise<unknown> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => {
      controller.abort();
    }, this.timeoutMs);

    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
        },
        signal: controller.signal,
      });

      if (!response.ok) {
        this.logger.warn(
          `Proveedor externo ${providerName} respondió con estado HTTP ${response.status} para URL: ${url}`,
        );
        return null;
      }

      const payload: unknown = await response.json();
      return payload;
    } catch (error: unknown) {
      const errorMessage =
        error instanceof Error ? error.message : 'Error desconocido de red';
      this.logger.warn(
        `Fallo o timeout (${this.timeoutMs}ms) consultando ${providerName}: ${errorMessage}`,
      );
      return null;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  private normalizeGoogleVolume(
    isbn: string,
    volume: GoogleBooksVolumeInfo,
  ): NormalizedBookMetadata | null {
    const rawTitle =
      typeof volume.title === 'string' ? volume.title.trim() : '';
    if (!rawTitle) {
      return null;
    }

    const subtitulo =
      typeof volume.subtitle === 'string' && volume.subtitle.trim().length > 0
        ? volume.subtitle.trim().slice(0, 255)
        : null;
    const titulo = rawTitle.slice(0, 255);

    const validAuthors = Array.isArray(volume.authors)
      ? volume.authors
          .filter((author): author is string => typeof author === 'string')
          .map((author) => author.trim())
          .filter((author) => author.length > 0)
      : [];
    const autor =
      validAuthors.length > 0 ? validAuthors.join(', ') : 'Autor Desconocido';

    const editorial =
      typeof volume.publisher === 'string' && volume.publisher.trim().length > 0
        ? volume.publisher.trim().slice(0, 120)
        : null;

    const firstCategory =
      Array.isArray(volume.categories) &&
      typeof volume.categories[0] === 'string' &&
      volume.categories[0].trim().length > 0
        ? volume.categories[0].trim().slice(0, 80)
        : null;

    const anioPublicacion = this.extractPublicationYear(volume.publishedDate);

    const idioma =
      typeof volume.language === 'string' && volume.language.trim().length > 0
        ? volume.language.trim().slice(0, 40)
        : null;

    const numeroPaginas =
      typeof volume.pageCount === 'number' && volume.pageCount > 0
        ? Math.trunc(volume.pageCount)
        : null;

    const descripcion =
      typeof volume.description === 'string' &&
      volume.description.trim().length > 0
        ? volume.description.trim()
        : null;

    const rawCover =
      volume.imageLinks?.thumbnail ?? volume.imageLinks?.smallThumbnail ?? null;
    const portadaUrl =
      typeof rawCover === 'string' && rawCover.trim().length > 0
        ? rawCover.trim().replace(/^http:\/\//i, 'https://')
        : null;

    return {
      isbn,
      titulo,
      subtitulo,
      autor,
      editorial,
      categoria: firstCategory,
      anioPublicacion,
      idioma,
      numeroPaginas,
      descripcion,
      portadaUrl,
    };
  }

  private normalizeOpenLibraryBook(
    isbn: string,
    bookData: OpenLibraryBookData,
  ): NormalizedBookMetadata | null {
    const rawTitle =
      typeof bookData.title === 'string' ? bookData.title.trim() : '';
    if (!rawTitle) {
      return null;
    }

    const subtitulo =
      typeof bookData.subtitle === 'string' &&
      bookData.subtitle.trim().length > 0
        ? bookData.subtitle.trim().slice(0, 255)
        : null;
    const titulo = rawTitle.slice(0, 255);

    const validAuthors = Array.isArray(bookData.authors)
      ? bookData.authors
          .map((entry) =>
            typeof entry?.name === 'string' ? entry.name.trim() : '',
          )
          .filter((name) => name.length > 0)
      : [];
    const autor =
      validAuthors.length > 0 ? validAuthors.join(', ') : 'Autor Desconocido';

    const firstPublisher =
      Array.isArray(bookData.publishers) &&
      typeof bookData.publishers[0]?.name === 'string' &&
      bookData.publishers[0].name.trim().length > 0
        ? bookData.publishers[0].name.trim().slice(0, 120)
        : null;

    const firstSubject =
      Array.isArray(bookData.subjects) &&
      typeof bookData.subjects[0]?.name === 'string' &&
      bookData.subjects[0].name.trim().length > 0
        ? bookData.subjects[0].name.trim().slice(0, 80)
        : null;

    const anioPublicacion = this.extractPublicationYear(bookData.publish_date);

    const numeroPaginas =
      typeof bookData.number_of_pages === 'number' &&
      bookData.number_of_pages > 0
        ? Math.trunc(bookData.number_of_pages)
        : null;

    const descripcion =
      typeof bookData.notes === 'string' && bookData.notes.trim().length > 0
        ? bookData.notes.trim()
        : null;

    const rawCover =
      bookData.cover?.large ??
      bookData.cover?.medium ??
      bookData.cover?.small ??
      null;
    const portadaUrl =
      typeof rawCover === 'string' && rawCover.trim().length > 0
        ? rawCover.trim().replace(/^http:\/\//i, 'https://')
        : null;

    return {
      isbn,
      titulo,
      subtitulo,
      autor,
      editorial: firstPublisher,
      categoria: firstSubject,
      anioPublicacion,
      idioma: null,
      numeroPaginas,
      descripcion,
      portadaUrl,
    };
  }

  private extractPublicationYear(rawDate: string | undefined): number | null {
    if (typeof rawDate !== 'string') {
      return null;
    }

    const match = /\b(\d{4})\b/.exec(rawDate);
    if (!match) {
      return null;
    }

    const parsedYear = Number.parseInt(match[1], 10);
    return Number.isNaN(parsedYear) ? null : parsedYear;
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  private isGoogleBooksApiResponse(
    value: unknown,
  ): value is GoogleBooksApiResponse {
    if (!this.isRecord(value)) {
      return false;
    }

    if (value.items !== undefined && !Array.isArray(value.items)) {
      return false;
    }

    return true;
  }

  private isOpenLibraryBooksApiResponse(
    value: unknown,
  ): value is OpenLibraryBooksApiResponse {
    return this.isRecord(value);
  }
}
