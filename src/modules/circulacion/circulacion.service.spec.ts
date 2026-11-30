import { Test, type TestingModule } from '@nestjs/testing';
import { CirculacionService } from './circulacion.service';
import {
  CirculacionRepository,
  type PrestamoLectorRecord,
} from './repositories/circulacion.repository';

describe('CirculacionService', () => {
  let service: CirculacionService;
  let findLimiteLibrosMock: jest.Mock;
  let findPrestamosActivosMock: jest.Mock;
  let sumMultasPendientesMock: jest.Mock;

  beforeEach(async () => {
    findLimiteLibrosMock = jest.fn();
    findPrestamosActivosMock = jest.fn();
    sumMultasPendientesMock = jest.fn();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CirculacionService,
        {
          provide: CirculacionRepository,
          useValue: {
            findLimiteLibros: findLimiteLibrosMock,
            findPrestamosActivos: findPrestamosActivosMock,
            sumMultasPendientes: sumMultasPendientesMock,
          },
        },
      ],
    }).compile();

    service = module.get<CirculacionService>(CirculacionService);
  });

  it('debe incluir préstamos VENCIDO y ACTIVO en mis-prestamos y descontarlos del cupo disponible', async () => {
    const prestamosMock: PrestamoLectorRecord[] = [
      {
        id: '11111111-1111-4111-8111-111111111111',
        titulo: 'Clean Code',
        autor: 'Robert C. Martin',
        fechaPrestamo: new Date(Date.now() - 20 * 86_400_000),
        fechaLimite: new Date(Date.now() - 3 * 86_400_000),
      },
      {
        id: '22222222-2222-4222-8222-222222222222',
        titulo: 'Designing Data-Intensive Applications',
        autor: 'Martin Kleppmann',
        fechaPrestamo: new Date(Date.now() - 2 * 86_400_000),
        fechaLimite: new Date(Date.now() + 10 * 86_400_000),
      },
    ];

    findLimiteLibrosMock.mockResolvedValue(3);
    findPrestamosActivosMock.mockResolvedValue(prestamosMock);
    sumMultasPendientesMock.mockResolvedValue(45);

    const estado = await service.obtenerEstadoCirculacion(
      '33333333-3333-4333-8333-333333333333',
    );

    expect(estado.prestamosActivos).toBe(2);
    expect(estado.cupoMaximo).toBe(3);
    expect(estado.espaciosDisponibles).toBe(1);
    expect(estado.ejemplaresEnPosesion[0]?.urgencia).toBe('VENCIDO');
    expect(estado.ejemplaresEnPosesion[1]?.urgencia).toBe('EN_TERMINO');
  });
});
