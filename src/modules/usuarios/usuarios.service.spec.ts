import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import type { AuthenticatedUser } from '../../auth/interfaces/jwt-payload.interface';
import type {
  CredencialQrRecord,
  UsuarioRecord,
} from '../../database/schema/usuarios.schema';
import { CirculacionService } from '../circulacion/circulacion.service';
import type { CrearSolicitudUsuarioDto } from './dto/crear-solicitud-usuario.dto';
import type { DictaminarUsuarioDto } from './dto/dictaminar-usuario.dto';
import { UsuariosRepository } from './repositories/usuarios.repository';
import { UsuariosService } from './usuarios.service';

describe('UsuariosService', () => {
  let service: UsuariosService;
  let repository: jest.Mocked<
    Pick<
      UsuariosRepository,
      | 'findById'
      | 'findByEmail'
      | 'findByMatricula'
      | 'createSolicitud'
      | 'findPaginated'
      | 'dictaminarEnTransaccion'
      | 'findExpedienteCredencialByUsuarioId'
      | 'findByQrTokenHash'
    >
  >;

  const mockLectorPendiente: UsuarioRecord = {
    id: '550e8400-e29b-41d4-a716-446655440000',
    matriculaOIdentificador: '202614098',
    nombre: 'María Fernanda',
    apellidos: 'González Rojas',
    email: 'mfernanda.gonzalez@universidad.edu.mx',
    passwordHash: '$2b$10$hashedPasswordMock',
    telefono: '+525512345678',
    fotografiaUrl: 'https://storage.bibliotk.edu.mx/perfiles/202614098.webp',
    carreraOArea: 'Ingeniería en Sistemas Computacionales',
    rol: 'LECTOR',
    estado: 'PENDIENTE',
    limiteLibros: 3,
    diasPrestamo: 14,
    aprobadoPorId: null,
    fechaAprobacion: null,
    motivoRechazoOSuspension: null,
    ultimoAcceso: null,
    createdAt: new Date('2026-11-01T10:00:00.000Z'),
    updatedAt: new Date('2026-11-01T10:00:00.000Z'),
  };

  const mockAdmin: UsuarioRecord = {
    ...mockLectorPendiente,
    id: '770e8400-e29b-41d4-a716-446655440099',
    matriculaOIdentificador: 'ADM-001',
    nombre: 'Carlos',
    apellidos: 'Ramírez',
    email: 'admin@bibliotk.edu.mx',
    rol: 'ADMIN',
    estado: 'ACTIVO',
  };

  const mockCredencialActiva: CredencialQrRecord = {
    id: '880e8400-e29b-41d4-a716-446655440011',
    usuarioId: mockLectorPendiente.id,
    qrTokenHash:
      '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08',
    estaActiva: true,
    fechaEmision: new Date('2026-11-02T12:00:00.000Z'),
    fechaExpiracion: new Date('2028-11-02T12:00:00.000Z'),
    updatedAt: new Date('2026-11-02T12:00:00.000Z'),
  };

  beforeEach(async () => {
    repository = {
      findById: jest.fn(),
      findByEmail: jest.fn(),
      findByMatricula: jest.fn(),
      createSolicitud: jest.fn(),
      findPaginated: jest.fn(),
      dictaminarEnTransaccion: jest.fn(),
      findExpedienteCredencialByUsuarioId: jest.fn(),
      findByQrTokenHash: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsuariosService,
        {
          provide: UsuariosRepository,
          useValue: repository,
        },
        {
          provide: CirculacionService,
          useValue: {
            obtenerEstadoCirculacion: jest.fn().mockResolvedValue({
              prestamosActivos: 0,
              cupoMaximo: 3,
              tieneMultasPendientes: false,
              montoMultasTotal: 0,
            }),
          },
        },
      ],
    }).compile();

    service = module.get<UsuariosService>(UsuariosService);
  });

  describe('crearSolicitud', () => {
    const solicitudDto: CrearSolicitudUsuarioDto = {
      matriculaOIdentificador: '202614098',
      nombre: 'María Fernanda',
      apellidos: 'González Rojas',
      email: 'mfernanda.gonzalez@universidad.edu.mx',
      password: 'Password#2026',
      telefono: '+525512345678',
      fotografiaUrl: 'https://storage.bibliotk.edu.mx/perfiles/202614098.webp',
      carreraOArea: 'Ingeniería en Sistemas Computacionales',
    };

    it('debe crear una solicitud en estado PENDIENTE con rol LECTOR y ocultar passwordHash', async () => {
      repository.findByEmail.mockResolvedValue(undefined);
      repository.findByMatricula.mockResolvedValue(undefined);
      repository.createSolicitud.mockResolvedValue(mockLectorPendiente);

      const result = await service.crearSolicitud(solicitudDto, {
        direccionIp: '203.0.113.10',
        userAgent: 'Mozilla/5.0',
      });

      expect(repository.findByEmail).toHaveBeenCalledWith(
        'mfernanda.gonzalez@universidad.edu.mx',
      );
      expect(repository.findByMatricula).toHaveBeenCalledWith('202614098');
      expect(repository.createSolicitud).toHaveBeenCalledTimes(1);

      const payloadInsertado = repository.createSolicitud.mock.calls[0][0];
      const metaInsertada = repository.createSolicitud.mock.calls[0][1];
      expect(payloadInsertado.rol).toBe('LECTOR');
      expect(payloadInsertado.estado).toBe('PENDIENTE');
      expect(metaInsertada).toEqual({
        direccionIp: '203.0.113.10',
        userAgent: 'Mozilla/5.0',
      });
      expect(
        await bcrypt.compare('Password#2026', payloadInsertado.passwordHash),
      ).toBe(true);
      expect('passwordHash' in result).toBe(false);
      expect(result.estado).toBe('PENDIENTE');
    });

    it('debe lanzar ConflictException si el email ya está registrado', async () => {
      repository.findByEmail.mockResolvedValue(mockLectorPendiente);

      await expect(service.crearSolicitud(solicitudDto)).rejects.toThrow(
        ConflictException,
      );
      expect(repository.createSolicitud).not.toHaveBeenCalled();
    });

    it('debe lanzar ConflictException si la matrícula ya está registrada', async () => {
      repository.findByEmail.mockResolvedValue(undefined);
      repository.findByMatricula.mockResolvedValue(mockLectorPendiente);

      await expect(service.crearSolicitud(solicitudDto)).rejects.toThrow(
        ConflictException,
      );
      expect(repository.createSolicitud).not.toHaveBeenCalled();
    });
  });

  describe('dictaminarUsuario', () => {
    const mockActorAdmin: AuthenticatedUser = {
      id: mockAdmin.id,
      email: mockAdmin.email,
      matriculaOIdentificador: mockAdmin.matriculaOIdentificador,
      rol: 'ADMIN',
    };

    const mockActorLector: AuthenticatedUser = {
      id: mockLectorPendiente.id,
      email: mockLectorPendiente.email,
      matriculaOIdentificador: mockLectorPendiente.matriculaOIdentificador,
      rol: 'LECTOR',
    };

    it('debe aprobar un usuario a ACTIVO usando el id del actor autenticado y generar un qrTokenHash de 64 caracteres hexadecimales', async () => {
      const usuarioActivo: UsuarioRecord = {
        ...mockLectorPendiente,
        estado: 'ACTIVO',
        aprobadoPorId: mockAdmin.id,
        fechaAprobacion: new Date(),
      };

      repository.findById.mockResolvedValueOnce(mockLectorPendiente);
      repository.dictaminarEnTransaccion.mockResolvedValue({
        usuario: usuarioActivo,
        credencialQr: mockCredencialActiva,
      });

      const dto: DictaminarUsuarioDto = {
        nuevoEstado: 'ACTIVO',
      };

      const result = await service.dictaminarUsuario(
        mockLectorPendiente.id,
        dto,
        mockActorAdmin,
      );

      expect(repository.dictaminarEnTransaccion).toHaveBeenCalledTimes(1);
      const txArgs = repository.dictaminarEnTransaccion.mock.calls[0][0];
      expect(txArgs.nuevoEstado).toBe('ACTIVO');
      expect(txArgs.aprobadoPorId).toBe(mockActorAdmin.id);
      expect(txArgs.rolAprobador).toBe('ADMIN');
      expect(txArgs.qrTokenHash).toMatch(/^[a-f0-9]{64}$/);
      expect(result.usuario.estado).toBe('ACTIVO');
      expect(result.credencialQr?.estaActiva).toBe(true);
    });

    it('debe lanzar BadRequestException si se rechaza o suspende sin motivoRechazoOSuspension', async () => {
      repository.findById.mockResolvedValueOnce(mockLectorPendiente);

      const dto: DictaminarUsuarioDto = {
        nuevoEstado: 'RECHAZADO',
        motivoRechazoOSuspension: '   ',
      };

      await expect(
        service.dictaminarUsuario(mockLectorPendiente.id, dto, mockActorAdmin),
      ).rejects.toThrow(BadRequestException);
      expect(repository.dictaminarEnTransaccion).not.toHaveBeenCalled();
    });

    it('debe lanzar ForbiddenException sin consultar repositorio si el actor autenticado tiene rol LECTOR', async () => {
      const dto: DictaminarUsuarioDto = {
        nuevoEstado: 'ACTIVO',
      };

      await expect(
        service.dictaminarUsuario(mockLectorPendiente.id, dto, mockActorLector),
      ).rejects.toThrow(ForbiddenException);
      expect(repository.findById).not.toHaveBeenCalled();
      expect(repository.dictaminarEnTransaccion).not.toHaveBeenCalled();
    });
  });

  describe('obtenerCredencialDigital', () => {
    const mockActorLector: AuthenticatedUser = {
      id: mockLectorPendiente.id,
      email: mockLectorPendiente.email,
      matriculaOIdentificador: mockLectorPendiente.matriculaOIdentificador,
      rol: 'LECTOR',
    };

    const mockOtroLector: AuthenticatedUser = {
      id: '990e8400-e29b-41d4-a716-446655440099',
      email: 'otro@universidad.edu.mx',
      matriculaOIdentificador: '202699999',
      rol: 'LECTOR',
    };

    const mockActorAdmin: AuthenticatedUser = {
      id: mockAdmin.id,
      email: mockAdmin.email,
      matriculaOIdentificador: mockAdmin.matriculaOIdentificador,
      rol: 'ADMIN',
    };

    const mockActorBibliotecario: AuthenticatedUser = {
      id: '660e8400-e29b-41d4-a716-446655440088',
      email: 'bibliotecario@bibliotk.edu.mx',
      matriculaOIdentificador: 'BIB-001',
      rol: 'BIBLIOTECARIO',
    };

    it('debe devolver el expediente y la credencial cuando el propietario está ACTIVO y su QR está activo', async () => {
      repository.findExpedienteCredencialByUsuarioId.mockResolvedValue({
        usuario: { ...mockLectorPendiente, estado: 'ACTIVO' },
        credencialQr: mockCredencialActiva,
      });

      const result = await service.obtenerCredencialDigital(
        mockLectorPendiente.id,
        mockActorLector,
      );

      expect(result.usuario.id).toBe(mockLectorPendiente.id);
      expect(result.credencialQr.qrTokenHash).toBe(
        mockCredencialActiva.qrTokenHash,
      );
    });

    it('debe permitir a ADMIN y BIBLIOTECARIO consultar la credencial de otro usuario', async () => {
      repository.findExpedienteCredencialByUsuarioId.mockResolvedValue({
        usuario: { ...mockLectorPendiente, estado: 'ACTIVO' },
        credencialQr: mockCredencialActiva,
      });

      const resAdmin = await service.obtenerCredencialDigital(
        mockLectorPendiente.id,
        mockActorAdmin,
      );
      const resBiblio = await service.obtenerCredencialDigital(
        mockLectorPendiente.id,
        mockActorBibliotecario,
      );

      expect(resAdmin.usuario.id).toBe(mockLectorPendiente.id);
      expect(resBiblio.usuario.id).toBe(mockLectorPendiente.id);
    });

    it('debe lanzar ForbiddenException sin consultar repositorio si un LECTOR solicita la credencial de otro usuario', async () => {
      await expect(
        service.obtenerCredencialDigital(
          mockLectorPendiente.id,
          mockOtroLector,
        ),
      ).rejects.toThrow(ForbiddenException);
      expect(
        repository.findExpedienteCredencialByUsuarioId,
      ).not.toHaveBeenCalled();
    });

    it('debe lanzar ForbiddenException si el usuario no está ACTIVO', async () => {
      repository.findExpedienteCredencialByUsuarioId.mockResolvedValue({
        usuario: mockLectorPendiente,
        credencialQr: null,
      });

      await expect(
        service.obtenerCredencialDigital(
          mockLectorPendiente.id,
          mockActorLector,
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('validarTokenQrMostrador', () => {
    it('debe validar exitosamente un token QR activo de un lector ACTIVO', async () => {
      repository.findByQrTokenHash.mockResolvedValue({
        usuario: { ...mockLectorPendiente, estado: 'ACTIVO' },
        credencialQr: mockCredencialActiva,
      });

      const result = await service.validarTokenQrMostrador(
        mockCredencialActiva.qrTokenHash,
      );

      expect(result.valido).toBe(true);
      expect(result.usuario.matriculaOIdentificador).toBe('202614098');
    });

    it('debe lanzar NotFoundException si el token QR no existe', async () => {
      repository.findByQrTokenHash.mockResolvedValue(undefined);

      await expect(
        service.validarTokenQrMostrador('token-inexistente'),
      ).rejects.toThrow(NotFoundException);
    });

    it('debe lanzar ForbiddenException si la credencial QR está desactivada', async () => {
      repository.findByQrTokenHash.mockResolvedValue({
        usuario: { ...mockLectorPendiente, estado: 'SUSPENDIDO' },
        credencialQr: { ...mockCredencialActiva, estaActiva: false },
      });

      await expect(
        service.validarTokenQrMostrador(mockCredencialActiva.qrTokenHash),
      ).rejects.toThrow(ForbiddenException);
    });
  });
});
