import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../../interfaces/jwt-payload.interface';
import { REQUIRE_MFA_KEY } from '../decorators/require-mfa.decorator';
import { MFA_PROOF_HEADER, type AccionMfa } from '../mfa.constants';
import { MfaService } from '../mfa.service';

interface RequestWithUser extends Request {
  user?: AuthenticatedUser;
}

/** Exige una prueba step-up válida (`X-MFA-Proof`) en endpoints `@RequireMfa`. */
@Injectable()
export class MfaGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly mfaService: MfaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const accion = this.reflector.getAllAndOverride<AccionMfa | undefined>(
      REQUIRE_MFA_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!accion) {
      return true;
    }

    const request = context.switchToHttp().getRequest<RequestWithUser>();
    if (!request.user) {
      return true; // JwtAuthGuard ya rechaza peticiones sin usuario.
    }

    const header = request.headers[MFA_PROOF_HEADER];
    const proof = Array.isArray(header) ? header[0] : header;
    const params = request.params as Record<string, string | undefined>;
    const userAgentHeader = request.headers['user-agent'];

    await this.mfaService.consumirPruebaStepUp(
      proof,
      { id: request.user.id, rol: request.user.rol },
      accion,
      params.id ?? params.clave,
      {
        ip: request.ip,
        userAgent:
          typeof userAgentHeader === 'string' ? userAgentHeader : undefined,
      },
    );
    return true;
  }
}
