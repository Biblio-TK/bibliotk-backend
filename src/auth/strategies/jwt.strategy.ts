import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { Env } from '../../config/env.validation';
import { UsersRepository } from '../../users/users.repository';
import { SesionesService } from '../sesiones.service';
import type {
  AuthenticatedUser,
  JwtPayload,
} from '../interfaces/jwt-payload.interface';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService<Env, true>,
    private readonly usersRepository: UsersRepository,
    private readonly sesionesService: SesionesService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get('JWT_SECRET', { infer: true }),
    });
  }

  async validate(payload: JwtPayload): Promise<AuthenticatedUser> {
    if (payload.scope && payload.scope !== 'access') {
      throw new UnauthorizedException(
        'El token no es válido para acceder a este recurso.',
      );
    }

    const user = await this.usersRepository.findById(payload.sub);

    if (!user) {
      throw new UnauthorizedException('Sesión inválida o usuario inexistente.');
    }

    if (user.estado !== 'ACTIVO') {
      throw new ForbiddenException(
        `La cuenta del usuario se encuentra en estado ${user.estado}.`,
      );
    }

    if (user.passwordActualizadoEn) {
      const passwordUpdatedAtSeconds = Math.floor(
        user.passwordActualizadoEn.getTime() / 1000,
      );
      if (
        typeof payload.iat !== 'number' ||
        payload.iat < passwordUpdatedAtSeconds
      ) {
        throw new UnauthorizedException(
          'La sesión fue invalidada tras un cambio de contraseña. Inicia sesión nuevamente.',
        );
      }
    }

    // Tokens emitidos antes de la multisesión (sin `jti`) se rechazan: el
    // usuario vuelve a iniciar sesión una vez tras el despliegue.
    const sesionId = await this.sesionesService.validar(payload.jti, user.id);

    return {
      id: user.id,
      email: user.email,
      matriculaOIdentificador: user.matriculaOIdentificador,
      rol: user.rol,
      sesionId,
    };
  }
}
