import { Test, type TestingModule } from '@nestjs/testing';
import type { CrearSolicitudUsuarioDto } from './dto/crear-solicitud-usuario.dto';
import type { DictaminarUsuarioDto } from './dto/dictaminar-usuario.dto';
import type {
  DictamenUsuarioResponseDto,
  ExpedienteCredencialQrDto,
  FiltroUsuariosDto,
  PaginatedUsuariosResponseDto,
  UsuarioPublicoDto,
  ValidacionQrMostradorDto,
} from './dto/filtro-usuarios.dto';
import { UsuariosController } from './usuarios.controller';
import { UsuariosService } from './usuarios.service';

describe('UsuariosController', () => {
  let controller: UsuariosController;
  let service: jest.Mocked<
    Pick<
      UsuariosService,
      | 'crearSolicitud'
      | 'listarUsuarios'
      | 'dictaminarUsuario'
      | 'obtenerCredencialDigital'
      | 'validarTokenQrMostrador'
    >
  >;

  const mockUsuarioPublico: UsuarioPublicoDto = {
    id: '550e8400-e29b-41d4-a716-446655440000',
    matriculaOIdentificador: '202614098',
    nombre: 'María Fernanda',
    apellidos: 'González Rojas',
    email: 'mfernanda.gonzalez@universidad.edu.mx',
    telefono: '+525512345678',
    fotografiaUrl: null,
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

  beforeEach(async () => {
    service = {
      crearSolicitud: jest.fn(),
      listarUsuarios: jest.fn(),
      dictaminarUsuario: jest.fn(),
      obtenerCredencialDigital: jest.fn(),
      validarTokenQrMostrador: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [UsuariosController],
      providers: [
        {
          provide: UsuariosService,
          useValue: service,
        },
      ],
    }).compile();

    controller = module.get<UsuariosController>(UsuariosController);
  });

  it('debe delegar POST /usuarios/solicitud a UsuariosService.crearSolicitud', async () => {
    const dto: CrearSolicitudUsuarioDto = {
      matriculaOIdentificador: '202614098',
      nombre: 'María Fernanda',
      apellidos: 'González Rojas',
      email: 'mfernanda.gonzalez@universidad.edu.mx',
      password: 'Password#2026',
    };
    service.crearSolicitud.mockResolvedValue(mockUsuarioPublico);

    const result = await controller.crearSolicitud(dto);

    expect(service.crearSolicitud).toHaveBeenCalledWith(dto);
    expect(result).toEqual(mockUsuarioPublico);
  });

  it('debe delegar GET /usuarios a UsuariosService.listarUsuarios', async () => {
    const filtro: FiltroUsuariosDto = {
      page: 1,
      limit: 10,
      estado: 'PENDIENTE',
    };
    const response: PaginatedUsuariosResponseDto = {
      data: [
        {
          ...mockUsuarioPublico,
          credencialQr: null,
          conMora: false,
          montoMora: 0,
        },
      ],
      meta: { page: 1, limit: 10, totalItems: 1, totalPages: 1 },
    };
    service.listarUsuarios.mockResolvedValue(response);

    const result = await controller.listarUsuarios(filtro);

    expect(service.listarUsuarios).toHaveBeenCalledWith(filtro);
    expect(result).toEqual(response);
  });

  it('debe delegar PATCH /usuarios/:id/dictaminar a UsuariosService.dictaminarUsuario', async () => {
    const dto: DictaminarUsuarioDto = {
      nuevoEstado: 'ACTIVO',
      aprobadoPorId: '770e8400-e29b-41d4-a716-446655440099',
    };
    const response: DictamenUsuarioResponseDto = {
      usuario: { ...mockUsuarioPublico, estado: 'ACTIVO' },
      credencialQr: {
        id: '880e8400-e29b-41d4-a716-446655440011',
        usuarioId: mockUsuarioPublico.id,
        qrTokenHash: 'hash64',
        estaActiva: true,
        fechaEmision: new Date(),
        fechaExpiracion: null,
        updatedAt: new Date(),
      },
    };
    service.dictaminarUsuario.mockResolvedValue(response);

    const result = await controller.dictaminarUsuario(
      { id: mockUsuarioPublico.id },
      dto,
    );

    expect(service.dictaminarUsuario).toHaveBeenCalledWith(
      mockUsuarioPublico.id,
      dto,
    );
    expect(result).toEqual(response);
  });

  it('debe delegar GET /usuarios/:id/credencial a UsuariosService.obtenerCredencialDigital', async () => {
    const response: ExpedienteCredencialQrDto = {
      usuario: { ...mockUsuarioPublico, estado: 'ACTIVO' },
      credencialQr: {
        id: '880e8400-e29b-41d4-a716-446655440011',
        usuarioId: mockUsuarioPublico.id,
        qrTokenHash: 'hash64',
        estaActiva: true,
        fechaEmision: new Date(),
        fechaExpiracion: null,
        updatedAt: new Date(),
      },
    };
    service.obtenerCredencialDigital.mockResolvedValue(response);

    const result = await controller.obtenerCredencialDigital({
      id: mockUsuarioPublico.id,
    });

    expect(service.obtenerCredencialDigital).toHaveBeenCalledWith(
      mockUsuarioPublico.id,
    );
    expect(result).toEqual(response);
  });

  it('debe delegar GET /usuarios/qr/:token a UsuariosService.validarTokenQrMostrador', async () => {
    const response: ValidacionQrMostradorDto = {
      valido: true,
      usuario: { ...mockUsuarioPublico, estado: 'ACTIVO' },
      credencialQr: {
        id: '880e8400-e29b-41d4-a716-446655440011',
        usuarioId: mockUsuarioPublico.id,
        qrTokenHash: 'hash64',
        estaActiva: true,
        fechaEmision: new Date(),
        fechaExpiracion: null,
        updatedAt: new Date(),
      },
    };
    service.validarTokenQrMostrador.mockResolvedValue(response);

    const result = await controller.validarTokenQrMostrador({
      token: 'hash64',
    });

    expect(service.validarTokenQrMostrador).toHaveBeenCalledWith('hash64');
    expect(result).toEqual(response);
  });
});
