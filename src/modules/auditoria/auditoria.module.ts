import { Module } from '@nestjs/common';
import { AuditoriaController } from './auditoria.controller';
import { AuditoriaService } from './auditoria.service';
import { AuditoriaInterceptor } from './interceptors/auditoria.interceptor';
import { AuditoriaRepository } from './repositories/auditoria.repository';

@Module({
  controllers: [AuditoriaController],
  providers: [AuditoriaRepository, AuditoriaService, AuditoriaInterceptor],
  exports: [AuditoriaService, AuditoriaRepository, AuditoriaInterceptor],
})
export class AuditoriaModule {}
