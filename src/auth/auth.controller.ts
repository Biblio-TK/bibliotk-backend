import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { AuthService } from './auth.service';
import { CurrentUser } from './decorators/current-user.decorator';
import { LoginResponseDto } from './dto/login-response.dto';
import { LoginDto } from './dto/login.dto';
import { UserProfileDto } from './dto/user-profile.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import type { AuthenticatedUser } from './interfaces/jwt-payload.interface';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  /**
   * Autentica a un usuario mediante su correo electrónico o matrícula/identificador y contraseña.
   */
  @Post('login')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'login',
    summary: 'Iniciar sesión y obtener token JWT',
  })
  @ApiOkResponse({
    description: 'Autenticación exitosa.',
    type: LoginResponseDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Credenciales de acceso inválidas.',
  })
  @ApiForbiddenResponse({
    description:
      'La cuenta del usuario no se encuentra activa (PENDIENTE, RECHAZADO, SUSPENDIDO o INACTIVO).',
  })
  @ApiTooManyRequestsResponse({
    description:
      'Demasiados intentos de inicio de sesión. Intente nuevamente en un minuto.',
  })
  async login(
    @Body() loginDto: LoginDto,
    @Req() req?: Request,
  ): Promise<LoginResponseDto> {
    const userAgentHeader = req?.headers['user-agent'];
    const userAgent =
      typeof userAgentHeader === 'string' ? userAgentHeader : undefined;

    return this.authService.login(loginDto, {
      ip: req?.ip,
      userAgent,
    });
  }

  /**
   * Obtiene el perfil actualizado del usuario autenticado a partir de su token JWT.
   */
  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    operationId: 'getProfile',
    summary: 'Obtener perfil del usuario autenticado',
  })
  @ApiOkResponse({
    description: 'Perfil del usuario autenticado.',
    type: UserProfileDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Token JWT ausente, inválido o expirado.',
  })
  async getProfile(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<UserProfileDto> {
    return this.authService.getProfile(user.id);
  }
}
