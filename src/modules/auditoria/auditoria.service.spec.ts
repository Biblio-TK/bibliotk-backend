import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { AuditoriaService } from './auditoria.service';
import {
  AuditoriaRepository,
  type LogAuditoriaConOperadorRow,
} from './repositories/auditoria.repository';

describe('AuditoriaService', () => {
  let service: AuditoriaService;
  let registrarLogMock: jest.Mock;
  let findPaginatedMock: jest.Mock;
  let findByIdMock: jest.Mock;

  const mockLogRow: LogAuditoriaConOperadorRow = {
    log: {
      id: 10,
      usuarioId: '550e8400-e29b-41d4-a716-446655440000',
      rolEnMomento: 'BIBLIOTECARIO',
      nivel: 'INFO',
      modulo: 'MULTAS',
      accion: 'PAGAR_MULTA_EFECTIVO',
      entidadAfectada: 'multas',
      entidadId: '770e8400-e29b-41d4-a716-446655440002',
      datosAnteriores: {
        estado: 'PENDIENTE',
        password_hash: 'secret_hash_should_be_redacted',
      },
      datosNuevos: {
        estado: 'PAGADA_EFECTIVO',
        folioReciboEfectivo: 'EFEC-2026-123456',
      },
      detallesAdicionales: 'Pago en efectivo registrado en mostrador.',
      direccionIp: '127.0.0.1',
      userAgent: 'Jest/Test',
      createdAt: new Date('2026-11-17T18:00:00.000Z'),
    },
    operador: {
      id: '550e8400-e29b-41d4-a716-446655440000',
      nombre: 'Laura',
      apellidos: 'Méndez Ríos',
      matriculaOIdentificador: 'BIB-2026-01',
      email: 'biblio@bibliotk.edu.mx',
      rol: 'BIBLIOTECARIO',
    },
  };

  beforeEach(async () => {
    registrarLogMock = jest.fn();
    findPaginatedMock = jest.fn();
    findByIdMock = jest.fn();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuditoriaService,
        {
          provide: AuditoriaRepository,
          useValue: {
            registrarLog: registrarLogMock,
            findPaginated: findPaginatedMock,
            findById: findByIdMock,
          },
        },
      ],
    }).compile();

    service = module.get<AuditoriaService>(AuditoriaService);
  });

  it('debe sanitizar claves sensibles con [REDACTED] antes de insertar en logs_sistema', async () => {
    registrarLogMock.mockResolvedValue(mockLogRow.log);

    await service.registrarLog({
      usuarioId: '550e8400-e29b-41d4-a716-446655440000',
      rolEnMomento: 'ADMIN',
      modulo: 'usuarios',
      accion: 'dictaminar_usuario',
      datosAnteriores: {
        email: 'lector@bibliotk.edu.mx',
        password: 'PlainPassword123!',
        password_hash: '$2b$10$hash',
        qr_token_hash: 'qr-secret-token',
      },
      datosNuevos: {
        estado: 'ACTIVO',
        token: 'jwt-token-value',
        nested: {
          secret: 'my-secret',
          comentario: 'Cuenta activada',
        },
      },
    });

    expect(registrarLogMock).toHaveBeenCalledWith(
      expect.objectContaining({
        modulo: 'USUARIOS',
        accion: 'DICTAMINAR_USUARIO',
        datosAnteriores: {
          email: 'lector@bibliotk.edu.mx',
          password: '[REDACTED]',
          password_hash: '[REDACTED]',
          qr_token_hash: '[REDACTED]',
        },
        datosNuevos: {
          estado: 'ACTIVO',
          token: '[REDACTED]',
          nested: {
            secret: '[REDACTED]',
            comentario: 'Cuenta activada',
          },
        },
      }),
    );
  });

  it('debe lanzar BadRequestException si fechaDesde es mayor que fechaHasta', async () => {
    await expect(
      service.consultarBitacora({
        fechaDesde: '2026-12-10T00:00:00.000Z',
        fechaHasta: '2026-11-01T00:00:00.000Z',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('debe retornar el detalle sanitizado de un evento y lanzar NotFoundException si no existe', async () => {
    findByIdMock.mockResolvedValueOnce(mockLogRow);

    const detalle = await service.obtenerDetalleLog(10);
    expect(detalle.id).toBe(10);
    expect(detalle.datosAnteriores).toEqual({
      estado: 'PENDIENTE',
      password_hash: '[REDACTED]',
    });
    expect(detalle.operador?.nombreCompleto).toBe('Laura Méndez Ríos');

    findByIdMock.mockResolvedValueOnce(undefined);
    await expect(service.obtenerDetalleLog(999)).rejects.toThrow(
      NotFoundException,
    );
  });
});
