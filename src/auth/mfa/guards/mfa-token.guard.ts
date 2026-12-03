import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../../interfaces/jwt-payload.interface';
import { MFA_SCOPES_KEY } from '../decorators/mfa-scopes.decorator';
import type { MfaScope } from '../mfa.constants';
import { MfaService } from '../mfa.service';

interface RequestWithUser extends Request {
  user?: AuthenticatedUser;
}

/**
 * Autentica endpoints del flujo MFA aceptando solo los `scope` declarados con
 * `@MfaScopes(...)` (por ejemplo `mfa_login` o `mfa_setup`).
 */
@Injectable()
export class MfaTokenGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly mfaService: MfaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const scopes =
      this.reflector.getAllAndOverride<MfaScope[] | undefined>(MFA_SCOPES_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? [];

    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const authorization = request.headers.authorization;
    const match = /^Bearer\s+(.+)$/i.exec(authorization ?? '');
    if (!match) {
      throw new UnauthorizedException('Token ausente.');
    }

    const payload = await this.mfaService.verificarToken(match[1], scopes);
    request.user = {
      id: payload.sub,
      email: payload.email,
      matriculaOIdentificador: payload.matricula,
      rol: payload.rol,
    };
    return true;
  }
}
