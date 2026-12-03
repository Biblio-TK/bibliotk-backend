import { MfaGuard } from '../../auth/mfa/guards/mfa.guard';
import { MfaService } from '../../auth/mfa/mfa.service';
import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import type { JwtPayload } from '../../auth/interfaces/jwt-payload.interface';
import { JwtStrategy } from '../../auth/strategies/jwt.strategy';
import type { EjemplarRecord } from '../../database/schema/books.schema';
import type { RolUsuario } from '../../database/schema/usuarios.schema';
import { UsersRepository } from '../../users/users.repository';
import { BooksController } from './books.controller';
import { BooksService } from './books.service';
import type {
  CreatedBookBatchResponseDto,
  PaginatedInventoryResponseDto,
} from './dto/books-response.dto';
import type { IsbnLookupResult } from './interfaces/external-isbn.interface';

const TEST_JWT_SECRET = 'test-secret-bibliotk-jwt-123456';

describe('BooksController', () => {
  let controller: BooksController;
  let booksService: jest.Mocked<
    Pick<
      BooksService,
      | 'lookupByIsbn'
      | 'createInventoryBatch'
      | 'getInventory'
      | 'updateCopyStatus'
      | 'getBookCopies'
      | 'updateBook'
      | 'retireBook'
    >
  >;

  beforeEach(async () => {
    booksService = {
      lookupByIsbn: jest.fn(),
      createInventoryBatch: jest.fn(),
      getInventory: jest.fn(),
      updateCopyStatus: jest.fn(),
      getBookCopies: jest.fn(),
      updateBook: jest.fn(),
      retireBook: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [BooksController],
      providers: [{ provide: BooksService, useValue: booksService }],
    })
      .overrideGuard(MfaGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<BooksController>(BooksController);
  });

  it('debe delegar lookupByIsbn() en BooksService', async () => {
    const mockLookup: IsbnLookupResult = {
      found: false,
      source: 'NONE',
      isbn: '9780132350884',
      existingBookId: null,
      metadata: null,
    };
    booksService.lookupByIsbn.mockResolvedValue(mockLookup);

    const result = await controller.lookupByIsbn({ isbn: '9780132350884' });

    expect(result).toEqual(mockLookup);
    expect(booksService.lookupByIsbn).toHaveBeenCalledWith('9780132350884');
  });

  it('debe delegar updateCopyStatus() en BooksService', async () => {
    const mockCopy: EjemplarRecord = {
      id: '660e8400-e29b-41d4-a716-446655440001',
      libroId: '550e8400-e29b-41d4-a716-446655440000',
      codigoInventario: 'BTK-2026-AB12CD',
      signaturaTopografica: 'QA76.73.C153 M37',
      pasillo: 'Pasillo A-2',
      estante: 'Estante 4',
      nivelRepisa: null,
      adquisicion: 'COMPRA',
      fechaAdquisicion: '2026-11-03',
      costoEstimado: null,
      donadorOProveedor: null,
      estado: 'EN_REPARACION',
      observacionesCondicion: 'Revisión de lomo',
      registradoPorId: null,
      createdAt: new Date('2026-11-03T12:00:00.000Z'),
      updatedAt: new Date('2026-11-03T12:00:00.000Z'),
    };
    booksService.updateCopyStatus.mockResolvedValue(mockCopy);

    const result = await controller.updateCopyStatus(
      { id: mockCopy.id },
      { estado: 'EN_REPARACION' },
    );

    expect(result).toEqual(mockCopy);
    expect(booksService.updateCopyStatus).toHaveBeenCalledWith(
      mockCopy.id,
      {
        estado: 'EN_REPARACION',
      },
      {
        usuarioId: null,
        rolEnMomento: null,
        direccionIp: null,
        userAgent: null,
      },
    );
  });

  describe('Seguridad JWT y RBAC (HTTP)', () => {
    let app: INestApplication<App>;
    let jwtService: JwtService;
    let httpBooksService: jest.Mocked<
      Pick<
        BooksService,
        | 'lookupByIsbn'
        | 'createInventoryBatch'
        | 'getInventory'
        | 'updateCopyStatus'
        | 'getBookCopies'
        | 'updateBook'
        | 'retireBook'
      >
    >;

    const usuariosPorId: Record<
      string,
      {
        id: string;
        email: string;
        matriculaOIdentificador: string;
        rol: RolUsuario;
        estado: 'ACTIVO';
      }
    > = {
      '11111111-1111-4111-8111-111111111111': {
        id: '11111111-1111-4111-8111-111111111111',
        email: 'admin@bibliotk.edu.mx',
        matriculaOIdentificador: 'ADM-001',
        rol: 'ADMIN',
        estado: 'ACTIVO',
      },
      '22222222-2222-4222-8222-222222222222': {
        id: '22222222-2222-4222-8222-222222222222',
        email: 'biblio@bibliotk.edu.mx',
        matriculaOIdentificador: 'BIB-001',
        rol: 'BIBLIOTECARIO',
        estado: 'ACTIVO',
      },
      '33333333-3333-4333-8333-333333333333': {
        id: '33333333-3333-4333-8333-333333333333',
        email: 'lector@bibliotk.edu.mx',
        matriculaOIdentificador: '20260001',
        rol: 'LECTOR',
        estado: 'ACTIVO',
      },
    };

    const crearToken = (userId: string): string => {
      const user = usuariosPorId[userId];
      const payload: JwtPayload = {
        sub: user.id,
        email: user.email,
        matricula: user.matriculaOIdentificador,
        rol: user.rol,
      };
      return jwtService.sign(payload);
    };

    const validInventoryPayload = {
      isbn: '9780132350884',
      titulo: 'Clean Code',
      autor: 'Robert C. Martin',
      signaturaTopografica: 'QA76.73.C153 M37',
      pasillo: 'Pasillo A-2',
      estante: 'Estante 4',
      adquisicion: 'COMPRA',
      cantidadCopias: 1,
    };

    const copyId = '660e8400-e29b-41d4-a716-446655440001';

    beforeAll(async () => {
      httpBooksService = {
        lookupByIsbn: jest.fn().mockResolvedValue({
          found: false,
          source: 'NONE',
          isbn: '9780132350884',
          existingBookId: null,
          metadata: null,
        } satisfies IsbnLookupResult),
        createInventoryBatch: jest.fn().mockResolvedValue({
          libro: {
            id: '550e8400-e29b-41d4-a716-446655440000',
            isbn: '9780132350884',
            titulo: 'Clean Code',
            subtitulo: null,
            editorial: null,
            anioPublicacion: null,
            edicion: null,
            idioma: null,
            numeroPaginas: null,
            descripcion: null,
            portadaUrl: null,
            formato: 'FISICO',
            urlRecursoDigital: null,
            categoriaId: null,
            extraidoDeApi: false,
            createdAt: new Date('2026-11-03T12:00:00.000Z'),
            updatedAt: new Date('2026-11-03T12:00:00.000Z'),
          },
          ejemplaresCreados: [],
        } satisfies CreatedBookBatchResponseDto),
        getInventory: jest.fn().mockResolvedValue({
          data: [],
          meta: {
            page: 1,
            limit: 10,
            totalItems: 0,
            totalPages: 0,
          },
        } satisfies PaginatedInventoryResponseDto),
        updateCopyStatus: jest.fn().mockResolvedValue({
          id: copyId,
          libroId: '550e8400-e29b-41d4-a716-446655440000',
          codigoInventario: 'BTK-2026-AB12CD',
          signaturaTopografica: 'QA76.73.C153 M37',
          pasillo: 'Pasillo A-2',
          estante: 'Estante 4',
          nivelRepisa: null,
          adquisicion: 'COMPRA',
          fechaAdquisicion: '2026-11-03',
          costoEstimado: null,
          donadorOProveedor: null,
          estado: 'BAJA',
          observacionesCondicion: null,
          registradoPorId: null,
          createdAt: new Date('2026-11-03T12:00:00.000Z'),
          updatedAt: new Date('2026-11-03T12:00:00.000Z'),
        } satisfies EjemplarRecord),
        getBookCopies: jest.fn().mockResolvedValue({
          book: {
            id: '550e8400-e29b-41d4-a716-446655440000',
            isbn: '9780132350884',
            titulo: 'Clean Code',
            subtitulo: null,
            autor: 'Robert C. Martin',
            editorial: null,
            anioPublicacion: 2008,
            edicion: null,
            idioma: 'Español',
            numeroPaginas: 464,
            descripcion: null,
            portadaUrl: '/assets/images/book-placeholder.webp',
            formato: 'FISICO',
            urlRecursoDigital: null,
            categoriaId: 1,
            categoria: 'Tecnología',
            extraidoDeApi: false,
            registradoPorId: null,
            createdAt: new Date('2026-11-03T12:00:00.000Z'),
            updatedAt: new Date('2026-11-03T12:00:00.000Z'),
          },
          copies: [],
        }),
        updateBook: jest.fn().mockResolvedValue({
          id: '550e8400-e29b-41d4-a716-446655440000',
          isbn: '9780132350884',
          titulo: 'Clean Code Editado',
          subtitulo: null,
          autor: 'Robert C. Martin',
          editorial: null,
          anioPublicacion: 2008,
          edicion: null,
          idioma: 'Español',
          numeroPaginas: 464,
          descripcion: null,
          portadaUrl: '/assets/images/book-placeholder.webp',
          formato: 'FISICO',
          urlRecursoDigital: null,
          categoriaId: 1,
          categoria: 'Tecnología',
          extraidoDeApi: false,
          registradoPorId: null,
          createdAt: new Date('2026-11-03T12:00:00.000Z'),
          updatedAt: new Date('2026-11-03T12:00:00.000Z'),
        }),
        retireBook: jest.fn().mockResolvedValue({
          book: {
            id: '550e8400-e29b-41d4-a716-446655440000',
            isbn: '9780132350884',
            titulo: 'Clean Code',
            subtitulo: null,
            autor: 'Robert C. Martin',
            editorial: null,
            anioPublicacion: 2008,
            edicion: null,
            idioma: 'Español',
            numeroPaginas: 464,
            descripcion: null,
            portadaUrl: '/assets/images/book-placeholder.webp',
            formato: 'FISICO',
            urlRecursoDigital: null,
            categoriaId: 1,
            categoria: 'Tecnología',
            extraidoDeApi: false,
            registradoPorId: null,
            createdAt: new Date('2026-11-03T12:00:00.000Z'),
            updatedAt: new Date('2026-11-03T12:00:00.000Z'),
          },
          ejemplaresDadosDeBaja: 1,
        }),
      };

      const moduleFixture: TestingModule = await Test.createTestingModule({
        imports: [
          PassportModule.register({ defaultStrategy: 'jwt' }),
          JwtModule.register({ secret: TEST_JWT_SECRET }),
        ],
        controllers: [BooksController],
        providers: [
          JwtStrategy,
          JwtAuthGuard,
          RolesGuard,
          MfaGuard,
          {
            provide: MfaService,
            useValue: {
              consumirPruebaStepUp: jest.fn().mockResolvedValue(undefined),
            },
          },
          { provide: BooksService, useValue: httpBooksService },
          {
            provide: ConfigService,
            useValue: {
              get: jest.fn((key: string) =>
                key === 'JWT_SECRET' ? TEST_JWT_SECRET : undefined,
              ),
            },
          },
          {
            provide: UsersRepository,
            useValue: {
              findById: jest.fn((id: string) =>
                Promise.resolve(usuariosPorId[id] ?? null),
              ),
            },
          },
        ],
      }).compile();

      app = moduleFixture.createNestApplication<App>();
      app.useGlobalPipes(
        new ValidationPipe({
          whitelist: true,
          forbidNonWhitelisted: true,
          transform: true,
        }),
      );
      await app.init();

      jwtService = moduleFixture.get<JwtService>(JwtService);
    });

    afterAll(async () => {
      await app.close();
    });

    it('debe responder 401 sin token o con token inválido en los 4 endpoints de /libros', async () => {
      const server = app.getHttpServer();

      await request(server).get('/libros/isbn/9780132350884').expect(401);
      await request(server)
        .post('/libros/inventario')
        .send(validInventoryPayload)
        .expect(401);
      await request(server).get('/libros/inventario').expect(401);
      await request(server)
        .patch(`/libros/ejemplares/${copyId}/estado`)
        .send({ estado: 'BAJA' })
        .expect(401);

      await request(server)
        .get('/libros/isbn/9780132350884')
        .set('Authorization', 'Bearer token.invalido.jwt')
        .expect(401);
      await request(server)
        .post('/libros/inventario')
        .set('Authorization', 'Bearer token.invalido.jwt')
        .send(validInventoryPayload)
        .expect(401);
      await request(server)
        .get('/libros/inventario')
        .set('Authorization', 'Bearer token.invalido.jwt')
        .expect(401);
      await request(server)
        .patch(`/libros/ejemplares/${copyId}/estado`)
        .set('Authorization', 'Bearer token.invalido.jwt')
        .send({ estado: 'BAJA' })
        .expect(401);
    });

    it('debe responder 403 cuando un LECTOR autenticado intenta acceder a los 4 endpoints de /libros', async () => {
      const tokenLector = crearToken('33333333-3333-4333-8333-333333333333');
      const server = app.getHttpServer();

      await request(server)
        .get('/libros/isbn/9780132350884')
        .set('Authorization', `Bearer ${tokenLector}`)
        .expect(403);
      await request(server)
        .post('/libros/inventario')
        .set('Authorization', `Bearer ${tokenLector}`)
        .send(validInventoryPayload)
        .expect(403);
      await request(server)
        .get('/libros/inventario')
        .set('Authorization', `Bearer ${tokenLector}`)
        .expect(403);
      await request(server)
        .patch(`/libros/ejemplares/${copyId}/estado`)
        .set('Authorization', `Bearer ${tokenLector}`)
        .send({ estado: 'BAJA' })
        .expect(403);
    });

    it('debe permitir acceso (200/201) a BIBLIOTECARIO y ADMIN en los 4 endpoints de /libros', async () => {
      const server = app.getHttpServer();

      for (const userId of [
        '22222222-2222-4222-8222-222222222222',
        '11111111-1111-4111-8111-111111111111',
      ]) {
        const token = crearToken(userId);

        await request(server)
          .get('/libros/isbn/9780132350884')
          .set('Authorization', `Bearer ${token}`)
          .expect(200);
        await request(server)
          .post('/libros/inventario')
          .set('Authorization', `Bearer ${token}`)
          .set('x-forwarded-for', '192.168.10.50')
          .set('user-agent', 'BiblioTK-TestAgent/1.0')
          .send(validInventoryPayload)
          .expect(201);
        expect(httpBooksService.createInventoryBatch).toHaveBeenLastCalledWith(
          expect.objectContaining({ isbn: validInventoryPayload.isbn }),
          expect.objectContaining({
            usuarioId: userId,
            rolEnMomento: usuariosPorId[userId].rol,
            direccionIp: '192.168.10.50',
            userAgent: 'BiblioTK-TestAgent/1.0',
          }),
        );
        await request(server)
          .get('/libros/inventario')
          .set('Authorization', `Bearer ${token}`)
          .expect(200);
        await request(server)
          .patch(`/libros/ejemplares/${copyId}/estado`)
          .set('Authorization', `Bearer ${token}`)
          .set('x-forwarded-for', '192.168.10.51')
          .set('user-agent', 'BiblioTK-TestAgent/2.0')
          .send({ estado: 'BAJA' })
          .expect(200);
        expect(httpBooksService.updateCopyStatus).toHaveBeenLastCalledWith(
          copyId,
          expect.objectContaining({ estado: 'BAJA' }),
          expect.objectContaining({
            usuarioId: userId,
            rolEnMomento: usuariosPorId[userId].rol,
            direccionIp: '192.168.10.51',
            userAgent: 'BiblioTK-TestAgent/2.0',
          }),
        );
        await request(server)
          .get('/libros/550e8400-e29b-41d4-a716-446655440000/ejemplares')
          .set('Authorization', `Bearer ${token}`)
          .expect(200);
        await request(server)
          .patch('/libros/550e8400-e29b-41d4-a716-446655440000')
          .set('Authorization', `Bearer ${token}`)
          .send({ titulo: 'Clean Code Editado' })
          .expect(200);
        await request(server)
          .delete('/libros/550e8400-e29b-41d4-a716-446655440000')
          .set('Authorization', `Bearer ${token}`)
          .expect(200);
      }
    });
  });
});
