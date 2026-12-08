import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import type { AuthenticatedUser } from '../../auth/interfaces/jwt-payload.interface';
import { SesionesService } from '../../auth/sesiones.service';
import {
  DEFAULT_USER_AVATAR_PLACEHOLDER,
  type CredencialQrRecord,
  type UsuarioRecord,
} from '../../database/schema/usuarios.schema';
import { CirculacionService } from '../circulacion/circulacion.service';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_USER_PHOTO_SIZE_BYTES,
} from '../storage/storage.constants';
import { StorageService } from '../storage/storage.service';
import type { CrearSolicitudUsuarioDto } from './dto/crear-solicitud-usuario.dto';
import type { DictaminarUsuarioDto } from './dto/dictaminar-usuario.dto';
import { RecaptchaService } from './recaptcha.service';
import { UsuariosRepository } from './repositories/usuarios.repository';
import { UsuariosService } from './usuarios.service';

describe('UsuariosService', () => {
  let service: UsuariosService;
  let recaptchaService: jest.Mocked<Pick<RecaptchaService, 'verifyToken'>>;
  let storageService: jest.Mocked<
    Pick<StorageService, 'uploadFile' | 'deleteFileByUrl'>
  >;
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
      | 'findPaginatedPersonal'
      | 'crearPersonalEnTransaccion'
      | 'actualizarPersonalEnTransaccion'
      | 'bajaPersonalEnTransaccion'
      | 'crearAlumnoEnTransaccion'
      | 'actualizarAlumnoEnTransaccion'
      | 'actualizarFotografiaEnTransaccion'
    >
  >;

  const mockLectorPendiente: UsuarioRecord = {
    id: '550e8400-e29b-41d4-a716-446655440000',
    matriculaOIdentificador: '202614098',
    nombre: 'María Fernanda',
    apellidos: 'González Rojas',
    email: 'mfernanda.gonzalez@universidad.edu.mx',
    passwordHash: '$2b$10$hashedPasswordMock',
    passwordActualizadoEn: null,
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
    aceptoTerminos: true,
    fechaConsentimientoDatos: new Date('2026-11-01T10:00:00.000Z'),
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

  let sesionesService: { revocarTodasDeUsuario: jest.Mock };

  beforeEach(async () => {
    sesionesService = {
      revocarTodasDeUsuario: jest.fn().mockResolvedValue(1),
    };

    recaptchaService = {
      verifyToken: jest.fn().mockResolvedValue(undefined),
    };

    storageService = {
      uploadFile: jest.fn(),
      deleteFileByUrl: jest.fn().mockResolvedValue(undefined),
    };

    repository = {
      findById: jest.fn(),
      findByEmail: jest.fn(),
      findByMatricula: jest.fn(),
      createSolicitud: jest.fn(),
      findPaginated: jest.fn(),
      dictaminarEnTransaccion: jest.fn(),
      findExpedienteCredencialByUsuarioId: jest.fn(),
      findByQrTokenHash: jest.fn(),
      findPaginatedPersonal: jest.fn(),
      crearPersonalEnTransaccion: jest.fn(),
      actualizarPersonalEnTransaccion: jest.fn(),
      bajaPersonalEnTransaccion: jest.fn(),
      crearAlumnoEnTransaccion: jest.fn(),
      actualizarAlumnoEnTransaccion: jest.fn(),
      actualizarFotografiaEnTransaccion: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsuariosService,
        {
          provide: UsuariosRepository,
          useValue: repository,
        },
        {
          provide: StorageService,
          useValue: storageService,
        },
        {
          provide: RecaptchaService,
          useValue: recaptchaService,
        },
        {
          provide: SesionesService,
          useValue: sesionesService,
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
      aceptaTerminos: true,
      recaptchaToken: 'valid-recaptcha-token',
    };

    it('debe crear una solicitud en estado PENDIENTE con rol LECTOR, registrar consentimiento y ocultar passwordHash', async () => {
      repository.findByEmail.mockResolvedValue(undefined);
      repository.findByMatricula.mockResolvedValue(undefined);
      repository.createSolicitud.mockResolvedValue(mockLectorPendiente);

      const result = await service.crearSolicitud(solicitudDto, {
        direccionIp: '203.0.113.10',
        userAgent: 'Mozilla/5.0',
      });

      expect(recaptchaService.verifyToken).toHaveBeenCalledWith(
        'valid-recaptcha-token',
        '203.0.113.10',
      );
      expect(repository.findByEmail).toHaveBeenCalledWith(
        'mfernanda.gonzalez@universidad.edu.mx',
      );
      expect(repository.findByMatricula).toHaveBeenCalledWith('202614098');
      expect(repository.createSolicitud).toHaveBeenCalledTimes(1);

      const payloadInsertado = repository.createSolicitud.mock.calls[0][0];
      const metaInsertada = repository.createSolicitud.mock.calls[0][1];
      expect(payloadInsertado.rol).toBe('LECTOR');
      expect(payloadInsertado.estado).toBe('PENDIENTE');
      expect(payloadInsertado.aceptoTerminos).toBe(true);
      expect(payloadInsertado.fechaConsentimientoDatos).toBeInstanceOf(Date);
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

    it('debe lanzar ForbiddenException y evitar consultar BD o crear solicitud cuando falla la verificación reCAPTCHA', async () => {
      recaptchaService.verifyToken.mockRejectedValueOnce(
        new ForbiddenException(
          'La verificación anti-bot (reCAPTCHA) falló o el token no es válido. Intente nuevamente.',
        ),
      );

      await expect(
        service.crearSolicitud(solicitudDto, {
          direccionIp: '203.0.113.10',
          userAgent: 'Mozilla/5.0',
        }),
      ).rejects.toThrow(ForbiddenException);

      expect(repository.findByEmail).not.toHaveBeenCalled();
      expect(repository.findByMatricula).not.toHaveBeenCalled();
      expect(repository.createSolicitud).not.toHaveBeenCalled();
    });

    it('debe lanzar BadRequestException si la contraseña de solicitud no cumple la política robusta', async () => {
      await expect(
        service.crearSolicitud({
          ...solicitudDto,
          password: 'password123',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(repository.findByEmail).not.toHaveBeenCalled();
      expect(repository.createSolicitud).not.toHaveBeenCalled();
    });

    it('debe lanzar BadRequestException si aceptaTerminos no es true', async () => {
      await expect(
        service.crearSolicitud({
          ...solicitudDto,
          aceptaTerminos: false,
        }),
      ).rejects.toThrow(BadRequestException);
      expect(repository.createSolicitud).not.toHaveBeenCalled();
    });

    it('debe devolver avatar placeholder por defecto cuando un registro legado carece de fotografía', async () => {
      repository.findByEmail.mockResolvedValue(undefined);
      repository.findByMatricula.mockResolvedValue(undefined);
      repository.createSolicitud.mockResolvedValue({
        ...mockLectorPendiente,
        fotografiaUrl: null,
      });

      const result = await service.crearSolicitud({
        ...solicitudDto,
        fotografiaUrl: null,
      });

      expect(result.fotografiaUrl).toBe(DEFAULT_USER_AVATAR_PLACEHOLDER);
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
      expect(sesionesService.revocarTodasDeUsuario).not.toHaveBeenCalled();
    });

    it('revoca todas las sesiones del usuario al suspenderlo o rechazarlo', async () => {
      repository.findById.mockResolvedValueOnce({
        ...mockLectorPendiente,
        estado: 'ACTIVO',
      });
      repository.dictaminarEnTransaccion.mockResolvedValue({
        usuario: { ...mockLectorPendiente, estado: 'SUSPENDIDO' },
        credencialQr: null,
      });

      await service.dictaminarUsuario(
        mockLectorPendiente.id,
        { nuevoEstado: 'SUSPENDIDO', motivoRechazoOSuspension: 'Adeudo.' },
        mockActorAdmin,
        { direccionIp: '10.0.0.5', userAgent: 'AdminPanel/1.0' },
      );

      expect(sesionesService.revocarTodasDeUsuario).toHaveBeenCalledWith(
        mockLectorPendiente.id,
        {
          actor: { id: mockActorAdmin.id, rol: 'ADMIN' },
          motivo: 'la cuenta pasó a estado SUSPENDIDO.',
          meta: { ip: '10.0.0.5', userAgent: 'AdminPanel/1.0' },
        },
      );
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

  describe('Gestión de personal (ADMIN)', () => {
    const actorAdmin: AuthenticatedUser = {
      id: mockAdmin.id,
      email: mockAdmin.email,
      matriculaOIdentificador: mockAdmin.matriculaOIdentificador,
      rol: 'ADMIN',
    };

    const actorBiblio: AuthenticatedUser = {
      id: '660e8400-e29b-41d4-a716-446655440088',
      email: 'biblio@bibliotk.edu.mx',
      matriculaOIdentificador: 'BIB-001',
      rol: 'BIBLIOTECARIO',
    };

    const mockPersonalBiblio: UsuarioRecord = {
      ...mockLectorPendiente,
      id: '660e8400-e29b-41d4-a716-446655440088',
      matriculaOIdentificador: 'BIB-001',
      email: 'biblio@bibliotk.edu.mx',
      rol: 'BIBLIOTECARIO',
      estado: 'ACTIVO',
    };

    it('debe crear una cuenta de personal BIBLIOTECARIO con contraseña hasheada y auditoría', async () => {
      repository.findByEmail.mockResolvedValue(undefined);
      repository.findByMatricula.mockResolvedValue(undefined);
      repository.crearPersonalEnTransaccion.mockResolvedValue(
        mockPersonalBiblio,
      );

      const created = await service.crearPersonal(
        {
          matriculaOIdentificador: 'BIB-001',
          nombre: 'Laura',
          apellidos: 'Mendoza',
          email: 'biblio@bibliotk.edu.mx',
          password: 'StaffPassword#2026',
          rol: 'BIBLIOTECARIO',
        },
        actorAdmin,
        { direccionIp: '10.0.0.10', userAgent: 'AdminPanel/1.0' },
      );

      expect(created.rol).toBe('BIBLIOTECARIO');
      expect('passwordHash' in created).toBe(false);
      expect(repository.crearPersonalEnTransaccion).toHaveBeenCalledWith(
        expect.objectContaining({
          rol: 'BIBLIOTECARIO',
          actorId: actorAdmin.id,
          direccionIp: '10.0.0.10',
          userAgent: 'AdminPanel/1.0',
        }),
      );
    });

    it('debe lanzar BadRequestException si se intenta crear personal con contraseña débil', async () => {
      await expect(
        service.crearPersonal(
          {
            matriculaOIdentificador: 'BIB-002',
            nombre: 'Laura',
            apellidos: 'Mendoza',
            email: 'biblio2@bibliotk.edu.mx',
            password: 'weakpassword',
            rol: 'BIBLIOTECARIO',
          },
          actorAdmin,
        ),
      ).rejects.toThrow(BadRequestException);
      expect(repository.crearPersonalEnTransaccion).not.toHaveBeenCalled();
    });

    it('debe rechazar con ForbiddenException si un BIBLIOTECARIO intenta crear personal', async () => {
      await expect(
        service.crearPersonal(
          {
            matriculaOIdentificador: 'BIB-002',
            nombre: 'Laura',
            apellidos: 'Mendoza',
            email: 'biblio2@bibliotk.edu.mx',
            password: 'StaffPassword#2026',
            rol: 'BIBLIOTECARIO',
          },
          actorBiblio,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('debe impedir que un ADMIN degrade o desactive su propia cuenta', async () => {
      repository.findById.mockResolvedValueOnce(mockAdmin);

      await expect(
        service.actualizarPersonal(
          mockAdmin.id,
          { rol: 'BIBLIOTECARIO' },
          actorAdmin,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('debe rechazar con BadRequestException si se intenta editar un LECTOR desde el endpoint de personal', async () => {
      repository.findById.mockResolvedValueOnce(mockLectorPendiente);

      await expect(
        service.actualizarPersonal(
          mockLectorPendiente.id,
          { estado: 'INACTIVO' },
          actorAdmin,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('debe permitir a un ADMIN actualizar estado/rol de otro miembro del personal y registrar cambio sensible', async () => {
      repository.findById.mockResolvedValueOnce(mockPersonalBiblio);
      repository.actualizarPersonalEnTransaccion.mockResolvedValueOnce({
        ...mockPersonalBiblio,
        rol: 'ADMIN',
        estado: 'ACTIVO',
      });

      const updated = await service.actualizarPersonal(
        mockPersonalBiblio.id,
        { rol: 'ADMIN' },
        actorAdmin,
        { direccionIp: '10.0.0.11', userAgent: 'AdminPanel/1.0' },
      );

      expect(updated.rol).toBe('ADMIN');
      expect(repository.actualizarPersonalEnTransaccion).toHaveBeenCalledWith(
        expect.objectContaining({
          usuarioId: mockPersonalBiblio.id,
          esCambioSensible: true,
          direccionIp: '10.0.0.11',
          userAgent: 'AdminPanel/1.0',
        }),
      );
    });

    it('debe impedir que un ADMIN se dé de baja a sí mismo', async () => {
      await expect(
        service.darDeBajaPersonal(mockAdmin.id, actorAdmin),
      ).rejects.toThrow(ForbiddenException);
    });

    it('revoca las sesiones del personal al suspenderlo, pero no al cambiarle el rol', async () => {
      repository.findById.mockResolvedValueOnce(mockPersonalBiblio);
      repository.actualizarPersonalEnTransaccion.mockResolvedValueOnce({
        ...mockPersonalBiblio,
        rol: 'ADMIN',
      });
      await service.actualizarPersonal(
        mockPersonalBiblio.id,
        { rol: 'ADMIN' },
        actorAdmin,
      );
      expect(sesionesService.revocarTodasDeUsuario).not.toHaveBeenCalled();

      repository.findById.mockResolvedValueOnce(mockPersonalBiblio);
      repository.actualizarPersonalEnTransaccion.mockResolvedValueOnce({
        ...mockPersonalBiblio,
        estado: 'SUSPENDIDO',
      });
      await service.actualizarPersonal(
        mockPersonalBiblio.id,
        { estado: 'SUSPENDIDO', motivoRechazoOSuspension: 'Revisión.' },
        actorAdmin,
      );
      expect(sesionesService.revocarTodasDeUsuario).toHaveBeenCalledWith(
        mockPersonalBiblio.id,
        expect.objectContaining({
          motivo: 'la cuenta pasó a estado SUSPENDIDO.',
        }),
      );
    });

    it('revoca las sesiones del personal dado de baja', async () => {
      repository.findById.mockResolvedValueOnce(mockPersonalBiblio);
      repository.bajaPersonalEnTransaccion.mockResolvedValueOnce({
        ...mockPersonalBiblio,
        estado: 'INACTIVO',
      });

      await service.darDeBajaPersonal(mockPersonalBiblio.id, actorAdmin);

      expect(sesionesService.revocarTodasDeUsuario).toHaveBeenCalledWith(
        mockPersonalBiblio.id,
        expect.objectContaining({
          motivo: 'la cuenta pasó a estado INACTIVO.',
        }),
      );
    });

    it('revocarSesionesUsuario cierra todas las sesiones y devuelve cuántas', async () => {
      repository.findById.mockResolvedValueOnce(mockPersonalBiblio);
      sesionesService.revocarTodasDeUsuario.mockResolvedValueOnce(3);

      await expect(
        service.revocarSesionesUsuario(mockPersonalBiblio.id, actorAdmin),
      ).resolves.toEqual({ revocadas: 3 });
      expect(sesionesService.revocarTodasDeUsuario).toHaveBeenCalledWith(
        mockPersonalBiblio.id,
        expect.objectContaining({
          actor: { id: actorAdmin.id, rol: 'ADMIN' },
          motivo: 'cierre forzado por un administrador.',
        }),
      );
    });

    it('revocarSesionesUsuario responde 404 si el usuario no existe', async () => {
      repository.findById.mockResolvedValueOnce(undefined);

      await expect(
        service.revocarSesionesUsuario(mockPersonalBiblio.id, actorAdmin),
      ).rejects.toThrow(NotFoundException);
      expect(sesionesService.revocarTodasDeUsuario).not.toHaveBeenCalled();
    });
  });

  describe('fotografías de usuarios (MinIO / S3)', () => {
    const actorAdmin: AuthenticatedUser = {
      id: mockAdmin.id,
      email: mockAdmin.email,
      matriculaOIdentificador: mockAdmin.matriculaOIdentificador,
      rol: 'ADMIN',
    };

    const mockFile = {
      fieldname: 'foto',
      originalname: 'carnet.webp',
      mimetype: 'image/webp',
      size: 1024,
      buffer: Buffer.from('RIFF\x24\x00\x00\x00WEBPVP8 ', 'latin1'),
    } as Express.Multer.File;

    it('subirFotografiaSolicitud debe delegar a StorageService en la carpeta usuarios y rechazar si falta archivo', async () => {
      await expect(service.subirFotografiaSolicitud(undefined)).rejects.toThrow(
        BadRequestException,
      );

      storageService.uploadFile.mockResolvedValueOnce({
        key: 'usuarios/abc.webp',
        url: '/uploads/usuarios/abc.webp',
        mimeType: 'image/webp',
        size: 1024,
      });

      const uploaded = await service.subirFotografiaSolicitud(mockFile);

      expect(storageService.uploadFile).toHaveBeenCalledWith({
        file: mockFile,
        folder: 'usuarios',
        allowedMimeTypes: ALLOWED_IMAGE_MIME_TYPES,
        maxSizeBytes: MAX_USER_PHOTO_SIZE_BYTES,
      });
      expect(uploaded.url).toBe('/uploads/usuarios/abc.webp');
    });

    it('actualizarFotografiaUsuario debe guardar la nueva URL, eliminar la anterior en /uploads/ y hacer rollback si falla BD', async () => {
      const usuarioConFotoPrevia: UsuarioRecord = {
        ...mockLectorPendiente,
        fotografiaUrl: '/uploads/usuarios/anterior.webp',
      };
      repository.findById.mockResolvedValueOnce(usuarioConFotoPrevia);
      storageService.uploadFile.mockResolvedValueOnce({
        key: 'usuarios/nueva.webp',
        url: '/uploads/usuarios/nueva.webp',
        mimeType: 'image/webp',
        size: 1024,
      });
      repository.actualizarFotografiaEnTransaccion.mockResolvedValueOnce({
        ...usuarioConFotoPrevia,
        fotografiaUrl: '/uploads/usuarios/nueva.webp',
      });

      const updated = await service.actualizarFotografiaUsuario(
        usuarioConFotoPrevia.id,
        mockFile,
        actorAdmin,
        { direccionIp: '10.0.0.5', userAgent: 'Jest' },
      );

      expect(updated.fotografiaUrl).toBe('/uploads/usuarios/nueva.webp');
      expect(storageService.deleteFileByUrl).toHaveBeenCalledWith(
        '/uploads/usuarios/anterior.webp',
      );

      repository.findById.mockResolvedValueOnce(usuarioConFotoPrevia);
      storageService.uploadFile.mockResolvedValueOnce({
        key: 'usuarios/fallida.webp',
        url: '/uploads/usuarios/fallida.webp',
        mimeType: 'image/webp',
        size: 1024,
      });
      repository.actualizarFotografiaEnTransaccion.mockRejectedValueOnce(
        new Error('DB failure'),
      );

      await expect(
        service.actualizarFotografiaUsuario(
          usuarioConFotoPrevia.id,
          mockFile,
          actorAdmin,
        ),
      ).rejects.toThrow('DB failure');

      expect(storageService.deleteFileByUrl).toHaveBeenCalledWith(
        '/uploads/usuarios/fallida.webp',
      );
    });
  });

  describe('crearAlumno y actualizarAlumno', () => {
    const actorAdmin: AuthenticatedUser = {
      id: mockAdmin.id,
      email: mockAdmin.email,
      matriculaOIdentificador: mockAdmin.matriculaOIdentificador,
      rol: 'ADMIN',
    };

    const futureIso = new Date(Date.now() + 86_400_000 * 90).toISOString();
    const pastIso = new Date(Date.now() - 86_400_000).toISOString();

    it('debe rechazar crearAlumno con BadRequestException si falta password o es débil (sin usar matrícula como fallback)', async () => {
      await expect(
        service.crearAlumno(
          {
            matriculaOIdentificador: '202614098',
            nombre: 'María Fernanda',
            apellidos: 'González Rojas',
            email: 'mfernanda@universidad.edu.mx',
            password: '',
          },
          actorAdmin,
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.crearAlumno(
          {
            matriculaOIdentificador: '202614098',
            nombre: 'María Fernanda',
            apellidos: 'González Rojas',
            email: 'mfernanda@universidad.edu.mx',
            password: 'Password123',
          },
          actorAdmin,
        ),
      ).rejects.toThrow(BadRequestException);

      expect(repository.crearAlumnoEnTransaccion).not.toHaveBeenCalled();
    });

    it('debe rechazar crearAlumno con BadRequestException si limiteLibros, diasPrestamo o fechaExpiracionCredencial están fuera de rango', async () => {
      const baseAlumno = {
        matriculaOIdentificador: '202614098',
        nombre: 'María Fernanda',
        apellidos: 'González Rojas',
        email: 'mfernanda@universidad.edu.mx',
        password: 'AlumnoPass#2026',
      };

      await expect(
        service.crearAlumno({ ...baseAlumno, limiteLibros: 11 }, actorAdmin),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.crearAlumno({ ...baseAlumno, limiteLibros: -1 }, actorAdmin),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.crearAlumno({ ...baseAlumno, diasPrestamo: 0 }, actorAdmin),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.crearAlumno({ ...baseAlumno, diasPrestamo: 31 }, actorAdmin),
      ).rejects.toThrow(BadRequestException);

      repository.findByEmail.mockResolvedValue(undefined);
      repository.findByMatricula.mockResolvedValue(undefined);

      await expect(
        service.crearAlumno(
          { ...baseAlumno, fechaExpiracionCredencial: pastIso },
          actorAdmin,
        ),
      ).rejects.toThrow(BadRequestException);

      expect(repository.crearAlumnoEnTransaccion).not.toHaveBeenCalled();
    });

    it('debe crear el alumno con contraseña explícita hasheada y valores límite válidos (10 libros / 30 días / fecha futura)', async () => {
      repository.findByEmail.mockResolvedValue(undefined);
      repository.findByMatricula.mockResolvedValue(undefined);
      repository.crearAlumnoEnTransaccion.mockResolvedValue({
        usuario: {
          ...mockLectorPendiente,
          estado: 'ACTIVO',
          limiteLibros: 10,
          diasPrestamo: 30,
        },
        credencialQr: mockCredencialActiva,
      });

      const created = await service.crearAlumno(
        {
          matriculaOIdentificador: '202614098',
          nombre: 'María Fernanda',
          apellidos: 'González Rojas',
          email: 'mfernanda@universidad.edu.mx',
          password: 'AlumnoPass#2026',
          limiteLibros: 10,
          diasPrestamo: 30,
          fechaExpiracionCredencial: futureIso,
        },
        actorAdmin,
      );

      expect(created.usuario.limiteLibros).toBe(10);
      expect(created.usuario.diasPrestamo).toBe(30);
      const txPayload = repository.crearAlumnoEnTransaccion.mock.calls[0][0];
      expect(
        await bcrypt.compare('AlumnoPass#2026', txPayload.passwordHash),
      ).toBe(true);
      expect(await bcrypt.compare('202614098', txPayload.passwordHash)).toBe(
        false,
      );
    });

    it('debe permitir actualizarAlumno sin password y rechazar si se envía password débil o topes inválidos', async () => {
      repository.findById.mockResolvedValue({
        ...mockLectorPendiente,
        estado: 'ACTIVO',
      });
      repository.actualizarAlumnoEnTransaccion.mockResolvedValue({
        ...mockLectorPendiente,
        estado: 'ACTIVO',
        nombre: 'María Fernanda Actualizada',
      });

      const updated = await service.actualizarAlumno(
        mockLectorPendiente.id,
        { nombre: 'María Fernanda Actualizada' },
        actorAdmin,
      );

      expect(updated.nombre).toBe('María Fernanda Actualizada');

      repository.findById.mockResolvedValue({
        ...mockLectorPendiente,
        estado: 'ACTIVO',
      });
      await expect(
        service.actualizarAlumno(
          mockLectorPendiente.id,
          { password: 'weak' },
          actorAdmin,
        ),
      ).rejects.toThrow(BadRequestException);

      repository.findById.mockResolvedValue({
        ...mockLectorPendiente,
        estado: 'ACTIVO',
      });
      await expect(
        service.actualizarAlumno(
          mockLectorPendiente.id,
          { limiteLibros: 11 },
          actorAdmin,
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('listarPersonal', () => {
    it('debe exponer el estado MFA y ocultar bloqueadoHasta expirado', async () => {
      const futuroBloqueo = new Date(Date.now() + 15 * 60_000);
      const pasadoBloqueo = new Date(Date.now() - 60_000);
      const fechaActivacion = new Date('2026-11-15T18:30:00.000Z');

      const mockBiblio: UsuarioRecord = {
        ...mockAdmin,
        id: '880e8400-e29b-41d4-a716-446655440055',
        matriculaOIdentificador: 'BIB-001',
        email: 'bib@bibliotk.edu.mx',
        rol: 'BIBLIOTECARIO',
      };

      repository.findPaginatedPersonal.mockResolvedValue({
        items: [
          {
            usuario: mockBiblio,
            mfaHabilitado: true,
            mfaBloqueadoHasta: futuroBloqueo,
            mfaFechaActivacion: fechaActivacion,
          },
          {
            usuario: mockAdmin,
            mfaHabilitado: false,
            mfaBloqueadoHasta: pasadoBloqueo,
            mfaFechaActivacion: null,
          },
        ],
        totalItems: 2,
      });

      const res = await service.listarPersonal({ page: 1, limit: 10 });

      expect(res.meta.totalItems).toBe(2);
      expect(res.data).toHaveLength(2);
      expect(res.data[0].mfa).toEqual({
        habilitado: true,
        bloqueadoHasta: futuroBloqueo.toISOString(),
        fechaActivacion: fechaActivacion.toISOString(),
      });
      expect(res.data[1].mfa).toEqual({
        habilitado: false,
        bloqueadoHasta: null,
        fechaActivacion: null,
      });
    });
  });
});
