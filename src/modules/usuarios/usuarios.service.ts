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
import type {
  UsuarioPublicoRecord,
  UsuarioRecord,
} from '../../database/schema/usuarios.schema';
import type { CrearSolicitudUsuarioDto } from './dto/crear-solicitud-usuario.dto';
import type { DictaminarUsuarioDto } from './dto/dictaminar-usuario.dto';
import type {
  DictamenUsuarioResponseDto,
  ExpedienteCredencialQrDto,
  FiltroUsuariosDto,
  PaginatedUsuariosResponseDto,
  UsuarioConCredencialDto,
  UsuarioPublicoDto,
  ValidacionQrMostradorDto,
} from './dto/filtro-usuarios.dto';
import { UsuariosRepository } from './repositories/usuarios.repository';

const BCRYPT_SALT_ROUNDS = 10;
const QR_TOKEN_BYTES = 32;

@Injectable()
export class UsuariosService {
  constructor(private readonly usuariosRepository: UsuariosRepository) {}

  async crearSolicitud(
    dto: CrearSolicitudUsuarioDto,
  ): Promise<UsuarioPublicoDto> {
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

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_SALT_ROUNDS);

    try {
      const createdUser = await this.usuariosRepository.createSolicitud({
        matriculaOIdentificador: normalizedMatricula,
        nombre: dto.nombre.trim(),
        apellidos: dto.apellidos.trim(),
        email: normalizedEmail,
        passwordHash,
        telefono: dto.telefono?.trim() ?? null,
        fotografiaUrl: dto.fotografiaUrl?.trim() ?? null,
        carreraOArea: dto.carreraOArea?.trim() ?? null,
        rol: 'LECTOR',
        estado: 'PENDIENTE',
      });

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

  async dictaminarUsuario(
    usuarioId: string,
    dto: DictaminarUsuarioDto,
  ): Promise<DictamenUsuarioResponseDto> {
    const usuarioObjetivo = await this.usuariosRepository.findById(usuarioId);
    if (!usuarioObjetivo) {
      throw new NotFoundException(
        `No se encontró el usuario con identificador ${usuarioId}.`,
      );
    }

    const aprobador = await this.usuariosRepository.findById(dto.aprobadoPorId);
    if (!aprobador) {
      throw new NotFoundException(
        `No se encontró el usuario dictaminador con identificador ${dto.aprobadoPorId}.`,
      );
    }

    if (aprobador.rol !== 'ADMIN' && aprobador.rol !== 'BIBLIOTECARIO') {
      throw new ForbiddenException(
        'Únicamente el personal con rol ADMIN o BIBLIOTECARIO está autorizado para dictaminar cuentas de usuario.',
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

    let fechaExpiracionCredencial: Date | null = null;
    if (dto.fechaExpiracionCredencial) {
      const parsedDate = new Date(dto.fechaExpiracionCredencial);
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
      fechaExpiracionCredencial = parsedDate;
    }

    const qrTokenHash =
      dto.nuevoEstado === 'ACTIVO'
        ? randomBytes(QR_TOKEN_BYTES).toString('hex')
        : null;

    const resultado = await this.usuariosRepository.dictaminarEnTransaccion({
      usuarioId,
      nuevoEstado: dto.nuevoEstado,
      aprobadoPorId: aprobador.id,
      rolAprobador: aprobador.rol,
      motivoRechazoOSuspension:
        dto.nuevoEstado === 'ACTIVO' ? null : motivoNormalizado,
      fechaExpiracionCredencial,
      qrTokenHash,
    });

    return {
      usuario: this.toUsuarioPublico(resultado.usuario),
      credencialQr: resultado.credencialQr,
    };
  }

  async obtenerCredencialDigital(
    usuarioId: string,
  ): Promise<ExpedienteCredencialQrDto> {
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

    return {
      usuario: this.toUsuarioPublico(usuario),
      credencialQr,
    };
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

  private toUsuarioPublico(user: UsuarioRecord): UsuarioPublicoRecord {
    const { passwordHash: _omittedPassword, ...publicUser } = user;
    void _omittedPassword;
    return publicUser;
  }

  private isUniqueConstraintError(error: unknown): boolean {
    if (typeof error !== 'object' || error === null) {
      return false;
    }

    const record = error as Record<string, unknown>;
    return record.code === '23505';
  }
}
