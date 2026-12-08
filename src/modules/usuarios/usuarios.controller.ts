import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiConsumes,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Public } from '../../auth/decorators/public.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import { MfaGuard } from '../../auth/mfa/guards/mfa.guard';
import { RequireMfa } from '../../auth/mfa/decorators/require-mfa.decorator';
import { SesionesRevocadasResponseDto } from '../../auth/dto/sesion.dto';
import type { AuthenticatedUser } from '../../auth/interfaces/jwt-payload.interface';
import { extraerMetadatosForenses } from '../auditoria/utils/contexto-auditoria.util';
import { MiCredencialDigitalResponseDto } from '../circulacion/dto/expediente-lector-credencial-response.dto';
import { UploadArchivoResponseDto } from '../storage/dto/upload-archivo.dto';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_USER_PHOTO_SIZE_BYTES,
} from '../storage/storage.constants';
import { createMulterMemoryOptions } from '../storage/utils/file-validation.util';
import { ActualizarAlumnoDto } from './dto/actualizar-alumno.dto';
import { CrearAlumnoAdminDto } from './dto/crear-alumno-admin.dto';
import { CrearSolicitudUsuarioDto } from './dto/crear-solicitud-usuario.dto';
import {
  DictaminarUsuarioDto,
  QrTokenParamDto,
  UsuarioIdParamDto,
} from './dto/dictaminar-usuario.dto';
import {
  DictamenUsuarioResponseDto,
  ExpedienteCredencialQrDto,
  FiltroUsuariosDto,
  KpisUsuariosDto,
  PaginatedUsuariosResponseDto,
  UsuarioPublicoDto,
  ValidacionQrMostradorDto,
} from './dto/filtro-usuarios.dto';
import {
  ActualizarPersonalDto,
  CrearPersonalDto,
  FiltroPersonalDto,
  PaginatedPersonalResponseDto,
} from './dto/personal.dto';
import { UsuariosService } from './usuarios.service';

const ROLES_GESTION_PADRON = ['ADMIN', 'BIBLIOTECARIO'] as const;
const ROLES_TODOS_AUTENTICADOS = ['ADMIN', 'BIBLIOTECARIO', 'LECTOR'] as const;

@ApiTags('Usuarios')
@Controller('usuarios')
export class UsuariosController {
  constructor(private readonly usuariosService: UsuariosService) {}

