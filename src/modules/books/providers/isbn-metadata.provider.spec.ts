import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, type TestingModule } from '@nestjs/testing';
import type { Env } from '../../../config/env.validation';
import { IsbnMetadataProvider } from './isbn-metadata.provider';

function buildJsonResponse(payload: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: jest.fn().mockResolvedValue(payload),
  } as unknown as Response;
}

describe('IsbnMetadataProvider', () => {
  let provider: IsbnMetadataProvider;
  let fetchSpy: jest.SpyInstance<
    Promise<Response>,
    [input: string | URL | Request, init?: RequestInit]
  >;
  let loggerWarnSpy: jest.SpyInstance;

  const envMap: Partial<Record<keyof Env, string | number>> = {
    GOOGLE_BOOKS_API_URL: 'https://www.googleapis.com/books/v1/volumes',
    OPEN_LIBRARY_API_URL: 'https://openlibrary.org/api/books',
    CROSSREF_API_URL: 'https://api.crossref.org/works',
    EXTERNAL_API_TIMEOUT_MS: 2000,
  };

  beforeEach(async () => {
    loggerWarnSpy = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);

    fetchSpy = jest.spyOn(globalThis, 'fetch');

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        IsbnMetadataProvider,
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: keyof Env) => envMap[key]),
          },
        },
      ],
    }).compile();

    provider = module.get<IsbnMetadataProvider>(IsbnMetadataProvider);
  });

  afterEach(() => {
    fetchSpy.mockRestore();
    loggerWarnSpy.mockRestore();
  });

  it('debe detenerse en Google Books sin consultar proveedores auxiliares cuando los metadatos están completos', async () => {
    fetchSpy.mockResolvedValueOnce(
      buildJsonResponse({
        items: [
          {
            volumeInfo: {
              title: 'Clean Code',
              subtitle: 'A Handbook of Agile Software Craftsmanship',
              authors: ['Robert C. Martin'],
              publisher: 'Prentice Hall',
              categories: ['Computers'],
              publishedDate: '2008-08-01',
              language: 'en',
              pageCount: 464,
              description: 'Manual de código limpio',
              imageLinks: {
                thumbnail: 'http://books.google.com/cover.jpg',
              },
            },
          },
        ],
      }),
    );

    const result = await provider.fetchByIsbn('9780132350884');

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      source: 'GOOGLE_BOOKS',
      metadata: {
        isbn: '9780132350884',
        titulo: 'Clean Code',
        subtitulo: 'A Handbook of Agile Software Craftsmanship',
        autor: 'Robert C. Martin',
        editorial: 'Prentice Hall',
        categoria: 'Computers',
        anioPublicacion: 2008,
        idioma: 'en',
        numeroPaginas: 464,
        descripcion: 'Manual de código limpio',
        portadaUrl: 'https://books.google.com/cover.jpg?zoom=1',
      },
    });
  });

  it('debe convertir ISBN-10 a ISBN-13 y resolver metadatos con el equivalente ISBN-13', async () => {
    fetchSpy.mockImplementation((input: string | URL) => {
      const url = String(input);
      if (url.includes('q=isbn:9780132350884')) {
        return Promise.resolve(
          buildJsonResponse({
            items: [
              {
                volumeInfo: {
                  title: 'Clean Code',
                  authors: ['Robert C. Martin'],
                  publisher: 'Prentice Hall',
                  categories: ['Computers'],
                  publishedDate: '2008',
                  language: 'en',
                  pageCount: 464,
                  description: 'Guía de desarrollo ágil',
                  imageLinks: {
                    thumbnail: 'https://books.google.com/clean-code.jpg',
                  },
                },
              },
            ],
          }),
        );
      }

      return Promise.resolve(buildJsonResponse({ items: [] }));
    });

    const result = await provider.fetchByIsbn('0-13-235088-2');

    expect(result).not.toBeNull();
    expect(result?.source).toBe('GOOGLE_BOOKS');
    expect(result?.metadata.isbn).toBe('0132350882');
    expect(result?.metadata.titulo).toBe('Clean Code');
    expect(
      fetchSpy.mock.calls.some(
        (call) =>
          typeof call[0] === 'string' &&
          call[0].includes('q=isbn:9780132350884'),
      ),
    ).toBe(true);
  });

  it('debe fusionar campos faltantes cuando el primer proveedor devuelve metadatos parciales', async () => {
    fetchSpy.mockImplementation((input: string | URL) => {
      const url = String(input);

      if (
        url.includes('googleapis.com') &&
        url.includes('q=isbn:9780132350884')
      ) {
        return Promise.resolve(
          buildJsonResponse({
            items: [
              {
                volumeInfo: {
                  title: 'Código Limpio',
                  authors: ['Robert C. Martin'],
                  publishedDate: '2012',
                  language: 'es',
                },
              },
            ],
          }),
        );
      }

      if (url.includes('/api/books')) {
        return Promise.resolve(buildJsonResponse({}));
      }

      if (url.includes('/isbn/9780132350884.json')) {
        return Promise.resolve(
          buildJsonResponse({
            title: 'Código Limpio (Edición OpenLibrary)',
            publishers: ['Anaya Multimedia'],
            number_of_pages: 464,
            description: { value: 'Sinopsis desde OpenLibrary Edition.' },
            covers: [123456],
          }),
        );
      }

      if (url.includes('/search.json')) {
        return Promise.resolve(
          buildJsonResponse({
            docs: [
              {
                title: 'Código Limpio',
                subject: ['Ingeniería de Software'],
              },
            ],
          }),
        );
      }

      return Promise.resolve(buildJsonResponse({}, 404));
    });

    const result = await provider.fetchByIsbn('9780132350884');

    expect(result).toEqual({
      source: 'GOOGLE_BOOKS',
      metadata: {
        isbn: '9780132350884',
        titulo: 'Código Limpio',
        subtitulo: null,
        autor: 'Robert C. Martin',
        editorial: 'Anaya Multimedia',
        categoria: 'Ingeniería de Software',
        anioPublicacion: 2012,
        idioma: 'es',
        numeroPaginas: 464,
        descripcion: 'Sinopsis desde OpenLibrary Edition.',
        portadaUrl:
          'https://covers.openlibrary.org/b/id/123456-L.jpg?default=false',
      },
    });
  });

  it('debe encadenar OpenLibrary Edition + Search cuando Google Books y /api/books no encuentran resultados', async () => {
    fetchSpy.mockImplementation((input: string | URL) => {
      const url = String(input);

      if (url.includes('googleapis.com')) {
        return Promise.resolve(buildJsonResponse({ items: [] }));
      }
      if (url.includes('/api/books')) {
        return Promise.resolve(buildJsonResponse({}));
      }
      if (url.includes('/isbn/9786071503572.json')) {
        return Promise.resolve(
          buildJsonResponse({
            title: 'Fundamentos de programación',
            publishers: ['McGraw-Hill Interamericana'],
            publish_date: '2010',
            number_of_pages: 750,
            languages: [{ key: '/languages/spa' }],
            covers: [987654],
          }),
        );
      }
      if (url.includes('/search.json?isbn=9786071503572')) {
        return Promise.resolve(
          buildJsonResponse({
            docs: [
              {
                title: 'Fundamentos de programación',
                author_name: ['Luis Joyanes Aguilar'],
                subject: ['Programación'],
              },
            ],
          }),
        );
      }

      return Promise.resolve(buildJsonResponse({}, 404));
    });

    const result = await provider.fetchByIsbn('9786071503572');

    expect(result).toEqual({
      source: 'OPEN_LIBRARY',
      metadata: {
        isbn: '9786071503572',
        titulo: 'Fundamentos de programación',
        subtitulo: null,
        autor: 'Luis Joyanes Aguilar',
        editorial: 'McGraw-Hill Interamericana',
        categoria: 'Programación',
        anioPublicacion: 2010,
        idioma: 'es',
        numeroPaginas: 750,
        descripcion: null,
        portadaUrl:
          'https://covers.openlibrary.org/b/id/987654-L.jpg?default=false',
      },
    });
  });

  it('debe recurrir a Crossref como proveedor auxiliar cuando Google Books y OpenLibrary fallan o no tienen datos', async () => {
    fetchSpy.mockImplementation((input: string | URL) => {
      const url = String(input);

      if (url.includes('googleapis.com')) {
        return Promise.reject(new Error('The operation was aborted'));
      }
      if (url.includes('openlibrary.org')) {
        return Promise.resolve(buildJsonResponse({}, 503));
      }
      if (url.includes('api.crossref.org/works?filter=isbn:9780132350884')) {
        return Promise.resolve(
          buildJsonResponse({
            message: {
              items: [
                {
                  title: ['Arquitectura de Software Moderna'],
                  subtitle: ['Guía Universitaria'],
                  author: [
                    { given: 'Ana', family: 'Martínez' },
                    { name: 'Editorial Universitaria' },
                  ],
                  publisher: 'Alfaomega',
                  subject: ['Software Engineering'],
                  language: 'es',
                  'published-print': { 'date-parts': [[2023, 5, 1]] },
                  abstract: '<jats:p>Resumen académico del libro.</jats:p>',
                },
              ],
            },
          }),
        );
      }

      return Promise.resolve(buildJsonResponse({}, 404));
    });

    const result = await provider.fetchByIsbn('9780132350884');

    expect(loggerWarnSpy).toHaveBeenCalled();
    expect(result).toEqual({
      source: 'CROSSREF',
      metadata: {
        isbn: '9780132350884',
        titulo: 'Arquitectura de Software Moderna',
        subtitulo: 'Guía Universitaria',
        autor: 'Ana Martínez, Editorial Universitaria',
        editorial: 'Alfaomega',
        categoria: 'Software Engineering',
        anioPublicacion: 2023,
        idioma: 'es',
        numeroPaginas: null,
        descripcion: 'Resumen académico del libro.',
        portadaUrl: null,
      },
    });
  });

  it('debe ignorar falsos positivos en búsqueda amplia de Google Books y retornar null si ningún proveedor coincide', async () => {
    fetchSpy.mockImplementation((input: string | URL) => {
      const url = String(input);
      if (url.includes('googleapis.com') && !url.includes('q=isbn:')) {
        return Promise.resolve(
          buildJsonResponse({
            items: [
              {
                volumeInfo: {
                  title: 'Libro No Relacionado',
                  industryIdentifiers: [
                    { type: 'ISBN_13', identifier: '9781111111116' },
                  ],
                },
              },
            ],
          }),
        );
      }
      return Promise.resolve(buildJsonResponse({}, 404));
    });

    const result = await provider.fetchByIsbn('9780132350884');

    expect(result).toBeNull();
  });

  it('debe normalizar URLs de Google Books forzando HTTPS, zoom=1 y eliminando edge=curl', async () => {
    fetchSpy.mockResolvedValueOnce(
      buildJsonResponse({
        items: [
          {
            volumeInfo: {
              title: 'Clean Architecture',
              authors: ['Robert C. Martin'],
              publisher: 'Prentice Hall',
              categories: ['Computers'],
              publishedDate: '2017',
              language: 'en',
              pageCount: 432,
              description: 'Arquitectura limpia',
              imageLinks: {
                thumbnail:
                  'http://books.google.com/books/content?id=abc&printsec=frontcover&img=1&zoom=5&edge=curl&source=gbs_api',
              },
            },
          },
        ],
      }),
    );

    const result = await provider.fetchByIsbn('9780134494166');

    expect(result?.metadata.portadaUrl).toBe(
      'https://books.google.com/books/content?id=abc&printsec=frontcover&img=1&zoom=1&source=gbs_api',
    );
  });

  it('debe agregar ?default=false a la portada proveniente de Open Library /api/books', async () => {
    fetchSpy.mockImplementation((input: string | URL) => {
      const url = String(input);
      if (url.includes('googleapis.com')) {
        return Promise.resolve(buildJsonResponse({ items: [] }));
      }
      if (url.includes('/api/books')) {
        return Promise.resolve(
          buildJsonResponse({
            'ISBN:9780132350884': {
              title: 'Clean Code',
              authors: [{ name: 'Robert C. Martin' }],
              publishers: [{ name: 'Prentice Hall' }],
              subjects: [{ name: 'Programming' }],
              publish_date: '2008',
              number_of_pages: 464,
              notes: 'Edición Open Library',
              cover: {
                large: 'http://covers.openlibrary.org/b/id/554433-L.jpg',
              },
            },
          }),
        );
      }
      return Promise.resolve(buildJsonResponse({}, 404));
    });

    const result = await provider.fetchByIsbn('9780132350884');

    expect(result?.source).toBe('OPEN_LIBRARY');
    expect(result?.metadata.portadaUrl).toBe(
      'https://covers.openlibrary.org/b/id/554433-L.jpg?default=false',
    );
  });
});
