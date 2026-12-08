import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule, type JwtSignOptions } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import type { Env } from '../config/env.validation';
import { MailModule } from '../modules/mail/mail.module';
import { UsersModule } from '../users/users.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RolesGuard } from './guards/roles.guard';
import { MfaGuard } from './mfa/guards/mfa.guard';
import { MfaTokenGuard } from './mfa/guards/mfa-token.guard';
import { MfaController } from './mfa/mfa.controller';
import { MfaRepository } from './mfa/mfa.repository';
import { MfaService } from './mfa/mfa.service';
import { PasswordResetRepository } from './password-reset.repository';
import { PreguntaSeguridadRepository } from './pregunta-seguridad.repository';
import { PreguntaSeguridadService } from './pregunta-seguridad.service';
import { SesionesRepository } from './sesiones.repository';
import { SesionesService } from './sesiones.service';
import { JwtStrategy } from './strategies/jwt.strategy';

@Global()
@Module({
  imports: [
    UsersModule,
    MailModule,
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService<Env, true>) => {
        const expiresIn = configService.get('JWT_EXPIRES_IN', {
          infer: true,
        }) as JwtSignOptions['expiresIn'];
        return {
          secret: configService.get('JWT_SECRET', { infer: true }),
          signOptions: {
            expiresIn,
          },
        };
      },
    }),
  ],
  controllers: [AuthController, MfaController],
  providers: [
    AuthService,
    PasswordResetRepository,
    PreguntaSeguridadRepository,
    PreguntaSeguridadService,
    SesionesRepository,
    SesionesService,
    JwtStrategy,
    JwtAuthGuard,
    RolesGuard,
    MfaRepository,
    MfaService,
    MfaGuard,
    MfaTokenGuard,
  ],
  exports: [
    AuthService,
    JwtAuthGuard,
    RolesGuard,
    JwtModule,
    MfaService,
    MfaGuard,
    SesionesService,
  ],
})
export class AuthModule {}