  /**
   * Registra una solicitud de inscripción para un nuevo lector.
   */
  @Post('solicitud')
  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    operationId: 'crearSolicitudUsuario',
    summary: 'Registrar solicitud de inscripción',
    description:
      'Verifica el token anti-bot de Google reCAPTCHA y crea una nueva cuenta de lector en estado PENDIENTE comprobando que la matrícula y el correo no estén duplicados.',
  })
  @ApiCreatedResponse({
    description: 'Solicitud creada exitosamente.',
    type: UsuarioPublicoDto,
  })
  @ApiBadRequestResponse({
    description: 'Datos de entrada inválidos o token reCAPTCHA ausente/vacío.',
  })
  @ApiForbiddenResponse({
    description:
      'Verificación anti-bot (reCAPTCHA) rechazada, expirada o no disponible.',
  })
  @ApiConflictResponse({
    description: 'La matrícula o el correo electrónico ya están registrados.',
  })
  @ApiTooManyRequestsResponse({
    description:
      'Demasiadas solicitudes de registro desde esta dirección. Intente nuevamente en un minuto.',
  })
  async crearSolicitud(
    @Body() dto: CrearSolicitudUsuarioDto,
    @Req() req?: Request,
  ): Promise<UsuarioPublicoDto> {
    return this.usuariosService.crearSolicitud(
      dto,
      extraerMetadatosForenses(req),
    );
  }

  /**
   * Sube la fotografía oficial del solicitante previo al registro de su solicitud de inscripción.
   */
  @Post('solicitud/foto')
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseInterceptors(
    FileInterceptor(
      'foto',
      createMulterMemoryOptions(
        ALLOWED_IMAGE_MIME_TYPES,
        MAX_USER_PHOTO_SIZE_BYTES,
      ),
    ),
  )
  @HttpCode(HttpStatus.CREATED)
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['foto'],
      properties: {
        foto: {
          type: 'string',
          format: 'binary',
          description: 'Fotografía oficial (JPEG, PNG o WebP, máximo 2 MB).',
        },
      },
    },
  })
  @ApiOperation({
    operationId: 'subirFotografiaSolicitud',
    summary: 'Subir fotografía para solicitud de inscripción',
    description:
      'Valida tipo MIME/firma binaria y tamaño máximo (2 MB), almacena la fotografía en MinIO y devuelve la URL relativa para enviarla en POST /usuarios/solicitud.',
  })
  @ApiCreatedResponse({
    description: 'Fotografía validada y almacenada exitosamente.',
    type: UploadArchivoResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Archivo faltante, formato no permitido o imagen corrupta.',
  })
  @ApiPayloadTooLargeResponse({
    description: 'La fotografía excede el tamaño máximo de 2 MB.',
  })
  @ApiTooManyRequestsResponse({
    description:
      'Demasiadas subidas de fotografía desde esta dirección. Intente nuevamente en un minuto.',
  })
  async subirFotografiaSolicitud(
    @UploadedFile() foto: Express.Multer.File | undefined,
  ): Promise<UploadArchivoResponseDto> {
    return this.usuariosService.subirFotografiaSolicitud(foto);
  }

  /**
   * Obtiene las métricas rápidas del padrón de alumnos.
   */
  @Get('kpis')
  @Roles(...ROLES_GESTION_PADRON)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    operationId: 'obtenerKpisUsuarios',
    summary: 'Obtener KPIs del padrón',
    description:
      'Devuelve el total de alumnos, solventes, mora pendiente y credenciales QR emitidas para las tarjetas del padrón.',
  })
  @ApiOkResponse({
    description: 'Métricas del padrón de alumnos.',
    type: KpisUsuariosDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Sesión no válida o expirada.',
  })
  @ApiForbiddenResponse({
    description: 'Sin permisos para consultar el padrón.',
  })
  async obtenerKpis(): Promise<KpisUsuariosDto> {
    return this.usuariosService.obtenerKpis();
  }

  /**
   * Obtiene el listado paginado de usuarios con filtros opcionales.
   */
  @Get()
  @Roles(...ROLES_GESTION_PADRON)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    operationId: 'listarUsuarios',
    summary: 'Listar usuarios',
    description:
      'Consulta paginadamente el padrón de usuarios permitiendo filtrar por estado de cuenta, rol o búsqueda por nombre, matrícula y correo.',
  })
  @ApiOkResponse({
    description: 'Listado paginado de usuarios.',
    type: PaginatedUsuariosResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Parámetros de filtrado inválidos.',
  })
  @ApiForbiddenResponse({
    description: 'Sin permisos para consultar el padrón.',
  })
  async listarUsuarios(
    @Query() filtro: FiltroUsuariosDto,
  ): Promise<PaginatedUsuariosResponseDto> {
    return this.usuariosService.listarUsuarios(filtro);
  }

  /**
   * Registra directamente a un alumno en el padrón y emite su credencial QR.
   */
  @Post()
  @Roles(...ROLES_GESTION_PADRON)
  @HttpCode(HttpStatus.CREATED)
  @ApiBearerAuth()
  @ApiOperation({
    operationId: 'crearAlumno',
    summary: 'Alta directa de alumno',
    description:
      'Registra un alumno con rol LECTOR fijo, estado ACTIVO y emite su credencial digital QR en la misma transacción.',
  })
  @ApiCreatedResponse({
    description: 'Alumno registrado y credencial digital emitida.',
    type: ExpedienteCredencialQrDto,
  })
  @ApiBadRequestResponse({
    description: 'Datos de entrada inválidos.',
  })
  @ApiConflictResponse({
    description: 'La matrícula o el correo electrónico ya están registrados.',
  })
  @ApiForbiddenResponse({
    description: 'Sin permisos para registrar alumnos.',
  })
  async crearAlumno(
    @Body() dto: CrearAlumnoAdminDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req?: Request,
  ): Promise<ExpedienteCredencialQrDto> {
    return this.usuariosService.crearAlumno(
      dto,
      actor,
      extraerMetadatosForenses(req),
    );
  }

  /**
   * Lista las cuentas de personal administrativo y bibliotecario (exclusivo ADMIN).
   */
  @Get('personal')
  @Roles('ADMIN')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    operationId: 'listarPersonal',
    summary: 'Listar personal de biblioteca',
    description:
      'Consulta paginadamente las cuentas del personal con rol ADMIN o BIBLIOTECARIO permitiendo filtrar por rol, estado o término de búsqueda.',
  })
  @ApiOkResponse({
    description: 'Listado paginado de cuentas de personal.',
    type: PaginatedPersonalResponseDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Sesión no válida o expirada.',
  })
  @ApiForbiddenResponse({
    description:
      'Solo un administrador puede consultar la gestión de personal.',
  })
  async listarPersonal(
    @Query() filtro: FiltroPersonalDto,
  ): Promise<PaginatedPersonalResponseDto> {
    return this.usuariosService.listarPersonal(filtro);
  }

  /**
   * Crea una nueva cuenta de personal (ADMIN o BIBLIOTECARIO).
   */
  @Post('personal')
  @RequireMfa('PERSONAL_CREAR')
  @UseGuards(MfaGuard)
  @Roles('ADMIN')
  @HttpCode(HttpStatus.CREATED)
  @ApiBearerAuth()
  @ApiOperation({
    operationId: 'crearPersonal',
    summary: 'Registrar personal de biblioteca',
    description:
      'Crea una cuenta activa de personal con rol ADMIN o BIBLIOTECARIO y registra el evento en la bitácora de auditoría.',
  })
  @ApiCreatedResponse({
    description: 'Cuenta de personal creada exitosamente.',
    type: UsuarioPublicoDto,
  })
  @ApiBadRequestResponse({
    description: 'Datos de entrada inválidos.',
  })
  @ApiUnauthorizedResponse({
    description: 'Sesión no válida o expirada.',
  })
  @ApiForbiddenResponse({
    description: 'Solo un administrador puede crear cuentas de personal.',
  })
  @ApiConflictResponse({
    description: 'El identificador o correo electrónico ya están registrados.',
  })
  async crearPersonal(
    @Body() dto: CrearPersonalDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req?: Request,
  ): Promise<UsuarioPublicoDto> {
    return this.usuariosService.crearPersonal(
      dto,
      actor,
      extraerMetadatosForenses(req),
    );
  }

  /**
   * Actualiza los datos, rol o estado de una cuenta de personal (exclusivo ADMIN).
   */
  @Patch('personal/:id')
  @RequireMfa('PERSONAL_EDITAR')
  @UseGuards(MfaGuard)
  @Roles('ADMIN')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    operationId: 'actualizarPersonal',
    summary: 'Actualizar datos, rol o estado de personal',
    description:
      'Modifica datos generales, rol (ADMIN/BIBLIOTECARIO) o estado operativo (ACTIVO/SUSPENDIDO/INACTIVO) de una cuenta de personal con registro en auditoría.',
  })
  @ApiOkResponse({
    description: 'Cuenta de personal actualizada correctamente.',
    type: UsuarioPublicoDto,
  })
  @ApiBadRequestResponse({
    description:
      'Datos inválidos o el usuario objetivo no pertenece al personal.',
  })
  @ApiUnauthorizedResponse({
    description: 'Sesión no válida o expirada.',
  })
  @ApiForbiddenResponse({
    description:
      'Solo un administrador puede modificar personal, y no puede degradar ni desactivar su propia cuenta.',
  })
  @ApiNotFoundResponse({
    description: 'Cuenta de personal no encontrada.',
  })
  @ApiConflictResponse({
    description: 'El identificador o correo electrónico ya están registrados.',
  })
  async actualizarPersonal(
    @Param() params: UsuarioIdParamDto,
    @Body() dto: ActualizarPersonalDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req?: Request,
  ): Promise<UsuarioPublicoDto> {
    return this.usuariosService.actualizarPersonal(
      params.id,
      dto,
      actor,
      extraerMetadatosForenses(req),
    );
  }

  /**
   * Aplica la baja lógica de una cuenta de personal (exclusivo ADMIN).
   */
  @Delete('personal/:id')
  @RequireMfa('PERSONAL_BAJA')
  @UseGuards(MfaGuard)
  @Roles('ADMIN')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    operationId: 'darDeBajaPersonal',
    summary: 'Baja lógica de personal de biblioteca',
    description:
      'Cambia el estado de una cuenta de personal (ADMIN o BIBLIOTECARIO) a INACTIVO y registra el evento en auditoría.',
  })
  @ApiOkResponse({
    description: 'Cuenta de personal dada de baja correctamente.',
    type: UsuarioPublicoDto,
  })
  @ApiBadRequestResponse({
    description: 'El usuario objetivo no pertenece al personal.',
  })
  @ApiUnauthorizedResponse({
    description: 'Sesión no válida o expirada.',
  })
  @ApiForbiddenResponse({
    description:
      'Solo un administrador puede dar de baja personal y no puede darse de baja a sí mismo.',
  })
  @ApiNotFoundResponse({
    description: 'Cuenta de personal no encontrada.',
  })
  async darDeBajaPersonal(
    @Param() params: UsuarioIdParamDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req?: Request,
  ): Promise<UsuarioPublicoDto> {
    return this.usuariosService.darDeBajaPersonal(
      params.id,
      actor,
      extraerMetadatosForenses(req),
    );
  }

  /**
   * Aprueba, rechaza o suspende la cuenta de un usuario.
   */
  @Patch(':id/dictaminar')
  @RequireMfa('USUARIO_DICTAMINAR')
  @UseGuards(MfaGuard)
  @Roles(...ROLES_GESTION_PADRON)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    operationId: 'dictaminarUsuario',
    summary: 'Dictaminar estado de usuario',
    description:
      'Actualiza el estado de una cuenta a ACTIVO, RECHAZADO o SUSPENDIDO. Al aprobarse, emite o reactiva automáticamente su credencial digital QR.',
  })
  @ApiOkResponse({
    description: 'Dictamen aplicado correctamente.',
    type: DictamenUsuarioResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Datos inválidos o falta el motivo de rechazo/suspensión.',
  })
  @ApiUnauthorizedResponse({
    description: 'Sesión no válida o expirada.',
  })
  @ApiForbiddenResponse({
    description: 'Sin permisos para dictaminar.',
  })
  @ApiNotFoundResponse({
    description: 'Usuario no encontrado.',
  })
  async dictaminarUsuario(
    @Param() params: UsuarioIdParamDto,
    @Body() dto: DictaminarUsuarioDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req?: Request,
  ): Promise<DictamenUsuarioResponseDto> {
    return this.usuariosService.dictaminarUsuario(
      params.id,
      dto,
      actor,
      extraerMetadatosForenses(req),
    );
  }

  /**
   * Actualiza o reemplaza la fotografía oficial de un usuario existente (personal autorizado).
   */
  @Patch(':id/foto')
  @Roles(...ROLES_GESTION_PADRON)
  @UseInterceptors(
    FileInterceptor(
      'foto',
      createMulterMemoryOptions(
        ALLOWED_IMAGE_MIME_TYPES,
        MAX_USER_PHOTO_SIZE_BYTES,
      ),
    ),
  )
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['foto'],
      properties: {
        foto: {
          type: 'string',
          format: 'binary',
          description: 'Fotografía oficial (JPEG, PNG o WebP, máximo 2 MB).',
        },
      },
    },
  })
  @ApiOperation({
    operationId: 'actualizarFotografiaUsuario',
    summary: 'Actualizar fotografía de usuario',
    description:
      'Sube una nueva fotografía oficial a MinIO, actualiza fotografiaUrl en PostgreSQL y elimina la fotografía anterior si pertenecía al almacenamiento local.',
  })
  @ApiOkResponse({
    description: 'Fotografía del usuario actualizada correctamente.',
    type: UsuarioPublicoDto,
  })
  @ApiBadRequestResponse({
    description: 'Archivo faltante, formato no permitido o imagen corrupta.',
  })
  @ApiPayloadTooLargeResponse({
    description: 'La fotografía excede el tamaño máximo de 2 MB.',
  })
  @ApiUnauthorizedResponse({
    description: 'Sesión no válida o expirada.',
  })
  @ApiForbiddenResponse({
    description: 'Sin permisos para actualizar fotografías de usuarios.',
  })
  @ApiNotFoundResponse({
    description: 'Usuario no encontrado.',
  })
  async actualizarFotografiaUsuario(
    @Param() params: UsuarioIdParamDto,
    @UploadedFile() foto: Express.Multer.File | undefined,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req?: Request,
  ): Promise<UsuarioPublicoDto> {
    return this.usuariosService.actualizarFotografiaUsuario(
      params.id,
      foto,
      actor,
      extraerMetadatosForenses(req),
    );
  }

  /**
   * Actualiza los datos de un alumno sin permitir modificar su rol.
   */
  @Patch(':id')
  @Roles(...ROLES_GESTION_PADRON)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    operationId: 'actualizarAlumno',
    summary: 'Actualizar datos de alumno',
    description:
      'Actualiza los datos editables de un alumno. El rol permanece fijo en LECTOR.',
  })
  @ApiOkResponse({
    description: 'Datos del alumno actualizados.',
    type: UsuarioPublicoDto,
  })
  @ApiBadRequestResponse({
    description: 'Datos inválidos o el usuario no es un alumno LECTOR.',
  })
  @ApiConflictResponse({
    description: 'La matrícula o el correo electrónico ya están registrados.',
  })
  @ApiNotFoundResponse({
    description: 'Usuario no encontrado.',
  })
  async actualizarAlumno(
    @Param() params: UsuarioIdParamDto,
    @Body() dto: ActualizarAlumnoDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req?: Request,
  ): Promise<UsuarioPublicoDto> {
    return this.usuariosService.actualizarAlumno(
      params.id,
      dto,
      actor,
      extraerMetadatosForenses(req),
    );
  }

  /**
   * Revoca la credencial vigente y emite un nuevo código QR.
   */
  @Post(':id/credencial/regenerar')
  @RequireMfa('USUARIO_CREDENCIAL_REGENERAR')
  @UseGuards(MfaGuard)
  @Roles(...ROLES_GESTION_PADRON)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    operationId: 'regenerarCredencialQr',
    summary: 'Regenerar credencial QR',
    description:
      'Revoca el código QR anterior y genera uno nuevo para la credencial digital del alumno.',
  })
  @ApiOkResponse({
    description: 'Credencial QR regenerada correctamente.',
    type: ExpedienteCredencialQrDto,
  })
  @ApiBadRequestResponse({
    description: 'El usuario no es un alumno activo con rol LECTOR.',
  })
  @ApiNotFoundResponse({
    description: 'Usuario no encontrado.',
  })
  async regenerarCredencialQr(
    @Param() params: UsuarioIdParamDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req?: Request,
  ): Promise<ExpedienteCredencialQrDto> {
    return this.usuariosService.regenerarCredencial(
      params.id,
      actor,
      extraerMetadatosForenses(req),
    );
  }

  /**
   * Aplica la baja lógica de un alumno y deshabilita su credencial QR.
   */
  @Delete(':id')
  @RequireMfa('USUARIO_BAJA')
  @UseGuards(MfaGuard)
  @Roles(...ROLES_GESTION_PADRON)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    operationId: 'darDeBajaAlumno',
    summary: 'Baja lógica de alumno',
    description:
      'Cambia el estado del alumno a INACTIVO y deshabilita su credencial digital QR.',
  })
  @ApiOkResponse({
    description: 'Alumno dado de baja correctamente.',
    type: UsuarioPublicoDto,
  })
  @ApiBadRequestResponse({
    description: 'El usuario no es un alumno con rol LECTOR.',
  })
  @ApiNotFoundResponse({
    description: 'Usuario no encontrado.',
  })
  async darDeBajaAlumno(
    @Param() params: UsuarioIdParamDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req?: Request,
  ): Promise<UsuarioPublicoDto> {
    return this.usuariosService.darDeBaja(
      params.id,
      actor,
      extraerMetadatosForenses(req),
    );
  }

  /**
   * Cierra todas las sesiones activas de un usuario (exclusivo ADMIN).
   */
  @Delete(':id/sesiones')
  @RequireMfa('USUARIO_SESIONES_REVOCAR')
  @UseGuards(MfaGuard)
  @Roles('ADMIN')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    operationId: 'revocarSesionesUsuario',
    summary: 'Forzar cierre de todas las sesiones de un usuario',
    description:
      'Revoca todas las sesiones vigentes del usuario indicado (p. ej. ante sospecha de robo de cuenta) y lo registra en auditoría. Requiere prueba step-up MFA.',
  })
  @ApiOkResponse({
    description: 'Sesiones cerradas.',
    type: SesionesRevocadasResponseDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Sesión no válida o expirada.',
  })
  @ApiForbiddenResponse({
    description:
      'Solo un administrador puede cerrar sesiones de otros usuarios.',
  })
  @ApiNotFoundResponse({
    description: 'Usuario no encontrado.',
  })
  async revocarSesionesUsuario(
    @Param() params: UsuarioIdParamDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req?: Request,
  ): Promise<SesionesRevocadasResponseDto> {
    return this.usuariosService.revocarSesionesUsuario(
      params.id,
      actor,
      extraerMetadatosForenses(req),
    );
  }

  /**
   * Obtiene el expediente y la credencial digital del lector autenticado.
   * El identificador se toma del JWT, nunca de la URL.
   */
  @Get('mi-credencial')
  @Roles('LECTOR', 'BIBLIOTECARIO', 'ADMIN')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    operationId: 'obtenerMiCredencial',
    summary: 'Obtener mi credencial digital universitaria',
    description:
      'Devuelve la identidad del lector autenticado, su llave digital activa y el resumen de circulación con los ejemplares en posesión.',
  })
  @ApiOkResponse({
    description: 'Expediente, credencial y estado de circulación del lector.',
    type: MiCredencialDigitalResponseDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Sesión no válida o expirada.',
  })
  @ApiForbiddenResponse({
    description: 'Cuenta inactiva, credencial revocada o expirada.',
  })
  @ApiNotFoundResponse({
    description: 'El usuario no cuenta con una credencial emitida.',
  })
  async obtenerMiCredencial(
    @CurrentUser() usuario: AuthenticatedUser,
  ): Promise<MiCredencialDigitalResponseDto> {
    return this.usuariosService.obtenerMiCredencial(usuario.id);
  }

  /**
   * Obtiene la credencial digital QR activa de un usuario.
   */
  @Get(':id/credencial')
  @Roles(...ROLES_TODOS_AUTENTICADOS)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    operationId: 'obtenerCredencialDigital',
    summary: 'Obtener credencial digital',
    description:
      'Devuelve los datos del usuario y su credencial QR activa para mostrar el gafete digital en la aplicación móvil.',
  })
  @ApiOkResponse({
    description: 'Expediente y credencial digital del usuario.',
    type: ExpedienteCredencialQrDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Sesión no válida o expirada.',
  })
  @ApiForbiddenResponse({
    description:
      'Sin permisos para consultar esta credencial, usuario no activo o credencial inactiva/expirada.',
  })
  @ApiNotFoundResponse({
    description: 'Usuario o credencial no encontrada.',
  })
  async obtenerCredencialDigital(
    @Param() params: UsuarioIdParamDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<ExpedienteCredencialQrDto> {
    return this.usuariosService.obtenerCredencialDigital(params.id, actor);
  }

  /**
   * Valida un código QR escaneado y devuelve los datos del lector.
   */
  @Get('qr/:token')
  @Roles(...ROLES_GESTION_PADRON)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    operationId: 'validarTokenQrMostrador',
    summary: 'Validar código QR',
    description:
      'Verifica en mostrador o kiosco que el token QR escaneado pertenezca a una credencial vigente y a un lector con cuenta activa.',
  })
  @ApiOkResponse({
    description: 'Código QR válido.',
    type: ValidacionQrMostradorDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Sesión no válida o expirada.',
  })
  @ApiForbiddenResponse({
    description:
      'Sin permisos para validar credenciales en mostrador, credencial inactiva/expirada o cuenta no activa.',
  })
  @ApiNotFoundResponse({
    description: 'Código QR no encontrado.',
  })
  async validarTokenQrMostrador(
    @Param() params: QrTokenParamDto,
  ): Promise<ValidacionQrMostradorDto> {
    return this.usuariosService.validarTokenQrMostrador(params.token);
  }
}
