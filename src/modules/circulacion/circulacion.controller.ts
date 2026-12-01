import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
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
import { CirculacionService } from './circulacion.service';
import { PrestamoResumenLectorDto } from './dto/expediente-lector-credencial-response.dto';

@ApiTags('Circulación')
@Controller('circulacion')
export class CirculacionController {
  constructor(private readonly circulacionService: CirculacionService) {}

  /**
   * Devuelve los préstamos activos del lector autenticado.
   */
  @Get('mis-prestamos')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('LECTOR')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    operationId: 'obtenerCirculacionMisPrestamos',
    deprecated: true,
    summary: 'Obtener mis préstamos activos (legado)',
    description:
      'Endpoint legado mantenido por compatibilidad. Devuelve los ejemplares en poder del lector autenticado con su fecha límite, días restantes y nivel de urgencia. Utilice preferentemente GET /prestamos/mis-prestamos.',
  })
  @ApiOkResponse({
    description: 'Préstamos activos del lector.',
    type: PrestamoResumenLectorDto,
    isArray: true,
  })
  @ApiUnauthorizedResponse({ description: 'Sesión no válida o expirada.' })
  @ApiForbiddenResponse({ description: 'El usuario no tiene el rol LECTOR.' })
  async obtenerMisPrestamos(
    @CurrentUser() usuario: AuthenticatedUser,
  ): Promise<PrestamoResumenLectorDto[]> {
    return this.circulacionService.obtenerMisPrestamos(usuario.id);
  }
}
