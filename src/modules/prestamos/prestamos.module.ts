import { Module } from '@nestjs/common';
import { PrestamosController } from './prestamos.controller';
import { PrestamosService } from './prestamos.service';
import { PrestamosRepository } from './repositories/prestamos.repository';

@Module({
  controllers: [PrestamosController],
  providers: [PrestamosService, PrestamosRepository],
  exports: [PrestamosService, PrestamosRepository],
})
export class PrestamosModule {}
