import { Test, type TestingModule } from '@nestjs/testing';
import type { Request } from 'express';
import { AuthService } from '../auth.service';
import type { LoginResponseDto } from '../dto/login-response.dto';
import type { AuthenticatedUser } from '../interfaces/jwt-payload.interface';
import type { MfaActivarResponseDto } from './dto/mfa-activar-response.dto';
import type {
  MfaEstadoResponseDto,
  MfaSetupResponseDto,
  MfaStepUpResponseDto,
} from './dto/mfa-responses.dto';
import { MfaGuard } from './guards/mfa.guard';
import { MfaTokenGuard } from './guards/mfa-token.guard';
import { MfaController } from './mfa.controller';
import { MfaService } from './mfa.service';

describe('MfaController', () => {
  let controller: MfaController;
  let authService: jest.Mocked<
    Pick<AuthService, 'activateMfa' | 'loginWithMfa'>
  >;
  let mfaService: jest.Mocked<
    Pick<
      MfaService,
      | 'obtenerEstado'
      | 'iniciarEnrolamiento'
      | 'emitirPruebaStepUp'
      | 'regenerarCodigosRespaldo'
      | 'reiniciarParaUsuario'
    >
  >;

  const user: AuthenticatedUser = {
    id: '550e8400-e29b-41d4-a716-446655440000',
    email: 'admin@bibliotk.utt.edu.mx',
    matriculaOIdentificador: 'ADM-0001',
    rol: 'ADMIN',
  };

  const mockReq = {
    ip: '127.0.0.1',
    headers: { 'user-agent': 'JestAgent' },
  } as unknown as Request;

  beforeEach(async () => {
    authService = {
      activateMfa: jest.fn(),
      loginWithMfa: jest.fn(),
    };
    mfaService = {
      obtenerEstado: jest.fn(),
      iniciarEnrolamiento: jest.fn(),
      emitirPruebaStepUp: jest.fn(),
      regenerarCodigosRespaldo: jest.fn(),
      reiniciarParaUsuario: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [MfaController],
      providers: [
        { provide: AuthService, useValue: authService },
        { provide: MfaService, useValue: mfaService },
      ],
    })
      .overrideGuard(MfaTokenGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(MfaGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<MfaController>(MfaController);
  });

  it('debe delegar estado() en MfaService.obtenerEstado', async () => {
    const estadoDto: MfaEstadoResponseDto = {
      habilitado: true,
      obligatorio: true,
      aplicaARol: true,
      fechaActivacion: '2026-12-03T17:00:00.000Z',
      codigosRespaldoRestantes: 8,
    };
    mfaService.obtenerEstado.mockResolvedValue(estadoDto);

    await expect(controller.estado(user)).resolves.toEqual(estadoDto);
    expect(mfaService.obtenerEstado).toHaveBeenCalledWith({
      id: user.id,
      rol: user.rol,
    });
  });

  it('debe delegar setup() en MfaService.iniciarEnrolamiento', async () => {
    const setupDto: MfaSetupResponseDto = {
      otpauthUri: 'otpauth://totp/Biblio-TK:admin?secret=ABC',
      secretoBase32: 'ABC',
    };
    mfaService.iniciarEnrolamiento.mockResolvedValue(setupDto);

    await expect(controller.setup(user)).resolves.toEqual(setupDto);
    expect(mfaService.iniciarEnrolamiento).toHaveBeenCalledWith(user.id);
  });

  it('debe delegar activate() en AuthService.activateMfa con metadatos', async () => {
    const activated: MfaActivarResponseDto = {
      accessToken: 'jwt',
      tokenType: 'Bearer',
      expiresIn: 28800,
      codigosRespaldo: ['ABCDE-12345'],
    };
    authService.activateMfa.mockResolvedValue(activated);

    await expect(
      controller.activate(user, { codigo: '123456' }, mockReq),
    ).resolves.toEqual(activated);
    expect(authService.activateMfa).toHaveBeenCalledWith(user.id, '123456', {
      ip: '127.0.0.1',
      userAgent: 'JestAgent',
    });
  });

  it('debe delegar login() en AuthService.loginWithMfa con metadatos', async () => {
    const loginRes: LoginResponseDto = {
      accessToken: 'jwt',
      tokenType: 'Bearer',
      expiresIn: 28800,
    };
    authService.loginWithMfa.mockResolvedValue(loginRes);

    await expect(
      controller.login(user, { codigo: '123456' }, mockReq),
    ).resolves.toEqual(loginRes);
    expect(authService.loginWithMfa).toHaveBeenCalledWith(
      user.id,
      { codigo: '123456' },
      { ip: '127.0.0.1', userAgent: 'JestAgent' },
    );
  });

  it('debe delegar stepUp() en MfaService.emitirPruebaStepUp', async () => {
    const stepUpRes: MfaStepUpResponseDto = {
      mfaProof: 'proof-jwt',
      expiresIn: 300,
    };
    mfaService.emitirPruebaStepUp.mockResolvedValue(stepUpRes);

    await expect(
      controller.stepUp(
        user,
        { codigo: '123456', accion: 'MULTA_CONDONAR', recursoId: 'm-1' },
        mockReq,
      ),
    ).resolves.toEqual(stepUpRes);
    expect(mfaService.emitirPruebaStepUp).toHaveBeenCalledWith(
      { id: user.id, rol: user.rol },
      { codigo: '123456', accion: 'MULTA_CONDONAR', recursoId: 'm-1' },
      { ip: '127.0.0.1', userAgent: 'JestAgent' },
    );
  });

  it('debe delegar regenerarCodigos() en MfaService.regenerarCodigosRespaldo', async () => {
    mfaService.regenerarCodigosRespaldo.mockResolvedValue(['AAAAA-BBBBB']);

    await expect(controller.regenerarCodigos(user, mockReq)).resolves.toEqual({
      codigosRespaldo: ['AAAAA-BBBBB'],
    });
    expect(mfaService.regenerarCodigosRespaldo).toHaveBeenCalledWith(user.id, {
      ip: '127.0.0.1',
      userAgent: 'JestAgent',
    });
  });

  it('debe delegar resetUsuario() en MfaService.reiniciarParaUsuario', async () => {
    const objetivoId = '11111111-1111-4111-8111-111111111111';
    mfaService.reiniciarParaUsuario.mockResolvedValue({
      usuarioId: objetivoId,
      reiniciado: true,
    });

    await expect(
      controller.resetUsuario(objetivoId, user, mockReq),
    ).resolves.toEqual({ usuarioId: objetivoId, reiniciado: true });
    expect(mfaService.reiniciarParaUsuario).toHaveBeenCalledWith(
      objetivoId,
      { id: user.id, rol: user.rol },
      { ip: '127.0.0.1', userAgent: 'JestAgent' },
    );
  });
});
