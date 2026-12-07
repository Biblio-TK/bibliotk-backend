import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import type { AuthenticatedUser } from '../../auth/interfaces/jwt-payload.interface';
import { extraerMetadatosForenses } from '../auditoria/utils/contexto-auditoria.util';
import { AutoprestamoService } from './autoprestamo.service';
import {
  AutorizarSolicitudAutoprestamoDto,
  CancelarSolicitudAutoprestamoDto,
  SolicitudAutoprestamoIdParamDto,
} from './dto/autorizar-solicitud-autoprestamo.dto';
import {
  ListaSolicitudesAutoprestamoResponseDto,
  ResultadoAutorizacionAutoprestamoDto,
  SolicitudAutoprestamoDetalladaDto,
} from './dto/autoprestamo-response.dto';
import { CrearSolicitudAutoprestamoDto } from './dto/crear-solicitud-autoprestamo.dto';
import { FiltroSolicitudesAutoprestamoDto } from './dto/filtro-solicitudes-autoprestamo.dto';

const ROLES_PERSONAL_BIBLIOTECA = ['ADMIN', 'BIBLIOTECARIO'] as const;

@ApiTags('Autoprestamo')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('autoprestamo')
export class AutoprestamoController {
  constructor(private readonly autoprestamoService: AutoprestamoService) {}

