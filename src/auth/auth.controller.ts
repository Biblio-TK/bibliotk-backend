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
  ApiBadRequestResponse,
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
import { AuthService, type RequestMetadata } from './auth.service';
import { CurrentUser } from './decorators/current-user.decorator';
import { LoginResponseDto } from './dto/login-response.dto';
import { LoginDto } from './dto/login.dto';
import { RestablecerPasswordDto } from './dto/restablecer-password.dto';
import {
  PasswordResetMessageResponseDto,
  SolicitarRecuperacionPasswordDto,
} from './dto/solicitar-recuperacion-password.dto';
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
    return this.authService.login(loginDto, this.extractRequestMetadata(req));
  }

  /**
   * Solicita un enlace de recuperación de contraseña por correo electrónico.
   */
  @Post('password/solicitar')
  @Throttle({ default: { limit: 3, ttl: 15 * 60_000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'solicitarRecuperacionPassword',
    summary: 'Solicitar enlace de recuperación de contraseña',
    description:
      'Responde siempre con un mensaje genérico sin revelar si la cuenta existe. Si la cuenta está activa, envía un enlace temporal de un solo uso al correo electrónico.',
  })
  @ApiOkResponse({
    description: 'Solicitud procesada correctamente.',
    type: PasswordResetMessageResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'El correo electrónico proporcionado no tiene formato válido.',
  })
  @ApiTooManyRequestsResponse({
    description:
      'Demasiadas solicitudes de recuperación. Intente nuevamente en unos minutos.',
  })
  async solicitarRecuperacionPassword(
    @Body() dto: SolicitarRecuperacionPasswordDto,
    @Req() req?: Request,
  ): Promise<PasswordResetMessageResponseDto> {
    return this.authService.solicitarRecuperacionPassword(
      dto,
      this.extractRequestMetadata(req),
    );
  }

  /**
   * Restablece la contraseña utilizando un token de un solo uso válido y vigente.
   */
  @Post('password/restablecer')
  @Throttle({ default: { limit: 5, ttl: 15 * 60_000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'restablecerPassword',
    summary: 'Restablecer contraseña mediante token de recuperación',
    description:
      'Valida el token de un solo uso y la política de contraseña robusta, actualiza la contraseña e invalida sesiones JWT anteriores sin desactivar el MFA.',
  })
  @ApiOkResponse({
    description: 'Contraseña restablecida correctamente.',
    type: PasswordResetMessageResponseDto,
  })
  @ApiBadRequestResponse({
    description:
      'Token inválido/expirado o contraseña que no cumple con la política de seguridad.',
  })
  @ApiTooManyRequestsResponse({
    description:
      'Demasiados intentos de restablecimiento. Intente nuevamente en unos minutos.',
  })
  async restablecerPassword(
    @Body() dto: RestablecerPasswordDto,
    @Req() req?: Request,
  ): Promise<PasswordResetMessageResponseDto> {
    return this.authService.restablecerPassword(
      dto,
      this.extractRequestMetadata(req),
    );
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

  private extractRequestMetadata(req?: Request): RequestMetadata {
    const userAgentHeader = req?.headers['user-agent'];
    return {
      ip: req?.ip,
      userAgent:
        typeof userAgentHeader === 'string' ? userAgentHeader : undefined,
    };
  }
}
