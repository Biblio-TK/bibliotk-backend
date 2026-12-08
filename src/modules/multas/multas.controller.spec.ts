import { MfaGuard } from '../../auth/mfa/guards/mfa.guard';
import { MfaService } from '../../auth/mfa/mfa.service';
import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import type { JwtPayload } from '../../auth/interfaces/jwt-payload.interface';
import { SesionesService } from '../../auth/sesiones.service';
import { JwtStrategy } from '../../auth/strategies/jwt.strategy';
import type { RolUsuario } from '../../database/schema/usuarios.schema';
import { UsersRepository } from '../../users/users.repository';
import { MultasController } from './multas.controller';
import { MultasService } from './multas.service';
import {
  MultasRepository,
  type MultaDetalladaRow,
} from './repositories/multas.repository';

const TEST_JWT_SECRET = 'test-secret-bibliotk-jwt-123456';

describe('MultasController (Anti-spoofing de operador)', () => {
  let app: INestApplication<App>;
  let jwtService: JwtService;

  let registrarSancionMaterialEnTransaccionMock: jest.Mock;
  let pagarMultaEfectivoEnTransaccionMock: jest.Mock;
  let condonarMultaEnTransaccionMock: jest.Mock;
  let actualizarConfiguracionEnTransaccionMock: jest.Mock;

  const multaId = '880e8400-e29b-41d4-a716-446655440003';
  const prestamoId = '770e8400-e29b-41d4-a716-446655440002';

  const usuarioBibliotecario = {
    id: '660e8400-e29b-41d4-a716-446655440088',
    email: 'bibliotecario@bibliotk.edu.mx',
    matriculaOIdentificador: 'BIB-001',
    rol: 'BIBLIOTECARIO' as RolUsuario,
    estado: 'ACTIVO' as const,
  };

  const usuarioAdmin = {
    id: '770e8400-e29b-41d4-a716-446655440099',
    email: 'admin@bibliotk.edu.mx',
    matriculaOIdentificador: 'ADM-001',
    rol: 'ADMIN' as RolUsuario,
    estado: 'ACTIVO' as const,
  };

  const otroOperadorId = '99999999-9999-4999-8999-999999999999';

  const usuariosPorId: Record<string, typeof usuarioBibliotecario> = {
    [usuarioBibliotecario.id]: usuarioBibliotecario,
    [usuarioAdmin.id]: usuarioAdmin,
  };

  const baseMultaRow: MultaDetalladaRow = {
    multa: {
      id: multaId,
      prestamoId,
      usuarioId: '550e8400-e29b-41d4-a716-446655440000',
      motivo: 'RETRASO',
      diasRetraso: 3,
      monto: '45.00',
      estado: 'PENDIENTE',
      gestionadaPorId: null,
      folioReciboEfectivo: null,
      justificacionCondonacion: null,
      fechaResolucion: null,
      createdAt: new Date('2026-11-17T10:00:00.000Z'),
      updatedAt: new Date('2026-11-17T10:00:00.000Z'),
    },
    lector: {
      id: '550e8400-e29b-41d4-a716-446655440000',
      nombre: 'Carlos',
      apellidos: 'Ramírez',
      matriculaOIdentificador: '20260001',
      email: 'lector@bibliotk.edu.mx',
    },
    prestamo: {
      id: prestamoId,
      estado: 'VENCIDO',
      fechaPrestamo: new Date('2026-11-01T10:00:00.000Z'),
      fechaLimite: new Date('2026-11-14T10:00:00.000Z'),
      fechaDevolucionReal: null,
    },
    material: {
      ejemplarId: '660e8400-e29b-41d4-a716-446655440001',
      codigoInventario: 'BTK-2026-CC0001',
      signaturaTopografica: 'GENERAL',
      libroId: '990e8400-e29b-41d4-a716-446655440004',
      titulo: 'Clean Code',
      isbn: '9780132350884',
    },
  };

  const crearToken = (user: typeof usuarioBibliotecario): string => {
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      matricula: user.matriculaOIdentificador,
      rol: user.rol,
    };
    return jwtService.sign(payload);
  };

  beforeAll(async () => {
    registrarSancionMaterialEnTransaccionMock = jest.fn(() =>
      Promise.resolve({
        ...baseMultaRow.multa,
        motivo: 'DANO_MATERIAL',
        monto: '250.00',
        gestionadaPorId: usuarioBibliotecario.id,
      }),
    );
    pagarMultaEfectivoEnTransaccionMock = jest.fn(() =>
      Promise.resolve({
        ...baseMultaRow.multa,
        estado: 'PAGADA_EFECTIVO',
        gestionadaPorId: usuarioBibliotecario.id,
      }),
    );
    condonarMultaEnTransaccionMock = jest.fn(() =>
      Promise.resolve({
        ...baseMultaRow.multa,
        estado: 'CONDONADA',
        gestionadaPorId: usuarioBibliotecario.id,
      }),
    );
    actualizarConfiguracionEnTransaccionMock = jest.fn(
      (input: {
        parametroAnterior: {
          clave: string;
          tipoDato: string;
          descripcion: string;
        };
        nuevoValor: string;
        actualizadoPorId: string;
      }) =>
        Promise.resolve({
          clave: input.parametroAnterior.clave,
          valor: input.nuevoValor,
          tipoDato: input.parametroAnterior.tipoDato,
          descripcion: input.parametroAnterior.descripcion,
          actualizadoPorId: input.actualizadoPorId,
          updatedAt: new Date('2026-11-17T10:00:00.000Z'),
        }),
    );

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [
        PassportModule.register({ defaultStrategy: 'jwt' }),
        JwtModule.register({ secret: TEST_JWT_SECRET }),
      ],
      controllers: [MultasController],
      providers: [
        MultasService,
        JwtStrategy,
        {
          provide: SesionesService,
          useValue: { validar: jest.fn().mockResolvedValue('sesion-test') },
        },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
        MfaGuard,
        {
          provide: MfaService,
          useValue: {
            consumirPruebaStepUp: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: MultasRepository,
          useValue: {
            obtenerParametroConfiguracion: jest.fn((clave: string) =>
              Promise.resolve({
                clave,
                valor: clave === 'DIAS_PRESTAMO_DEFAULT' ? '14' : '15.00',
                tipoDato: 'NUMBER',
                descripcion: `Parámetro ${clave}`,
                actualizadoPorId: null,
                updatedAt: new Date('2026-11-17T10:00:00.000Z'),
              }),
            ),
            listarConfiguracionesPermitidas: jest.fn(),
            findPrestamosVencidosSinDevolver: jest.fn(() =>
              Promise.resolve([]),
            ),
            sincronizarRetrasosEnTransaccion: jest.fn(),
            findPrestamoConEjemplar: jest.fn(() =>
              Promise.resolve({
                prestamo: baseMultaRow.prestamo,
                ejemplar: {
                  id: baseMultaRow.material.ejemplarId,
                  costoEstimado: '450.00',
                  estado: 'PRESTADO',
                },
              }),
            ),
            registrarSancionMaterialEnTransaccion:
              registrarSancionMaterialEnTransaccionMock,
            findMultaById: jest.fn(() => Promise.resolve(baseMultaRow.multa)),
            pagarMultaEfectivoEnTransaccion:
              pagarMultaEfectivoEnTransaccionMock,
            condonarMultaEnTransaccion: condonarMultaEnTransaccionMock,
            findMultaDetalladaById: jest.fn(() =>
              Promise.resolve(baseMultaRow),
            ),
            findPaginated: jest.fn(),
            existeUsuario: jest.fn(),
            findMultasByUsuario: jest.fn(),
            actualizarConfiguracionEnTransaccion:
              actualizarConfiguracionEnTransaccionMock,
          },
        },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string) =>
              key === 'JWT_SECRET' ? TEST_JWT_SECRET : undefined,
            ),
          },
        },
        {
          provide: UsersRepository,
          useValue: {
            findById: jest.fn((id: string) =>
              Promise.resolve(usuariosPorId[id] ?? null),
            ),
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

    jwtService = moduleFixture.get<JwtService>(JwtService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  it('debe rechazar con 400 cualquier intento de enviar gestionadaPorId o actualizadoPorId en el body', async () => {
    const server = app.getHttpServer();
    const tokenBiblio = crearToken(usuarioBibliotecario);
    const tokenAdmin = crearToken(usuarioAdmin);

    await request(server)
      .post('/multas/sancion-material')
      .set('Authorization', `Bearer ${tokenBiblio}`)
      .send({
        prestamoId,
        motivo: 'DANO_MATERIAL',
        monto: 250,
        gestionadaPorId: otroOperadorId,
      })
      .expect(400);

    await request(server)
      .patch(`/multas/${multaId}/pagar-efectivo`)
      .set('Authorization', `Bearer ${tokenBiblio}`)
      .send({
        gestionadaPorId: otroOperadorId,
      })
      .expect(400);

    await request(server)
      .patch(`/multas/${multaId}/condonar`)
      .set('Authorization', `Bearer ${tokenBiblio}`)
      .send({
        gestionadaPorId: otroOperadorId,
        justificacionCondonacion: 'Justificante médico oficial autorizado.',
      })
      .expect(400);

    await request(server)
      .patch('/multas/configuracion/MONTO_MULTA_DIARIA')
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .send({
        valor: '20.00',
        actualizadoPorId: otroOperadorId,
      })
      .expect(400);

    expect(registrarSancionMaterialEnTransaccionMock).not.toHaveBeenCalled();
    expect(pagarMultaEfectivoEnTransaccionMock).not.toHaveBeenCalled();
    expect(condonarMultaEnTransaccionMock).not.toHaveBeenCalled();
    expect(actualizarConfiguracionEnTransaccionMock).not.toHaveBeenCalled();
  });

  it('debe registrar siempre al usuario autenticado del JWT en sanciones, pagos, condonaciones y configuración', async () => {
    const server = app.getHttpServer();
    const tokenBiblio = crearToken(usuarioBibliotecario);
    const tokenAdmin = crearToken(usuarioAdmin);

    await request(server)
      .post('/multas/sancion-material')
      .set('Authorization', `Bearer ${tokenBiblio}`)
      .send({
        prestamoId,
        motivo: 'DANO_MATERIAL',
        monto: 250,
      })
      .expect(201);

    expect(registrarSancionMaterialEnTransaccionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        gestionadaPorId: usuarioBibliotecario.id,
        rolOperador: 'BIBLIOTECARIO',
      }),
    );

    await request(server)
      .patch(`/multas/${multaId}/pagar-efectivo`)
      .set('Authorization', `Bearer ${tokenBiblio}`)
      .send({})
      .expect(200);

    expect(pagarMultaEfectivoEnTransaccionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        gestionadaPorId: usuarioBibliotecario.id,
        rolOperador: 'BIBLIOTECARIO',
      }),
    );

    await request(server)
      .patch(`/multas/${multaId}/condonar`)
      .set('Authorization', `Bearer ${tokenBiblio}`)
      .send({
        justificacionCondonacion: 'Justificante médico oficial autorizado.',
      })
      .expect(200);

    expect(condonarMultaEnTransaccionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        gestionadaPorId: usuarioBibliotecario.id,
        rolOperador: 'BIBLIOTECARIO',
      }),
    );

    await request(server)
      .patch('/multas/configuracion/MONTO_MULTA_DIARIA')
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .send({
        valor: '20.00',
      })
      .expect(200);

    expect(actualizarConfiguracionEnTransaccionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        actualizadoPorId: usuarioAdmin.id,
        rolOperador: 'ADMIN',
      }),
    );
  });

  it('debe validar vía HTTP los límites de DIAS_PRESTAMO_DEFAULT (1-31) y MONTO_MULTA_DIARIA (0-100)', async () => {
    const server = app.getHttpServer();
    const tokenAdmin = crearToken(usuarioAdmin);

    await request(server)
      .patch('/multas/configuracion/DIAS_PRESTAMO_DEFAULT')
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .send({ valor: '31' })
      .expect(200);

    await request(server)
      .patch('/multas/configuracion/DIAS_PRESTAMO_DEFAULT')
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .send({ valor: '32' })
      .expect(400);

    await request(server)
      .patch('/multas/configuracion/DIAS_PRESTAMO_DEFAULT')
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .send({ valor: '0' })
      .expect(400);

    await request(server)
      .patch('/multas/configuracion/MONTO_MULTA_DIARIA')
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .send({ valor: '100' })
      .expect(200);

    await request(server)
      .patch('/multas/configuracion/MONTO_MULTA_DIARIA')
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .send({ valor: '100.01' })
      .expect(400);

    await request(server)
      .patch('/multas/configuracion/MONTO_MULTA_DIARIA')
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .send({ valor: '100.001' })
      .expect(400);
  });
});
