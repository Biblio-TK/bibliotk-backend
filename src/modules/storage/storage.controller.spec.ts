import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test, type TestingModule } from '@nestjs/testing';
import { Readable } from 'node:stream';
import request from 'supertest';
import type { App } from 'supertest/types';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import type { JwtPayload } from '../../auth/interfaces/jwt-payload.interface';
import { SesionesService } from '../../auth/sesiones.service';
import { JwtStrategy } from '../../auth/strategies/jwt.strategy';
import type { UsuarioRecord } from '../../database/schema/usuarios.schema';
import { UsersRepository } from '../../users/users.repository';
import { StorageController } from './storage.controller';
import { StorageService } from './storage.service';

const TEST_JWT_SECRET = 'test-secret-bibliotk-storage-1234';

describe('StorageController', () => {
  let app: INestApplication<App>;
  let jwtService: JwtService;
  let storageServiceMock: jest.Mocked<
    Pick<StorageService, 'getObjectStream' | 'uploadForFolder'>
  >;

  const bibliotecarioUser: UsuarioRecord = {
    id: '660e8400-e29b-41d4-a716-446655440088',
    matriculaOIdentificador: 'BIB-001',
    nombre: 'Laura',
    apellidos: 'Mendoza',
    email: 'biblio@bibliotk.edu.mx',
    passwordHash: 'hash',
    passwordActualizadoEn: null,
    telefono: null,
    fotografiaUrl: null,
    carreraOArea: null,
    rol: 'BIBLIOTECARIO',
    estado: 'ACTIVO',
    limiteLibros: 5,
    diasPrestamo: 14,
    aprobadoPorId: null,
    fechaAprobacion: new Date('2026-10-01T12:00:00Z'),
    motivoRechazoOSuspension: null,
    aceptoTerminos: true,
    fechaConsentimientoDatos: new Date('2026-10-01T12:00:00Z'),
    ultimoAcceso: null,
    createdAt: new Date('2026-10-01T12:00:00Z'),
    updatedAt: new Date('2026-10-01T12:00:00Z'),
  };

  const lectorUser: UsuarioRecord = {
    ...bibliotecarioUser,
    id: '550e8400-e29b-41d4-a716-446655440000',
    matriculaOIdentificador: '202614098',
    email: 'lector@bibliotk.edu.mx',
    rol: 'LECTOR',
  };

  const crearToken = (user: UsuarioRecord): string => {
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      matricula: user.matriculaOIdentificador,
      rol: user.rol,
    };
    return jwtService.sign(payload);
  };

  beforeAll(async () => {
    storageServiceMock = {
      getObjectStream: jest.fn(),
      uploadForFolder: jest.fn(),
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [
        PassportModule.register({ defaultStrategy: 'jwt' }),
        JwtModule.register({ secret: TEST_JWT_SECRET }),
      ],
      controllers: [StorageController],
      providers: [
        JwtStrategy,
        {
          provide: SesionesService,
          useValue: { validar: jest.fn().mockResolvedValue('sesion-test') },
        },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
        {
          provide: StorageService,
          useValue: storageServiceMock,
        },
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
            findById: jest.fn((id: string) => {
              if (id === bibliotecarioUser.id) {
                return Promise.resolve(bibliotecarioUser);
              }
              if (id === lectorUser.id) {
                return Promise.resolve(lectorUser);
              }
              return Promise.resolve(null);
            }),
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

  it('GET /uploads/:folder/:filename debe servir el archivo con cabeceras de seguridad y caché', async () => {
    const pngBytes = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    storageServiceMock.getObjectStream.mockResolvedValueOnce({
      stream: Readable.from(pngBytes),
      contentType: 'image/png',
      contentLength: pngBytes.length,
    });

    const response = await request(app.getHttpServer())
      .get('/uploads/usuarios/avatar-test.png')
      .expect(200);

    expect(response.headers['content-type']).toContain('image/png');
    expect(response.headers['cache-control']).toBe('private, max-age=3600');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['content-security-policy']).toBe(
      "default-src 'none'",
    );
    expect(storageServiceMock.getObjectStream).toHaveBeenCalledWith(
      'usuarios',
      'avatar-test.png',
    );
  });

  it('GET /uploads/:folder/:filename debe rechazar carpetas inválidas con 400', async () => {
    await request(app.getHttpServer())
      .get('/uploads/invalidfolder/archivo.png')
      .expect(400);
  });

  it('POST /storage/upload debe requerir rol ADMIN o BIBLIOTECARIO y delegar archivos válidos', async () => {
    const server = app.getHttpServer();
    const pdfBytes = Buffer.from('%PDF-1.7\n contenido');

    await request(server)
      .post('/storage/upload?carpeta=documentos')
      .attach('file', pdfBytes, {
        filename: 'manual.pdf',
        contentType: 'application/pdf',
      })
      .expect(401);

    await request(server)
      .post('/storage/upload?carpeta=documentos')
      .set('Authorization', `Bearer ${crearToken(lectorUser)}`)
      .attach('file', pdfBytes, {
        filename: 'manual.pdf',
        contentType: 'application/pdf',
      })
      .expect(403);

    storageServiceMock.uploadForFolder.mockResolvedValueOnce({
      key: 'documentos/uuid.pdf',
      url: '/uploads/documentos/uuid.pdf',
      mimeType: 'application/pdf',
      size: pdfBytes.length,
    });

    const okRes = await request(server)
      .post('/storage/upload?carpeta=documentos')
      .set('Authorization', `Bearer ${crearToken(bibliotecarioUser)}`)
      .attach('file', pdfBytes, {
        filename: 'manual.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);

    expect(okRes.body).toEqual({
      key: 'documentos/uuid.pdf',
      url: '/uploads/documentos/uuid.pdf',
      mimeType: 'application/pdf',
      size: pdfBytes.length,
    });
  });
});
