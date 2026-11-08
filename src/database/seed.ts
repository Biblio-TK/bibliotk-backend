import { Logger } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { Pool } from 'pg';
import { validate } from '../config/env.validation';
import * as schema from './schema';
import {
  autores,
  categorias,
  DEFAULT_BOOK_COVER_PLACEHOLDER,
  ejemplares,
  libros,
  librosAutores,
  type EstadoEjemplar,
  type TipoAdquisicion,
} from './schema/books.schema';

interface SeedCopyDefinition {
  codigoInterno: string;
  tipoAdquisicion: TipoAdquisicion;
  estadoDisponibilidad: EstadoEjemplar;
  ubicacionPasillo: string;
  ubicacionEstante: string;
  notasAdministrativas: string | null;
}

interface SeedBookDefinition {
  isbn: string | null;
  titulo: string;
  autor: string;
  editorial: string | null;
  genero: string | null;
  anioPublicacion: number | null;
  portadaUrl: string;
  copies: SeedCopyDefinition[];
}

const SEED_BOOKS: SeedBookDefinition[] = [
  {
    isbn: '9780132350884',
    titulo: 'Clean Code: Manual de desarrollo ágil de software',
    autor: 'Robert C. Martin',
    editorial: 'Prentice Hall',
    genero: 'Ingeniería de Software',
    anioPublicacion: 2008,
    portadaUrl: 'https://covers.openlibrary.org/b/isbn/9780132350884-L.jpg',
    copies: [
      {
        codigoInterno: 'BTK-2026-CC0001',
        tipoAdquisicion: 'COMPRA',
        estadoDisponibilidad: 'DISPONIBLE',
        ubicacionPasillo: 'Pasillo A-1',
        ubicacionEstante: 'Estante 2',
        notasAdministrativas: 'Ejemplar principal de consulta y préstamo.',
      },
      {
        codigoInterno: 'BTK-2026-CC0002',
        tipoAdquisicion: 'COMPRA',
        estadoDisponibilidad: 'DISPONIBLE',
        ubicacionPasillo: 'Pasillo A-1',
        ubicacionEstante: 'Estante 2',
        notasAdministrativas: null,
      },
      {
        codigoInterno: 'BTK-2026-CC0003',
        tipoAdquisicion: 'COMPRA',
        estadoDisponibilidad: 'PRESTADO',
        ubicacionPasillo: 'Pasillo A-1',
        ubicacionEstante: 'Estante 2',
        notasAdministrativas: 'En préstamo activo para pruebas de inventario.',
      },
    ],
  },
  {
    isbn: '9781449373320',
    titulo: 'Designing Data-Intensive Applications',
    autor: 'Martin Kleppmann',
    editorial: "O'Reilly Media",
    genero: 'Arquitectura de Software',
    anioPublicacion: 2017,
    portadaUrl: 'https://covers.openlibrary.org/b/isbn/9781449373320-L.jpg',
    copies: [
      {
        codigoInterno: 'BTK-2026-DD0001',
        tipoAdquisicion: 'COMPRA',
        estadoDisponibilidad: 'DISPONIBLE',
        ubicacionPasillo: 'Pasillo A-2',
        ubicacionEstante: 'Estante 1',
        notasAdministrativas: null,
      },
      {
        codigoInterno: 'BTK-2026-DD0002',
        tipoAdquisicion: 'COMPRA',
        estadoDisponibilidad: 'PRESTADO',
        ubicacionPasillo: 'Pasillo A-2',
        ubicacionEstante: 'Estante 1',
        notasAdministrativas: null,
      },
    ],
  },
  {
    isbn: '9788497592208',
    titulo: 'Cien años de soledad',
    autor: 'Gabriel García Márquez',
    editorial: 'Debolsillo',
    genero: 'Literatura Latinoamericana',
    anioPublicacion: 2003,
    portadaUrl: 'https://covers.openlibrary.org/b/isbn/9788497592208-L.jpg',
    copies: [
      {
        codigoInterno: 'BTK-2026-CA0001',
        tipoAdquisicion: 'COMPRA',
        estadoDisponibilidad: 'DISPONIBLE',
        ubicacionPasillo: 'Pasillo B-1',
        ubicacionEstante: 'Estante 3',
        notasAdministrativas: null,
      },
      {
        codigoInterno: 'BTK-2026-CA0002',
        tipoAdquisicion: 'DONACION',
        estadoDisponibilidad: 'DISPONIBLE',
        ubicacionPasillo: 'Pasillo B-1',
        ubicacionEstante: 'Estante 3',
        notasAdministrativas: 'Donado por exalumno, forro protector colocado.',
      },
      {
        codigoInterno: 'BTK-2026-CA0003',
        tipoAdquisicion: 'DONACION',
        estadoDisponibilidad: 'EN_REPARACION',
        ubicacionPasillo: 'Taller de Restauración',
        ubicacionEstante: 'Mesa 1',
        notasAdministrativas: 'En encuadernación por desgaste en el lomo.',
      },
    ],
  },
  {
    isbn: '9789681603014',
    titulo: 'El laberinto de la soledad',
    autor: 'Octavio Paz',
    editorial: 'Fondo de Cultura Económica',
    genero: 'Ensayo',
    anioPublicacion: 1992,
    portadaUrl: 'https://covers.openlibrary.org/b/isbn/9789681603014-L.jpg',
    copies: [
      {
        codigoInterno: 'BTK-2026-LS0001',
        tipoAdquisicion: 'DONACION',
        estadoDisponibilidad: 'DISPONIBLE',
        ubicacionPasillo: 'Pasillo B-2',
        ubicacionEstante: 'Estante 4',
        notasAdministrativas: null,
      },
      {
        codigoInterno: 'BTK-2026-LS0002',
        tipoAdquisicion: 'DONACION',
        estadoDisponibilidad: 'DISPONIBLE',
        ubicacionPasillo: 'Pasillo B-2',
        ubicacionEstante: 'Estante 4',
        notasAdministrativas: null,
      },
    ],
  },
  {
    isbn: '9788408216360',
    titulo: 'Breve historia del tiempo',
    autor: 'Stephen Hawking',
    editorial: 'Crítica',
    genero: 'Divulgación Científica',
    anioPublicacion: 2019,
    portadaUrl: 'https://covers.openlibrary.org/b/isbn/9788408216360-L.jpg',
    copies: [
      {
        codigoInterno: 'BTK-2026-BH0001',
        tipoAdquisicion: 'COMPRA',
        estadoDisponibilidad: 'DISPONIBLE',
        ubicacionPasillo: 'Pasillo C-1',
        ubicacionEstante: 'Estante 1',
        notasAdministrativas: null,
      },
      {
        codigoInterno: 'BTK-2026-BH0002',
        tipoAdquisicion: 'COMPRA',
        estadoDisponibilidad: 'DISPONIBLE',
        ubicacionPasillo: 'Pasillo C-1',
        ubicacionEstante: 'Estante 1',
        notasAdministrativas: null,
      },
    ],
  },
  {
    isbn: null,
    titulo: 'Crónicas Históricas del Archivo Municipal',
    autor: 'Archivo Histórico Regional',
    editorial: 'Imprenta Universitaria',
    genero: 'Historia Regional',
    anioPublicacion: 1985,
    portadaUrl: DEFAULT_BOOK_COVER_PLACEHOLDER,
    copies: [
      {
        codigoInterno: 'BTK-2026-CH0001',
        tipoAdquisicion: 'DONACION',
        estadoDisponibilidad: 'DISPONIBLE',
        ubicacionPasillo: 'Pasillo H-1',
        ubicacionEstante: 'Estante Especial 1',
        notasAdministrativas:
          'Ejemplar histórico sin código ISBN (captura manual RF-06).',
      },
      {
        codigoInterno: 'BTK-2026-CH0002',
        tipoAdquisicion: 'DONACION',
        estadoDisponibilidad: 'DISPONIBLE',
        ubicacionPasillo: 'Pasillo H-1',
        ubicacionEstante: 'Estante Especial 1',
        notasAdministrativas:
          'Segundo ejemplar de donación sin código de barras.',
      },
    ],
  },
];

