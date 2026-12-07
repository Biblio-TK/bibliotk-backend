import { authenticator } from 'otplib';
import request from 'supertest';
import type { LoginResponseDto } from '../src/auth/dto/login-response.dto';
import type { MfaActivarResponseDto } from '../src/auth/mfa/dto/mfa-activar-response.dto';
import type {
  MfaSetupResponseDto,
  MfaStepUpResponseDto,
} from '../src/auth/mfa/dto/mfa-responses.dto';
import type { PaginatedLogsAuditoriaResponseDto } from '../src/modules/auditoria/dto/filtro-logs-auditoria.dto';
import type {
  CreatedBookBatchResponseDto,
  IsbnLookupResponseDto,
} from '../src/modules/books/dto/books-response.dto';
import type { MiCredencialDigitalResponseDto } from '../src/modules/circulacion/dto/expediente-lector-credencial-response.dto';
import type { PaginatedMultasResponseDto } from '../src/modules/multas/dto/filtro-multas.dto';
import type {
  PrestamoDetalladoDto,
  PreviewEjemplarPrestamoDto,
  ResultadoDevolucionDto,
} from '../src/modules/prestamos/dto/prestamos-response.dto';
import type {
  DictamenUsuarioResponseDto,
  UsuarioPublicoDto,
} from '../src/modules/usuarios/dto/filtro-usuarios.dto';
import {
  buildClientIpHeader,
  buildTestIsbn13,
  cleanupE2eRecords,
  createE2eApp,
  createE2eUser,
  type E2eCleanupTargets,
  type E2eContext,
  type E2eUserFixture,
} from './e2e-helpers';

