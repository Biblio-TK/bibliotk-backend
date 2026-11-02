import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import type { Env } from '../config/env.validation';
import * as schema from './schema';

export const DRIZZLE_DB = Symbol('DRIZZLE_DB');
export type DrizzleDatabase = NodePgDatabase<typeof schema>;

@Injectable()
export class DatabasePoolService implements OnModuleDestroy {
  public readonly pool: Pool;
  public readonly db: DrizzleDatabase;

  constructor(private readonly configService: ConfigService<Env, true>) {
    const connectionString = this.configService.get('DATABASE_URL', {
      infer: true,
    });
    this.pool = new Pool({
      connectionString,
      max: 10,
      idleTimeoutMillis: 30000,
    });
    this.db = drizzle(this.pool, { schema });
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