function loadEnvIfPresent(): void {
  const envPath = path.resolve(process.cwd(), '.env');
  if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
    process.loadEnvFile(envPath);
  }
}

async function runBooksSeeder(): Promise<void> {
  const logger = new Logger('BooksSeeder');
  loadEnvIfPresent();
  const env = validate(process.env);

  const pool = new Pool({
    connectionString: env.DATABASE_URL,
  });
  const db = drizzle(pool, { schema });

  try {
    logger.log('Iniciando seeder de libros y ejemplares físicos...');

    let booksInsertedOrFound = 0;
    let copiesInserted = 0;

    for (const item of SEED_BOOKS) {
      let existingBook = item.isbn
        ? (
            await db
              .select()
              .from(libros)
              .where(eq(libros.isbn, item.isbn))
              .limit(1)
          )[0]
        : (
            await db
              .select()
              .from(libros)
              .where(eq(libros.titulo, item.titulo))
              .limit(1)
          )[0];

      let categoriaId: number | null = null;
      if (item.genero) {
        let [existingCat] = await db
          .select()
          .from(categorias)
          .where(sql`LOWER(${categorias.nombre}) = LOWER(${item.genero})`)
          .limit(1);

        if (!existingCat) {
          const [createdCat] = await db
            .insert(categorias)
            .values({ nombre: item.genero })
            .returning();
          existingCat = createdCat;
        }
        categoriaId = existingCat.id;
      }

      if (!existingBook) {
        const [createdBook] = await db
          .insert(libros)
          .values({
            isbn: item.isbn,
            titulo: item.titulo,
            editorial: item.editorial,
            categoriaId,
            anioPublicacion: item.anioPublicacion,
            portadaUrl: item.portadaUrl,
          })
          .returning();

        existingBook = createdBook;
        logger.log(
          `Libro creado: "${item.titulo}" (${item.isbn ?? 'SIN-ISBN'})`,
        );
      } else {
        logger.log(
          `Libro ya existente reutilizado: "${existingBook.titulo}" (${existingBook.isbn ?? 'SIN-ISBN'})`,
        );
      }

      let [existingAuthor] = await db
        .select()
        .from(autores)
        .where(sql`LOWER(${autores.nombreCompleto}) = LOWER(${item.autor})`)
        .limit(1);

      if (!existingAuthor) {
        const [createdAuthor] = await db
          .insert(autores)
          .values({ nombreCompleto: item.autor })
          .returning();
        existingAuthor = createdAuthor;
      }

      await db
        .insert(librosAutores)
        .values({
          libroId: existingBook.id,
          autorId: existingAuthor.id,
          esAutorPrincipal: true,
        })
        .onConflictDoNothing();

      booksInsertedOrFound += 1;

      for (const copy of item.copies) {
        const inserted = await db
          .insert(ejemplares)
          .values({
            libroId: existingBook.id,
            codigoInventario: copy.codigoInterno,
            signaturaTopografica: 'GENERAL',
            adquisicion: copy.tipoAdquisicion,
            estado: copy.estadoDisponibilidad,
            pasillo: copy.ubicacionPasillo,
            estante: copy.ubicacionEstante,
            observacionesCondicion: copy.notasAdministrativas,
          })
          .onConflictDoNothing({ target: ejemplares.codigoInventario })
          .returning();

        if (inserted.length > 0) {
          copiesInserted += 1;
        }
      }
    }

    logger.log(
      `Seeder finalizado exitosamente: ${booksInsertedOrFound} libros procesados, ${copiesInserted} copias nuevas insertadas.`,
    );
  } finally {
    await pool.end();
  }
}

void runBooksSeeder().catch((error: unknown) => {
  const logger = new Logger('BooksSeeder');
  const message =
    error instanceof Error ? error.message : 'Error desconocido en seeder';
  logger.error(`Error ejecutando el seeder de libros: ${message}`);
  process.exit(1);
});
