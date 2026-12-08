import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../../config/env.validation';
import type {
  CrossrefAuthor,
  CrossrefDateField,
  CrossrefWorkItem,
  CrossrefWorksApiResponse,
  ExternalIsbnMetadataSource,
  ExternalProviderLookupResult,
  GoogleBooksApiResponse,
  GoogleBooksVolumeInfo,
  NormalizedBookMetadata,
  OpenLibraryBookData,
  OpenLibraryBooksApiResponse,
  OpenLibraryEditionResponse,
  OpenLibrarySearchApiResponse,
  OpenLibrarySearchDoc,
} from '../interfaces/external-isbn.interface';
import {
  normalizeGoogleBooksCoverUrl,
  normalizeOpenLibraryCoverUrl,
} from '../utils/cover-url.util';
import { getIsbnLookupCandidates, normalizeIsbn } from '../utils/isbn.util';

const DEFAULT_UNKNOWN_AUTHOR = 'Autor Desconocido';
const OPEN_LIBRARY_COVERS_BASE_URL = 'https://covers.openlibrary.org/b/id';
const DEFAULT_OPEN_LIBRARY_ORIGIN = 'https://openlibrary.org';
const DEFAULT_CROSSREF_API_URL = 'https://api.crossref.org/works';

const OPEN_LIBRARY_LANGUAGE_MAP: Readonly<Record<string, string>> = {
  spa: 'es',
  eng: 'en',
  fre: 'fr',
  fra: 'fr',
  ger: 'de',
  deu: 'de',
  por: 'pt',
  ita: 'it',
};

interface ProviderStrategy {
  readonly source: ExternalIsbnMetadataSource;
  readonly fetch: (
    candidates: string[],
    canonicalIsbn: string,
  ) => Promise<NormalizedBookMetadata | null>;
}

@Injectable()
export class IsbnMetadataProvider {
  private readonly logger = new Logger(IsbnMetadataProvider.name);
  private readonly googleBooksApiUrl: string;
  private readonly openLibraryApiUrl: string;
  private readonly openLibraryBaseUrl: string;
  private readonly crossrefApiUrl: string;
  private readonly timeoutMs: number;

  constructor(private readonly configService: ConfigService<Env, true>) {
    this.googleBooksApiUrl = this.configService.get('GOOGLE_BOOKS_API_URL', {
      infer: true,
    });
    this.openLibraryApiUrl = this.configService.get('OPEN_LIBRARY_API_URL', {
      infer: true,
    });
    this.openLibraryBaseUrl = this.resolveOrigin(
      this.openLibraryApiUrl,
      DEFAULT_OPEN_LIBRARY_ORIGIN,
    );
    this.crossrefApiUrl =
      this.configService.get('CROSSREF_API_URL', {
        infer: true,
      }) ?? DEFAULT_CROSSREF_API_URL;
    this.timeoutMs = this.configService.get('EXTERNAL_API_TIMEOUT_MS', {
      infer: true,
    });
  }

