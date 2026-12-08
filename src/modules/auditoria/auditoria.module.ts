import { Module } from '@nestjs/common';
import { AuditoriaController } from './auditoria.controller';
import { AuditoriaService } from './auditoria.service';
import { AuditoriaRepository } from './repositories/auditoria.repository';

@Module({
  controllers: [AuditoriaController],
  providers: [AuditoriaRepository, AuditoriaService],
  exports: [AuditoriaService, AuditoriaRepository],
})
export class AuditoriaModule {}
