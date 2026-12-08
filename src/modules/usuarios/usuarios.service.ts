import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'node:crypto';
import {
  DEFAULT_USER_AVATAR_PLACEHOLDER,
  type CredencialQrRecord,
  type NuevoUsuarioRecord,
  type UsuarioPublicoRecord,
  type UsuarioRecord,
} from '../../database/schema/usuarios.schema';
import type { SesionesRevocadasResponseDto } from '../../auth/dto/sesion.dto';
import type { AuthenticatedUser } from '../../auth/interfaces/jwt-payload.interface';
import { SesionesService } from '../../auth/sesiones.service';
import { assertPropietarioORPersonal } from '../../auth/utils/assert-propietario.util';
import type { MetadatosForensesRequest } from '../auditoria/utils/contexto-auditoria.util';
import { CirculacionService } from '../circulacion/circulacion.service';
import type { MiCredencialDigitalResponseDto } from '../circulacion/dto/expediente-lector-credencial-response.dto';
import type { UploadArchivoResponseDto } from '../storage/dto/upload-archivo.dto';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_USER_PHOTO_SIZE_BYTES,
} from '../storage/storage.constants';
import { StorageService } from '../storage/storage.service';
import type { ActualizarAlumnoDto } from './dto/actualizar-alumno.dto';
import type { CrearAlumnoAdminDto } from './dto/crear-alumno-admin.dto';
import type { CrearSolicitudUsuarioDto } from './dto/crear-solicitud-usuario.dto';
import type { DictaminarUsuarioDto } from './dto/dictaminar-usuario.dto';
import type {
  DictamenUsuarioResponseDto,
  ExpedienteCredencialQrDto,
  FiltroUsuariosDto,
  KpisUsuariosDto,
  PaginatedUsuariosResponseDto,
  UsuarioConCredencialDto,
  UsuarioPublicoDto,
  ValidacionQrMostradorDto,
} from './dto/filtro-usuarios.dto';
import type {
  ActualizarPersonalDto,
  CrearPersonalDto,
  FiltroPersonalDto,
  PaginatedPersonalResponseDto,
} from './dto/personal.dto';
import {
  isStrongPassword,
  MAX_DIAS_PRESTAMO,
  MAX_LIMITE_LIBROS,
  MIN_DIAS_PRESTAMO,
  MIN_LIMITE_LIBROS,
  STRONG_PASSWORD_MESSAGE,
} from './dto/usuario-validators.decorator';
import { RecaptchaService } from './recaptcha.service';
import { UsuariosRepository } from './repositories/usuarios.repository';

const BCRYPT_SALT_ROUNDS = 10;
const QR_TOKEN_BYTES = 32;

@Injectable()
export class UsuariosService {
  constructor(
    private readonly usuariosRepository: UsuariosRepository,
    private readonly circulacionService: CirculacionService,
    private readonly storageService: StorageService,
    private readonly recaptchaService: RecaptchaService,
    private readonly sesionesService: SesionesService,
  ) {}

  async subirFotografiaSolicitud(
    file: Express.Multer.File | undefined,
  ): Promise<UploadArchivoResponseDto> {
    if (!file) {
      throw new BadRequestException(
        'Debe adjuntar una fotografía válida (JPEG, PNG o WebP).',
      );
    }

    return this.storageService.uploadFile({
      file,
      folder: 'usuarios',
      allowedMimeTypes: ALLOWED_IMAGE_MIME_TYPES,
      maxSizeBytes: MAX_USER_PHOTO_SIZE_BYTES,
    });
  }

  async actualizarFotografiaUsuario(
    usuarioId: string,
    file: Express.Multer.File | undefined,
    actor: AuthenticatedUser,
    meta?: MetadatosForensesRequest,
  ): Promise<UsuarioPublicoDto> {
    if (!file) {
      throw new BadRequestException(
        'Debe adjuntar una fotografía válida (JPEG, PNG o WebP).',
      );
    }

    const usuario = await this.usuariosRepository.findById(usuarioId);
    if (!usuario) {
      throw new NotFoundException(
        `No se encontró el usuario con identificador ${usuarioId}.`,
      );
    }

    const uploaded = await this.storageService.uploadFile({
      file,
      folder: 'usuarios',
      allowedMimeTypes: ALLOWED_IMAGE_MIME_TYPES,
      maxSizeBytes: MAX_USER_PHOTO_SIZE_BYTES,
    });

    let actualizado: UsuarioRecord;
    try {
      actualizado =
        await this.usuariosRepository.actualizarFotografiaEnTransaccion({
          usuarioId: usuario.id,
          fotografiaUrl: uploaded.url,
          actorId: actor.id,
          actorRol: actor.rol,
          direccionIp: meta?.direccionIp ?? null,
          userAgent: meta?.userAgent ?? null,
        });
    } catch (error: unknown) {
      await this.storageService.deleteFileByUrl(uploaded.url);
      throw error;
    }

    if (usuario.fotografiaUrl && usuario.fotografiaUrl !== uploaded.url) {
      await this.storageService.deleteFileByUrl(usuario.fotografiaUrl);
    }

    return this.toUsuarioPublico(actualizado);
  }

