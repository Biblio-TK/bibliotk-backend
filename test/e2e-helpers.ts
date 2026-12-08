import { ConfigService } from '@nestjs/config';
import type { JwtService } from '@nestjs/jwt';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, type TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { eq, inArray, or } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { AppModule } from '../src/app.module';
import type { JwtPayload } from '../src/auth/interfaces/jwt-payload.interface';

jest.mock('@scalar/nestjs-api-reference', () => ({
  apiReference: jest.fn(),
}));
import type { Env } from '../src/config/env.validation';
import { configureHttpSecurity } from '../src/config/http-security.config';
import {
  DRIZZLE_DB,
  type DrizzleDatabase,
} from '../src/database/database.provider';
import {
  autores,
  categorias,
  ejemplares,
  libros,
  librosAutores,
} from '../src/database/schema/books.schema';
import { prestamos } from '../src/database/schema/circulacion.schema';
import { sesionesUsuario } from '../src/database/schema/sesiones.schema';
import {
  logsSistema,
  multas,
} from '../src/database/schema/multas-auditoria.schema';
import {
  credencialesQr,
  usuarios,
  type RolUsuario,
} from '../src/database/schema/usuarios.schema';
import type { ExternalProviderLookupResult } from '../src/modules/books/interfaces/external-isbn.interface';
import { IsbnMetadataProvider } from '../src/modules/books/providers/isbn-metadata.provider';

export interface E2eContext {
  app: NestExpressApplication;
  db: DrizzleDatabase;
}

export interface E2eUserFixture {
  id: string;
  email: string;
  matriculaOIdentificador: string;
  password: string;
  rol: RolUsuario;
}

export interface E2eCleanupTargets {
  userIds: string[];
  bookIds: string[];
  ejemplarIds: string[];
  prestamoIds: string[];
  autorNames: string[];
  categoriaNames: string[];
}

export class MockIsbnMetadataProvider {
  async fetchByIsbn(
    isbn: string,
  ): Promise<ExternalProviderLookupResult | null> {
    if (isbn.startsWith('9780000')) {
      return Promise.resolve({
        source: 'GOOGLE_BOOKS',
        metadata: {
          isbn,
          titulo: `Clean Architecture E2E ${isbn}`,
          subtitulo: 'Edición de Verificación E2E',
          autor: `Robert C. E2E ${isbn.slice(-4)}`,
          editorial: 'Editorial E2E Press',
          categoria: `Tecnologia E2E ${isbn.slice(-4)}`,
          anioPublicacion: 2025,
          idioma: 'Español',
          numeroPaginas: 384,
          descripcion:
            'Libro simulado por IsbnMetadataProvider mock para pruebas end-to-end sin red externa.',
          portadaUrl: '/images/book-placeholder.svg',
        },
      });
    }

    return Promise.resolve(null);
  }
}

/**
 * Inicializa la aplicación NestJS real sobre Express para pruebas E2E
 * aplicando Helmet, CORS, trust proxy y ValidationPipe global sin montar Scalar (/docs).
 */
export async function createE2eApp(): Promise<E2eContext> {
  const moduleFixture: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(IsbnMetadataProvider)
    .useClass(MockIsbnMetadataProvider)
    .compile();

  const app = moduleFixture.createNestApplication<NestExpressApplication>();
  const configService = app.get<ConfigService<Env, true>>(ConfigService);

  configureHttpSecurity(app, configService);
  await app.init();

  const db = app.get<DrizzleDatabase>(DRIZZLE_DB);

  return { app, db };
}

/**
 * Crea un usuario temporal directamente en PostgreSQL con contraseña hasheada
 * para aislar las pruebas E2E de los datos seed del entorno.
 */
export async function createE2eUser(
  db: DrizzleDatabase,
  options: {
    rol: RolUsuario;
    suffix: string;
    password?: string;
  },
): Promise<E2eUserFixture> {
  const password = options.password ?? 'BiblioTkE2e#2026';
  const passwordHash = await bcrypt.hash(password, 10);
  const matriculaOIdentificador = `E2E-${options.rol.slice(0, 3)}-${options.suffix}`;
  const email = `e2e.${options.rol.toLowerCase()}.${options.suffix}@bibliotk.test`;

  const [created] = await db
    .insert(usuarios)
    .values({
      matriculaOIdentificador,
      nombre: `Usuario ${options.rol}`,
      apellidos: `Prueba ${options.suffix}`,
      email,
      passwordHash,
      rol: options.rol,
      estado: 'ACTIVO',
      aceptoTerminos: true,
      fechaConsentimientoDatos: new Date(),
    })
    .returning({
      id: usuarios.id,
      email: usuarios.email,
      matriculaOIdentificador: usuarios.matriculaOIdentificador,
      rol: usuarios.rol,
    });

  return {
    id: created.id,
    email: created.email,
    matriculaOIdentificador: created.matriculaOIdentificador,
    password,
    rol: created.rol,
  };
}

/**
 * Firma un access token como el del login: registra su sesión en
 * `sesiones_usuario` y pone el `jti` en el payload, porque `JwtStrategy`
 * rechaza tokens sin sesión vigente.
 */
