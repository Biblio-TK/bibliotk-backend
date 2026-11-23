import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module';
import { CirculacionModule } from '../circulacion/circulacion.module';
import { UsuariosRepository } from './repositories/usuarios.repository';
import { UsuariosController } from './usuarios.controller';
import { UsuariosService } from './usuarios.service';

@Module({
  imports: [AuthModule, CirculacionModule],
  controllers: [UsuariosController],
  providers: [UsuariosService, UsuariosRepository],
  exports: [UsuariosService, UsuariosRepository],
})
export class UsuariosModule {}
