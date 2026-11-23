import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module';
import { CirculacionController } from './circulacion.controller';
import { CirculacionService } from './circulacion.service';
import { CirculacionRepository } from './repositories/circulacion.repository';

@Module({
  imports: [AuthModule],
  controllers: [CirculacionController],
  providers: [CirculacionService, CirculacionRepository],
  exports: [CirculacionService],
})
export class CirculacionModule {}