  async fetchByIsbn(
    rawIsbn: string,
  ): Promise<ExternalProviderLookupResult | null> {
    const candidates = getIsbnLookupCandidates(rawIsbn);
    if (candidates.length === 0) {
      return null;
    }

    const canonicalIsbn = candidates[0];
    const strategies: ProviderStrategy[] = [
      {
        source: 'GOOGLE_BOOKS',
        fetch: (isbns, canonical) =>
          this.fetchFromGoogleBooksCandidates(isbns, canonical),
      },
      {
        source: 'OPEN_LIBRARY',
        fetch: (isbns, canonical) =>
          this.fetchFromOpenLibraryBooksCandidates(isbns, canonical),
      },
      {
        source: 'OPEN_LIBRARY',
        fetch: (isbns, canonical) =>
          this.fetchFromOpenLibraryEditionCandidates(isbns, canonical),
      },
      {
        source: 'OPEN_LIBRARY',
        fetch: (isbns, canonical) =>
          this.fetchFromOpenLibrarySearchCandidates(isbns, canonical),
      },
      {
        source: 'CROSSREF',
        fetch: (isbns, canonical) =>
          this.fetchFromCrossrefCandidates(isbns, canonical),
      },
    ];

    let primarySource: ExternalIsbnMetadataSource | null = null;
    let mergedMetadata: NormalizedBookMetadata | null = null;

    for (const strategy of strategies) {
      if (mergedMetadata && !this.hasMissingEnrichableFields(mergedMetadata)) {
        break;
      }

      const providerMetadata = await strategy.fetch(candidates, canonicalIsbn);
      if (!providerMetadata) {
        continue;
      }

      if (!mergedMetadata) {
        primarySource = strategy.source;
        mergedMetadata = providerMetadata;
      } else {
        mergedMetadata = this.mergeMetadata(mergedMetadata, providerMetadata);
      }
    }

    if (!mergedMetadata || !primarySource) {
      return null;
    }

    return {
      source: primarySource,
      metadata: mergedMetadata,
    };
  }

  private async fetchFromGoogleBooksCandidates(
    candidates: string[],
    canonicalIsbn: string,
  ): Promise<NormalizedBookMetadata | null> {
    let accumulated: NormalizedBookMetadata | null = null;

    for (const candidate of candidates) {
      const result = await this.fetchFromGoogleBooks(
        candidate,
        canonicalIsbn,
        true,
        candidates,
      );
      if (result) {
        accumulated = accumulated
          ? this.mergeMetadata(accumulated, result)
          : result;
        if (!this.hasMissingEnrichableFields(accumulated)) {
          return accumulated;
        }
      }
    }

    if (accumulated) {
      return accumulated;
    }

    for (const candidate of candidates) {
      const relaxedResult = await this.fetchFromGoogleBooks(
        candidate,
        canonicalIsbn,
        false,
        candidates,
      );
      if (relaxedResult) {
        return relaxedResult;
      }
    }

    return null;
  }

  private async fetchFromGoogleBooks(
    queryIsbn: string,
    canonicalIsbn: string,
    strictIsbnQuery: boolean,
    candidates: string[],
  ): Promise<NormalizedBookMetadata | null> {
    const queryValue = strictIsbnQuery
      ? `isbn:${encodeURIComponent(queryIsbn)}`
      : encodeURIComponent(queryIsbn);
    const url = `${this.googleBooksApiUrl}?q=${queryValue}`;
    const providerLabel = strictIsbnQuery
      ? 'Google Books'
      : 'Google Books (búsqueda amplia)';
    const rawData = await this.fetchJsonWithTimeout(url, providerLabel);

    if (!this.isGoogleBooksApiResponse(rawData) || !rawData.items?.length) {
      return null;
    }

    const candidateSet = new Set(candidates);
    let merged: NormalizedBookMetadata | null = null;

    for (const item of rawData.items) {
      const volumeInfo = item?.volumeInfo;
      if (!volumeInfo) {
        continue;
      }

      if (
        !strictIsbnQuery &&
        !this.volumeMatchesCandidates(volumeInfo, candidateSet)
      ) {
        continue;
      }

      const normalized = this.normalizeGoogleVolume(canonicalIsbn, volumeInfo);
      if (!normalized) {
        continue;
      }

      merged = merged ? this.mergeMetadata(merged, normalized) : normalized;
      if (!this.hasMissingEnrichableFields(merged)) {
        break;
      }
    }

    return merged;
  }

  private async fetchFromOpenLibraryBooksCandidates(
    candidates: string[],
    canonicalIsbn: string,
  ): Promise<NormalizedBookMetadata | null> {
    for (const candidate of candidates) {
      const result = await this.fetchFromOpenLibraryBooks(
        candidate,
        canonicalIsbn,
      );
      if (result) {
        return result;
      }
    }
    return null;
  }

