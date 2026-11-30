import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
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
import { extraerMetadatosForenses } from '../auditoria/utils/contexto-auditoria.util';
import { SyncBatchDto } from './dto/sync-batch.dto';
import { FiltroHistorialSyncDto } from './dto/sync-historial-query.dto';
import {
  PaginatedHistorialSyncResponseDto,
  SyncBatchResponseDto,
} from './dto/sync-response.dto';
import { SyncOfflineService } from './sync-offline.service';

const ROLES_PERSONAL_BIBLIOTECA = ['ADMIN', 'BIBLIOTECARIO'] as const;

@ApiTags('SyncOffline')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(...ROLES_PERSONAL_BIBLIOTECA)
@Controller('sync')
export class SyncOfflineController {
  constructor(private readonly syncOfflineService: SyncOfflineService) {}

  /**
   * Sincroniza un lote de operaciones offline (`PRESTAMO` y `DEVOLUCION`) en orden cronológico (RF-18..20).
   */
  @Post('batch')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'sincronizarLoteOffline',
    summary: 'Sincronizar lote de operaciones offline',
    description:
      'Procesa cronológicamente operaciones capturadas en modo offline garantizando idempotencia por idTransaccionLocal y registrando resultados o conflictos en cola_sincronizacion_offline.',
  })
  @ApiOkResponse({
    description:
      'Lote procesado con detalle individual por operación (SINCRONIZADO, DUPLICADO_OMITIDO o CONFLICTO).',
    type: SyncBatchResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Estructura o parámetros inválidos en el lote recibido.',
  })
  @ApiUnauthorizedResponse({
    description: 'Sesión no válida o expirada.',
  })
  @ApiForbiddenResponse({
    description:
      'Solo el personal de biblioteca (ADMIN o BIBLIOTECARIO) puede sincronizar lotes offline.',
  })
  async sincronizarLote(
    @Body() dto: SyncBatchDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req?: Request,
  ): Promise<SyncBatchResponseDto> {
    return this.syncOfflineService.sincronizarLote(
      dto,
      actor,
      extraerMetadatosForenses(req),
    );
  }

  /**
   * Consulta el historial paginado de sincronizaciones offline y conflictos para el panel administrativo (RF-19).
   */
  @Get('historial')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'listarHistorialSincronizacion',
    summary: 'Listar historial de sincronización offline',
    description:
      'Devuelve el listado paginado de operaciones registradas en cola_sincronizacion_offline con filtros por tipo, resultado, terminal, operador y rango de fechas.',
  })
  @ApiOkResponse({
    description: 'Listado paginado del historial de sincronización offline.',
    type: PaginatedHistorialSyncResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Filtros o rango de fechas inválidos.',
  })
  @ApiUnauthorizedResponse({
    description: 'Sesión no válida o expirada.',
  })
  @ApiForbiddenResponse({
    description:
      'Solo el personal de biblioteca (ADMIN o BIBLIOTECARIO) puede consultar el historial offline.',
  })
  async listarHistorial(
    @Query() filtro: FiltroHistorialSyncDto,
  ): Promise<PaginatedHistorialSyncResponseDto> {
    return this.syncOfflineService.listarHistorial(filtro);
  }
}
