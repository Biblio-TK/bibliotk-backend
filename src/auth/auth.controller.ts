import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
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
import { Public } from './decorators/public.decorator';
import { LoginResponseDto } from './dto/login-response.dto';
import { LoginDto } from './dto/login.dto';
import { RestablecerPasswordDto } from './dto/restablecer-password.dto';
import {
  PasswordResetMessageResponseDto,
  SolicitarRecuperacionPasswordDto,
} from './dto/solicitar-recuperacion-password.dto';
import {
  SesionActivaDto,
  SesionesRevocadasResponseDto,
  SesionIdParamDto,
} from './dto/sesion.dto';
import { UserProfileDto } from './dto/user-profile.dto';
import type { AuthenticatedUser } from './interfaces/jwt-payload.interface';
import { RequireMfa } from './mfa/decorators/require-mfa.decorator';
import { MfaGuard } from './mfa/guards/mfa.guard';
import { SesionesService } from './sesiones.service';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly sesionesService: SesionesService,
  ) {}

  /**
   * Autentica a un usuario mediante su correo electrónico o matrícula/identificador y contraseña.
   */
  @Post('login')
  @Public()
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
  @Public()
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
  @Public()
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

  /**
   * Lista las sesiones vigentes del usuario autenticado, marcando la actual.
   */
  @Get('sesiones')
  @ApiBearerAuth()
  @ApiOperation({
    operationId: 'listarSesiones',
    summary: 'Listar sesiones activas del usuario',
    description:
      'Devuelve las sesiones no cerradas ni expiradas, ordenadas por última actividad. La sesión del token actual lleva `actual: true`.',
  })
  @ApiOkResponse({
    description: 'Sesiones vigentes del usuario.',
    type: SesionActivaDto,
    isArray: true,
  })
  @ApiUnauthorizedResponse({
    description:
      'Token JWT ausente, inválido, expirado o de una sesión cerrada.',
  })
  async listarSesiones(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<SesionActivaDto[]> {
    return this.sesionesService.listar(user);
  }

  /**
   * Cierra todas las sesiones del usuario excepto la actual.
   */
  @Post('sesiones/cerrar-otras')
  @RequireMfa('SESION_REVOCAR')
  @UseGuards(MfaGuard)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    operationId: 'cerrarOtrasSesiones',
    summary: 'Cerrar las demás sesiones',
    description:
      'Revoca todas las sesiones vigentes salvo la del token actual. El personal con MFA debe enviar una prueba step-up (`X-MFA-Proof`).',
  })
  @ApiOkResponse({
    description: 'Sesiones cerradas.',
    type: SesionesRevocadasResponseDto,
  })
  @ApiUnauthorizedResponse({
    description:
      'Token JWT ausente, inválido, expirado o de una sesión cerrada.',
  })
  async cerrarOtrasSesiones(
    @CurrentUser() user: AuthenticatedUser,
    @Req() req?: Request,
  ): Promise<SesionesRevocadasResponseDto> {
    return this.sesionesService.cerrarOtras(
      user,
      this.extractRequestMetadata(req),
    );
  }

  /**
   * Cierra una sesión propia, por ejemplo la de otro dispositivo.
   */
  @Delete('sesiones/:id')
  @RequireMfa('SESION_REVOCAR')
  @UseGuards(MfaGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @ApiOperation({
    operationId: 'cerrarSesion',
    summary: 'Cerrar una sesión propia',
    description:
      'Revoca la sesión indicada si pertenece al usuario; su token deja de funcionar en la siguiente petición. El personal con MFA debe enviar una prueba step-up (`X-MFA-Proof`).',
  })
  @ApiNoContentResponse({ description: 'Sesión cerrada.' })
  @ApiBadRequestResponse({
    description: 'El identificador de sesión no es un UUID válido.',
  })
  @ApiUnauthorizedResponse({
    description:
      'Token JWT ausente, inválido, expirado o de una sesión cerrada.',
  })
  @ApiNotFoundResponse({
    description: 'La sesión no existe, ya está cerrada o es de otro usuario.',
  })
  async cerrarSesion(
    @Param() params: SesionIdParamDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req?: Request,
  ): Promise<void> {
    await this.sesionesService.cerrar(
      user,
      params.id,
      this.extractRequestMetadata(req),
    );
  }

  /**
   * Cierra la sesión del token actual en el servidor.
   */
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @ApiOperation({
    operationId: 'logout',
    summary: 'Cerrar la sesión actual',
    description:
      'Revoca la sesión del token enviado; el token deja de ser válido aunque no haya expirado.',
  })
  @ApiNoContentResponse({ description: 'Sesión cerrada.' })
  @ApiUnauthorizedResponse({
    description:
      'Token JWT ausente, inválido, expirado o de una sesión cerrada.',
  })
  async logout(
    @CurrentUser() user: AuthenticatedUser,
    @Req() req?: Request,
  ): Promise<void> {
    await this.sesionesService.logout(user, this.extractRequestMetadata(req));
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
