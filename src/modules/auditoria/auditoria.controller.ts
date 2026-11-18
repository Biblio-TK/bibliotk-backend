import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Roles } from '../../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { AuditoriaService } from './auditoria.service';
import {
  FiltroLogsAuditoriaDto,
  LogAuditoriaDetalleDto,
  LogIdParamDto,
  PaginatedLogsAuditoriaResponseDto,
} from './dto/filtro-logs-auditoria.dto';

@ApiTags('Auditoria')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('auditoria')
export class AuditoriaController {
  constructor(private readonly auditoriaService: AuditoriaService) {}

  /**
   * Obtiene el listado paginado de eventos de auditoría.
   */
  @Get('logs')
  @Roles('ADMIN')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'consultarBitacoraAuditoria',
    summary: 'Listar eventos de auditoría',
    description:
      'Consulta paginada de la bitácora del sistema con filtros por módulo, nivel, usuario, acción y fechas.',
  })
  @ApiOkResponse({
    description: 'Listado paginado de auditoría.',
    type: PaginatedLogsAuditoriaResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Filtros o rango de fechas inválidos.',
  })
  @ApiUnauthorizedResponse({
    description: 'Token inválido o expirado.',
  })
  @ApiForbiddenResponse({
    description: 'Acceso exclusivo para administradores.',
  })
  async consultarBitacora(
    @Query() filtro: FiltroLogsAuditoriaDto,
  ): Promise<PaginatedLogsAuditoriaResponseDto> {
    return this.auditoriaService.consultarBitacora(filtro);
  }

  /**
   * Obtiene el detalle de un registro de auditoría por su ID.
   */
  @Get('logs/:id')
  @Roles('ADMIN')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'obtenerDetalleLogAuditoria',
    summary: 'Obtener detalle de un evento de auditoría',
    description:
      'Devuelve toda la información de un evento registrado, incluyendo los datos anteriores y nuevos.',
  })
  @ApiOkResponse({
    description: 'Detalle del evento de auditoría.',
    type: LogAuditoriaDetalleDto,
  })
  @ApiBadRequestResponse({
    description: 'ID inválido.',
  })
  @ApiUnauthorizedResponse({
    description: 'Token inválido o expirado.',
  })
  @ApiForbiddenResponse({
    description: 'Acceso exclusivo para administradores.',
  })
  @ApiNotFoundResponse({
    description: 'Registro de auditoría no encontrado.',
  })
  async obtenerDetalleLog(
    @Param() params: LogIdParamDto,
  ): Promise<LogAuditoriaDetalleDto> {
    return this.auditoriaService.obtenerDetalleLog(params.id);
  }
}
