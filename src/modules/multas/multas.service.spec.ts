import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { MultasService } from './multas.service';
import {
  MultasRepository,
  type MultaDetalladaRow,
  type PagarMultaEfectivoTxInput,
} from './repositories/multas.repository';

describe('MultasService', () => {
  let service: MultasService;
  let obtenerParametroConfiguracionMock: jest.Mock;
  let findPrestamosVencidosSinDevolverMock: jest.Mock;
  let sincronizarRetrasosEnTransaccionMock: jest.Mock;
  let findPrestamoConEjemplarMock: jest.Mock;
  let registrarSancionMaterialEnTransaccionMock: jest.Mock;
  let findMultaByIdMock: jest.Mock;
  let pagarMultaEfectivoEnTransaccionMock: jest.Mock;
  let condonarMultaEnTransaccionMock: jest.Mock;
  let findMultaDetalladaByIdMock: jest.Mock;
  let existeUsuarioMock: jest.Mock;
  let findMultasByUsuarioMock: jest.Mock;
  let actualizarConfiguracionEnTransaccionMock: jest.Mock;

  const mockMultaRow: MultaDetalladaRow = {
    multa: {
      id: '880e8400-e29b-41d4-a716-446655440003',
      prestamoId: '770e8400-e29b-41d4-a716-446655440002',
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
      id: '770e8400-e29b-41d4-a716-446655440002',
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

  beforeEach(async () => {
    obtenerParametroConfiguracionMock = jest.fn();
    findPrestamosVencidosSinDevolverMock = jest.fn();
    sincronizarRetrasosEnTransaccionMock = jest.fn();
    findPrestamoConEjemplarMock = jest.fn();
    registrarSancionMaterialEnTransaccionMock = jest.fn();
    findMultaByIdMock = jest.fn();
    pagarMultaEfectivoEnTransaccionMock = jest.fn();
    condonarMultaEnTransaccionMock = jest.fn();
    findMultaDetalladaByIdMock = jest.fn();
    existeUsuarioMock = jest.fn();
    findMultasByUsuarioMock = jest.fn();
    actualizarConfiguracionEnTransaccionMock = jest.fn();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MultasService,
        {
          provide: MultasRepository,
          useValue: {
            obtenerParametroConfiguracion: obtenerParametroConfiguracionMock,
            listarConfiguracionesPermitidas: jest.fn(),
            findPrestamosVencidosSinDevolver:
              findPrestamosVencidosSinDevolverMock,
            sincronizarRetrasosEnTransaccion:
              sincronizarRetrasosEnTransaccionMock,
            findPrestamoConEjemplar: findPrestamoConEjemplarMock,
            registrarSancionMaterialEnTransaccion:
              registrarSancionMaterialEnTransaccionMock,
            findMultaById: findMultaByIdMock,
            pagarMultaEfectivoEnTransaccion:
              pagarMultaEfectivoEnTransaccionMock,
            condonarMultaEnTransaccion: condonarMultaEnTransaccionMock,
            findMultaDetalladaById: findMultaDetalladaByIdMock,
            findPaginated: jest.fn(),
            existeUsuario: existeUsuarioMock,
            findMultasByUsuario: findMultasByUsuarioMock,
            actualizarConfiguracionEnTransaccion:
              actualizarConfiguracionEnTransaccionMock,
          },
        },
      ],
    }).compile();

    service = module.get<MultasService>(MultasService);
  });

  it('debe evitar ejecuciones simultáneas de sincronizarRetrasos mediante bloqueo de ejecución única', async () => {
    let resolverConsulta!: (value: unknown[]) => void;
    const consultaDiferida = new Promise<unknown[]>((resolve) => {
      resolverConsulta = resolve;
    });

    obtenerParametroConfiguracionMock.mockResolvedValue({
      clave: 'MONTO_MULTA_DIARIA',
      valor: '15.00',
      tipoDato: 'NUMBER',
      descripcion: 'Tarifa diaria',
      actualizadoPorId: null,
      updatedAt: new Date(),
    });
    findPrestamosVencidosSinDevolverMock.mockReturnValue(consultaDiferida);
    sincronizarRetrasosEnTransaccionMock.mockResolvedValue({
      prestamosMarcadosVencidos: 0,
      multasCreadas: 0,
      multasActualizadas: 0,
    });

    const primeraLlamada = service.ejecutarCronRetrasosMedianoche();
    const segundaLlamada = service.sincronizarRetrasos();

    resolverConsulta([]);
    const [res1, res2] = await Promise.all([primeraLlamada, segundaLlamada]);

    expect(res1).toEqual(res2);
    expect(findPrestamosVencidosSinDevolverMock).toHaveBeenCalledTimes(1);
    expect(sincronizarRetrasosEnTransaccionMock).toHaveBeenCalledTimes(1);
  });

  it('debe ejecutar sincronización segura en onApplicationBootstrap sin lanzar excepción ante fallo de BD', async () => {
    obtenerParametroConfiguracionMock.mockRejectedValueOnce(
      new Error('DB temporalmente no disponible'),
    );

    expect(() => service.onApplicationBootstrap()).not.toThrow();
    await new Promise((resolve) => setImmediate(resolve));
    expect(obtenerParametroConfiguracionMock).toHaveBeenCalledTimes(1);
  });

  it('debe sincronizar préstamos vencidos calculando días de retraso y tarifa de configuracion_sistema (RF-14)', async () => {
    obtenerParametroConfiguracionMock.mockResolvedValue({
      clave: 'MONTO_MULTA_DIARIA',
      valor: '20.00',
      tipoDato: 'NUMBER',
      descripcion: 'Tarifa diaria',
      actualizadoPorId: null,
      updatedAt: new Date(),
    });

    const haceDosDias = new Date(Date.now() - 2 * 86_400_000);
    findPrestamosVencidosSinDevolverMock.mockResolvedValue([
      {
        id: '770e8400-e29b-41d4-a716-446655440002',
        usuarioId: '550e8400-e29b-41d4-a716-446655440000',
        ejemplarId: '660e8400-e29b-41d4-a716-446655440001',
        bibliotecarioSalidaId: null,
        bibliotecarioRecepcionId: null,
        fechaPrestamo: new Date(Date.now() - 16 * 86_400_000),
        fechaLimite: haceDosDias,
        fechaDevolucionReal: null,
        renovacionesUsadas: 0,
        estado: 'ACTIVO',
        devueltoConDanos: false,
        notasDevolucion: null,
        creadoOffline: false,
        idTransaccionLocal: null,
        fechaSincronizacion: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);

    sincronizarRetrasosEnTransaccionMock.mockResolvedValue({
      prestamosMarcadosVencidos: 1,
      multasCreadas: 1,
      multasActualizadas: 0,
    });

    const res = await service.sincronizarRetrasos();
    expect(res.tarifaDiariaAplicada).toBe(20);
    expect(res.prestamosVencidosProcesados).toBe(1);
    expect(res.multasCreadas).toBe(1);
  });

  it('debe usar costo_estimado del ejemplar cuando se registra PERDIDA_MATERIAL sin monto explícito (RF-15)', async () => {
    findPrestamoConEjemplarMock.mockResolvedValue({
      prestamo: {
        id: '770e8400-e29b-41d4-a716-446655440002',
        usuarioId: '550e8400-e29b-41d4-a716-446655440000',
        ejemplarId: '660e8400-e29b-41d4-a716-446655440001',
        bibliotecarioSalidaId: null,
        bibliotecarioRecepcionId: null,
        fechaPrestamo: new Date(),
        fechaLimite: new Date(),
        fechaDevolucionReal: null,
        renovacionesUsadas: 0,
        estado: 'ACTIVO',
        devueltoConDanos: false,
        notasDevolucion: null,
        creadoOffline: false,
        idTransaccionLocal: null,
        fechaSincronizacion: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      ejemplar: {
        id: '660e8400-e29b-41d4-a716-446655440001',
        libroId: '990e8400-e29b-41d4-a716-446655440004',
        codigoInventario: 'BTK-2026-CC0001',
        signaturaTopografica: 'GENERAL',
        pasillo: 'A1',
        estante: 'E1',
        nivelRepisa: null,
        adquisicion: 'COMPRA',
        fechaAdquisicion: '2026-01-01',
        costoEstimado: '450.00',
        donadorOProveedor: null,
        estado: 'PRESTADO',
        observacionesCondicion: null,
        registradoPorId: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    });

    registrarSancionMaterialEnTransaccionMock.mockResolvedValue({
      ...mockMultaRow.multa,
      motivo: 'PERDIDA_MATERIAL',
      monto: '450.00',
    });
    findMultaDetalladaByIdMock.mockResolvedValue({
      ...mockMultaRow,
      multa: {
        ...mockMultaRow.multa,
        motivo: 'PERDIDA_MATERIAL',
        monto: '450.00',
      },
    });

    const operadorId = '660e8400-e29b-41d4-a716-446655440009';
    const result = await service.registrarSancionMaterial(
      {
        prestamoId: '770e8400-e29b-41d4-a716-446655440002',
        motivo: 'PERDIDA_MATERIAL',
      },
      {
        usuarioId: operadorId,
        rolEnMomento: 'BIBLIOTECARIO',
      },
    );

    expect(registrarSancionMaterialEnTransaccionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        motivo: 'PERDIDA_MATERIAL',
        monto: '450.00',
        gestionadaPorId: operadorId,
        rolOperador: 'BIBLIOTECARIO',
      }),
    );
    expect(result.monto).toBe(450);
  });

  it('debe priorizar libros.costo_estimado sobre ejemplar.costo_estimado en PERDIDA_MATERIAL', async () => {
    findPrestamoConEjemplarMock.mockResolvedValueOnce({
      prestamo: {
        id: '770e8400-e29b-41d4-a716-446655440002',
        usuarioId: '550e8400-e29b-41d4-a716-446655440000',
        ejemplarId: '660e8400-e29b-41d4-a716-446655440001',
        bibliotecarioSalidaId: null,
        bibliotecarioRecepcionId: null,
        fechaPrestamo: new Date(),
        fechaLimite: new Date(),
        fechaDevolucionReal: null,
        renovacionesUsadas: 0,
        estado: 'ACTIVO',
        devueltoConDanos: false,
        notasDevolucion: null,
        creadoOffline: false,
        idTransaccionLocal: null,
        fechaSincronizacion: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      ejemplar: {
        id: '660e8400-e29b-41d4-a716-446655440001',
        libroId: '990e8400-e29b-41d4-a716-446655440004',
        codigoInventario: 'BTK-2026-CC0001',
        signaturaTopografica: 'GENERAL',
        pasillo: 'A1',
        estante: 'E1',
        nivelRepisa: null,
        adquisicion: 'COMPRA',
        fechaAdquisicion: '2026-01-01',
        costoEstimado: '450.00',
        donadorOProveedor: null,
        estado: 'PRESTADO',
        observacionesCondicion: null,
        registradoPorId: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      libro: {
        id: '990e8400-e29b-41d4-a716-446655440004',
        costoEstimado: '790.00',
      },
    });

    registrarSancionMaterialEnTransaccionMock.mockResolvedValueOnce({
      ...mockMultaRow.multa,
      motivo: 'PERDIDA_MATERIAL',
      monto: '790.00',
    });
    findMultaDetalladaByIdMock.mockResolvedValueOnce({
      ...mockMultaRow,
      multa: {
        ...mockMultaRow.multa,
        motivo: 'PERDIDA_MATERIAL',
        monto: '790.00',
      },
    });

    const operadorId = '660e8400-e29b-41d4-a716-446655440009';
    const result = await service.registrarSancionMaterial(
      {
        prestamoId: '770e8400-e29b-41d4-a716-446655440002',
        motivo: 'PERDIDA_MATERIAL',
      },
      {
        usuarioId: operadorId,
        rolEnMomento: 'BIBLIOTECARIO',
      },
    );

    expect(registrarSancionMaterialEnTransaccionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        motivo: 'PERDIDA_MATERIAL',
        monto: '790.00',
      }),
    );
    expect(result.monto).toBe(790);
  });

  it('debe autogenerar folio EFEC-2026-XXXXXX al pagar en efectivo usando el operador de sesión y rechazar multas no pendientes (RF-16, RNF-05)', async () => {
    const operadorId = '660e8400-e29b-41d4-a716-446655440009';

    findMultaByIdMock.mockResolvedValueOnce(mockMultaRow.multa);
    pagarMultaEfectivoEnTransaccionMock.mockResolvedValueOnce({
      ...mockMultaRow.multa,
      estado: 'PAGADA_EFECTIVO',
      gestionadaPorId: operadorId,
      folioReciboEfectivo: 'EFEC-2026-123456',
    });
    findMultaDetalladaByIdMock.mockResolvedValueOnce({
      ...mockMultaRow,
      multa: {
        ...mockMultaRow.multa,
        estado: 'PAGADA_EFECTIVO',
        gestionadaPorId: operadorId,
        folioReciboEfectivo: 'EFEC-2026-123456',
      },
    });

    const pagada = await service.pagarMultaEfectivo(
      mockMultaRow.multa.id,
      {},
      {
        usuarioId: operadorId,
        rolEnMomento: 'BIBLIOTECARIO',
      },
    );

    expect(pagada.estado).toBe('PAGADA_EFECTIVO');
    const llamadaPago = (
      pagarMultaEfectivoEnTransaccionMock.mock
        .calls as PagarMultaEfectivoTxInput[][]
    )[0]?.[0];
    expect(llamadaPago?.gestionadaPorId).toBe(operadorId);
    expect(llamadaPago?.folioReciboEfectivo).toMatch(/^EFEC-\d{4}-\d{6}$/);

    findMultaByIdMock.mockResolvedValueOnce({
      ...mockMultaRow.multa,
      estado: 'PAGADA_EFECTIVO',
    });

    await expect(
      service.pagarMultaEfectivo(
        mockMultaRow.multa.id,
        {},
        {
          usuarioId: operadorId,
          rolEnMomento: 'BIBLIOTECARIO',
        },
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('debe impedir que un LECTOR consulte multas de otro usuario y calcular tieneBloqueoPorAdeudo', async () => {
    await expect(
      service.obtenerAdeudosPorUsuario('550e8400-e29b-41d4-a716-446655440000', {
        usuarioId: '111e8400-e29b-41d4-a716-446655440099',
        rolEnMomento: 'LECTOR',
      }),
    ).rejects.toThrow(ForbiddenException);

    existeUsuarioMock.mockResolvedValue(true);
    findMultasByUsuarioMock.mockResolvedValue([mockMultaRow]);

    const resumen = await service.obtenerAdeudosPorUsuario(
      '550e8400-e29b-41d4-a716-446655440000',
      {
        usuarioId: '550e8400-e29b-41d4-a716-446655440000',
        rolEnMomento: 'LECTOR',
      },
    );

    expect(resumen.tieneBloqueoPorAdeudo).toBe(true);
    expect(resumen.montoTotalPendiente).toBe(45);
  });

  it('debe rechazar claves fuera de la lista blanca o valores inválidos en actualizarConfiguracion', async () => {
    await expect(
      service.actualizarConfiguracion('DATABASE_URL', {
        valor: 'postgres://hacked',
      }),
    ).rejects.toThrow(BadRequestException);

    obtenerParametroConfiguracionMock.mockResolvedValue({
      clave: 'MONTO_MULTA_DIARIA',
      valor: '15.00',
      tipoDato: 'NUMBER',
      descripcion: 'Tarifa diaria',
      actualizadoPorId: null,
      updatedAt: new Date(),
    });

    await expect(
      service.actualizarConfiguracion('MONTO_MULTA_DIARIA', {
        valor: 'no-es-numero',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('debe usar exclusivamente contexto.usuarioId en condonarMulta y actualizarConfiguracion', async () => {
    const operadorId = '660e8400-e29b-41d4-a716-446655440009';
    const adminId = '770e8400-e29b-41d4-a716-446655440099';

    findMultaByIdMock.mockResolvedValueOnce(mockMultaRow.multa);
    condonarMultaEnTransaccionMock.mockResolvedValueOnce({
      ...mockMultaRow.multa,
      estado: 'CONDONADA',
      gestionadaPorId: operadorId,
    });
    findMultaDetalladaByIdMock.mockResolvedValueOnce({
      ...mockMultaRow,
      multa: {
        ...mockMultaRow.multa,
        estado: 'CONDONADA',
        gestionadaPorId: operadorId,
      },
    });

    await service.condonarMulta(
      mockMultaRow.multa.id,
      { justificacionCondonacion: 'Justificante médico oficial autorizado.' },
      { usuarioId: operadorId, rolEnMomento: 'BIBLIOTECARIO' },
    );

    expect(condonarMultaEnTransaccionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        gestionadaPorId: operadorId,
        rolOperador: 'BIBLIOTECARIO',
      }),
    );

    const parametroActual = {
      clave: 'MONTO_MULTA_DIARIA',
      valor: '15.00',
      tipoDato: 'NUMBER',
      descripcion: 'Tarifa diaria',
      actualizadoPorId: null,
      updatedAt: new Date('2026-11-17T10:00:00.000Z'),
    };
    obtenerParametroConfiguracionMock.mockResolvedValueOnce(parametroActual);
    actualizarConfiguracionEnTransaccionMock.mockResolvedValueOnce({
      ...parametroActual,
      valor: '20.00',
      actualizadoPorId: adminId,
    });

    const actualizado = await service.actualizarConfiguracion(
      'MONTO_MULTA_DIARIA',
      { valor: '20.00' },
      { usuarioId: adminId, rolEnMomento: 'ADMIN' },
    );

    expect(actualizarConfiguracionEnTransaccionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        actualizadoPorId: adminId,
        rolOperador: 'ADMIN',
      }),
    );
    expect(actualizado.actualizadoPorId).toBe(adminId);
  });

  it('debe lanzar UnauthorizedException si falta contexto.usuarioId en operaciones mutadoras de multas', async () => {
    findPrestamoConEjemplarMock.mockResolvedValueOnce({
      prestamo: {
        id: '770e8400-e29b-41d4-a716-446655440002',
        usuarioId: '550e8400-e29b-41d4-a716-446655440000',
        ejemplarId: '660e8400-e29b-41d4-a716-446655440001',
        bibliotecarioSalidaId: null,
        bibliotecarioRecepcionId: null,
        fechaPrestamo: new Date(),
        fechaLimite: new Date(),
        fechaDevolucionReal: null,
        renovacionesUsadas: 0,
        estado: 'ACTIVO',
        devueltoConDanos: false,
        notasDevolucion: null,
        creadoOffline: false,
        idTransaccionLocal: null,
        fechaSincronizacion: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      ejemplar: {
        id: '660e8400-e29b-41d4-a716-446655440001',
        libroId: '990e8400-e29b-41d4-a716-446655440004',
        codigoInventario: 'BTK-2026-CC0001',
        signaturaTopografica: 'GENERAL',
        pasillo: 'A1',
        estante: 'E1',
        nivelRepisa: null,
        adquisicion: 'COMPRA',
        fechaAdquisicion: '2026-01-01',
        costoEstimado: '450.00',
        donadorOProveedor: null,
        estado: 'PRESTADO',
        observacionesCondicion: null,
        registradoPorId: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    });

    await expect(
      service.registrarSancionMaterial({
        prestamoId: '770e8400-e29b-41d4-a716-446655440002',
        motivo: 'PERDIDA_MATERIAL',
      }),
    ).rejects.toThrow(UnauthorizedException);

    findMultaByIdMock.mockResolvedValueOnce(mockMultaRow.multa);
    await expect(
      service.pagarMultaEfectivo(mockMultaRow.multa.id, {}),
    ).rejects.toThrow(UnauthorizedException);

    findMultaByIdMock.mockResolvedValueOnce(mockMultaRow.multa);
    await expect(
      service.condonarMulta(mockMultaRow.multa.id, {
        justificacionCondonacion: 'Justificante médico oficial autorizado.',
      }),
    ).rejects.toThrow(UnauthorizedException);

    obtenerParametroConfiguracionMock.mockResolvedValueOnce({
      clave: 'MONTO_MULTA_DIARIA',
      valor: '15.00',
      tipoDato: 'NUMBER',
      descripcion: 'Tarifa diaria',
      actualizadoPorId: null,
      updatedAt: new Date(),
    });
    await expect(
      service.actualizarConfiguracion('MONTO_MULTA_DIARIA', { valor: '25.00' }),
    ).rejects.toThrow(UnauthorizedException);

    expect(registrarSancionMaterialEnTransaccionMock).not.toHaveBeenCalled();
    expect(pagarMultaEfectivoEnTransaccionMock).not.toHaveBeenCalled();
    expect(condonarMultaEnTransaccionMock).not.toHaveBeenCalled();
    expect(actualizarConfiguracionEnTransaccionMock).not.toHaveBeenCalled();
  });

  describe('validar topes máximos de configuración global (issue #79)', () => {
    const adminContext = {
      usuarioId: '770e8400-e29b-41d4-a716-446655440099',
      rolEnMomento: 'ADMIN' as const,
    };

    const mockParametroPorClave = (clave: string, valorActual: string) => ({
      clave,
      valor: valorActual,
      tipoDato: 'NUMBER',
      descripcion: `Parámetro ${clave}`,
      actualizadoPorId: null,
      updatedAt: new Date('2026-12-07T10:00:00.000Z'),
    });

    it('DIAS_PRESTAMO_DEFAULT: acepta 1 y 31; rechaza 0, 32 y decimales', async () => {
      for (const valido of ['1', '31']) {
        const base = mockParametroPorClave('DIAS_PRESTAMO_DEFAULT', '14');
        obtenerParametroConfiguracionMock.mockResolvedValueOnce(base);
        actualizarConfiguracionEnTransaccionMock.mockResolvedValueOnce({
          ...base,
          valor: valido,
          actualizadoPorId: adminContext.usuarioId,
        });

        const res = await service.actualizarConfiguracion(
          'DIAS_PRESTAMO_DEFAULT',
          { valor: valido },
          adminContext,
        );
        expect(res.valor).toBe(valido);
      }

      for (const invalido of ['0', '32', '14.5', '-5']) {
        obtenerParametroConfiguracionMock.mockResolvedValueOnce(
          mockParametroPorClave('DIAS_PRESTAMO_DEFAULT', '14'),
        );

        await expect(
          service.actualizarConfiguracion(
            'DIAS_PRESTAMO_DEFAULT',
            { valor: invalido },
            adminContext,
          ),
        ).rejects.toThrow(
          'DIAS_PRESTAMO_DEFAULT debe ser un entero entre 1 y 31.',
        );
      }
    });

    it('MONTO_MULTA_DIARIA: acepta 0 y 100 (hasta 2 decimales); rechaza 100.01, 100.001 y negativos', async () => {
      for (const valido of ['0', '15.50', '100', '100.00']) {
        const base = mockParametroPorClave('MONTO_MULTA_DIARIA', '15.00');
        obtenerParametroConfiguracionMock.mockResolvedValueOnce(base);
        actualizarConfiguracionEnTransaccionMock.mockResolvedValueOnce({
          ...base,
          valor: valido,
          actualizadoPorId: adminContext.usuarioId,
        });

        const res = await service.actualizarConfiguracion(
          'MONTO_MULTA_DIARIA',
          { valor: valido },
          adminContext,
        );
        expect(res.valor).toBe(valido);
      }

      for (const invalido of ['100.01', '100.001', '50.123', '-1']) {
        obtenerParametroConfiguracionMock.mockResolvedValueOnce(
          mockParametroPorClave('MONTO_MULTA_DIARIA', '15.00'),
        );

        await expect(
          service.actualizarConfiguracion(
            'MONTO_MULTA_DIARIA',
            { valor: invalido },
            adminContext,
          ),
        ).rejects.toThrow(BadRequestException);
      }
    });

    it('MAX_LIBROS_DEFAULT y MAX_RENOVACIONES: aceptan enteros >= 0 y rechazan decimales o negativos', async () => {
      for (const clave of ['MAX_LIBROS_DEFAULT', 'MAX_RENOVACIONES']) {
        const base = mockParametroPorClave(clave, '1');
        obtenerParametroConfiguracionMock.mockResolvedValueOnce(base);
        actualizarConfiguracionEnTransaccionMock.mockResolvedValueOnce({
          ...base,
          valor: '2',
          actualizadoPorId: adminContext.usuarioId,
        });

        const res = await service.actualizarConfiguracion(
          clave,
          { valor: '2' },
          adminContext,
        );
        expect(res.valor).toBe('2');

        obtenerParametroConfiguracionMock.mockResolvedValueOnce(base);
        await expect(
          service.actualizarConfiguracion(
            clave,
            { valor: '1.5' },
            adminContext,
          ),
        ).rejects.toThrow(BadRequestException);
      }
    });
  });
});
