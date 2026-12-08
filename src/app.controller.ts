import { Controller, Get, HttpCode, HttpStatus } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AppService } from './app.service';
import { Public } from './auth/decorators/public.decorator';
import { HealthCheckResponseDto } from './dto/health-response.dto';

@ApiTags('Salud')
@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  /**
   * Endpoint raíz de bienvenida de la API.
   */
  @Get()
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'getHello',
    summary: 'Saludo inicial de la API',
    description: 'Devuelve un mensaje básico de respuesta del servidor.',
  })
  getHello(): string {
    return this.appService.getHello();
  }

  /**
   * Verifica que el servidor y la conexión a PostgreSQL estén disponibles.
   */
  @Get('health')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'checkHealth',
    summary: 'Verificar salud del servidor y base de datos',
    description:
      'Ejecuta una verificación ligera contra PostgreSQL para confirmar que la API y la base de datos están operativas.',
  })
  @ApiOkResponse({
    description: 'Servidor y base de datos operativos.',
    type: HealthCheckResponseDto,
  })
  @ApiServiceUnavailableResponse({
    description: 'No hay conexión disponible con la base de datos.',
  })
  async checkHealth(): Promise<HealthCheckResponseDto> {
    return this.appService.checkHealth();
  }
}