  async crearSolicitud(
    dto: CrearSolicitudUsuarioDto,
    meta?: MetadatosForensesRequest,
  ): Promise<UsuarioPublicoDto> {
    if (dto.aceptaTerminos !== true) {
      throw new BadRequestException(
        'Debe aceptar el aviso de privacidad y el consentimiento para el uso de su fotografía y datos personales.',
      );
    }

    await this.recaptchaService.verifyToken(
      dto.recaptchaToken,
      meta?.direccionIp ?? null,
    );

    const passwordValida = this.assertStrongPassword(dto.password);

    const normalizedEmail = dto.email.trim().toLowerCase();
    const normalizedMatricula = dto.matriculaOIdentificador
      .trim()
      .toUpperCase();

    const existingByEmail =
      await this.usuariosRepository.findByEmail(normalizedEmail);
    if (existingByEmail) {
      throw new ConflictException(
        `Ya existe una cuenta o solicitud registrada con el correo electrónico ${normalizedEmail}.`,
      );
    }

    const existingByMatricula =
      await this.usuariosRepository.findByMatricula(normalizedMatricula);
    if (existingByMatricula) {
      throw new ConflictException(
        `Ya existe una cuenta o solicitud registrada con la matrícula o identificador ${normalizedMatricula}.`,
      );
    }

    const passwordHash = await bcrypt.hash(passwordValida, BCRYPT_SALT_ROUNDS);

    try {
      const createdUser = await this.usuariosRepository.createSolicitud(
        {
          matriculaOIdentificador: normalizedMatricula,
          nombre: dto.nombre.trim(),
          apellidos: dto.apellidos.trim(),
          email: normalizedEmail,
          passwordHash,
          telefono: dto.telefono?.trim() ?? null,
          fotografiaUrl: dto.fotografiaUrl?.trim() ?? null,
          carreraOArea: dto.carreraOArea?.trim() ?? null,
          aceptoTerminos: true,
          fechaConsentimientoDatos: new Date(),
          rol: 'LECTOR',
          estado: 'PENDIENTE',
        },
        meta,
      );

      return this.toUsuarioPublico(createdUser);
    } catch (error: unknown) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException(
          'El correo electrónico o la matrícula/identificador ya se encuentran registrados en el sistema.',
        );
      }

