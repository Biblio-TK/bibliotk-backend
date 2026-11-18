import { Module } from '@nestjs/common';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { MultasController } from './multas.controller';
import { MultasService } from './multas.service';
import { MultasRepository } from './repositories/multas.repository';

@Module({
  imports: [AuditoriaModule],
  controllers: [MultasController],
  providers: [MultasRepository, MultasService],
  exports: [MultasService, MultasRepository],
})
export class MultasModule {}
