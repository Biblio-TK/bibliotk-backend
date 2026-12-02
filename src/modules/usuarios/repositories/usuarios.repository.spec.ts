import { Test, type TestingModule } from '@nestjs/testing';
import { DRIZZLE_DB } from '../../../database/database.provider';
import {
  logsSistema,
  usuarios,
  type NuevoUsuarioRecord,
  type UsuarioRecord,
} from '../../../database/schema';
import { UsuariosRepository } from './usuarios.repository';

describe('UsuariosRepository (auditoría forense)', () => {
  const mockCreatedUser: UsuarioRecord = {
    id: '550e8400-e29b-41d4-a716-446655440000',
    matriculaOIdentificador: '202614098',
    nombre: 'María Fernanda',
    apellidos: 'González Rojas',
    email: 'mfernanda.gonzalez@universidad.edu.mx',
    passwordHash: '$2b$10$secretHash',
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
    aceptoTerminos: true,
    fechaConsentimientoDatos: new Date('2026-11-29T12:00:00Z'),
    ultimoAcceso: null,
    createdAt: new Date('2026-11-29T12:00:00Z'),
    updatedAt: new Date('2026-11-29T12:00:00Z'),
  };

  it('createSolicitud debe registrar la solicitud en logs_sistema con direccionIp, userAgent y sin exponer passwordHash', async () => {
    const insertedLogs: unknown[] = [];

    const txMock = {
      insert: jest.fn().mockImplementation((table: unknown) => ({
        values: jest.fn().mockImplementation((payload: unknown) => {
          if (table === usuarios) {
            return {
              returning: jest.fn().mockResolvedValue([mockCreatedUser]),
            };
          }
          if (table === logsSistema) {
            insertedLogs.push(payload);
            return Promise.resolve(undefined);
          }
          return Promise.resolve(undefined);
        }),
      })),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsuariosRepository,
        {
          provide: DRIZZLE_DB,
          useValue: {
            transaction: jest.fn(
              async (callback: (tx: typeof txMock) => Promise<UsuarioRecord>) =>
                callback(txMock),
            ),
          },
        },
      ],
    }).compile();

    const repo = module.get<UsuariosRepository>(UsuariosRepository);

    const payload: NuevoUsuarioRecord = {
      matriculaOIdentificador: mockCreatedUser.matriculaOIdentificador,
      nombre: mockCreatedUser.nombre,
      apellidos: mockCreatedUser.apellidos,
      email: mockCreatedUser.email,
      passwordHash: mockCreatedUser.passwordHash,
      rol: 'LECTOR',
      estado: 'PENDIENTE',
    };

    const created = await repo.createSolicitud(payload, {
      direccionIp: '203.0.113.42',
      userAgent: 'BiblioTK-Mobile/1.0',
    });

    expect(created.id).toBe(mockCreatedUser.id);
    expect(insertedLogs).toHaveLength(1);
    expect(insertedLogs[0]).toEqual(
      expect.objectContaining({
        usuarioId: mockCreatedUser.id,
        rolEnMomento: 'LECTOR',
        nivel: 'INFO',
        modulo: 'USUARIOS',
        accion: 'CREAR_SOLICITUD_INSCRIPCION',
        entidadAfectada: 'usuarios',
        entidadId: mockCreatedUser.id,
        datosAnteriores: null,
        direccionIp: '203.0.113.42',
        userAgent: 'BiblioTK-Mobile/1.0',
      }),
    );

    const logRecord = insertedLogs[0] as {
      datosNuevos?: Record<string, unknown>;
    };
    expect(logRecord.datosNuevos).toBeDefined();
    expect(logRecord.datosNuevos?.['passwordHash']).toBeUndefined();
    expect(logRecord.datosNuevos?.['email']).toBe(mockCreatedUser.email);
  });
});
