import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module';
import { CirculacionModule } from '../circulacion/circulacion.module';
import { StorageModule } from '../storage/storage.module';
import { RecaptchaService } from './recaptcha.service';
import { UsuariosRepository } from './repositories/usuarios.repository';
import { UsuariosController } from './usuarios.controller';
import { UsuariosService } from './usuarios.service';

@Module({
  imports: [AuthModule, CirculacionModule, StorageModule],
  controllers: [UsuariosController],
  providers: [UsuariosService, UsuariosRepository, RecaptchaService],
  exports: [UsuariosService, UsuariosRepository],
})
export class UsuariosModule {}
