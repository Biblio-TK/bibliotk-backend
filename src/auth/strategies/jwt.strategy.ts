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
import type {
  AuthenticatedUser,
  JwtPayload,
} from '../interfaces/jwt-payload.interface';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService<Env, true>,
    private readonly usersRepository: UsersRepository,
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

    return {
      id: user.id,
      email: user.email,
      matriculaOIdentificador: user.matriculaOIdentificador,
      rol: user.rol,
    };
  }
}
