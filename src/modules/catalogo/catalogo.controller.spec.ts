import { Test, type TestingModule } from '@nestjs/testing';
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

    const paginado = await controller.buscarLibros({
      page: 1,
      limit: 12,
      soloDisponibles: true,
    });
    expect(paginado.meta.totalItems).toBe(0);
    expect(buscarLibrosMock).toHaveBeenCalledWith({
      page: 1,
      limit: 12,
      soloDisponibles: true,
    });
  });
});
