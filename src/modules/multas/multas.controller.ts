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
  Req,
  UseGuards,
} from '@nestjs/common';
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
import type { Request } from 'express';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import type { AuthenticatedUser } from '../../auth/interfaces/jwt-payload.interface';
import type { ContextoAuditoriaRequest } from '../auditoria/interfaces/auditoria.interface';
import {
  ActualizarConfiguracionDto,
  ClaveConfiguracionParamDto,
  ParametroConfiguracionDto,
} from './dto/actualizar-configuracion.dto';
import { CondonarMultaDto } from './dto/condonar-multa.dto';
import { CrearMultaMaterialDto } from './dto/crear-multa-material.dto';
import {
  FiltroMultasDto,
  MultaDetalladaDto,
  PaginatedMultasResponseDto,
  ResultadoSincronizacionRetrasosDto,
  ResumenAdeudosUsuarioDto,
  UsuarioIdMultasParamDto,
} from './dto/filtro-multas.dto';
import {
  MultaIdParamDto,
  PagarMultaEfectivoDto,
} from './dto/pagar-multa-efectivo.dto';
import { MultasService } from './multas.service';

const ROLES_PERSONAL_BIBLIOTECA = ['ADMIN', 'BIBLIOTECARIO'] as const;
const ROLES_TODOS_AUTENTICADOS = ['ADMIN', 'BIBLIOTECARIO', 'LECTOR'] as const;

@ApiTags('Multas')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('multas')
export class MultasController {
  constructor(private readonly multasService: MultasService) {}

