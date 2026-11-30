import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { PrestamosModule } from '../prestamos/prestamos.module';
import { SyncOfflineRepository } from './repositories/sync-offline.repository';
import { SyncOfflineController } from './sync-offline.controller';
import { SyncOfflineService } from './sync-offline.service';

@Module({
  imports: [AuthModule, PrestamosModule, AuditoriaModule],
  controllers: [SyncOfflineController],
  providers: [SyncOfflineService, SyncOfflineRepository],
  exports: [SyncOfflineService, SyncOfflineRepository],
})
export class SyncOfflineModule {}