export async function firmarAccessTokenConSesion(
  db: DrizzleDatabase,
  jwtService: JwtService,
  user: Pick<
    E2eUserFixture,
    'id' | 'email' | 'matriculaOIdentificador' | 'rol'
  >,
  expiresIn?: number,
): Promise<string> {
  const jti = randomUUID();
  const ahora = new Date();
  await db.insert(sesionesUsuario).values({
    usuarioId: user.id,
    jti,
    dispositivo: 'E2E',
    creadaEn: ahora,
    ultimaActividadEn: ahora,
    expiraEn: new Date(ahora.getTime() + 60 * 60_000),
  });

  const payload: JwtPayload = {
    sub: user.id,
    email: user.email,
    matricula: user.matriculaOIdentificador,
    rol: user.rol,
    scope: 'access',
    amr: ['pwd'],
    jti,
  };
  return expiresIn !== undefined
    ? jwtService.sign(payload, { expiresIn })
    : jwtService.sign(payload);
}

/**
 * Genera un ISBN-13 válido único con prefijo `9780000` para pruebas deterministas.
 */
export function buildTestIsbn13(seedNumber: number): string {
  const body = `9780000${String(seedNumber % 100000).padStart(5, '0')}`;
  let sum = 0;
  for (let index = 0; index < 12; index += 1) {
    const digit = Number.parseInt(body[index], 10);
    sum += index % 2 === 0 ? digit : digit * 3;
  }
  const checkDigit = (10 - (sum % 10)) % 10;
  return `${body}${checkDigit}`;
}

/**
 * Genera direcciones IP sintéticas para X-Forwarded-For evitando falsos 429
 * en flujos consecutivos contra endpoints protegidos por ThrottlerGuard.
 */
export function buildClientIpHeader(index: number): string {
  const thirdOctet = Math.floor(index / 250) + 1;
  const fourthOctet = (index % 250) + 1;
  return `10.99.${thirdOctet}.${fourthOctet}`;
}

/**
 * Elimina en orden inverso de llaves foráneas únicamente los registros creados durante la suite E2E.
 */
export async function cleanupE2eRecords(
  db: DrizzleDatabase,
  targets: E2eCleanupTargets,
): Promise<void> {
  const uniqueUserIds = Array.from(new Set(targets.userIds));
  const uniqueBookIds = Array.from(new Set(targets.bookIds));
  const uniqueEjemplarIds = Array.from(new Set(targets.ejemplarIds));
  const uniquePrestamoIds = Array.from(new Set(targets.prestamoIds));
  const uniqueAutorNames = Array.from(new Set(targets.autorNames));
  const uniqueCategoriaNames = Array.from(new Set(targets.categoriaNames));

  const entityIds = [
    ...uniqueUserIds,
    ...uniqueBookIds,
    ...uniqueEjemplarIds,
    ...uniquePrestamoIds,
  ];

  if (uniqueUserIds.length > 0 && entityIds.length > 0) {
    await db
      .delete(logsSistema)
      .where(
        or(
          inArray(logsSistema.usuarioId, uniqueUserIds),
          inArray(logsSistema.entidadId, entityIds),
        ),
      );
  } else if (uniqueUserIds.length > 0) {
    await db
      .delete(logsSistema)
      .where(inArray(logsSistema.usuarioId, uniqueUserIds));
  } else if (entityIds.length > 0) {
    await db
      .delete(logsSistema)
      .where(inArray(logsSistema.entidadId, entityIds));
  }

  if (uniquePrestamoIds.length > 0 || uniqueUserIds.length > 0) {
    const conditions = [];
    if (uniquePrestamoIds.length > 0) {
      conditions.push(inArray(multas.prestamoId, uniquePrestamoIds));
    }
    if (uniqueUserIds.length > 0) {
      conditions.push(inArray(multas.usuarioId, uniqueUserIds));
    }
    await db.delete(multas).where(or(...conditions));
  }

  if (
    uniquePrestamoIds.length > 0 ||
    uniqueUserIds.length > 0 ||
    uniqueEjemplarIds.length > 0
  ) {
    const conditions = [];
    if (uniquePrestamoIds.length > 0) {
      conditions.push(inArray(prestamos.id, uniquePrestamoIds));
    }
    if (uniqueUserIds.length > 0) {
      conditions.push(inArray(prestamos.usuarioId, uniqueUserIds));
    }
    if (uniqueEjemplarIds.length > 0) {
      conditions.push(inArray(prestamos.ejemplarId, uniqueEjemplarIds));
    }
    await db.delete(prestamos).where(or(...conditions));
  }

  if (uniqueEjemplarIds.length > 0) {
    await db
      .delete(ejemplares)
      .where(inArray(ejemplares.id, uniqueEjemplarIds));
  }

  if (uniqueBookIds.length > 0) {
    await db
      .delete(librosAutores)
      .where(inArray(librosAutores.libroId, uniqueBookIds));
    await db.delete(libros).where(inArray(libros.id, uniqueBookIds));
  }

  if (uniqueAutorNames.length > 0) {
    await db
      .delete(autores)
      .where(inArray(autores.nombreCompleto, uniqueAutorNames));
  }

  for (const catName of uniqueCategoriaNames) {
    await db.delete(categorias).where(eq(categorias.nombre, catName));
  }

  if (uniqueUserIds.length > 0) {
    await db
      .delete(credencialesQr)
      .where(inArray(credencialesQr.usuarioId, uniqueUserIds));
    await db.delete(usuarios).where(inArray(usuarios.id, uniqueUserIds));
  }
}
