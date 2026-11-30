import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { DRIZZLE_DB, type DrizzleDatabase } from './database/database.provider';
import type { HealthCheckResponseDto } from './dto/health-response.dto';

@Injectable()
export class AppService {
  constructor(@Inject(DRIZZLE_DB) private readonly db: DrizzleDatabase) {}

  getHello(): string {
    return 'Hello World!';
  }

  /**
   * Comprueba la conectividad activa con PostgreSQL mediante SELECT 1.
   */
  async checkHealth(): Promise<HealthCheckResponseDto> {
    const timestamp = new Date().toISOString();

    try {
      await this.db.execute(sql`SELECT 1`);

      return {
        status: 'ok',
        database: 'up',
        timestamp,
      };
    } catch {
      throw new ServiceUnavailableException({
        status: 'error',
        database: 'down',
        timestamp,
      });
    }
  }
}
