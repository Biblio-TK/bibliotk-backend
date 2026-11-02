import { Global, Module } from '@nestjs/common';
import { DatabasePoolService, DRIZZLE_DB } from './database.provider';
import { LogsRepository } from './logs.repository';

@Global()
@Module({
  providers: [
    DatabasePoolService,
    {
      provide: DRIZZLE_DB,
      useFactory: (poolService: DatabasePoolService) => poolService.db,
      inject: [DatabasePoolService],
    },
    LogsRepository,
  ],
  exports: [DRIZZLE_DB, LogsRepository],
})
export class DatabaseModule {}
