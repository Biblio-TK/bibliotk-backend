import { Logger } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { eq, or, sql } from 'drizzle-orm';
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
import { prestamos } from './schema/circulacion.schema';
import {
  configuracionSistema,
  type TipoDatoConfiguracion,
} from './schema/multas-auditoria.schema';
import { preguntasSeguridadUsuario } from './schema/preguntas-seguridad.schema';
import {
  credencialesQr,
  usuarios,
  type EstadoCuenta,
  type RolUsuario,
} from './schema/usuarios.schema';

interface SeedUserDefinition {
  matriculaOIdentificador: string;
  nombre: string;
  apellidos: string;
  email: string;
  plainPassword: string;
  telefono: string;
  rol: RolUsuario;
  estado: EstadoCuenta;
  carreraOArea: string;
  limiteLibros: number;
  diasPrestamo: number;
  qrTokenHash: string;
}

interface SeedCategoryDefinition {
  nombre: string;
  descripcion: string;
}

interface SeedConfigDefinition {
  clave: string;
  valor: string;
  tipoDato: TipoDatoConfiguracion;
  descripcion: string;
}

interface SeedCopyDefinition {
  codigoInterno: string;
  tipoAdquisicion: TipoAdquisicion;
  estadoDisponibilidad: EstadoEjemplar;
  ubicacionPasillo: string;
  ubicacionEstante: string;
  costoEstimado: string;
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

const SEED_CATEGORIES: SeedCategoryDefinition[] = [
  {
    nombre: 'Tecnología',
    descripcion:
      'Ingeniería de software, redes, algoritmos, arquitectura y sistemas',
  },
  {
    nombre: 'Ciencias',
    descripcion: 'Matemáticas, física, química y ciencias exactas',
  },
  {
    nombre: 'Humanidades',
    descripcion: 'Filosofía, historia, literatura, ética y ciencias sociales',
  },
  {
    nombre: 'Artes',
    descripcion: 'Diseño, arquitectura artística, música y artes visuales',
  },
];

const SEED_USERS: SeedUserDefinition[] = [
  {
    matriculaOIdentificador: 'ADM-0001',
    nombre: 'Administrador',
    apellidos: 'General del Sistema',
    email: 'admin@bibliotk.utt.edu.mx',
    plainPassword: 'AdminBiblio2026!',
    telefono: '8711000001',
    rol: 'ADMIN',
    estado: 'ACTIVO',
    carreraOArea: 'Dirección de Tecnologías de la Información',
    limiteLibros: 10,
    diasPrestamo: 30,
    qrTokenHash: 'QR-BIBLIOTK-ADM-0001',
  },
  {
    matriculaOIdentificador: 'BIB-0001',
    nombre: 'Laura Elena',
    apellidos: 'Mendoza Garza',
    email: 'bibliotecario@bibliotk.utt.edu.mx',
    plainPassword: 'BiblioStaff2026!',
    telefono: '8711000002',
    rol: 'BIBLIOTECARIO',
    estado: 'ACTIVO',
    carreraOArea: 'Coordinación de Servicios Bibliotecarios',
    limiteLibros: 5,
    diasPrestamo: 14,
    qrTokenHash: 'QR-BIBLIOTK-BIB-0001',
  },
  {
    matriculaOIdentificador: '20260001',
    nombre: 'Carlos Eduardo',
    apellidos: 'Ramírez Treviño',
    email: 'lector@bibliotk.utt.edu.mx',
    plainPassword: 'LectorBiblio2026!',
    telefono: '8711000003',
    rol: 'LECTOR',
    estado: 'ACTIVO',
    carreraOArea: 'Ingeniería en Desarrollo y Gestión de Software',
    limiteLibros: 3,
    diasPrestamo: 14,
    qrTokenHash: 'QR-BIBLIOTK-20260001',
  },
];

const SEED_CONFIGURACION: SeedConfigDefinition[] = [
  {
    clave: 'MONTO_MULTA_DIARIA',
    valor: '15.00',
    tipoDato: 'NUMBER',
    descripcion:
      'Cargo en MXN generado automáticamente por cada día de retraso',
  },
  {
    clave: 'DIAS_PRESTAMO_DEFAULT',
    valor: '14',
    tipoDato: 'NUMBER',
    descripcion:
      'Plazo estándar de préstamo en días (Acorde a credencial en Wireframe)',
  },
  {
    clave: 'MAX_LIBROS_DEFAULT',
    valor: '3',
    tipoDato: 'NUMBER',
    descripcion: 'Límite de ejemplares prestados simultáneamente por lector',
  },
  {
    clave: 'MAX_RENOVACIONES',
    valor: '1',
    tipoDato: 'NUMBER',
    descripcion:
      'Cantidad máxima de veces que un alumno puede renovar un préstamo en línea (1 por préstamo dentro de la ventana previa al vencimiento)',
  },
];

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
        costoEstimado: '680.00',
        notasAdministrativas: 'Ejemplar principal de consulta y préstamo.',
      },
      {
        codigoInterno: 'BTK-2026-CC0002',
        tipoAdquisicion: 'COMPRA',
        estadoDisponibilidad: 'DISPONIBLE',
        ubicacionPasillo: 'Pasillo A-1',
        ubicacionEstante: 'Estante 2',
        costoEstimado: '680.00',
        notasAdministrativas: null,
      },
      {
        codigoInterno: 'BTK-2026-CC0003',
        tipoAdquisicion: 'COMPRA',
        estadoDisponibilidad: 'PRESTADO',
        ubicacionPasillo: 'Pasillo A-1',
        ubicacionEstante: 'Estante 2',
        costoEstimado: '680.00',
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
        costoEstimado: '890.00',
        notasAdministrativas: null,
      },
      {
        codigoInterno: 'BTK-2026-DD0002',
        tipoAdquisicion: 'COMPRA',
        estadoDisponibilidad: 'PRESTADO',
        ubicacionPasillo: 'Pasillo A-2',
        ubicacionEstante: 'Estante 1',
        costoEstimado: '890.00',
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
        costoEstimado: '350.00',
        notasAdministrativas: null,
      },
      {
        codigoInterno: 'BTK-2026-CA0002',
        tipoAdquisicion: 'DONACION',
        estadoDisponibilidad: 'DISPONIBLE',
        ubicacionPasillo: 'Pasillo B-1',
        ubicacionEstante: 'Estante 3',
        costoEstimado: '350.00',
        notasAdministrativas: 'Donado por exalumno, forro protector colocado.',
      },
      {
        codigoInterno: 'BTK-2026-CA0003',
        tipoAdquisicion: 'DONACION',
        estadoDisponibilidad: 'EN_REPARACION',
        ubicacionPasillo: 'Taller de Restauración',
        ubicacionEstante: 'Mesa 1',
        costoEstimado: '350.00',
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
        costoEstimado: '280.00',
        notasAdministrativas: null,
      },
      {
        codigoInterno: 'BTK-2026-LS0002',
        tipoAdquisicion: 'DONACION',
        estadoDisponibilidad: 'DISPONIBLE',
        ubicacionPasillo: 'Pasillo B-2',
        ubicacionEstante: 'Estante 4',
        costoEstimado: '280.00',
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
        costoEstimado: '420.00',
        notasAdministrativas: null,
      },
      {
        codigoInterno: 'BTK-2026-BH0002',
        tipoAdquisicion: 'COMPRA',
        estadoDisponibilidad: 'DISPONIBLE',
        ubicacionPasillo: 'Pasillo C-1',
        ubicacionEstante: 'Estante 1',
        costoEstimado: '420.00',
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
        costoEstimado: '500.00',
        notasAdministrativas:
          'Ejemplar histórico sin código ISBN (captura manual RF-06).',
      },
      {
        codigoInterno: 'BTK-2026-CH0002',
        tipoAdquisicion: 'DONACION',
        estadoDisponibilidad: 'DISPONIBLE',
        ubicacionPasillo: 'Pasillo H-1',
        ubicacionEstante: 'Estante Especial 1',
        costoEstimado: '500.00',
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

async function runDatabaseSeeder(): Promise<void> {
  const logger = new Logger('DatabaseSeeder');
  loadEnvIfPresent();
  const env = validate(process.env);

  const pool = new Pool({
    connectionString: env.DATABASE_URL,
  });
  const db = drizzle(pool, { schema });

  try {
    logger.log('0. Sembrando categorías base del catálogo...');
    for (const cat of SEED_CATEGORIES) {
      await db
        .insert(categorias)
        .values({
          nombre: cat.nombre,
          descripcion: cat.descripcion,
        })
        .onConflictDoNothing({ target: categorias.nombre });
    }

    logger.log(
      '1. Sembrando usuarios de prueba (ADMIN, BIBLIOTECARIO, LECTOR)...',
    );
    const userMap = new Map<string, string>();

    for (const u of SEED_USERS) {
      const passwordHash = await bcrypt.hash(u.plainPassword, 10);

      const [existingUser] = await db
        .select()
        .from(usuarios)
        .where(
          or(
            eq(usuarios.matriculaOIdentificador, u.matriculaOIdentificador),
            eq(usuarios.email, u.email),
          ),
        )
        .limit(1);

      let userId: string;

      if (!existingUser) {
        const [createdUser] = await db
          .insert(usuarios)
          .values({
            matriculaOIdentificador: u.matriculaOIdentificador,
            nombre: u.nombre,
            apellidos: u.apellidos,
            email: u.email,
            passwordHash,
            telefono: u.telefono,
            rol: u.rol,
            estado: u.estado,
            carreraOArea: u.carreraOArea,
            limiteLibros: u.limiteLibros,
            diasPrestamo: u.diasPrestamo,
            fechaAprobacion: new Date(),
            aceptoTerminos: true,
            fechaConsentimientoDatos: new Date(),
          })
          .returning();
        userId = createdUser.id;
      } else {
        const [updatedUser] = await db
          .update(usuarios)
          .set({
            matriculaOIdentificador: u.matriculaOIdentificador,
            nombre: u.nombre,
            apellidos: u.apellidos,
            email: u.email,
            passwordHash,
            telefono: u.telefono,
            rol: u.rol,
            estado: 'ACTIVO',
            carreraOArea: u.carreraOArea,
            limiteLibros: u.limiteLibros,
            diasPrestamo: u.diasPrestamo,
            updatedAt: new Date(),
          })
          .where(eq(usuarios.id, existingUser.id))
          .returning();
        userId = updatedUser.id;
      }

      userMap.set(u.rol, userId);

      await db
        .insert(credencialesQr)
        .values({
          usuarioId: userId,
          qrTokenHash: u.qrTokenHash,
          estaActiva: true,
        })
        .onConflictDoNothing({ target: credencialesQr.usuarioId });

      logger.log(
        `Usuario [${u.rol}] listo -> matricula: ${u.matriculaOIdentificador} | email: ${u.email} | password: ${u.plainPassword} | QR: ${u.qrTokenHash} | UUID: ${userId}`,
      );
    }

    const lectorConPreguntaId = userMap.get('LECTOR');
    if (lectorConPreguntaId) {
      // Igual que R__seed_dev_data.sql de bibliotk-infra: permite probar la
      // recuperación por pregunta secreta (respuesta: «firulais»).
      await db
        .insert(preguntasSeguridadUsuario)
        .values({
          usuarioId: lectorConPreguntaId,
          pregunta: '¿Cómo se llamaba tu primera mascota?',
          respuestaHash: await bcrypt.hash('firulais', 10),
        })
        .onConflictDoNothing({ target: preguntasSeguridadUsuario.usuarioId });
      logger.log(
        'Pregunta de seguridad del LECTOR lista -> ¿Cómo se llamaba tu primera mascota? | respuesta: firulais',
      );
    }

    logger.log('2. Sembrando parámetros en public.configuracion_sistema...');
    const adminId = userMap.get('ADMIN') ?? null;

    for (const cfg of SEED_CONFIGURACION) {
      await db
        .insert(configuracionSistema)
        .values({
          clave: cfg.clave,
          valor: cfg.valor,
          tipoDato: cfg.tipoDato,
          descripcion: cfg.descripcion,
          actualizadoPorId: adminId,
        })
        .onConflictDoNothing({ target: configuracionSistema.clave });
    }

    logger.log('3. Sembrando libros y ejemplares físicos...');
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

      const libroCostoEstimado = item.copies[0]?.costoEstimado ?? null;

      if (!existingBook) {
        const [createdBook] = await db
          .insert(libros)
          .values({
            isbn: item.isbn,
            titulo: item.titulo,
            editorial: item.editorial,
            categoriaId,
            costoEstimado: libroCostoEstimado,
            anioPublicacion: item.anioPublicacion,
            portadaUrl: item.portadaUrl,
            registradoPorId: adminId,
          })
          .returning();

        existingBook = createdBook;
      } else if (existingBook.costoEstimado === null && libroCostoEstimado) {
        const [updatedBook] = await db
          .update(libros)
          .set({ costoEstimado: libroCostoEstimado })
          .where(eq(libros.id, existingBook.id))
          .returning();
        existingBook = updatedBook;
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
            costoEstimado: copy.costoEstimado,
            observacionesCondicion: copy.notasAdministrativas,
            registradoPorId: adminId,
          })
          .onConflictDoNothing({ target: ejemplares.codigoInventario })
          .returning();

        if (inserted.length > 0) {
          copiesInserted += 1;
        } else {
          await db
            .update(ejemplares)
            .set({ costoEstimado: copy.costoEstimado })
            .where(eq(ejemplares.codigoInventario, copy.codigoInterno));
        }
      }
    }

    logger.log(
      '4. Sembrando préstamos de prueba (1 vencido y 1 activo) para probar Multas...',
    );
    const lectorId = userMap.get('LECTOR');
    const biblioId = userMap.get('BIBLIOTECARIO');

    const [ejemplarPrestado1] = await db
      .select()
      .from(ejemplares)
      .where(eq(ejemplares.codigoInventario, 'BTK-2026-CC0003'))
      .limit(1);

    const [ejemplarPrestado2] = await db
      .select()
      .from(ejemplares)
      .where(eq(ejemplares.codigoInventario, 'BTK-2026-DD0002'))
      .limit(1);

    if (lectorId && ejemplarPrestado1 && ejemplarPrestado2) {
      const prestamosExistentes = await db
        .select()
        .from(prestamos)
        .where(eq(prestamos.usuarioId, lectorId));

      if (prestamosExistentes.length === 0) {
        const ahora = new Date();
        const hace18Dias = new Date(ahora.getTime() - 18 * 86_400_000);
        const hace4Dias = new Date(ahora.getTime() - 4 * 86_400_000);
        const en10Dias = new Date(ahora.getTime() + 10 * 86_400_000);

        const [prestamoVencido] = await db
          .insert(prestamos)
          .values({
            usuarioId: lectorId,
            ejemplarId: ejemplarPrestado1.id,
            bibliotecarioSalidaId: biblioId ?? null,
            fechaPrestamo: hace18Dias,
            fechaLimite: hace4Dias,
            estado: 'ACTIVO',
          })
          .returning();

        const [prestamoActivo] = await db
          .insert(prestamos)
          .values({
            usuarioId: lectorId,
            ejemplarId: ejemplarPrestado2.id,
            bibliotecarioSalidaId: biblioId ?? null,
            fechaPrestamo: ahora,
            fechaLimite: en10Dias,
            estado: 'ACTIVO',
          })
          .returning();

        logger.log(
          `Préstamo VENCIDO de prueba creado -> prestamoId: ${prestamoVencido.id}`,
        );
        logger.log(
          `Préstamo ACTIVO de prueba creado  -> prestamoId: ${prestamoActivo.id}`,
        );
      } else {
        for (const p of prestamosExistentes) {
          logger.log(
            `Préstamo existente para pruebas -> prestamoId: ${p.id} (estado: ${p.estado})`,
          );
        }
      }
    }

    logger.log(
      `Seeder finalizado exitosamente: ${booksInsertedOrFound} libros, ${copiesInserted} copias nuevas, ${SEED_USERS.length} usuarios y ${SEED_CONFIGURACION.length} parámetros de configuración listos.`,
    );
  } finally {
    await pool.end();
  }
}

void runDatabaseSeeder().catch((error: unknown) => {
  const logger = new Logger('DatabaseSeeder');
  const message =
    error instanceof Error ? error.message : 'Error desconocido en seeder';
  logger.error(`Error ejecutando el seeder: ${message}`);
  process.exit(1);
});