      throw new InternalServerErrorException(
        'No fue posible registrar la solicitud de inscripción del usuario.',
      );
    }
  }

  async listarUsuarios(
    filtro: FiltroUsuariosDto,
  ): Promise<PaginatedUsuariosResponseDto> {
    const page = filtro.page ?? 1;
    const limit = filtro.limit ?? 10;

    const { items, totalItems } = await this.usuariosRepository.findPaginated({
      ...filtro,
      page,
      limit,
    });

    const totalPages = totalItems > 0 ? Math.ceil(totalItems / limit) : 0;

    const data: UsuarioConCredencialDto[] = items.map((item) => ({
      ...this.toUsuarioPublico(item.usuario),
      credencialQr: item.credencialQr,
      conMora: item.conMora,
      montoMora: item.montoMora,
    }));

    return {
      data,
      meta: {
        page,
        limit,
        totalItems,
        totalPages,
      },
    };
  }

  async obtenerKpis(): Promise<KpisUsuariosDto> {
    const kpis = await this.usuariosRepository.findKpis();

    const porcentajeSolvencia =
      kpis.totalUsuarios > 0
        ? Number(
            (
              ((kpis.totalUsuarios - kpis.conMora) / kpis.totalUsuarios) *
              100
            ).toFixed(1),
          )
        : 0;

    return {
      totalUsuarios: kpis.totalUsuarios,
      usuariosSolventes: Math.max(kpis.totalUsuarios - kpis.conMora, 0),
      porcentajeSolvencia,
      conMora: kpis.conMora,
      montoMoraTotal: Number(kpis.montoMoraTotal.toFixed(2)),
      credencialesEmitidas: kpis.credencialesEmitidas,
      credencialesPendientes: Math.max(
        kpis.totalUsuarios - kpis.credencialesEmitidas,
        0,
      ),
    };
  }

  async crearAlumno(
    dto: CrearAlumnoAdminDto,
    actor: AuthenticatedUser,
    meta?: MetadatosForensesRequest,
  ): Promise<ExpedienteCredencialQrDto> {
    const passwordPlano = this.assertStrongPassword(dto.password);
    this.assertLimitesPrestamo(dto.limiteLibros, dto.diasPrestamo);

    const normalizedEmail = dto.email.trim().toLowerCase();
    const normalizedMatricula = dto.matriculaOIdentificador
      .trim()
      .toUpperCase();

    const existingByEmail =
      await this.usuariosRepository.findByEmail(normalizedEmail);
    if (existingByEmail) {
      throw new ConflictException(
        `Ya existe una cuenta registrada con el correo electrónico ${normalizedEmail}.`,
      );
    }

    const existingByMatricula =
      await this.usuariosRepository.findByMatricula(normalizedMatricula);
    if (existingByMatricula) {
      throw new ConflictException(
        `Ya existe una cuenta registrada con la matrícula o identificador ${normalizedMatricula}.`,
      );
    }

    const passwordHash = await bcrypt.hash(passwordPlano, BCRYPT_SALT_ROUNDS);
    const fechaExpiracionCredencial = this.parseFechaExpiracion(
      dto.fechaExpiracionCredencial,
    );
    const qrTokenHash = randomBytes(QR_TOKEN_BYTES).toString('hex');

    try {
      const resultado = await this.usuariosRepository.crearAlumnoEnTransaccion({
        matriculaOIdentificador: normalizedMatricula,
        nombre: dto.nombre.trim(),
        apellidos: dto.apellidos.trim(),
        email: normalizedEmail,
        passwordHash,
        telefono: dto.telefono?.trim() ?? null,
        fotografiaUrl: dto.fotografiaUrl?.trim() ?? null,
        carreraOArea: dto.carreraOArea?.trim() ?? null,
        limiteLibros: dto.limiteLibros ?? 3,
        diasPrestamo: dto.diasPrestamo ?? 14,
        fechaExpiracionCredencial,
        qrTokenHash,
        actorId: actor.id,
        actorRol: actor.rol,
        direccionIp: meta?.direccionIp ?? null,
        userAgent: meta?.userAgent ?? null,
      });

      if (!resultado.credencialQr) {
        throw new InternalServerErrorException(
          'No fue posible emitir la credencial digital del alumno.',
        );
      }

      return {
        usuario: this.toUsuarioPublico(resultado.usuario),
        credencialQr: resultado.credencialQr,
      };
    } catch (error: unknown) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException(
          'El correo electrónico o la matrícula/identificador ya se encuentran registrados en el sistema.',
        );
      }

      throw new InternalServerErrorException(
        'No fue posible registrar al alumno en el padrón.',
      );
    }
  }

  async actualizarAlumno(
    usuarioId: string,
    dto: ActualizarAlumnoDto,
    actor: AuthenticatedUser,
    meta?: MetadatosForensesRequest,
  ): Promise<UsuarioPublicoDto> {
    const usuario = await this.usuariosRepository.findById(usuarioId);
    if (!usuario) {
      throw new NotFoundException(
        `No se encontró el usuario con identificador ${usuarioId}.`,
      );
    }

    if (usuario.rol !== 'LECTOR') {
      throw new BadRequestException(
        'Únicamente es posible actualizar cuentas de alumnos con rol LECTOR desde este módulo.',
      );
    }

    this.assertLimitesPrestamo(dto.limiteLibros, dto.diasPrestamo);

    const cambios: Partial<NuevoUsuarioRecord> = {};

    if (dto.matriculaOIdentificador !== undefined) {
      const normalizedMatricula = dto.matriculaOIdentificador
        .trim()
        .toUpperCase();

      if (normalizedMatricula !== usuario.matriculaOIdentificador) {
        const existente =
          await this.usuariosRepository.findByMatricula(normalizedMatricula);
        if (existente && existente.id !== usuario.id) {
          throw new ConflictException(
            `Ya existe una cuenta registrada con la matrícula o identificador ${normalizedMatricula}.`,
          );
        }
      }

      cambios.matriculaOIdentificador = normalizedMatricula;
    }

    if (dto.email !== undefined) {
      const normalizedEmail = dto.email.trim().toLowerCase();

      if (normalizedEmail !== usuario.email) {
        const existente =
          await this.usuariosRepository.findByEmail(normalizedEmail);
        if (existente && existente.id !== usuario.id) {
          throw new ConflictException(
            `Ya existe una cuenta registrada con el correo electrónico ${normalizedEmail}.`,
          );
        }
      }

      cambios.email = normalizedEmail;
    }

    if (dto.nombre !== undefined) {
      cambios.nombre = dto.nombre.trim();
    }

    if (dto.apellidos !== undefined) {
      cambios.apellidos = dto.apellidos.trim();
    }

    if (dto.password !== undefined) {
      const passwordValida = this.assertStrongPassword(dto.password);
      cambios.passwordHash = await bcrypt.hash(
        passwordValida,
        BCRYPT_SALT_ROUNDS,
      );
    }

    if (dto.telefono !== undefined) {
      cambios.telefono = dto.telefono?.trim() || null;
    }

    if (dto.fotografiaUrl !== undefined) {
      cambios.fotografiaUrl = dto.fotografiaUrl?.trim() || null;
    }

    if (dto.carreraOArea !== undefined) {
      cambios.carreraOArea = dto.carreraOArea?.trim() || null;
    }

    if (dto.limiteLibros !== undefined) {
      cambios.limiteLibros = dto.limiteLibros;
    }

    if (dto.diasPrestamo !== undefined) {
      cambios.diasPrestamo = dto.diasPrestamo;
    }

    const actualizarExpiracionCredencial =
      dto.fechaExpiracionCredencial !== undefined;
    const fechaExpiracionCredencial = actualizarExpiracionCredencial
      ? this.parseFechaExpiracion(dto.fechaExpiracionCredencial)
      : null;

    if (Object.keys(cambios).length === 0 && !actualizarExpiracionCredencial) {
      return this.toUsuarioPublico(usuario);
    }

    try {
      const usuarioActualizado =
        await this.usuariosRepository.actualizarAlumnoEnTransaccion({
          usuarioId: usuario.id,
          cambios,
          actualizarExpiracionCredencial,
          fechaExpiracionCredencial,
          actorId: actor.id,
          actorRol: actor.rol,
          direccionIp: meta?.direccionIp ?? null,
          userAgent: meta?.userAgent ?? null,
        });

      return this.toUsuarioPublico(usuarioActualizado);
    } catch (error: unknown) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException(
          'El correo electrónico o la matrícula/identificador ya se encuentran registrados en el sistema.',
        );
      }

      throw new InternalServerErrorException(
        'No fue posible actualizar los datos del alumno.',
      );
    }
  }

  async regenerarCredencial(
    usuarioId: string,
    actor: AuthenticatedUser,
    meta?: MetadatosForensesRequest,
  ): Promise<ExpedienteCredencialQrDto> {
    const usuario = await this.usuariosRepository.findById(usuarioId);
    if (!usuario) {
      throw new NotFoundException(
        `No se encontró el usuario con identificador ${usuarioId}.`,
      );
    }

    if (usuario.rol !== 'LECTOR') {
      throw new BadRequestException(
        'Únicamente es posible regenerar credenciales de alumnos con rol LECTOR.',
      );
    }

    if (usuario.estado !== 'ACTIVO') {
      throw new BadRequestException(
        `Solo se puede regenerar la credencial de un alumno ACTIVO (estado actual: ${usuario.estado}).`,
      );
    }

    const qrTokenHash = randomBytes(QR_TOKEN_BYTES).toString('hex');
    const credencial =
      await this.usuariosRepository.regenerarCredencialEnTransaccion({
        usuarioId: usuario.id,
        qrTokenHash,
        actorId: actor.id,
        actorRol: actor.rol,
        direccionIp: meta?.direccionIp ?? null,
        userAgent: meta?.userAgent ?? null,
      });

    return {
      usuario: this.toUsuarioPublico(usuario),
      credencialQr: credencial,
    };
  }

  async darDeBaja(
    usuarioId: string,
    actor: AuthenticatedUser,
    meta?: MetadatosForensesRequest,
  ): Promise<UsuarioPublicoDto> {
    const usuario = await this.usuariosRepository.findById(usuarioId);
    if (!usuario) {
      throw new NotFoundException(
        `No se encontró el usuario con identificador ${usuarioId}.`,
      );
    }

    if (usuario.rol !== 'LECTOR') {
      throw new BadRequestException(
        'Únicamente es posible dar de baja cuentas de alumnos con rol LECTOR.',
      );
    }

    if (usuario.estado === 'INACTIVO') {
      return this.toUsuarioPublico(usuario);
    }

    const usuarioActualizado =
      await this.usuariosRepository.bajaLogicaEnTransaccion({
        usuarioId: usuario.id,
        actorId: actor.id,
        actorRol: actor.rol,
        direccionIp: meta?.direccionIp ?? null,
        userAgent: meta?.userAgent ?? null,
      });

    await this.revocarSesionesPorEstado(usuario.id, 'INACTIVO', actor, meta);

    return this.toUsuarioPublico(usuarioActualizado);
  }

  async dictaminarUsuario(
    usuarioId: string,
    dto: DictaminarUsuarioDto,
    actor: AuthenticatedUser,
    meta?: MetadatosForensesRequest,
  ): Promise<DictamenUsuarioResponseDto> {
    if (actor.rol !== 'ADMIN' && actor.rol !== 'BIBLIOTECARIO') {
      throw new ForbiddenException(
        'Únicamente el personal con rol ADMIN o BIBLIOTECARIO está autorizado para dictaminar cuentas de usuario.',
      );
    }

    const usuarioObjetivo = await this.usuariosRepository.findById(usuarioId);
    if (!usuarioObjetivo) {
      throw new NotFoundException(
        `No se encontró el usuario con identificador ${usuarioId}.`,
      );
    }

    const motivoNormalizado = dto.motivoRechazoOSuspension?.trim() ?? null;

    if (
      (dto.nuevoEstado === 'RECHAZADO' || dto.nuevoEstado === 'SUSPENDIDO') &&
      (!motivoNormalizado || motivoNormalizado.length === 0)
    ) {
      throw new BadRequestException(
        'El motivo de rechazo o suspensión es obligatorio cuando el nuevo estado es RECHAZADO o SUSPENDIDO.',
      );
    }

    const fechaExpiracionCredencial = this.parseFechaExpiracion(
      dto.fechaExpiracionCredencial,
    );

    const qrTokenHash =
      dto.nuevoEstado === 'ACTIVO'
        ? randomBytes(QR_TOKEN_BYTES).toString('hex')
        : null;

    const resultado = await this.usuariosRepository.dictaminarEnTransaccion({
      usuarioId,
      nuevoEstado: dto.nuevoEstado,
      aprobadoPorId: actor.id,
      rolAprobador: actor.rol,
      motivoRechazoOSuspension:
        dto.nuevoEstado === 'ACTIVO' ? null : motivoNormalizado,
      fechaExpiracionCredencial,
      qrTokenHash,
      direccionIp: meta?.direccionIp ?? null,
      userAgent: meta?.userAgent ?? null,
    });

    if (dto.nuevoEstado !== 'ACTIVO') {
      await this.revocarSesionesPorEstado(
        usuarioId,
        dto.nuevoEstado,
        actor,
        meta,
      );
    }

    return {
      usuario: this.toUsuarioPublico(resultado.usuario),
      credencialQr: resultado.credencialQr,
    };
  }

  async obtenerCredencialDigital(
    usuarioId: string,
    actor: AuthenticatedUser,
  ): Promise<ExpedienteCredencialQrDto> {
    assertPropietarioORPersonal(
      actor,
      usuarioId,
      'No cuenta con permisos para consultar la credencial digital de otro usuario.',
    );

    const { usuario, credencialQr } =
      await this.obtenerExpedienteCredencialVigente(usuarioId);

    return {
      usuario: this.toUsuarioPublico(usuario),
      credencialQr,
    };
  }

  /**
   * Expediente completo del portal del lector: identidad, llave digital y circulación.
   * El identificador del usuario siempre proviene del JWT validado.
   */
  async obtenerMiCredencial(
    usuarioId: string,
  ): Promise<MiCredencialDigitalResponseDto> {
    const { usuario, credencialQr } =
      await this.obtenerExpedienteCredencialVigente(usuarioId);

    return {
      usuario: {
        id: usuario.id,
        matriculaOIdentificador: usuario.matriculaOIdentificador,
        nombre: usuario.nombre,
        apellidos: usuario.apellidos,
        email: usuario.email,
        fotografiaUrl: this.resolverFotografiaPublica(usuario.fotografiaUrl),
        carreraOArea: usuario.carreraOArea,
        facultadOArea: usuario.carreraOArea ?? undefined,
        estado: usuario.estado,
        limiteLibros: usuario.limiteLibros,
        diasPrestamo: usuario.diasPrestamo,
      },
      credencialQr: {
        id: credencialQr.id,
        qrTokenHash: credencialQr.qrTokenHash,
        estaActiva: credencialQr.estaActiva,
        fechaEmision: credencialQr.fechaEmision.toISOString(),
        fechaExpiracion: credencialQr.fechaExpiracion?.toISOString() ?? null,
      },
      estadoCirculacion: await this.circulacionService.obtenerEstadoCirculacion(
        usuarioId,
        usuario.limiteLibros,
      ),
    };
  }

  private async obtenerExpedienteCredencialVigente(
    usuarioId: string,
  ): Promise<{ usuario: UsuarioRecord; credencialQr: CredencialQrRecord }> {
    const expediente =
      await this.usuariosRepository.findExpedienteCredencialByUsuarioId(
        usuarioId,
      );

    if (!expediente) {
      throw new NotFoundException(
        `No se encontró ningún usuario con el identificador ${usuarioId}.`,
      );
    }

    const { usuario, credencialQr } = expediente;

    if (usuario.estado !== 'ACTIVO') {
      throw new ForbiddenException(
        `El usuario no tiene una cuenta activa (estado actual: ${usuario.estado}). No es posible emitir ni visualizar la credencial digital QR.`,
      );
    }

    if (!credencialQr) {
      throw new NotFoundException(
        'El usuario aún no cuenta con una credencial digital QR emitida.',
      );
    }

    if (!credencialQr.estaActiva) {
      throw new ForbiddenException(
        'La credencial digital QR del usuario se encuentra inactiva o revocada.',
      );
    }

    if (
      credencialQr.fechaExpiracion &&
      credencialQr.fechaExpiracion.getTime() < Date.now()
    ) {
      throw new ForbiddenException(
        'La credencial digital QR del usuario ha expirado. Solicite su renovación en biblioteca.',
      );
    }

    return { usuario, credencialQr };
  }

  async validarTokenQrMostrador(
    rawToken: string,
  ): Promise<ValidacionQrMostradorDto> {
    const normalizedToken = rawToken.trim();

    const registro =
      await this.usuariosRepository.findByQrTokenHash(normalizedToken);

    if (!registro) {
      throw new NotFoundException(
        'No se encontró ninguna credencial digital asociada al código QR escaneado.',
      );
    }

    const { usuario, credencialQr } = registro;

    if (!credencialQr.estaActiva) {
      throw new ForbiddenException(
        'La credencial digital QR escaneada se encuentra desactivada.',
      );
    }

    if (
      credencialQr.fechaExpiracion &&
      credencialQr.fechaExpiracion.getTime() < Date.now()
    ) {
      throw new ForbiddenException(
        'La credencial digital QR escaneada ha expirado.',
      );
    }

    if (usuario.estado !== 'ACTIVO') {
      throw new ForbiddenException(
        `El titular de la credencial no puede realizar préstamos porque su cuenta se encuentra en estado ${usuario.estado}.`,
      );
    }

    return {
      valido: true,
      usuario: this.toUsuarioPublico(usuario),
      credencialQr,
    };
  }

  async listarPersonal(
    filtro: FiltroPersonalDto,
  ): Promise<PaginatedPersonalResponseDto> {
    const page = filtro.page ?? 1;
    const limit = filtro.limit ?? 10;

    const { items, totalItems } =
      await this.usuariosRepository.findPaginatedPersonal({
        ...filtro,
        page,
        limit,
      });

    const totalPages = totalItems > 0 ? Math.ceil(totalItems / limit) : 0;
    const now = new Date();

    return {
      data: items.map((row) => ({
        ...this.toUsuarioPublico(row.usuario),
        mfa: {
          habilitado: row.mfaHabilitado,
          bloqueadoHasta:
            row.mfaBloqueadoHasta && row.mfaBloqueadoHasta > now
              ? row.mfaBloqueadoHasta.toISOString()
              : null,
          fechaActivacion: row.mfaFechaActivacion
            ? row.mfaFechaActivacion.toISOString()
            : null,
        },
      })),
      meta: {
        page,
        limit,
        totalItems,
        totalPages,
      },
    };
  }

  async crearPersonal(
    dto: CrearPersonalDto,
    actor: AuthenticatedUser,
    meta?: MetadatosForensesRequest,
  ): Promise<UsuarioPublicoDto> {
    if (actor.rol !== 'ADMIN') {
      throw new ForbiddenException(
        'Únicamente un usuario con rol ADMIN puede crear cuentas de personal.',
      );
    }

    const passwordValida = this.assertStrongPassword(dto.password);

    const normalizedEmail = dto.email.trim().toLowerCase();
    const normalizedMatricula = dto.matriculaOIdentificador
      .trim()
      .toUpperCase();

    const [existingByEmail, existingByMatricula] = await Promise.all([
      this.usuariosRepository.findByEmail(normalizedEmail),
      this.usuariosRepository.findByMatricula(normalizedMatricula),
    ]);

    if (existingByEmail) {
      throw new ConflictException(
        `Ya existe una cuenta registrada con el correo electrónico ${normalizedEmail}.`,
      );
    }

    if (existingByMatricula) {
      throw new ConflictException(
        `Ya existe una cuenta registrada con el identificador ${normalizedMatricula}.`,
      );
    }

    const passwordHash = await bcrypt.hash(passwordValida, BCRYPT_SALT_ROUNDS);

    try {
      const creado = await this.usuariosRepository.crearPersonalEnTransaccion({
        matriculaOIdentificador: normalizedMatricula,
        nombre: dto.nombre.trim(),
        apellidos: dto.apellidos.trim(),
        email: normalizedEmail,
        passwordHash,
        rol: dto.rol,
        telefono: dto.telefono?.trim() ?? null,
        fotografiaUrl: dto.fotografiaUrl?.trim() ?? null,
        carreraOArea: dto.carreraOArea?.trim() ?? null,
        actorId: actor.id,
        actorRol: actor.rol,
        direccionIp: meta?.direccionIp ?? null,
        userAgent: meta?.userAgent ?? null,
      });

      return this.toUsuarioPublico(creado);
    } catch (error: unknown) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException(
          'El correo electrónico o el identificador ya se encuentran registrados en el sistema.',
        );
      }

      throw new InternalServerErrorException(
        'No fue posible registrar la cuenta de personal.',
      );
    }
  }

  async actualizarPersonal(
    usuarioId: string,
    dto: ActualizarPersonalDto,
    actor: AuthenticatedUser,
    meta?: MetadatosForensesRequest,
  ): Promise<UsuarioPublicoDto> {
    if (actor.rol !== 'ADMIN') {
      throw new ForbiddenException(
        'Únicamente un usuario con rol ADMIN puede modificar cuentas de personal.',
      );
    }

    const usuario = await this.usuariosRepository.findById(usuarioId);
    if (!usuario) {
      throw new NotFoundException(
        `No se encontró el integrante del personal con identificador ${usuarioId}.`,
      );
    }

    if (usuario.rol !== 'ADMIN' && usuario.rol !== 'BIBLIOTECARIO') {
      throw new BadRequestException(
        'Este endpoint solo permite gestionar cuentas con rol ADMIN o BIBLIOTECARIO.',
      );
    }

    if (
      usuario.id === actor.id &&
      ((dto.rol !== undefined && dto.rol !== 'ADMIN') ||
        (dto.estado !== undefined && dto.estado !== 'ACTIVO'))
    ) {
      throw new ForbiddenException(
        'No puedes cambiar tu propio rol ni suspender o inactivar tu propia cuenta administrativa.',
      );
    }

    const cambios: Partial<NuevoUsuarioRecord> = {};

    if (dto.matriculaOIdentificador !== undefined) {
      const normalizedMatricula = dto.matriculaOIdentificador
        .trim()
        .toUpperCase();
      if (normalizedMatricula !== usuario.matriculaOIdentificador) {
        const existing =
          await this.usuariosRepository.findByMatricula(normalizedMatricula);
        if (existing && existing.id !== usuario.id) {
          throw new ConflictException(
            `Ya existe una cuenta registrada con el identificador ${normalizedMatricula}.`,
          );
        }
        cambios.matriculaOIdentificador = normalizedMatricula;
      }
    }

    if (dto.email !== undefined) {
      const normalizedEmail = dto.email.trim().toLowerCase();
      if (normalizedEmail !== usuario.email.toLowerCase()) {
        const existing =
          await this.usuariosRepository.findByEmail(normalizedEmail);
        if (existing && existing.id !== usuario.id) {
          throw new ConflictException(
            `Ya existe una cuenta registrada con el correo electrónico ${normalizedEmail}.`,
          );
        }
        cambios.email = normalizedEmail;
      }
    }

    if (dto.nombre !== undefined) {
      cambios.nombre = dto.nombre.trim();
    }
    if (dto.apellidos !== undefined) {
      cambios.apellidos = dto.apellidos.trim();
    }
    if (dto.password !== undefined) {
      const passwordValida = this.assertStrongPassword(dto.password);
      cambios.passwordHash = await bcrypt.hash(
        passwordValida,
        BCRYPT_SALT_ROUNDS,
      );
    }
    if (dto.rol !== undefined) {
      cambios.rol = dto.rol;
    }
    if (dto.estado !== undefined) {
      cambios.estado = dto.estado;
      if (dto.estado === 'ACTIVO') {
        cambios.motivoRechazoOSuspension = null;
      }
    }
    if (dto.motivoRechazoOSuspension !== undefined) {
      cambios.motivoRechazoOSuspension =
        dto.motivoRechazoOSuspension?.trim() ?? null;
    }
    if (dto.telefono !== undefined) {
      cambios.telefono = dto.telefono?.trim() ?? null;
    }
    if (dto.carreraOArea !== undefined) {
      cambios.carreraOArea = dto.carreraOArea?.trim() ?? null;
    }
    if (dto.fotografiaUrl !== undefined) {
      cambios.fotografiaUrl = dto.fotografiaUrl?.trim() ?? null;
    }

    if (Object.keys(cambios).length === 0) {
      throw new BadRequestException(
        'Debe proporcionar al menos un campo para actualizar la cuenta de personal.',
      );
    }

    const esCambioSensible =
      (dto.rol !== undefined && dto.rol !== usuario.rol) ||
      (dto.estado !== undefined && dto.estado !== usuario.estado);

    let actualizado: UsuarioRecord;
    try {
      actualizado =
        await this.usuariosRepository.actualizarPersonalEnTransaccion({
          usuarioId: usuario.id,
          cambios,
          esCambioSensible,
          actorId: actor.id,
          actorRol: actor.rol,
          direccionIp: meta?.direccionIp ?? null,
          userAgent: meta?.userAgent ?? null,
        });
    } catch (error: unknown) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException(
          'El correo electrónico o el identificador ya se encuentran registrados en el sistema.',
        );
      }

      throw new InternalServerErrorException(
        'No fue posible actualizar la cuenta de personal.',
      );
    }

    if (
      dto.estado !== undefined &&
      dto.estado !== 'ACTIVO' &&
      dto.estado !== usuario.estado
    ) {
      await this.revocarSesionesPorEstado(usuario.id, dto.estado, actor, meta);
    }

    return this.toUsuarioPublico(actualizado);
  }

  async darDeBajaPersonal(
    usuarioId: string,
    actor: AuthenticatedUser,
    meta?: MetadatosForensesRequest,
  ): Promise<UsuarioPublicoDto> {
    if (actor.rol !== 'ADMIN') {
      throw new ForbiddenException(
        'Únicamente un usuario con rol ADMIN puede dar de baja cuentas de personal.',
      );
    }

    if (usuarioId === actor.id) {
      throw new ForbiddenException(
        'No puedes dar de baja tu propia cuenta administrativa.',
      );
    }

    const usuario = await this.usuariosRepository.findById(usuarioId);
    if (!usuario) {
      throw new NotFoundException(
        `No se encontró el integrante del personal con identificador ${usuarioId}.`,
      );
    }

    if (usuario.rol !== 'ADMIN' && usuario.rol !== 'BIBLIOTECARIO') {
      throw new BadRequestException(
        'Este endpoint solo permite dar de baja cuentas con rol ADMIN o BIBLIOTECARIO.',
      );
    }

    if (usuario.estado === 'INACTIVO') {
      return this.toUsuarioPublico(usuario);
    }

    const actualizado = await this.usuariosRepository.bajaPersonalEnTransaccion(
      {
        usuarioId: usuario.id,
        actorId: actor.id,
        actorRol: actor.rol,
        direccionIp: meta?.direccionIp ?? null,
        userAgent: meta?.userAgent ?? null,
      },
    );

    await this.revocarSesionesPorEstado(usuario.id, 'INACTIVO', actor, meta);

    return this.toUsuarioPublico(actualizado);
  }

  /**
   * Cierra de forma forzada todas las sesiones vigentes de un usuario
   * (p. ej. ante sospecha de robo de cuenta). Exclusivo ADMIN.
   */
  async revocarSesionesUsuario(
    usuarioId: string,
    actor: AuthenticatedUser,
    meta?: MetadatosForensesRequest,
  ): Promise<SesionesRevocadasResponseDto> {
    const usuario = await this.usuariosRepository.findById(usuarioId);
    if (!usuario) {
      throw new NotFoundException(
        `No se encontró el usuario con identificador ${usuarioId}.`,
      );
    }

    const revocadas = await this.sesionesService.revocarTodasDeUsuario(
      usuario.id,
      {
        actor: { id: actor.id, rol: actor.rol },
        motivo: 'cierre forzado por un administrador.',
        meta: this.toRequestMetadata(meta),
      },
    );

    return { revocadas };
  }

  private async revocarSesionesPorEstado(
    usuarioId: string,
    nuevoEstado: string,
    actor: AuthenticatedUser,
    meta?: MetadatosForensesRequest,
  ): Promise<void> {
    await this.sesionesService.revocarTodasDeUsuario(usuarioId, {
      actor: { id: actor.id, rol: actor.rol },
      motivo: `la cuenta pasó a estado ${nuevoEstado}.`,
      meta: this.toRequestMetadata(meta),
    });
  }

  private toRequestMetadata(meta?: MetadatosForensesRequest): {
    ip?: string;
    userAgent?: string;
  } {
    return {
      ip: meta?.direccionIp ?? undefined,
      userAgent: meta?.userAgent ?? undefined,
    };
  }

  private assertStrongPassword(password: unknown): string {
    if (typeof password !== 'string' || password.length === 0) {
      throw new BadRequestException('La contraseña es obligatoria.');
    }

    if (!isStrongPassword(password)) {
      throw new BadRequestException(STRONG_PASSWORD_MESSAGE);
    }

    return password;
  }

  private assertLimitesPrestamo(
    limiteLibros?: number,
    diasPrestamo?: number,
  ): void {
    if (
      limiteLibros !== undefined &&
      (!Number.isInteger(limiteLibros) ||
        limiteLibros < MIN_LIMITE_LIBROS ||
        limiteLibros > MAX_LIMITE_LIBROS)
    ) {
      throw new BadRequestException(
        `El límite de libros debe ser un entero entre ${MIN_LIMITE_LIBROS} y ${MAX_LIMITE_LIBROS}.`,
      );
    }

    if (
      diasPrestamo !== undefined &&
      (!Number.isInteger(diasPrestamo) ||
        diasPrestamo < MIN_DIAS_PRESTAMO ||
        diasPrestamo > MAX_DIAS_PRESTAMO)
    ) {
      throw new BadRequestException(
        `Los días de préstamo deben ser un entero entre ${MIN_DIAS_PRESTAMO} y ${MAX_DIAS_PRESTAMO}.`,
      );
    }
  }

  private parseFechaExpiracion(value?: string | null): Date | null {
    if (value === undefined || value === null || value.trim().length === 0) {
      return null;
    }

    const parsedDate = new Date(value);
    if (Number.isNaN(parsedDate.getTime())) {
      throw new BadRequestException(
        'La fecha de expiración de la credencial proporcionada no es válida.',
      );
    }

    if (parsedDate.getTime() <= Date.now()) {
      throw new BadRequestException(
        'La fecha de expiración de la credencial debe ser posterior a la fecha actual.',
      );
    }

    return parsedDate;
  }

  private resolverFotografiaPublica(fotografiaUrl: string | null): string {
    if (fotografiaUrl && fotografiaUrl.trim().length > 0) {
      return fotografiaUrl.trim();
    }

    return DEFAULT_USER_AVATAR_PLACEHOLDER;
  }

  private toUsuarioPublico(user: UsuarioRecord): UsuarioPublicoRecord {
    const {
      passwordHash: _omittedPassword,
      passwordActualizadoEn: _omittedPasswordUpdatedAt,
      ...publicUser
    } = user;
    void _omittedPassword;
    void _omittedPasswordUpdatedAt;
    return {
      ...publicUser,
      fotografiaUrl: this.resolverFotografiaPublica(publicUser.fotografiaUrl),
    };
  }

  private isUniqueConstraintError(error: unknown): boolean {
    if (typeof error !== 'object' || error === null) {
      return false;
    }

    const record = error as Record<string, unknown>;
    return record.code === '23505';
  }
}