  /**
   * Detecta préstamos vencidos y calcula sus multas por retraso.
   */
  @Post('sincronizar-retrasos')
  @Roles(...ROLES_PERSONAL_BIBLIOTECA)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'sincronizarRetrasosMultas',
    summary: 'Calcular multas de préstamos vencidos',
    description:
      'Busca préstamos no devueltos con fecha límite vencida, los marca como VENCIDO y crea o actualiza sus multas pendientes.',
  })
  @ApiOkResponse({
    description: 'Cálculo de retrasos ejecutado.',
    type: ResultadoSincronizacionRetrasosDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Token inválido o expirado.',
  })
  @ApiForbiddenResponse({
    description: 'Sin permisos para ejecutar esta acción.',
  })
  async sincronizarRetrasos(
    @CurrentUser() actor?: AuthenticatedUser,
    @Req() req?: Request,
  ): Promise<ResultadoSincronizacionRetrasosDto> {
    return this.multasService.sincronizarRetrasos(
      this.construirContexto(actor, req),
    );
  }

  /**
   * Registra una multa por daño físico o pérdida de un ejemplar.
   */
  @Post('sancion-material')
  @Roles(...ROLES_PERSONAL_BIBLIOTECA)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    operationId: 'registrarSancionMaterial',
    summary: 'Registrar multa por daño o pérdida',
    description:
      'Crea una multa pendiente por daño o extravío de material y actualiza el estado del préstamo y del ejemplar.',
  })
  @ApiCreatedResponse({
    description: 'Multa registrada.',
    type: MultaDetalladaDto,
  })
  @ApiBadRequestResponse({
    description: 'Datos inválidos o falta indicar el monto.',
  })
  @ApiUnauthorizedResponse({
    description: 'Token inválido o expirado.',
  })
  @ApiForbiddenResponse({
    description: 'Sin permisos para registrar multas.',
  })
  @ApiNotFoundResponse({
    description: 'Préstamo no encontrado.',
  })
  async registrarSancionMaterial(
    @Body() dto: CrearMultaMaterialDto,
    @CurrentUser() actor?: AuthenticatedUser,
    @Req() req?: Request,
  ): Promise<MultaDetalladaDto> {
    return this.multasService.registrarSancionMaterial(
      dto,
      this.construirContexto(actor, req),
    );
  }

  /**
   * Registra el pago en efectivo de una multa pendiente.
   */
  @Patch(':id/pagar-efectivo')
  @Roles(...ROLES_PERSONAL_BIBLIOTECA)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'pagarMultaEfectivo',
    summary: 'Pagar multa en efectivo',
    description:
      'Marca una multa pendiente como pagada en efectivo y le asigna su folio de recibo.',
  })
  @ApiOkResponse({
    description: 'Pago registrado.',
    type: MultaDetalladaDto,
  })
  @ApiBadRequestResponse({
    description: 'Datos inválidos.',
  })
  @ApiUnauthorizedResponse({
    description: 'Token inválido o expirado.',
  })
  @ApiForbiddenResponse({
    description: 'Sin permisos para cobrar multas.',
  })
  @ApiNotFoundResponse({
    description: 'Multa no encontrada.',
  })
  @ApiConflictResponse({
    description: 'La multa ya fue pagada o condonada.',
  })
  async pagarMultaEfectivo(
    @Param() params: MultaIdParamDto,
    @Body() dto: PagarMultaEfectivoDto,
    @CurrentUser() actor?: AuthenticatedUser,
    @Req() req?: Request,
  ): Promise<MultaDetalladaDto> {
    return this.multasService.pagarMultaEfectivo(
      params.id,
      dto,
      this.construirContexto(actor, req),
    );
  }

  /**
   * Condona una multa pendiente con una justificación.
   */
  @Patch(':id/condonar')
  @Roles(...ROLES_PERSONAL_BIBLIOTECA)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'condonarMulta',
    summary: 'Condonar multa',
    description:
      'Cambia el estado de una multa pendiente a condonada guardando el motivo de autorización.',
  })
  @ApiOkResponse({
    description: 'Multa condonada.',
    type: MultaDetalladaDto,
  })
  @ApiBadRequestResponse({
    description: 'La justificación debe tener al menos 10 caracteres.',
  })
  @ApiUnauthorizedResponse({
    description: 'Token inválido o expirado.',
  })
  @ApiForbiddenResponse({
    description: 'Sin permisos para condonar multas.',
  })
  @ApiNotFoundResponse({
    description: 'Multa no encontrada.',
  })
  @ApiConflictResponse({
    description: 'La multa ya fue pagada o condonada.',
  })
  async condonarMulta(
    @Param() params: MultaIdParamDto,
    @Body() dto: CondonarMultaDto,
    @CurrentUser() actor?: AuthenticatedUser,
    @Req() req?: Request,
  ): Promise<MultaDetalladaDto> {
    return this.multasService.condonarMulta(
      params.id,
      dto,
      this.construirContexto(actor, req),
    );
  }

  /**
   * Obtiene el listado paginado de multas con filtros opcionales.
   */
  @Get()
  @Roles(...ROLES_PERSONAL_BIBLIOTECA)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'listarMultas',
    summary: 'Listar multas',
    description:
      'Consulta paginada de multas con filtros por estado, motivo, usuario o búsqueda por nombre y matrícula.',
  })
  @ApiOkResponse({
    description: 'Listado paginado de multas.',
    type: PaginatedMultasResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Filtros inválidos.',
  })
  @ApiUnauthorizedResponse({
    description: 'Token inválido o expirado.',
  })
  @ApiForbiddenResponse({
    description: 'Sin permisos para consultar el listado general.',
  })
  async listarMultas(
    @Query() filtro: FiltroMultasDto,
  ): Promise<PaginatedMultasResponseDto> {
    return this.multasService.listarMultas(filtro);
  }

  /**
   * Obtiene los parámetros configurables de préstamos y multas.
   */
  @Get('configuracion')
  @Roles(...ROLES_PERSONAL_BIBLIOTECA)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'listarConfiguracionMultas',
    summary: 'Consultar configuración de multas y préstamos',
    description:
      'Devuelve los parámetros actuales de tarifas, días de préstamo y límite de libros.',
  })
  @ApiOkResponse({
    description: 'Lista de parámetros de configuración.',
    type: [ParametroConfiguracionDto],
  })
  @ApiUnauthorizedResponse({
    description: 'Token inválido o expirado.',
  })
  @ApiForbiddenResponse({
    description: 'Sin permisos para consultar la configuración.',
  })
  async listarConfiguracion(): Promise<ParametroConfiguracionDto[]> {
    return this.multasService.listarConfiguracion();
  }

  /**
   * Actualiza el valor de un parámetro de configuración.
   */
  @Patch('configuracion/:clave')
  @Roles('ADMIN')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'actualizarConfiguracionMultas',
    summary: 'Actualizar parámetro de configuración',
    description:
      'Modifica el valor de un parámetro operativo (como la tarifa diaria de multa) y guarda el cambio en auditoría.',
  })
  @ApiOkResponse({
    description: 'Parámetro actualizado.',
    type: ParametroConfiguracionDto,
  })
  @ApiBadRequestResponse({
    description: 'Clave no permitida o valor con formato inválido.',
  })
  @ApiUnauthorizedResponse({
    description: 'Token inválido o expirado.',
  })
  @ApiForbiddenResponse({
    description: 'Solo el administrador puede modificar la configuración.',
  })
  @ApiNotFoundResponse({
    description: 'Parámetro no encontrado.',
  })
  async actualizarConfiguracion(
    @Param() params: ClaveConfiguracionParamDto,
    @Body() dto: ActualizarConfiguracionDto,
    @CurrentUser() actor?: AuthenticatedUser,
    @Req() req?: Request,
  ): Promise<ParametroConfiguracionDto> {
    return this.multasService.actualizarConfiguracion(
      params.clave,
      dto,
      this.construirContexto(actor, req),
    );
  }

  /**
   * Consulta las multas y el saldo pendiente de un usuario.
   */
  @Get('usuario/:usuarioId')
  @Roles(...ROLES_TODOS_AUTENTICADOS)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'obtenerAdeudosPorUsuario',
    summary: 'Consultar multas de un usuario',
    description:
      'Devuelve las multas del lector, el monto total pendiente y si tiene bloqueo por adeudo.',
  })
  @ApiOkResponse({
    description: 'Resumen de multas del usuario.',
    type: ResumenAdeudosUsuarioDto,
  })
  @ApiBadRequestResponse({
    description: 'ID de usuario inválido.',
  })
  @ApiUnauthorizedResponse({
    description: 'Token inválido o expirado.',
  })
  @ApiForbiddenResponse({
    description: 'No puedes consultar las multas de otro usuario.',
  })
  @ApiNotFoundResponse({
    description: 'Usuario no encontrado.',
  })
  async obtenerAdeudosPorUsuario(
    @Param() params: UsuarioIdMultasParamDto,
    @CurrentUser() actor?: AuthenticatedUser,
    @Req() req?: Request,
  ): Promise<ResumenAdeudosUsuarioDto> {
    return this.multasService.obtenerAdeudosPorUsuario(
      params.usuarioId,
      this.construirContexto(actor, req),
    );
  }

  private construirContexto(
    actor?: AuthenticatedUser,
    req?: Request,
  ): ContextoAuditoriaRequest {
    const forwardedHeader = req?.headers['x-forwarded-for'];
    let direccionIp: string | null = null;

    if (typeof forwardedHeader === 'string' && forwardedHeader.length > 0) {
      direccionIp = forwardedHeader.split(',')[0]?.trim().slice(0, 45) ?? null;
    } else if (typeof req?.ip === 'string' && req.ip.length > 0) {
      direccionIp = req.ip.slice(0, 45);
    }

    const uaHeader = req?.headers['user-agent'];
    const userAgent =
      typeof uaHeader === 'string' && uaHeader.trim().length > 0
        ? uaHeader.trim()
        : null;

    return {
      usuarioId: actor?.id ?? null,
      rolEnMomento: actor?.rol ?? null,
      direccionIp,
      userAgent,
    };
  }
}
