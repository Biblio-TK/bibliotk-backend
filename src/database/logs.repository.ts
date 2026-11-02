import { Inject, Injectable } from '@nestjs/common';
import { DRIZZLE_DB, type DrizzleDatabase } from './database.provider';
import { logsSistema, type NuevoLogRecord } from './schema';

@Injectable()
export class LogsRepository {
  constructor(@Inject(DRIZZLE_DB) private readonly db: DrizzleDatabase) {}

  async create(entry: NuevoLogRecord): Promise<void> {
    await this.db.insert(logsSistema).values(entry);
  }
}
