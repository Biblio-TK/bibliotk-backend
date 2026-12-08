export type IsbnMetadataSource =
  'LOCAL_DB' | 'GOOGLE_BOOKS' | 'OPEN_LIBRARY' | 'CROSSREF' | 'NONE';

export type ExternalIsbnMetadataSource = Exclude<
  IsbnMetadataSource,
  'LOCAL_DB' | 'NONE'
>;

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
  costoEstimado?: string | null;
}

export interface ExternalProviderLookupResult {
  source: ExternalIsbnMetadataSource;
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

export interface OpenLibraryKeyEntity {
  key?: string;
}

export interface OpenLibraryTextValue {
  type?: string;
  value?: string;
}

export interface OpenLibraryEditionResponse {
  title?: string;
  subtitle?: string;
  by_statement?: string;
  publishers?: string[];
  publish_date?: string;
  number_of_pages?: number;
  description?: string | OpenLibraryTextValue;
  subjects?: string[];
  languages?: OpenLibraryKeyEntity[];
  covers?: number[];
}

export interface OpenLibrarySearchDoc {
  title?: string;
  subtitle?: string;
  author_name?: string[];
  publisher?: string[];
  first_publish_year?: number;
  number_of_pages_median?: number;
  subject?: string[];
  language?: string[];
  cover_i?: number;
}

export interface OpenLibrarySearchApiResponse {
  numFound?: number;
  docs?: OpenLibrarySearchDoc[];
}

export interface CrossrefAuthor {
  given?: string;
  family?: string;
  name?: string;
}

export interface CrossrefDateField {
  'date-parts'?: number[][];
}

export interface CrossrefWorkItem {
  title?: string[];
  subtitle?: string[];
  author?: CrossrefAuthor[];
  publisher?: string;
  subject?: string[];
  language?: string;
  abstract?: string;
  'published-print'?: CrossrefDateField;
  'published-online'?: CrossrefDateField;
  issued?: CrossrefDateField;
  created?: CrossrefDateField;
}

export interface CrossrefWorksApiResponse {
  message?: {
    items?: CrossrefWorkItem[];
  };
}