  private async fetchFromOpenLibraryBooks(
    queryIsbn: string,
    canonicalIsbn: string,
  ): Promise<NormalizedBookMetadata | null> {
    const bibKey = `ISBN:${queryIsbn}`;
    const url = `${this.openLibraryApiUrl}?bibkeys=${encodeURIComponent(bibKey)}&format=json&jscmd=data`;
    const rawData = await this.fetchJsonWithTimeout(url, 'OpenLibrary Books');

    if (!this.isOpenLibraryBooksApiResponse(rawData)) {
      return null;
    }

    const bookData = rawData[bibKey];
    if (!bookData) {
      return null;
    }

    return this.normalizeOpenLibraryBook(canonicalIsbn, bookData);
  }

  private async fetchFromOpenLibraryEditionCandidates(
    candidates: string[],
    canonicalIsbn: string,
  ): Promise<NormalizedBookMetadata | null> {
    for (const candidate of candidates) {
      const result = await this.fetchFromOpenLibraryEdition(
        candidate,
        canonicalIsbn,
      );
      if (result) {
        return result;
      }
    }
    return null;
  }

  private async fetchFromOpenLibraryEdition(
    queryIsbn: string,
    canonicalIsbn: string,
  ): Promise<NormalizedBookMetadata | null> {
    const url = `${this.openLibraryBaseUrl}/isbn/${encodeURIComponent(queryIsbn)}.json`;
    const rawData = await this.fetchJsonWithTimeout(url, 'OpenLibrary Edition');

    if (!this.isOpenLibraryEditionResponse(rawData)) {
      return null;
    }

    return this.normalizeOpenLibraryEdition(canonicalIsbn, rawData);
  }

  private async fetchFromOpenLibrarySearchCandidates(
    candidates: string[],
    canonicalIsbn: string,
  ): Promise<NormalizedBookMetadata | null> {
    for (const candidate of candidates) {
      const result = await this.fetchFromOpenLibrarySearch(
        candidate,
        canonicalIsbn,
      );
      if (result) {
        return result;
      }
    }
    return null;
  }

  private async fetchFromOpenLibrarySearch(
    queryIsbn: string,
    canonicalIsbn: string,
  ): Promise<NormalizedBookMetadata | null> {
    const url = `${this.openLibraryBaseUrl}/search.json?isbn=${encodeURIComponent(queryIsbn)}&limit=3`;
    const rawData = await this.fetchJsonWithTimeout(url, 'OpenLibrary Search');

    if (
      !this.isOpenLibrarySearchApiResponse(rawData) ||
      !rawData.docs?.length
    ) {
      return null;
    }

    let merged: NormalizedBookMetadata | null = null;
    for (const doc of rawData.docs) {
      const normalized = this.normalizeOpenLibrarySearchDoc(canonicalIsbn, doc);
      if (!normalized) {
        continue;
      }

      merged = merged ? this.mergeMetadata(merged, normalized) : normalized;
      if (!this.hasMissingEnrichableFields(merged)) {
        break;
      }
    }

    return merged;
  }

  private async fetchFromCrossrefCandidates(
    candidates: string[],
    canonicalIsbn: string,
  ): Promise<NormalizedBookMetadata | null> {
    for (const candidate of candidates) {
      const result = await this.fetchFromCrossref(candidate, canonicalIsbn);
      if (result) {
        return result;
      }
    }
    return null;
  }