describe('Flujos Críticos y RBAC (e2e)', () => {
  let ctx: E2eContext;
  let adminUser: E2eUserFixture;
  let bibliotecarioUser: E2eUserFixture;
  let lectorUser: E2eUserFixture;

  let adminToken = '';
  let bibliotecarioToken = '';
  let lectorToken = '';

  const runSuffix = `${Date.now()}`;
  const testIsbn = buildTestIsbn13(Date.now());
  const cleanupTargets: E2eCleanupTargets = {
    userIds: [],
    bookIds: [],
    ejemplarIds: [],
    prestamoIds: [],
    autorNames: [],
    categoriaNames: [],
  };

  let solicitudUsuarioId = '';
  let solicitudUsuarioEmail = '';
  let solicitudUsuarioPassword = '';
  let solicitudUsuarioToken = '';
  let ejemplarIsbnCodigoInventario = '';
  let prestamoId = '';

  beforeAll(async () => {
    ctx = await createE2eApp();

    adminUser = await createE2eUser(ctx.db, {
      rol: 'ADMIN',
      suffix: runSuffix,
    });
    bibliotecarioUser = await createE2eUser(ctx.db, {
      rol: 'BIBLIOTECARIO',
      suffix: runSuffix,
    });
    lectorUser = await createE2eUser(ctx.db, {
      rol: 'LECTOR',
      suffix: runSuffix,
    });

    cleanupTargets.userIds.push(
      adminUser.id,
      bibliotecarioUser.id,
      lectorUser.id,
    );
  });

  afterAll(async () => {
    await cleanupE2eRecords(ctx.db, cleanupTargets);
    await ctx.app.close();
  });

  describe('1. Autenticación y matriz RBAC (401/403)', () => {
    it('debe rechazar con 401 credenciales inválidas en POST /auth/login', async () => {
      await request(ctx.app.getHttpServer())
        .post('/auth/login')
        .set('X-Forwarded-For', buildClientIpHeader(1))
        .send({
          identifier: adminUser.email,
          password: 'PasswordIncorrecta123!',
        })
        .expect(401);
    });

    it('debe rechazar con 401 accesos sin token JWT a rutas protegidas', async () => {
      await request(ctx.app.getHttpServer()).get('/usuarios').expect(401);
      await request(ctx.app.getHttpServer())
        .get('/libros/inventario')
        .expect(401);
      await request(ctx.app.getHttpServer()).get('/prestamos').expect(401);
      await request(ctx.app.getHttpServer())
        .get('/prestamos/preview-ejemplar?codigo=BTK-TEST')
        .expect(401);
      await request(ctx.app.getHttpServer()).get('/auditoria/logs').expect(401);
    });

    it('debe autenticar correctamente a ADMIN, BIBLIOTECARIO y LECTOR', async () => {
      const adminRes = await request(ctx.app.getHttpServer())
        .post('/auth/login')
        .set('X-Forwarded-For', buildClientIpHeader(2))
        .send({
          identifier: adminUser.email,
          password: adminUser.password,
        })
        .expect(200);
      adminToken = (adminRes.body as LoginResponseDto).accessToken as string;

      const bibRes = await request(ctx.app.getHttpServer())
        .post('/auth/login')
        .set('X-Forwarded-For', buildClientIpHeader(3))
        .send({
          identifier: bibliotecarioUser.email,
          password: bibliotecarioUser.password,
        })
        .expect(200);
      bibliotecarioToken = (bibRes.body as LoginResponseDto)
        .accessToken as string;

      const lectorRes = await request(ctx.app.getHttpServer())
        .post('/auth/login')
        .set('X-Forwarded-For', buildClientIpHeader(4))
        .send({
          identifier: lectorUser.email,
          password: lectorUser.password,
        })
        .expect(200);
      lectorToken = (lectorRes.body as LoginResponseDto).accessToken as string;

      expect(adminToken).toBeTruthy();
      expect(bibliotecarioToken).toBeTruthy();
      expect(lectorToken).toBeTruthy();
    });

    it('debe retornar 403 cuando un LECTOR intenta acceder a recursos administrativos', async () => {
      await request(ctx.app.getHttpServer())
        .get('/usuarios')
        .set('Authorization', `Bearer ${lectorToken}`)
        .expect(403);

      await request(ctx.app.getHttpServer())
        .post('/libros/inventario')
        .set('Authorization', `Bearer ${lectorToken}`)
        .send({})
        .expect(403);

      await request(ctx.app.getHttpServer())
        .get('/prestamos')
        .set('Authorization', `Bearer ${lectorToken}`)
        .expect(403);

      await request(ctx.app.getHttpServer())
        .get('/auditoria/logs')
        .set('Authorization', `Bearer ${lectorToken}`)
        .expect(403);
    });

    it('debe retornar 403 cuando un BIBLIOTECARIO consulta auditoría exclusiva de ADMIN', async () => {
      await request(ctx.app.getHttpServer())
        .get('/auditoria/logs')
        .set('Authorization', `Bearer ${bibliotecarioToken}`)
        .expect(403);
    });
  });

  describe('2. Solicitud de inscripción, consentimiento y dictamen de usuario', () => {
    it('debe rechazar con 400 una solicitud si falta recaptchaToken o aceptaTerminos no es true', async () => {
      await request(ctx.app.getHttpServer())
        .post('/usuarios/solicitud')
        .set('X-Forwarded-For', buildClientIpHeader(9))
        .send({
          matriculaOIdentificador: `SOL-${runSuffix}`,
          nombre: 'Lucía',
          apellidos: 'Hernández E2E',
          email: `e2e.solicitud.${runSuffix}@bibliotk.test`,
          password: 'PasswordSolicitud#2026',
          aceptaTerminos: true,
        })
        .expect(400);

      await request(ctx.app.getHttpServer())
        .post('/usuarios/solicitud')
        .set('X-Forwarded-For', buildClientIpHeader(10))
        .send({
          matriculaOIdentificador: `SOL-${runSuffix}`,
          nombre: 'Lucía',
          apellidos: 'Hernández E2E',
          email: `e2e.solicitud.${runSuffix}@bibliotk.test`,
          password: 'PasswordSolicitud#2026',
          aceptaTerminos: false,
          recaptchaToken: 'e2e-recaptcha-token',
        })
        .expect(400);

      await request(ctx.app.getHttpServer())
        .post('/usuarios/solicitud')
        .set('X-Forwarded-For', buildClientIpHeader(13))
        .send({
          matriculaOIdentificador: `SOL-${runSuffix}`,
          nombre: 'Lucía',
          apellidos: 'Hernández E2E',
          email: `e2e.solicitud.${runSuffix}@bibliotk.test`,
          password: 'password123',
          aceptaTerminos: true,
          recaptchaToken: 'e2e-recaptcha-token',
        })
        .expect(400);

      await request(ctx.app.getHttpServer())
        .post('/usuarios')
        .set('Authorization', `Bearer ${bibliotecarioToken}`)
        .send({
          matriculaOIdentificador: `ALUM-${runSuffix}`,
          nombre: 'Alumno',
          apellidos: 'Prueba E2E',
          email: `e2e.alumno.invalido.${runSuffix}@bibliotk.test`,
        })
        .expect(400);

      await request(ctx.app.getHttpServer())
        .post('/usuarios')
        .set('Authorization', `Bearer ${bibliotecarioToken}`)
        .send({
          matriculaOIdentificador: `ALUM-${runSuffix}`,
          nombre: 'Alumno',
          apellidos: 'Prueba E2E',
          email: `e2e.alumno.invalido.${runSuffix}@bibliotk.test`,
          password: 'AlumnoPass#2026',
          limiteLibros: 11,
          diasPrestamo: 31,
          fechaExpiracionCredencial: '2020-01-01T00:00:00.000Z',
        })
        .expect(400);
    });

    it('debe registrar solicitud PENDIENTE con aceptaTerminos=true, dictaminar a ACTIVO y emitir credencial QR', async () => {
      solicitudUsuarioEmail = `e2e.solicitud.${runSuffix}@bibliotk.test`;
      solicitudUsuarioPassword = 'PasswordSolicitud#2026';

      const solicitudRes = await request(ctx.app.getHttpServer())
        .post('/usuarios/solicitud')
        .set('X-Forwarded-For', buildClientIpHeader(11))
        .send({
          matriculaOIdentificador: `SOL-${runSuffix}`,
          nombre: 'Lucía',
          apellidos: 'Hernández E2E',
          email: solicitudUsuarioEmail,
          password: solicitudUsuarioPassword,
          carreraOArea: 'Ingeniería en Software',
          aceptaTerminos: true,
          recaptchaToken: 'e2e-recaptcha-token',
        })
        .expect(201);

      const solicitudBody = solicitudRes.body as UsuarioPublicoDto;
      expect(solicitudBody.estado).toBe('PENDIENTE');
      expect(solicitudBody.aceptoTerminos).toBe(true);
      expect(solicitudBody.fechaConsentimientoDatos).toBeTruthy();

      solicitudUsuarioId = solicitudBody.id;
      cleanupTargets.userIds.push(solicitudUsuarioId);

      // LECTOR no puede dictaminar cuentas
      await request(ctx.app.getHttpServer())
        .patch(`/usuarios/${solicitudUsuarioId}/dictaminar`)
        .set('Authorization', `Bearer ${lectorToken}`)
        .send({ nuevoEstado: 'ACTIVO' })
        .expect(403);

      // BIBLIOTECARIO sin MFA configurado es bloqueado con MFA_NOT_CONFIGURED
      await request(ctx.app.getHttpServer())
        .patch(`/usuarios/${solicitudUsuarioId}/dictaminar`)
        .set('Authorization', `Bearer ${bibliotecarioToken}`)
        .send({ nuevoEstado: 'ACTIVO' })
        .expect(403)
        .expect((res) => {
          expect((res.body as { code?: string }).code).toBe(
            'MFA_NOT_CONFIGURED',
          );
        });

      // BIBLIOTECARIO enrola y activa MFA para poder ejecutar acciones sensibles
      const mfaSetupRes = await request(ctx.app.getHttpServer())
        .post('/auth/mfa/setup')
        .set('Authorization', `Bearer ${bibliotecarioToken}`)
        .expect(200);
      const mfaSetupBody = mfaSetupRes.body as MfaSetupResponseDto;

      const mfaActivateRes = await request(ctx.app.getHttpServer())
        .post('/auth/mfa/activate')
        .set('Authorization', `Bearer ${bibliotecarioToken}`)
        .send({ codigo: authenticator.generate(mfaSetupBody.secretoBase32) })
        .expect(200);
      const mfaActivateBody = mfaActivateRes.body as MfaActivarResponseDto;
      bibliotecarioToken = mfaActivateBody.accessToken ?? bibliotecarioToken;

      const stepUpFechaPasadaRes = await request(ctx.app.getHttpServer())
        .post('/auth/mfa/step-up')
        .set('Authorization', `Bearer ${bibliotecarioToken}`)
        .send({
          codigoRespaldo: mfaActivateBody.codigosRespaldo[0],
          accion: 'USUARIO_DICTAMINAR',
          recursoId: solicitudUsuarioId,
        })
        .expect(200);

      // BIBLIOTECARIO no puede dictaminar con fecha de expiración pasada
      await request(ctx.app.getHttpServer())
        .patch(`/usuarios/${solicitudUsuarioId}/dictaminar`)
        .set('Authorization', `Bearer ${bibliotecarioToken}`)
        .set(
          'X-MFA-Proof',
          (stepUpFechaPasadaRes.body as MfaStepUpResponseDto).mfaProof,
        )
        .send({
          nuevoEstado: 'ACTIVO',
          fechaExpiracionCredencial: '2020-01-01T00:00:00.000Z',
        })
        .expect(400);

      const stepUpDictamenRes = await request(ctx.app.getHttpServer())
        .post('/auth/mfa/step-up')
        .set('Authorization', `Bearer ${bibliotecarioToken}`)
        .send({
          codigoRespaldo: mfaActivateBody.codigosRespaldo[1],
          accion: 'USUARIO_DICTAMINAR',
          recursoId: solicitudUsuarioId,
        })
        .expect(200);

      // BIBLIOTECARIO dictamina cuenta a ACTIVO y emite QR
      const dictamenRes = await request(ctx.app.getHttpServer())
        .patch(`/usuarios/${solicitudUsuarioId}/dictaminar`)
        .set('Authorization', `Bearer ${bibliotecarioToken}`)
        .set(
          'X-MFA-Proof',
          (stepUpDictamenRes.body as MfaStepUpResponseDto).mfaProof,
        )
        .send({
          nuevoEstado: 'ACTIVO',
          fechaExpiracionCredencial: '2028-12-31T23:59:59.000Z',
        })
        .expect(200);

      const dictamenBody = dictamenRes.body as DictamenUsuarioResponseDto;
      expect(dictamenBody.usuario.estado).toBe('ACTIVO');
      expect(dictamenBody.credencialQr?.estaActiva).toBe(true);
      expect(dictamenBody.credencialQr?.qrTokenHash).toBeTruthy();

      // El lector aprobado ya puede iniciar sesión y consultar su credencial digital
      const loginAprobadoRes = await request(ctx.app.getHttpServer())
        .post('/auth/login')
        .set('X-Forwarded-For', buildClientIpHeader(12))
        .send({
          identifier: solicitudUsuarioEmail,
          password: solicitudUsuarioPassword,
        })
        .expect(200);

      solicitudUsuarioToken = (loginAprobadoRes.body as LoginResponseDto)
        .accessToken as string;

      const credencialRes = await request(ctx.app.getHttpServer())
        .get('/usuarios/mi-credencial')
        .set('Authorization', `Bearer ${solicitudUsuarioToken}`)
        .expect(200);

      const credencialBody =
        credencialRes.body as MiCredencialDigitalResponseDto;
      expect(credencialBody.credencialQr.qrTokenHash).toBe(
        dictamenBody.credencialQr?.qrTokenHash,
      );
      expect(credencialBody.usuario.id).toBe(solicitudUsuarioId);
    });
  });

  describe('3. Alta de libro por ISBN (mock externo + catálogo local) y alta manual', () => {
    it('debe consultar metadatos por ISBN, dar de alta el lote y reutilizar después desde LOCAL_DB', async () => {
      const lookupExternalRes = await request(ctx.app.getHttpServer())
        .get(`/libros/isbn/${testIsbn}`)
        .set('Authorization', `Bearer ${bibliotecarioToken}`)
        .expect(200);

      const externalBody = lookupExternalRes.body as IsbnLookupResponseDto;
      expect(externalBody.found).toBe(true);
      expect(externalBody.source).toBe('GOOGLE_BOOKS');
      expect(externalBody.metadata).not.toBeNull();

      const authorName = externalBody.metadata?.autor ?? 'Robert C. E2E';
      const categoryName =
        externalBody.metadata?.categoria ??
        `Tecnologia E2E ${testIsbn.slice(-4)}`;
      cleanupTargets.autorNames.push(authorName);
      cleanupTargets.categoriaNames.push(categoryName);

      const altaIsbnRes = await request(ctx.app.getHttpServer())
        .post('/libros/inventario')
        .set('Authorization', `Bearer ${bibliotecarioToken}`)
        .send({
          isbn: testIsbn,
          titulo:
            externalBody.metadata?.titulo ??
            `Clean Architecture E2E ${testIsbn}`,
          subtitulo: externalBody.metadata?.subtitulo ?? 'Edición E2E',
          autor: authorName,
          editorial: externalBody.metadata?.editorial ?? 'Editorial E2E Press',
          categoria: categoryName,
          anioPublicacion: 2025,
          idioma: 'Español',
          numeroPaginas: 384,
          extraidoDeApi: true,
          signaturaTopografica: `QA76.E2E.${runSuffix.slice(-4)}`,
          pasillo: 'Pasillo E2E',
          estante: 'Estante 1',
          nivelRepisa: 'Nivel A',
          adquisicion: 'COMPRA',
          costoEstimado: '520.00',
          donadorOProveedor: 'Proveedor E2E',
          cantidadCopias: 1,
        })
        .expect(201);

      const altaIsbnBody = altaIsbnRes.body as CreatedBookBatchResponseDto;
      expect(altaIsbnBody.book.isbn).toBe(testIsbn);
      expect(altaIsbnBody.copies).toHaveLength(1);
      expect(altaIsbnBody.copies[0].estado).toBe('DISPONIBLE');

      cleanupTargets.bookIds.push(altaIsbnBody.book.id);
      cleanupTargets.ejemplarIds.push(altaIsbnBody.copies[0].id);
      ejemplarIsbnCodigoInventario = altaIsbnBody.copies[0].codigoInventario;

      // Segunda consulta del mismo ISBN debe resolverse desde LOCAL_DB
      const lookupLocalRes = await request(ctx.app.getHttpServer())
        .get(`/libros/isbn/${testIsbn}`)
        .set('Authorization', `Bearer ${bibliotecarioToken}`)
        .expect(200);

      const localBody = lookupLocalRes.body as IsbnLookupResponseDto;
      expect(localBody.found).toBe(true);
      expect(localBody.source).toBe('LOCAL_DB');
      expect(localBody.existingBookId).toBe(altaIsbnBody.book.id);
    });

    it('debe permitir el alta manual de un libro sin código ISBN', async () => {
      const manualAuthor = `Autor Manual E2E ${runSuffix}`;
      const manualCategory = `Manual E2E ${runSuffix}`;
      cleanupTargets.autorNames.push(manualAuthor);
      cleanupTargets.categoriaNames.push(manualCategory);

      const altaManualRes = await request(ctx.app.getHttpServer())
        .post('/libros/inventario')
        .set('Authorization', `Bearer ${bibliotecarioToken}`)
        .send({
          isbn: null,
          titulo: `Obra Histórica Manual E2E ${runSuffix}`,
          autor: manualAuthor,
          categoria: manualCategory,
          extraidoDeApi: false,
          signaturaTopografica: `HIST.E2E.${runSuffix.slice(-4)}`,
          pasillo: 'Pasillo E2E',
          estante: 'Estante 2',
          adquisicion: 'DONACION',
          donadorOProveedor: 'Fondo Documental Universitario',
          observacionesCondicion: 'Donación sin código de barras.',
          cantidadCopias: 1,
        })
        .expect(201);

      const altaManualBody = altaManualRes.body as CreatedBookBatchResponseDto;
      expect(altaManualBody.book.isbn).toBeNull();
      expect(altaManualBody.book.extraidoDeApi).toBe(false);
      expect(altaManualBody.copies).toHaveLength(1);

      cleanupTargets.bookIds.push(altaManualBody.book.id);
      cleanupTargets.ejemplarIds.push(altaManualBody.copies[0].id);
    });
  });

  describe('4. Préstamo, devolución con daño y generación de multa', () => {
    it('debe permitir al LECTOR previsualizar un ejemplar disponible por código o ISBN sin exponer datos administrativos', async () => {
      const previewByCodigoRes = await request(ctx.app.getHttpServer())
        .get(
          `/prestamos/preview-ejemplar?codigo=${encodeURIComponent(ejemplarIsbnCodigoInventario)}`,
        )
        .set('Authorization', `Bearer ${solicitudUsuarioToken}`)
        .expect(200);

      const previewBody = previewByCodigoRes.body as PreviewEjemplarPrestamoDto;
      expect(previewBody.codigoInventario).toBe(ejemplarIsbnCodigoInventario);
      expect(previewBody.estado).toBe('DISPONIBLE');
      expect(previewBody.disponibleParaPrestamo).toBe(true);
      expect(previewBody.libroId).toBeTruthy();
      expect(previewBody.titulo).toBeTruthy();
      expect(Array.isArray(previewBody.autores)).toBe(true);
      expect(previewBody.autores.length).toBeGreaterThanOrEqual(1);
      expect(previewBody.portadaUrl).toBeTruthy();
      expect(previewBody.signaturaTopografica).toBeTruthy();

      const rawPreview = previewByCodigoRes.body as Record<string, unknown>;
      expect(rawPreview['costoEstimado']).toBeUndefined();
      expect(rawPreview['donadorOProveedor']).toBeUndefined();
      expect(rawPreview['observacionesCondicion']).toBeUndefined();

      const previewByIsbnRes = await request(ctx.app.getHttpServer())
        .get(
          `/prestamos/preview-ejemplar?codigo=${encodeURIComponent(testIsbn)}`,
        )
        .set('Authorization', `Bearer ${solicitudUsuarioToken}`)
        .expect(200);
      expect(
        (previewByIsbnRes.body as PreviewEjemplarPrestamoDto).codigoInventario,
      ).toBe(ejemplarIsbnCodigoInventario);

      await request(ctx.app.getHttpServer())
        .get('/prestamos/preview-ejemplar?codigo=CODIGO-INEXISTENTE-E2E')
        .set('Authorization', `Bearer ${solicitudUsuarioToken}`)
        .expect(404);
    });

    it('debe registrar préstamo, procesar devolución con daño/multa y reflejar el adeudo en /multas', async () => {
      const prestamoRes = await request(ctx.app.getHttpServer())
        .post('/prestamos')
        .set('Authorization', `Bearer ${bibliotecarioToken}`)
        .send({
          identificadorUsuario: solicitudUsuarioId,
          identificadorEjemplar: ejemplarIsbnCodigoInventario,
        })
        .expect(201);

      const prestamoBody = prestamoRes.body as PrestamoDetalladoDto;
      expect(prestamoBody.estado).toBe('ACTIVO');
      expect(prestamoBody.ejemplar.estado).toBe('PRESTADO');
      expect(prestamoBody.lector.id).toBe(solicitudUsuarioId);

      prestamoId = prestamoBody.id;
      cleanupTargets.prestamoIds.push(prestamoId);

      // Con el único ejemplar en estado PRESTADO, la vista previa debe responder 409 Conflict
      await request(ctx.app.getHttpServer())
        .get(
          `/prestamos/preview-ejemplar?codigo=${encodeURIComponent(ejemplarIsbnCodigoInventario)}`,
        )
        .set('Authorization', `Bearer ${solicitudUsuarioToken}`)
        .expect(409);

      const devolucionRes = await request(ctx.app.getHttpServer())
        .post(`/prestamos/${prestamoId}/devolver`)
        .set('Authorization', `Bearer ${bibliotecarioToken}`)
        .send({
          devueltoConDanos: true,
          estadoEjemplarDestino: 'EN_REPARACION',
          montoMultaDano: 75.5,
          notasDevolucion: 'Hojas dañadas por humedad durante prueba E2E.',
        })
        .expect(200);

      const devolucionBody = devolucionRes.body as ResultadoDevolucionDto;
      expect(devolucionBody.prestamo.estado).toBe('DEVUELTO');
      expect(devolucionBody.prestamo.devueltoConDanos).toBe(true);
      expect(devolucionBody.prestamo.ejemplar.estado).toBe('EN_REPARACION');
      expect(devolucionBody.multasGeneradas.length).toBeGreaterThanOrEqual(1);
      expect(devolucionBody.multasGeneradas[0].motivo).toBe('DANO_MATERIAL');
      expect(devolucionBody.multasGeneradas[0].monto).toBe(75.5);
      expect(devolucionBody.multasGeneradas[0].estado).toBe('PENDIENTE');

      const multasRes = await request(ctx.app.getHttpServer())
        .get(`/multas?usuarioId=${solicitudUsuarioId}`)
        .set('Authorization', `Bearer ${bibliotecarioToken}`)
        .expect(200);

      const multasBody = multasRes.body as PaginatedMultasResponseDto;
      expect(multasBody.items.length).toBeGreaterThanOrEqual(1);
      const multaCreada = multasBody.items.find(
        (item) => item.prestamoId === prestamoId,
      );
      expect(multaCreada).toBeDefined();
      expect(multaCreada?.monto).toBe(75.5);
      expect(multaCreada?.estado).toBe('PENDIENTE');
    });
  });

  describe('5. Bitácora de auditoría', () => {
    it('debe permitir al ADMIN consultar los logs generados por las operaciones previas y su detalle', async () => {
      const logsRes = await request(ctx.app.getHttpServer())
        .get(`/auditoria/logs?usuarioId=${bibliotecarioUser.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      const logsBody = logsRes.body as PaginatedLogsAuditoriaResponseDto;
      expect(logsBody.items.length).toBeGreaterThanOrEqual(1);

      const primerLogId = logsBody.items[0].id;
      const detalleRes = await request(ctx.app.getHttpServer())
        .get(`/auditoria/logs/${primerLogId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect((detalleRes.body as { id: number }).id).toBe(primerLogId);
    });
  });
});
