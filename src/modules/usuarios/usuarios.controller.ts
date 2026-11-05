import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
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
  PaginatedUsuariosResponseDto,
  UsuarioPublicoDto,
  ValidacionQrMostradorDto,
} from './dto/filtro-usuarios.dto';
import { UsuariosService } from './usuarios.service';

@ApiTags('Usuarios')
@Controller('usuarios')
export class UsuariosController {
  constructor(private readonly usuariosService: UsuariosService) {}

  /**
   * Registra una solicitud de inscripción para un nuevo lector.
   */
  @Post('solicitud')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    operationId: 'crearSolicitudUsuario',
    summary: 'Registrar solicitud de inscripción',
    description:
      'Crea una nueva cuenta de lector en estado PENDIENTE verificando que la matrícula y el correo no estén duplicados.',
  })
  @ApiCreatedResponse({
    description: 'Solicitud creada exitosamente.',
    type: UsuarioPublicoDto,
  })
  @ApiBadRequestResponse({
    description: 'Datos de entrada inválidos.',
  })
  @ApiConflictResponse({
    description: 'La matrícula o el correo electrónico ya están registrados.',
  })
  async crearSolicitud(
    @Body() dto: CrearSolicitudUsuarioDto,
  ): Promise<UsuarioPublicoDto> {
    return this.usuariosService.crearSolicitud(dto);
  }

  /**
   * Obtiene el listado paginado de usuarios con filtros opcionales.
   */
  @Get()
  @HttpCode(HttpStatus.OK)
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
  async listarUsuarios(
    @Query() filtro: FiltroUsuariosDto,
  ): Promise<PaginatedUsuariosResponseDto> {
    return this.usuariosService.listarUsuarios(filtro);
  }

  /**
   * Aprueba, rechaza o suspende la cuenta de un usuario.
   */
  @Patch(':id/dictaminar')
  @HttpCode(HttpStatus.OK)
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
  @ApiForbiddenResponse({
    description: 'Sin permisos para dictaminar.',
  })
  @ApiNotFoundResponse({
    description: 'Usuario no encontrado.',
  })
  async dictaminarUsuario(
    @Param() params: UsuarioIdParamDto,
    @Body() dto: DictaminarUsuarioDto,
  ): Promise<DictamenUsuarioResponseDto> {
    return this.usuariosService.dictaminarUsuario(params.id, dto);
  }

  /**
   * Obtiene la credencial digital QR activa de un usuario.
   */
  @Get(':id/credencial')
  @HttpCode(HttpStatus.OK)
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
  @ApiForbiddenResponse({
    description: 'Usuario no activo o credencial inactiva/expirada.',
  })
  @ApiNotFoundResponse({
    description: 'Usuario o credencial no encontrada.',
  })
  async obtenerCredencialDigital(
    @Param() params: UsuarioIdParamDto,
  ): Promise<ExpedienteCredencialQrDto> {
    return this.usuariosService.obtenerCredencialDigital(params.id);
  }

  /**
   * Valida un código QR escaneado y devuelve los datos del lector.
   */
  @Get('qr/:token')
  @HttpCode(HttpStatus.OK)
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
  @ApiForbiddenResponse({
    description: 'Credencial inactiva/expirada o cuenta no activa.',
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