  /**
   * Crea una solicitud de autopréstamo pendiente de autorización en mostrador para el lector autenticado.
   */
  @Post('solicitudes')
  @Roles('LECTOR')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    operationId: 'crearSolicitudAutoprestamo',
    summary: 'Crear solicitud de autopréstamo pendiente',
    description:
      'Valida cupo, multas y disponibilidad de los ejemplares solicitados y genera una solicitud con folio AP-... en estado PENDIENTE, sin crear préstamos activos ni apartar físicamente los ejemplares hasta que el bibliotecario autorice en mostrador.',
  })
  @ApiCreatedResponse({
    description: 'Solicitud de autopréstamo creada en estado PENDIENTE.',
    type: SolicitudAutoprestamoDetalladaDto,
  })
  @ApiBadRequestResponse({
    description: 'Lista de ejemplares vacía o formato inválido.',
  })
  @ApiUnauthorizedResponse({
    description: 'Sesión no válida o expirada.',
  })
  @ApiForbiddenResponse({
    description:
      'Rol distinto a LECTOR, cuenta inactiva, credencial QR inválida o adeudos/vencidos pendientes.',
  })
  @ApiNotFoundResponse({
    description: 'Alguno de los ejemplares solicitados no existe.',
  })
  @ApiConflictResponse({
    description:
      'Alguno de los ejemplares no está disponible o la cantidad excede el cupo disponible.',
  })
  async crearSolicitud(
    @Body() dto: CrearSolicitudAutoprestamoDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req?: Request,
  ): Promise<SolicitudAutoprestamoDetalladaDto> {
    return this.autoprestamoService.crearSolicitud(
      dto,
      actor,
      extraerMetadatosForenses(req),
    );
  }

  /**
   * Lista las solicitudes de autopréstamo pendientes de autorización en mostrador.
   */
  @Get('solicitudes/pendientes')
  @Roles(...ROLES_PERSONAL_BIBLIOTECA)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'listarSolicitudesAutoprestamoPendientes',
    summary: 'Listar solicitudes de autopréstamo pendientes',
    description:
      'Expira automáticamente solicitudes vencidas y devuelve las solicitudes pendientes filtrables por folio, matrícula, término general o día actual.',
  })
  @ApiOkResponse({
    description: 'Listado de solicitudes de autopréstamo pendientes.',
    type: ListaSolicitudesAutoprestamoResponseDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Sesión no válida o expirada.',
  })
  @ApiForbiddenResponse({
    description: 'Sin permisos para consultar solicitudes de mostrador.',
  })
  async listarPendientes(
    @Query() filtro: FiltroSolicitudesAutoprestamoDto,
  ): Promise<ListaSolicitudesAutoprestamoResponseDto> {
    return this.autoprestamoService.listarPendientes(filtro);
  }

  /**
   * Consulta las solicitudes de autopréstamo generadas por el lector autenticado.
   */
  @Get('solicitudes/mias')
  @Roles('LECTOR')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'listarMisSolicitudesAutoprestamo',
    summary: 'Listar solicitudes de autopréstamo propias del lector',
    description:
      'Devuelve las solicitudes recientes (pendientes, autorizadas, canceladas o expiradas) del lector autenticado.',
  })
  @ApiOkResponse({
    description: 'Listado de solicitudes del lector.',
    type: ListaSolicitudesAutoprestamoResponseDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Sesión no válida o expirada.',
  })
  async listarMisSolicitudes(
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<ListaSolicitudesAutoprestamoResponseDto> {
    return this.autoprestamoService.listarMisSolicitudes(actor);
  }

  /**
   * Autoriza en mostrador una solicitud pendiente, creando los préstamos reales y marcando ejemplares como PRESTADO.
   */
  @Post('solicitudes/:id/autorizar')
  @Roles(...ROLES_PERSONAL_BIBLIOTECA)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'autorizarSolicitudAutoprestamo',
    summary: 'Autorizar solicitud de autopréstamo en mostrador',
    description:
      'Revalida disponibilidad, elegibilidad y cupo dentro de una transacción ACID; crea préstamos activos con bibliotecarioSalidaId poblado para los ejemplarIds confirmados (o todos los de la solicitud) y pasa la solicitud a AUTORIZADA.',
  })
  @ApiOkResponse({
    description:
      'Solicitud autorizada y préstamos activos generados exitosamente.',
    type: ResultadoAutorizacionAutoprestamoDto,
  })
  @ApiBadRequestResponse({
    description:
      'Identificador inválido o ejemplar confirmado ajeno a la solicitud.',
  })
  @ApiUnauthorizedResponse({
    description: 'Sesión no válida o expirada.',
  })
  @ApiForbiddenResponse({
    description: 'Sin permisos de personal de biblioteca o lector inelegible.',
  })
  @ApiNotFoundResponse({
    description: 'Solicitud de autopréstamo no encontrada.',
  })
  @ApiConflictResponse({
    description:
      'La solicitud ya fue autorizada, cancelada o expiró, algún ejemplar dejó de estar disponible o excede cupo.',
  })
  async autorizarSolicitud(
    @Param() params: SolicitudAutoprestamoIdParamDto,
    @Body() dto: AutorizarSolicitudAutoprestamoDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req?: Request,
  ): Promise<ResultadoAutorizacionAutoprestamoDto> {
    return this.autoprestamoService.autorizarSolicitud(
      params.id,
      dto,
      actor,
      extraerMetadatosForenses(req),
    );
  }

  /**
   * Cancela una solicitud pendiente sin generar préstamos ni alterar el estado de los ejemplares.
   */
  @Post('solicitudes/:id/cancelar')
  @Roles('ADMIN', 'BIBLIOTECARIO', 'LECTOR')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'cancelarSolicitudAutoprestamo',
    summary: 'Cancelar solicitud de autopréstamo',
    description:
      'Permite al lector propietario o al personal de biblioteca cancelar una solicitud PENDIENTE sin generar préstamos.',
  })
  @ApiOkResponse({
    description: 'Solicitud cancelada correctamente.',
    type: SolicitudAutoprestamoDetalladaDto,
  })
  @ApiBadRequestResponse({
    description: 'Identificador UUID inválido.',
  })
  @ApiUnauthorizedResponse({
    description: 'Sesión no válida o expirada.',
  })
  @ApiForbiddenResponse({
    description: 'Un lector no puede cancelar solicitudes de otro lector.',
  })
  @ApiNotFoundResponse({
    description: 'Solicitud de autopréstamo no encontrada.',
  })
  @ApiConflictResponse({
    description: 'La solicitud ya no se encuentra en estado PENDIENTE.',
  })
  async cancelarSolicitud(
    @Param() params: SolicitudAutoprestamoIdParamDto,
    @Body() dto: CancelarSolicitudAutoprestamoDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req?: Request,
  ): Promise<SolicitudAutoprestamoDetalladaDto> {
    return this.autoprestamoService.cancelarSolicitud(
      params.id,
      dto,
      actor,
      extraerMetadatosForenses(req),
    );
  }
}
