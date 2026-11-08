export type IsbnMetadataSource =
  'LOCAL_DB' | 'GOOGLE_BOOKS' | 'OPEN_LIBRARY' | 'NONE';

export interface NormalizedBookMetadata {
  isbn: string;
  titulo: string;
  subtitulo: string | null;
  autor: string;
  editorial: string | null;
  categoria: string | null;
  anioPublicacion: number | null;
  idioma: string | null;
  numeroPaginas: number | null;
  descripcion: string | null;
  portadaUrl: string | null;
}

export interface ExternalProviderLookupResult {
  source: Exclude<IsbnMetadataSource, 'LOCAL_DB' | 'NONE'>;
  metadata: NormalizedBookMetadata;
}

export interface IsbnLookupResult {
  found: boolean;
  source: IsbnMetadataSource;
  isbn: string;
  existingBookId: string | null;
  metadata: NormalizedBookMetadata | null;
}

export interface GoogleBooksIndustryIdentifier {
  type?: string;
  identifier?: string;
}

export interface GoogleBooksImageLinks {
  smallThumbnail?: string;
  thumbnail?: string;
}

export interface GoogleBooksVolumeInfo {
  title?: string;
  subtitle?: string;
  authors?: string[];
  publisher?: string;
  publishedDate?: string;
  description?: string;
  pageCount?: number;
  language?: string;
  categories?: string[];
  imageLinks?: GoogleBooksImageLinks;
  industryIdentifiers?: GoogleBooksIndustryIdentifier[];
}

export interface GoogleBooksVolumeItem {
  id?: string;
  volumeInfo?: GoogleBooksVolumeInfo;
}

export interface GoogleBooksApiResponse {
  kind?: string;
  totalItems?: number;
  items?: GoogleBooksVolumeItem[];
}

export interface OpenLibraryNamedEntity {
  name?: string;
  url?: string;
}

export interface OpenLibraryPublisherEntity {
  name?: string;
}

export interface OpenLibraryCover {
  small?: string;
  medium?: string;
  large?: string;
}

export interface OpenLibraryBookData {
  title?: string;
  subtitle?: string;
  authors?: OpenLibraryNamedEntity[];
  publishers?: OpenLibraryPublisherEntity[];
  publish_date?: string;
  number_of_pages?: number;
  notes?: string;
  subjects?: OpenLibraryNamedEntity[];
  cover?: OpenLibraryCover;
}

export type OpenLibraryBooksApiResponse = Record<string, OpenLibraryBookData>;
