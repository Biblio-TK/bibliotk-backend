import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import type { AuthenticatedUser } from '../../auth/interfaces/jwt-payload.interface';
import { DEFAULT_BOOK_COVER_PLACEHOLDER } from '../../database/schema/books.schema';
import { CatalogoService } from './catalogo.service';
import {
  CatalogoRepository,
  type CandidatoRecomendacionRow,
  type FichaLibroCatalogoHidratadaRow,
  type LibroCatalogoHidratadoRow,
} from './repositories/catalogo.repository';

describe('CatalogoService', () => {
  let service: CatalogoService;
  let buscarLibrosPaginadosMock: jest.Mock;
  let obtenerFichaLibroPorIdMock: jest.Mock;
  let obtenerBaseRelacionalLibroMock: jest.Mock;
  let obtenerRecomendacionesPorLibroMock: jest.Mock;
  let existeUsuarioMock: jest.Mock;
  let obtenerRecomendacionesPorHistorialLectorMock: jest.Mock;
  let listarCategoriasConConteoMock: jest.Mock;

  const baseLibroMock: LibroCatalogoHidratadoRow['libro'] = {
    id: '550e8400-e29b-41d4-a716-446655440000',
    isbn: '9780132350884',
    titulo: 'Clean Code',
    subtitulo: 'Manual de desarrollo ágil de software',
    editorial: 'Prentice Hall',
    anioPublicacion: 2008,
    edicion: '1ra Edición',
    idioma: 'Español',
    numeroPaginas: 464,
    descripcion: 'Obra clásica de calidad de código.',
    portadaUrl: null,
    formato: 'FISICO',
    urlRecursoDigital: null,
    categoriaId: 1,
    createdAt: new Date('2026-11-01T12:00:00.000Z'),
    categoria: {
      id: 1,
      nombre: 'Ingeniería de Software',
      descripcion: 'Desarrollo y arquitectura',
    },
  };

  beforeEach(async () => {
    buscarLibrosPaginadosMock = jest.fn();
    obtenerFichaLibroPorIdMock = jest.fn();
    obtenerBaseRelacionalLibroMock = jest.fn();
    obtenerRecomendacionesPorLibroMock = jest.fn();
    existeUsuarioMock = jest.fn();
    obtenerRecomendacionesPorHistorialLectorMock = jest.fn();
    listarCategoriasConConteoMock = jest.fn();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CatalogoService,
        {
          provide: CatalogoRepository,
          useValue: {
            buscarLibrosPaginados: buscarLibrosPaginadosMock,
            obtenerFichaLibroPorId: obtenerFichaLibroPorIdMock,
            obtenerBaseRelacionalLibro: obtenerBaseRelacionalLibroMock,
            obtenerRecomendacionesPorLibro: obtenerRecomendacionesPorLibroMock,
            existeUsuario: existeUsuarioMock,
            obtenerRecomendacionesPorHistorialLector:
              obtenerRecomendacionesPorHistorialLectorMock,
            listarCategoriasConConteo: listarCategoriasConConteoMock,
          },
        },
      ],
    }).compile();

    service = module.get<CatalogoService>(CatalogoService);
  });

  it('debe calcular disponibilidad exacta, deduplicar ubicaciones y aplicar portada por defecto', async () => {
    const row: LibroCatalogoHidratadoRow = {
      libro: baseLibroMock,
      autores: [
        {
          id: 10,
          nombreCompleto: 'Robert C. Martin',
          esAutorPrincipal: true,
        },
      ],
      ejemplares: [
        {
          id: '660e8400-e29b-41d4-a716-446655440001',
          libroId: baseLibroMock.id,
          codigoInventario: 'BTK-01',
          signaturaTopografica: 'QA76.73',
          pasillo: 'Pasillo A-1',
          estante: 'Estante 2',
          nivelRepisa: 'Nivel 1',
          estado: 'DISPONIBLE',
        },
        {
          id: '660e8400-e29b-41d4-a716-446655440002',
          libroId: baseLibroMock.id,
          codigoInventario: 'BTK-02',
          signaturaTopografica: 'QA76.73',
          pasillo: 'Pasillo A-1',
          estante: 'Estante 2',
          nivelRepisa: 'Nivel 1',
          estado: 'DISPONIBLE',
        },
        {
          id: '660e8400-e29b-41d4-a716-446655440003',
          libroId: baseLibroMock.id,
          codigoInventario: 'BTK-03',
          signaturaTopografica: 'QA76.73',
          pasillo: 'Pasillo A-1',
          estante: 'Estante 2',
          nivelRepisa: 'Nivel 1',
          estado: 'PRESTADO',
        },
        {
          id: '660e8400-e29b-41d4-a716-446655440004',
          libroId: baseLibroMock.id,
          codigoInventario: 'BTK-04',
          signaturaTopografica: 'QA76.73',
          pasillo: 'Taller',
          estante: 'Mesa 1',
          nivelRepisa: null,
          estado: 'EN_REPARACION',
        },
      ],
    };

    buscarLibrosPaginadosMock.mockResolvedValue({
      items: [row],
      totalItems: 1,
    });

    const resultado = await service.buscarLibros({ page: 1, limit: 12 });

    expect(resultado.items).toHaveLength(1);
    const item = resultado.items[0];
    expect(item?.portadaUrl).toBe(DEFAULT_BOOK_COVER_PLACEHOLDER);
    expect(item?.disponibilidad).toEqual({
      copiasTotales: 4,
      copiasDisponibles: 2,
      copiasSoloSala: 0,
      copiasPrestadas: 1,
      copiasEnReparacion: 1,
      etiquetaDisponibilidad: 'DISPONIBLE_AHORA',
    });
    expect(item?.ubicacionesDisponibles).toHaveLength(1);
    expect(item?.ubicacionesDisponibles[0]?.pasillo).toBe('Pasillo A-1');
  });

  it('debe asignar PRESTAMO_EN_SALA cuando solo hay ejemplares SOLO_SALA y lanzar NotFoundException si no existe el libro', async () => {
    const fichaMock: FichaLibroCatalogoHidratadaRow = {
      libro: {
        ...baseLibroMock,
        portadaUrl: 'https://covers.openlibrary.org/b/isbn/9780132350884-L.jpg',
      },
      autores: [
        {
          id: 10,
          nombreCompleto: 'Robert C. Martin',
          esAutorPrincipal: true,
          biografia: 'Ingeniero de software.',
        },
      ],
      ejemplares: [
        {
          id: '660e8400-e29b-41d4-a716-446655440005',
          libroId: baseLibroMock.id,
          codigoInventario: 'BTK-SALA-01',
          signaturaTopografica: 'QA76.73',
          pasillo: 'Sala Consulta',
          estante: 'Estante 1',
          nivelRepisa: null,
          estado: 'SOLO_SALA',
        },
      ],
    };

    obtenerFichaLibroPorIdMock.mockResolvedValueOnce(fichaMock);
    const detalle = await service.obtenerDetalleLibro(baseLibroMock.id);
    expect(detalle.disponibilidad.etiquetaDisponibilidad).toBe(
      'PRESTAMO_EN_SALA',
    );
    expect(detalle.ejemplares).toHaveLength(1);

    obtenerFichaLibroPorIdMock.mockResolvedValueOnce(undefined);
    await expect(
      service.obtenerDetalleLibro('00000000-0000-4000-8000-000000000000'),
    ).rejects.toThrow(NotFoundException);
  });

  it('debe etiquetar correctamente motivoRecomendacion por libro y por historial del lector', async () => {
    obtenerBaseRelacionalLibroMock.mockResolvedValue({
      id: baseLibroMock.id,
      categoriaId: 1,
      autorIds: [10],
    });

    const candidatosLibro: CandidatoRecomendacionRow[] = [
      {
        libro: { ...baseLibroMock, id: '111e8400-e29b-41d4-a716-446655440011' },
        autores: [],
        ejemplares: [],
        coincideAutor: true,
        coincideCategoria: true,
        esDestacado: false,
      },
      {
        libro: { ...baseLibroMock, id: '222e8400-e29b-41d4-a716-446655440022' },
        autores: [],
        ejemplares: [],
        coincideAutor: false,
        coincideCategoria: true,
        esDestacado: false,
      },
    ];

    obtenerRecomendacionesPorLibroMock.mockResolvedValue(candidatosLibro);

    const porLibro = await service.obtenerRecomendacionesPorLibro(
      baseLibroMock.id,
      { limit: 6 },
    );
    expect(porLibro[0]?.motivoRecomendacion).toBe('AUTOR_Y_CATEGORIA');
    expect(porLibro[1]?.motivoRecomendacion).toBe('MISMA_CATEGORIA');

    const lectorActor: AuthenticatedUser = {
      id: '333e8400-e29b-41d4-a716-446655440033',
      email: 'lector@utt.edu.mx',
      matriculaOIdentificador: '20260033',
      rol: 'LECTOR',
    };
    const adminActor: AuthenticatedUser = {
      id: '999e8400-e29b-41d4-a716-446655440099',
      email: 'admin@utt.edu.mx',
      matriculaOIdentificador: 'ADM-001',
      rol: 'ADMIN',
    };

    await expect(
      service.obtenerRecomendacionesPorLector(
        lectorActor.id,
        { limit: 6 },
        { ...lectorActor, id: '111e8400-e29b-41d4-a716-446655440011' },
      ),
    ).rejects.toThrow(ForbiddenException);

    existeUsuarioMock.mockResolvedValueOnce(false);
    await expect(
      service.obtenerRecomendacionesPorLector(
        lectorActor.id,
        { limit: 6 },
        lectorActor,
      ),
    ).rejects.toThrow(NotFoundException);

    existeUsuarioMock.mockResolvedValueOnce(true);
    obtenerRecomendacionesPorHistorialLectorMock.mockResolvedValueOnce([
      {
        libro: {
          ...baseLibroMock,
          id: '444e8400-e29b-41d4-a716-446655440044',
          formato: 'DIGITAL',
        },
        autores: [],
        ejemplares: [],
        coincideAutor: false,
        coincideCategoria: false,
        esDestacado: true,
      },
    ]);

    const porLector = await service.obtenerRecomendacionesPorLector(
      lectorActor.id,
      { limit: 6 },
      lectorActor,
    );
    expect(porLector[0]?.motivoRecomendacion).toBe('DESTACADO_CATALOGO');
    expect(porLector[0]?.disponibilidad.etiquetaDisponibilidad).toBe(
      'DISPONIBLE_AHORA',
    );

    existeUsuarioMock.mockResolvedValueOnce(true);
    obtenerRecomendacionesPorHistorialLectorMock.mockResolvedValueOnce([]);
    await expect(
      service.obtenerRecomendacionesPorLector(
        lectorActor.id,
        { limit: 6 },
        adminActor,
      ),
    ).resolves.toEqual([]);
  });
});
