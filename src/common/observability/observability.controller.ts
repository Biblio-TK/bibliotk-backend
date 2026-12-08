import { Controller, Get, HttpCode, HttpStatus } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Roles } from '../../auth/decorators/roles.decorator';
import { MetricasServidorDto } from './dto/metricas-servidor.dto';
import { MetricsService } from './metrics.service';

@ApiTags('Salud')
@ApiBearerAuth()
@Controller('health')
export class ObservabilityController {
  constructor(private readonly metricsService: MetricsService) {}

  /**
   * Métricas operativas del proceso para monitoreo continuo.
   */
  @Get('metrics')
  @Roles('ADMIN')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'obtenerMetricasServidor',
    summary: 'Métricas del servidor (solo ADMIN)',
    description:
      'Devuelve uptime, peticiones por código de estado, latencia p50/p95 de las últimas 1000 peticiones y el estado de PostgreSQL. Los contadores viven en memoria y se reinician con cada despliegue.',
  })
  @ApiOkResponse({
    description: 'Métricas actuales del proceso.',
    type: MetricasServidorDto,
  })
  @ApiUnauthorizedResponse({ description: 'Token ausente o inválido.' })
  @ApiForbiddenResponse({ description: 'El usuario no es ADMIN.' })
  async obtenerMetricas(): Promise<MetricasServidorDto> {
    return this.metricsService.obtenerMetricas();
  }
}
