import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { CatalogoController } from './catalogo.controller';
import { CatalogoService } from './catalogo.service';

describe('CatalogoController', () => {
  let controller: CatalogoController;
  let buscarLibrosMock: jest.Mock;
  let obtenerDetalleLibroMock: jest.Mock;
  let obtenerRecomendacionesPorLibroMock: jest.Mock;
  let obtenerRecomendacionesPorLectorMock: jest.Mock;
  let listarCategoriasMock: jest.Mock;

  beforeEach(async () => {
    buscarLibrosMock = jest.fn();
    obtenerDetalleLibroMock = jest.fn();
    obtenerRecomendacionesPorLibroMock = jest.fn();
    obtenerRecomendacionesPorLectorMock = jest.fn();
    listarCategoriasMock = jest.fn();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [CatalogoController],
      providers: [
        {
          provide: CatalogoService,
          useValue: {
            buscarLibros: buscarLibrosMock,
            obtenerDetalleLibro: obtenerDetalleLibroMock,
            obtenerRecomendacionesPorLibro: obtenerRecomendacionesPorLibroMock,
            obtenerRecomendacionesPorLector:
              obtenerRecomendacionesPorLectorMock,
            listarCategorias: listarCategoriasMock,
          },
        },
      ],
    }).compile();

    controller = module.get<CatalogoController>(CatalogoController);
  });

  it('debe delegar correctamente las consultas del catálogo público al servicio', async () => {
    listarCategoriasMock.mockResolvedValue([
      { id: 1, nombre: 'Ciencias', descripcion: null, totalLibros: 5 },
    ]);

    const categorias = await controller.listarCategorias();
    expect(categorias).toHaveLength(1);
    expect(listarCategoriasMock).toHaveBeenCalledTimes(1);

    buscarLibrosMock.mockResolvedValue({
      items: [],
      meta: {
        page: 1,
        limit: 12,
        totalItems: 0,
        totalPages: 0,
        hasPreviousPage: false,
        hasNextPage: false,
      },
    });

    const result = await controller.buscarLibros({
      page: 1,
      limit: 12,
      soloDisponibles: true,
    });
    expect(result.meta.totalItems).toBe(0);

    obtenerRecomendacionesPorLectorMock.mockResolvedValue([]);
    const actor = {
      id: '333e8400-e29b-41d4-a716-446655440033',
      email: 'lector@utt.edu.mx',
      matriculaOIdentificador: '20260033',
      rol: 'LECTOR' as const,
    };
    await controller.obtenerMisRecomendaciones(actor, { limit: 4 });
    expect(obtenerRecomendacionesPorLectorMock).toHaveBeenCalledWith(
      actor.id,
      { limit: 4 },
      actor,
    );
  });

  describe('Acceso público sin autenticación (HTTP)', () => {
    let app: INestApplication<App>;

    beforeAll(async () => {
      buscarLibrosMock.mockResolvedValue({
        items: [],
        meta: {
          page: 1,
          limit: 12,
          totalItems: 0,
          totalPages: 0,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });
      listarCategoriasMock.mockResolvedValue([
        { id: 1, nombre: 'Ciencias', descripcion: null, totalLibros: 5 },
      ]);

      const moduleFixture: TestingModule = await Test.createTestingModule({
        controllers: [CatalogoController],
        providers: [
          {
            provide: CatalogoService,
            useValue: {
              buscarLibros: buscarLibrosMock,
              obtenerDetalleLibro: obtenerDetalleLibroMock,
              obtenerRecomendacionesPorLibro:
                obtenerRecomendacionesPorLibroMock,
              obtenerRecomendacionesPorLector:
                obtenerRecomendacionesPorLectorMock,
              listarCategorias: listarCategoriasMock,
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
    });

    afterAll(async () => {
      await app.close();
    });

    it('debe permitir consultar GET /catalogo/libros y GET /catalogo/categorias sin token JWT', async () => {
      const server = app.getHttpServer();

      await request(server).get('/catalogo/libros').expect(200);
      await request(server).get('/catalogo/categorias').expect(200);
    });

    it('debe aceptar el filtro disponibilidad (sin importar mayúsculas) y pasarlo al servicio', async () => {
      const server = app.getHttpServer();

      await request(server)
        .get('/catalogo/libros?disponibilidad=prestamo_en_sala')
        .expect(200);

      const servicio = app.get<{ buscarLibros: jest.Mock }>(CatalogoService);
      expect(servicio.buscarLibros).toHaveBeenLastCalledWith(
        expect.objectContaining({ disponibilidad: 'PRESTAMO_EN_SALA' }),
      );
    });

    it('debe rechazar con 400 un valor de disponibilidad desconocido', async () => {
      const server = app.getHttpServer();

      await request(server)
        .get('/catalogo/libros?disponibilidad=CUALQUIERA')
        .expect(400);
    });
  });
});