  private async fetchFromCrossref(
    queryIsbn: string,
    canonicalIsbn: string,
  ): Promise<NormalizedBookMetadata | null> {
    const url = `${this.crossrefApiUrl}?filter=isbn:${encodeURIComponent(queryIsbn)}&rows=1`;
    const rawData = await this.fetchJsonWithTimeout(url, 'Crossref');

    if (!this.isCrossrefWorksApiResponse(rawData)) {
      return null;
    }

    const firstWork = rawData.message?.items?.[0];
    if (!firstWork) {
      return null;
    }

    return this.normalizeCrossrefWork(canonicalIsbn, firstWork);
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

  private hasMissingEnrichableFields(
    metadata: NormalizedBookMetadata,
  ): boolean {
    return (
      metadata.autor === DEFAULT_UNKNOWN_AUTHOR ||
      metadata.editorial === null ||
      metadata.categoria === null ||
      metadata.anioPublicacion === null ||
      metadata.idioma === null ||
      metadata.numeroPaginas === null ||
      metadata.descripcion === null ||
      metadata.portadaUrl === null
    );
  }

  private mergeMetadata(
    primary: NormalizedBookMetadata,
    secondary: NormalizedBookMetadata,
  ): NormalizedBookMetadata {
    const mergedAuthor =
      primary.autor !== DEFAULT_UNKNOWN_AUTHOR
        ? primary.autor
        : secondary.autor;

    return {
      isbn: primary.isbn,
      titulo: primary.titulo || secondary.titulo,
      subtitulo: primary.subtitulo ?? secondary.subtitulo,
      autor: mergedAuthor,
      editorial: primary.editorial ?? secondary.editorial,
      categoria: primary.categoria ?? secondary.categoria,
      anioPublicacion: primary.anioPublicacion ?? secondary.anioPublicacion,
      idioma: primary.idioma ?? secondary.idioma,
      numeroPaginas: primary.numeroPaginas ?? secondary.numeroPaginas,
      descripcion: primary.descripcion ?? secondary.descripcion,
      portadaUrl: primary.portadaUrl ?? secondary.portadaUrl,
    };
  }

  private volumeMatchesCandidates(
    volume: GoogleBooksVolumeInfo,
    candidateSet: ReadonlySet<string>,
  ): boolean {
    if (!Array.isArray(volume.industryIdentifiers)) {
      return false;
    }

    return volume.industryIdentifiers.some((entry) => {
      if (typeof entry?.identifier !== 'string') {
        return false;
      }
      return candidateSet.has(normalizeIsbn(entry.identifier));
    });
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
      validAuthors.length > 0
        ? validAuthors.join(', ')
        : DEFAULT_UNKNOWN_AUTHOR;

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
    const portadaUrl = normalizeGoogleBooksCoverUrl(rawCover);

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
      validAuthors.length > 0
        ? validAuthors.join(', ')
        : DEFAULT_UNKNOWN_AUTHOR;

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
    const portadaUrl = normalizeOpenLibraryCoverUrl(rawCover);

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

  private normalizeOpenLibraryEdition(
    isbn: string,
    edition: OpenLibraryEditionResponse,
  ): NormalizedBookMetadata | null {
    const rawTitle =
      typeof edition.title === 'string' ? edition.title.trim() : '';
    if (!rawTitle) {
      return null;
    }

    const titulo = rawTitle.slice(0, 255);
    const subtitulo =
      typeof edition.subtitle === 'string' && edition.subtitle.trim().length > 0
        ? edition.subtitle.trim().slice(0, 255)
        : null;

    const autor =
      typeof edition.by_statement === 'string' &&
      edition.by_statement.trim().length > 0
        ? edition.by_statement.trim().replace(/\.$/, '').slice(0, 150)
        : DEFAULT_UNKNOWN_AUTHOR;

    const editorial =
      Array.isArray(edition.publishers) &&
      typeof edition.publishers[0] === 'string' &&
      edition.publishers[0].trim().length > 0
        ? edition.publishers[0].trim().slice(0, 120)
        : null;

    const categoria =
      Array.isArray(edition.subjects) &&
      typeof edition.subjects[0] === 'string' &&
      edition.subjects[0].trim().length > 0
        ? edition.subjects[0].trim().slice(0, 80)
        : null;

    const anioPublicacion = this.extractPublicationYear(edition.publish_date);

    const numeroPaginas =
      typeof edition.number_of_pages === 'number' && edition.number_of_pages > 0
        ? Math.trunc(edition.number_of_pages)
        : null;

    const rawDescription =
      typeof edition.description === 'string'
        ? edition.description
        : typeof edition.description?.value === 'string'
          ? edition.description.value
          : '';
    const descripcion =
      rawDescription.trim().length > 0 ? rawDescription.trim() : null;

    const rawLanguageKey =
      Array.isArray(edition.languages) &&
      typeof edition.languages[0]?.key === 'string'
        ? edition.languages[0].key
        : undefined;
    const idioma = this.normalizeOpenLibraryLanguage(rawLanguageKey);

    const firstCoverId = Array.isArray(edition.covers)
      ? edition.covers.find((id) => typeof id === 'number' && id > 0)
      : undefined;
    const portadaUrl =
      firstCoverId !== undefined
        ? normalizeOpenLibraryCoverUrl(
            `${OPEN_LIBRARY_COVERS_BASE_URL}/${firstCoverId}-L.jpg`,
          )
        : null;

    return {
      isbn,
      titulo,
      subtitulo,
      autor,
      editorial,
      categoria,
      anioPublicacion,
      idioma,
      numeroPaginas,
      descripcion,
      portadaUrl,
    };
  }

  private normalizeOpenLibrarySearchDoc(
    isbn: string,
    doc: OpenLibrarySearchDoc,
  ): NormalizedBookMetadata | null {
    const rawTitle = typeof doc.title === 'string' ? doc.title.trim() : '';
    if (!rawTitle) {
      return null;
    }

    const titulo = rawTitle.slice(0, 255);
    const subtitulo =
      typeof doc.subtitle === 'string' && doc.subtitle.trim().length > 0
        ? doc.subtitle.trim().slice(0, 255)
        : null;

    const validAuthors = Array.isArray(doc.author_name)
      ? doc.author_name
          .filter((name): name is string => typeof name === 'string')
          .map((name) => name.trim())
          .filter((name) => name.length > 0)
      : [];
    const autor =
      validAuthors.length > 0
        ? validAuthors.join(', ')
        : DEFAULT_UNKNOWN_AUTHOR;

    const editorial =
      Array.isArray(doc.publisher) &&
      typeof doc.publisher[0] === 'string' &&
      doc.publisher[0].trim().length > 0
        ? doc.publisher[0].trim().slice(0, 120)
        : null;

    const categoria =
      Array.isArray(doc.subject) &&
      typeof doc.subject[0] === 'string' &&
      doc.subject[0].trim().length > 0
        ? doc.subject[0].trim().slice(0, 80)
        : null;

    const anioPublicacion =
      typeof doc.first_publish_year === 'number' && doc.first_publish_year > 0
        ? Math.trunc(doc.first_publish_year)
        : null;

    const numeroPaginas =
      typeof doc.number_of_pages_median === 'number' &&
      doc.number_of_pages_median > 0
        ? Math.trunc(doc.number_of_pages_median)
        : null;

    const rawLanguage =
      Array.isArray(doc.language) && typeof doc.language[0] === 'string'
        ? doc.language[0]
        : undefined;
    const idioma = this.normalizeOpenLibraryLanguage(rawLanguage);

    const portadaUrl =
      typeof doc.cover_i === 'number' && doc.cover_i > 0
        ? normalizeOpenLibraryCoverUrl(
            `${OPEN_LIBRARY_COVERS_BASE_URL}/${doc.cover_i}-L.jpg`,
          )
        : null;

    return {
      isbn,
      titulo,
      subtitulo,
      autor,
      editorial,
      categoria,
      anioPublicacion,
      idioma,
      numeroPaginas,
      descripcion: null,
      portadaUrl,
    };
  }

  private normalizeCrossrefWork(
    isbn: string,
    work: CrossrefWorkItem,
  ): NormalizedBookMetadata | null {
    const rawTitle =
      Array.isArray(work.title) && typeof work.title[0] === 'string'
        ? work.title[0].trim()
        : '';
    if (!rawTitle) {
      return null;
    }

    const titulo = rawTitle.slice(0, 255);
    const subtitulo =
      Array.isArray(work.subtitle) &&
      typeof work.subtitle[0] === 'string' &&
      work.subtitle[0].trim().length > 0
        ? work.subtitle[0].trim().slice(0, 255)
        : null;

    const validAuthors = Array.isArray(work.author)
      ? work.author
          .map((author) => this.formatCrossrefAuthor(author))
          .filter((name): name is string => name !== null)
      : [];
    const autor =
      validAuthors.length > 0
        ? validAuthors.join(', ')
        : DEFAULT_UNKNOWN_AUTHOR;

    const editorial =
      typeof work.publisher === 'string' && work.publisher.trim().length > 0
        ? work.publisher.trim().slice(0, 120)
        : null;

    const categoria =
      Array.isArray(work.subject) &&
      typeof work.subject[0] === 'string' &&
      work.subject[0].trim().length > 0
        ? work.subject[0].trim().slice(0, 80)
        : null;

    const anioPublicacion =
      this.extractCrossrefYear(work['published-print']) ??
      this.extractCrossrefYear(work['published-online']) ??
      this.extractCrossrefYear(work.issued) ??
      this.extractCrossrefYear(work.created);

    const idioma =
      typeof work.language === 'string' && work.language.trim().length > 0
        ? work.language.trim().slice(0, 40)
        : null;

    const cleanedAbstract =
      typeof work.abstract === 'string'
        ? work.abstract
            .replace(/<[^>]+>/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
        : '';
    const descripcion = cleanedAbstract.length > 0 ? cleanedAbstract : null;

    return {
      isbn,
      titulo,
      subtitulo,
      autor,
      editorial,
      categoria,
      anioPublicacion,
      idioma,
      numeroPaginas: null,
      descripcion,
      portadaUrl: null,
    };
  }

  private formatCrossrefAuthor(author: CrossrefAuthor): string | null {
    if (typeof author?.name === 'string' && author.name.trim().length > 0) {
      return author.name.trim();
    }

    const given = typeof author?.given === 'string' ? author.given.trim() : '';
    const family =
      typeof author?.family === 'string' ? author.family.trim() : '';
    const fullName = `${given} ${family}`.trim();
    return fullName.length > 0 ? fullName : null;
  }

  private extractCrossrefYear(
    dateField: CrossrefDateField | undefined,
  ): number | null {
    const year = dateField?.['date-parts']?.[0]?.[0];
    return typeof year === 'number' && Number.isInteger(year) && year > 0
      ? year
      : null;
  }

  private normalizeOpenLibraryLanguage(
    rawLanguage: string | undefined,
  ): string | null {
    if (typeof rawLanguage !== 'string') {
      return null;
    }

    const trimmed = rawLanguage.trim();
    if (!trimmed) {
      return null;
    }

    const code = trimmed.replace(/^\/languages\//i, '').toLowerCase();
    if (!code) {
      return null;
    }

    const mapped = OPEN_LIBRARY_LANGUAGE_MAP[code] ?? code;
    return mapped.slice(0, 40);
  }

  private resolveOrigin(rawUrl: string, fallback: string): string {
    try {
      return new URL(rawUrl).origin;
    } catch {
      return fallback;
    }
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

  private isOpenLibraryEditionResponse(
    value: unknown,
  ): value is OpenLibraryEditionResponse {
    return this.isRecord(value) && typeof value.title === 'string';
  }

  private isOpenLibrarySearchApiResponse(
    value: unknown,
  ): value is OpenLibrarySearchApiResponse {
    if (!this.isRecord(value)) {
      return false;
    }

    if (value.docs !== undefined && !Array.isArray(value.docs)) {
      return false;
    }

    return true;
  }

  private isCrossrefWorksApiResponse(
    value: unknown,
  ): value is CrossrefWorksApiResponse {
    if (!this.isRecord(value)) {
      return false;
    }

    if (value.message !== undefined && !this.isRecord(value.message)) {
      return false;
    }

    return true;
  }
}
