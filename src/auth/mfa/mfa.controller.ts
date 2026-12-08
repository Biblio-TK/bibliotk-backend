import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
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
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { AuthService, type RequestMetadata } from '../auth.service';
import { CurrentUser } from '../decorators/current-user.decorator';
import { Roles } from '../decorators/roles.decorator';
import { LoginResponseDto } from '../dto/login-response.dto';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { RolesGuard } from '../guards/roles.guard';
import type { AuthenticatedUser } from '../interfaces/jwt-payload.interface';
import { MfaScopes } from './decorators/mfa-scopes.decorator';
import { RequireMfa } from './decorators/require-mfa.decorator';
import { MfaActivarDto, MfaVerificarDto } from './dto/mfa-codigo.dto';
import { MfaActivarResponseDto } from './dto/mfa-activar-response.dto';
import {
  MfaCodigosRespaldoResponseDto,
  MfaEstadoResponseDto,
  MfaResetResponseDto,
  MfaSetupResponseDto,
  MfaStepUpResponseDto,
} from './dto/mfa-responses.dto';
import { MfaStepUpDto } from './dto/mfa-step-up.dto';
import { MfaGuard } from './guards/mfa.guard';
import { MfaTokenGuard } from './guards/mfa-token.guard';
import { MfaService } from './mfa.service';

const THROTTLE = { default: { limit: 10, ttl: 60_000 } };

@ApiTags('Auth MFA')
@Controller('auth/mfa')
export class MfaController {
  constructor(
    private readonly authService: AuthService,
    private readonly mfaService: MfaService,
  ) {}

