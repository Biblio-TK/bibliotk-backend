import { S3Client } from '@aws-sdk/client-s3';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthModule } from '../../auth/auth.module';
import type { Env } from '../../config/env.validation';
import { STORAGE_S3_CLIENT } from './storage.constants';
import { StorageController } from './storage.controller';
import { StorageService } from './storage.service';

@Module({
  imports: [AuthModule],
  controllers: [StorageController],
  providers: [
    {
      provide: STORAGE_S3_CLIENT,
      inject: [ConfigService],
      useFactory: (configService: ConfigService<Env, true>): S3Client =>
        new S3Client({
          endpoint: configService.get('S3_ENDPOINT', { infer: true }),
          region: configService.get('S3_REGION', { infer: true }),
          forcePathStyle: configService.get('S3_FORCE_PATH_STYLE', {
            infer: true,
          }),
          credentials: {
            accessKeyId: configService.get('S3_ACCESS_KEY', { infer: true }),
            secretAccessKey: configService.get('S3_SECRET_KEY', {
              infer: true,
            }),
          },
        }),
    },
    StorageService,
  ],
  exports: [StorageService],
})
export class StorageModule {}
