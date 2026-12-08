import { Module } from '@nestjs/common';
import { PrestamosModule } from '../prestamos/prestamos.module';
import { AutoprestamoController } from './autoprestamo.controller';
import { AutoprestamoService } from './autoprestamo.service';
import { AutoprestamoRepository } from './repositories/autoprestamo.repository';

@Module({
  imports: [PrestamosModule],
  controllers: [AutoprestamoController],
  providers: [AutoprestamoService, AutoprestamoRepository],
  exports: [AutoprestamoService, AutoprestamoRepository],
})
export class AutoprestamoModule {}