  /**
   * Consulta el estado MFA del usuario autenticado.
   */
  @Get('estado')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    operationId: 'mfaEstado',
    summary: 'Consultar estado MFA del usuario autenticado',
  })
  @ApiOkResponse({ type: MfaEstadoResponseDto })
  @ApiUnauthorizedResponse({ description: 'Token inválido o expirado.' })
  async estado(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<MfaEstadoResponseDto> {
    return this.mfaService.obtenerEstado({ id: user.id, rol: user.rol });
  }

  /**
   * Inicia el enrolamiento TOTP: genera el secreto y el URI `otpauth://` para el QR.
   */
  @Post('setup')
  @UseGuards(MfaTokenGuard)
  @MfaScopes('mfa_setup', 'access')
  @Throttle(THROTTLE)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    operationId: 'mfaSetup',
    summary: 'Iniciar enrolamiento MFA',
  })
  @ApiOkResponse({ type: MfaSetupResponseDto })
  @ApiUnauthorizedResponse({ description: 'Token inválido o expirado.' })
  @ApiTooManyRequestsResponse({ description: 'Demasiadas solicitudes.' })
  async setup(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<MfaSetupResponseDto> {
    return this.mfaService.iniciarEnrolamiento(user.id);
  }

  /**
   * Activa el MFA con el primer código TOTP, devuelve códigos de respaldo y un access token completo.
   */
  @Post('activate')
  @UseGuards(MfaTokenGuard)
  @MfaScopes('mfa_setup', 'access')
  @Throttle(THROTTLE)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ operationId: 'mfaActivate', summary: 'Activar MFA' })
  @ApiOkResponse({ type: MfaActivarResponseDto })
  @ApiUnauthorizedResponse({ description: 'Código inválido o token expirado.' })
  @ApiTooManyRequestsResponse({ description: 'Demasiadas solicitudes.' })
  async activate(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: MfaActivarDto,
    @Req() req?: Request,
  ): Promise<MfaActivarResponseDto> {
    return this.authService.activateMfa(
      user.id,
      dto.codigo,
      this.metadata(req),
    );
  }

  /**
   * Completa el login verificando el segundo factor (TOTP o código de respaldo).
   */
  @Post('login')
  @UseGuards(MfaTokenGuard)
  @MfaScopes('mfa_login')
  @Throttle(THROTTLE)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ operationId: 'mfaLogin', summary: 'Completar login con MFA' })
  @ApiOkResponse({ type: LoginResponseDto })
  @ApiUnauthorizedResponse({ description: 'Código inválido o token expirado.' })
  @ApiForbiddenResponse({
    description: 'Verificación MFA bloqueada temporalmente.',
  })
  @ApiTooManyRequestsResponse({ description: 'Demasiadas solicitudes.' })
  async login(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: MfaVerificarDto,
    @Req() req?: Request,
  ): Promise<LoginResponseDto> {
    return this.authService.loginWithMfa(user.id, dto, this.metadata(req));
  }

  /**
   * Verifica el segundo factor y emite una prueba de un solo uso para una acción delicada.
   */
  @Post('step-up')
  @UseGuards(JwtAuthGuard)
  @Throttle(THROTTLE)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    operationId: 'mfaStepUp',
    summary: 'Obtener prueba MFA para una acción delicada',
  })
  @ApiOkResponse({ type: MfaStepUpResponseDto })
  @ApiUnauthorizedResponse({ description: 'Código inválido o token expirado.' })
  @ApiForbiddenResponse({ description: 'Sin MFA habilitado o MFA bloqueado.' })
  @ApiTooManyRequestsResponse({ description: 'Demasiadas solicitudes.' })
  async stepUp(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: MfaStepUpDto,
    @Req() req?: Request,
  ): Promise<MfaStepUpResponseDto> {
    return this.mfaService.emitirPruebaStepUp(
      { id: user.id, rol: user.rol },
      dto,
      this.metadata(req),
    );
  }

  /**
   * Regenera los códigos de respaldo (invalida los anteriores). Requiere prueba MFA.
   */
  @Post('codigos-respaldo/regenerar')
  @UseGuards(JwtAuthGuard, MfaGuard)
  @RequireMfa('MFA_CODIGOS_RESPALDO')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    operationId: 'mfaRegenerarCodigosRespaldo',
    summary: 'Regenerar códigos de respaldo MFA',
  })
  @ApiOkResponse({ type: MfaCodigosRespaldoResponseDto })
  async regenerarCodigos(
    @CurrentUser() user: AuthenticatedUser,
    @Req() req?: Request,
  ): Promise<MfaCodigosRespaldoResponseDto> {
    const codigosRespaldo = await this.mfaService.regenerarCodigosRespaldo(
      user.id,
      this.metadata(req),
    );
    return { codigosRespaldo };
  }

  /**
   * Reinicia el MFA de otro colaborador (recuperación). Solo ADMIN y con prueba MFA.
   */
  @Post('usuarios/:id/reset')
  @UseGuards(JwtAuthGuard, RolesGuard, MfaGuard)
  @Roles('ADMIN')
  @RequireMfa('MFA_RESET_USUARIO')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    operationId: 'mfaResetUsuario',
    summary: 'Reiniciar MFA de un colaborador',
    description:
      'Elimina las credenciales TOTP, códigos de respaldo y cualquier bloqueo activo de una cuenta de personal (ADMIN o BIBLIOTECARIO) para permitirle enrolarse nuevamente.',
  })
  @ApiOkResponse({
    description: 'MFA reiniciado y bloqueo limpiado correctamente.',
    type: MfaResetResponseDto,
  })
  @ApiBadRequestResponse({
    description:
      'Solo se puede reiniciar el MFA de cuentas de personal (ADMIN o BIBLIOTECARIO).',
  })
  @ApiForbiddenResponse({
    description: 'No puede reiniciar su propio MFA o faltó prueba MFA válida.',
  })
  @ApiNotFoundResponse({
    description: 'Usuario no encontrado o sin MFA configurado.',
  })
  async resetUsuario(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req?: Request,
  ): Promise<MfaResetResponseDto> {
    return this.mfaService.reiniciarParaUsuario(
      id,
      { id: actor.id, rol: actor.rol },
      this.metadata(req),
    );
  }

  private metadata(req?: Request): RequestMetadata {
    const userAgent = req?.headers['user-agent'];
    return {
      ip: req?.ip,
      userAgent: typeof userAgent === 'string' ? userAgent : undefined,
    };
  }
}
