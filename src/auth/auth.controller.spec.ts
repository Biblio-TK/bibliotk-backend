import { Test, type TestingModule } from '@nestjs/testing';
import type { Request } from 'express';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import type { LoginResponseDto } from './dto/login-response.dto';
import type { UserProfileDto } from './dto/user-profile.dto';
import type { AuthenticatedUser } from './interfaces/jwt-payload.interface';
import { MfaGuard } from './mfa/guards/mfa.guard';
import { PreguntaSeguridadService } from './pregunta-seguridad.service';
import { SesionesService } from './sesiones.service';

describe('AuthController', () => {
  let controller: AuthController;
  let authService: jest.Mocked<
    Pick<
      AuthService,
      | 'login'
      | 'getProfile'
      | 'solicitarRecuperacionPassword'
      | 'restablecerPassword'
    >
  >;
  let sesionesService: jest.Mocked<
    Pick<SesionesService, 'listar' | 'cerrar' | 'cerrarOtras' | 'logout'>
  >;
  let preguntaSeguridadService: jest.Mocked<
    Pick<
      PreguntaSeguridadService,
      | 'obtenerEstado'
      | 'configurar'
      | 'obtenerPreguntaRecuperacion'
      | 'verificarRespuesta'
    >
  >;

  const actor: AuthenticatedUser = {
    id: '550e8400-e29b-41d4-a716-446655440000',
    email: 'admin@bibliotk.utt.edu.mx',
    matriculaOIdentificador: 'ADM-0001',
    rol: 'ADMIN',
    sesionId: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  };
  const reqSesiones = {
    ip: '198.51.100.20',
    headers: { 'user-agent': 'TestAgent' },
  } as unknown as Request;

  const mockUserProfile: UserProfileDto = {
    id: '550e8400-e29b-41d4-a716-446655440000',
    matriculaOIdentificador: 'ADM-0001',
    nombre: 'Administrador',
    apellidos: 'General del Sistema',
    email: 'admin@bibliotk.utt.edu.mx',
    telefono: '8711000001',
    fotografiaUrl: null,
    carreraOArea: 'Dirección de Tecnologías de la Información',
    rol: 'ADMIN',
    estado: 'ACTIVO',
    limiteLibros: 10,
    diasPrestamo: 30,
    ultimoAcceso: '2026-11-02T18:00:00.000Z',
  };

  beforeEach(async () => {
    authService = {
      login: jest.fn(),
      getProfile: jest.fn(),
      solicitarRecuperacionPassword: jest.fn(),
      restablecerPassword: jest.fn(),
    };

    sesionesService = {
      listar: jest.fn(),
      cerrar: jest.fn().mockResolvedValue(undefined),
      cerrarOtras: jest.fn(),
      logout: jest.fn().mockResolvedValue(undefined),
    };

    preguntaSeguridadService = {
      obtenerEstado: jest.fn(),
      configurar: jest.fn(),
      obtenerPreguntaRecuperacion: jest.fn(),
      verificarRespuesta: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: authService },
        { provide: SesionesService, useValue: sesionesService },
        {
          provide: PreguntaSeguridadService,
          useValue: preguntaSeguridadService,
        },
      ],
    })
      .overrideGuard(MfaGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<AuthController>(AuthController);
  });

  it('debe delegar login() en AuthService', async () => {
    const mockResponse: LoginResponseDto = {
      accessToken: 'jwt-token',
      tokenType: 'Bearer',
      expiresIn: 28800,
      user: mockUserProfile,
    };
    authService.login.mockResolvedValue(mockResponse);

    const dto = {
      identifier: 'admin@bibliotk.utt.edu.mx',
      password: 'AdminBiblio2026!',
    };
    const mockReq = {
      ip: '127.0.0.1',
      headers: { 'user-agent': 'TestAgent' },
    } as unknown as Request;

    const result = await controller.login(dto, mockReq);

    expect(result).toEqual(mockResponse);
    expect(authService.login).toHaveBeenCalledWith(dto, {
      ip: '127.0.0.1',
      userAgent: 'TestAgent',
    });
  });

  it('debe delegar getProfile() en AuthService con el id del usuario autenticado', async () => {
    authService.getProfile.mockResolvedValue(mockUserProfile);

    const result = await controller.getProfile({
      id: mockUserProfile.id,
      email: mockUserProfile.email,
      matriculaOIdentificador: mockUserProfile.matriculaOIdentificador,
      rol: mockUserProfile.rol,
    });

    expect(result).toEqual(mockUserProfile);
    expect(authService.getProfile).toHaveBeenCalledWith(mockUserProfile.id);
  });

  it('debe delegar solicitarRecuperacionPassword() con metadatos HTTP', async () => {
    const response = { message: 'Solicitud procesada.' };
    authService.solicitarRecuperacionPassword.mockResolvedValue(response);

    const dto = { email: 'lector@bibliotk.utt.edu.mx' };
    const mockReq = {
      ip: '198.51.100.10',
      headers: { 'user-agent': 'TestAgent' },
    } as unknown as Request;

    const result = await controller.solicitarRecuperacionPassword(dto, mockReq);

    expect(result).toEqual(response);
    expect(authService.solicitarRecuperacionPassword).toHaveBeenCalledWith(
      dto,
      {
        ip: '198.51.100.10',
        userAgent: 'TestAgent',
      },
    );
  });

  it('debe delegar restablecerPassword() con metadatos HTTP', async () => {
    const response = { message: 'Contraseña restablecida.' };
    authService.restablecerPassword.mockResolvedValue(response);

    const dto = { token: 'tok-123', nuevaPassword: 'NuevaClave#2026' };
    const mockReq = {
      ip: '198.51.100.11',
      headers: { 'user-agent': 'TestAgent' },
    } as unknown as Request;

    const result = await controller.restablecerPassword(dto, mockReq);

    expect(result).toEqual(response);
    expect(authService.restablecerPassword).toHaveBeenCalledWith(dto, {
      ip: '198.51.100.11',
      userAgent: 'TestAgent',
    });
  });

  it('delega el listado de sesiones con el usuario autenticado', async () => {
    sesionesService.listar.mockResolvedValue([]);

    await expect(controller.listarSesiones(actor)).resolves.toEqual([]);
    expect(sesionesService.listar).toHaveBeenCalledWith(actor);
  });

  it('delega cerrar una sesión por id con metadatos HTTP', async () => {
    const id = '9b2a8f4e-1c3d-4e5f-8a9b-0c1d2e3f4a5b';

    await controller.cerrarSesion({ id }, actor, reqSesiones);

    expect(sesionesService.cerrar).toHaveBeenCalledWith(actor, id, {
      ip: '198.51.100.20',
      userAgent: 'TestAgent',
    });
  });

  it('delega cerrar las demás sesiones y devuelve cuántas cerró', async () => {
    sesionesService.cerrarOtras.mockResolvedValue({ revocadas: 3 });

    await expect(
      controller.cerrarOtrasSesiones(actor, reqSesiones),
    ).resolves.toEqual({ revocadas: 3 });
  });

  describe('pregunta de seguridad', () => {
    const pregunta = '¿Cómo se llamaba tu primera mascota?';

    it('delega la consulta de la pregunta propia', async () => {
      const estado = { configurada: true, pregunta, catalogo: [pregunta] };
      preguntaSeguridadService.obtenerEstado.mockResolvedValue(estado);

      await expect(controller.obtenerPreguntaSeguridad(actor)).resolves.toBe(
        estado,
      );
      expect(preguntaSeguridadService.obtenerEstado).toHaveBeenCalledWith(
        actor,
      );
    });

    it('delega configurar la pregunta con metadatos HTTP', async () => {
      const dto = {
        pregunta,
        respuesta: 'Firulais',
        passwordActual: 'AdminBiblio2026!',
      };

      await controller.configurarPreguntaSeguridad(dto, actor, reqSesiones);

      expect(preguntaSeguridadService.configurar).toHaveBeenCalledWith(
        actor,
        dto,
        { ip: '198.51.100.20', userAgent: 'TestAgent' },
      );
    });

    it('delega obtener la pregunta de recuperación', async () => {
      preguntaSeguridadService.obtenerPreguntaRecuperacion.mockResolvedValue({
        pregunta,
      });

      await expect(
        controller.obtenerPreguntaRecuperacion({ identifier: '20260001' }),
      ).resolves.toEqual({ pregunta });
    });

    it('delega verificar la respuesta y devuelve el token', async () => {
      const dto = { identifier: '20260001', respuesta: 'firulais' };
      preguntaSeguridadService.verificarRespuesta.mockResolvedValue({
        token: 'abc',
        expiresIn: 600,
      });

      await expect(
        controller.verificarPreguntaRecuperacion(dto, reqSesiones),
      ).resolves.toEqual({ token: 'abc', expiresIn: 600 });
      expect(preguntaSeguridadService.verificarRespuesta).toHaveBeenCalledWith(
        dto,
        { ip: '198.51.100.20', userAgent: 'TestAgent' },
      );
    });
  });

  it('delega logout en la sesión actual', async () => {
    await controller.logout(actor, reqSesiones);

    expect(sesionesService.logout).toHaveBeenCalledWith(actor, {
      ip: '198.51.100.20',
      userAgent: 'TestAgent',
    });
  });
});
