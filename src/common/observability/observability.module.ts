import {
  type MiddlewareConsumer,
  Module,
  type NestModule,
  RequestMethod,
} from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { HttpExceptionFilter } from './http-exception.filter';
import { HttpLoggingMiddleware } from './http-logging.middleware';
import { JsonLogWriter } from './json-log.writer';
import { MetricsService } from './metrics.service';
import { ObservabilityController } from './observability.controller';

/**
 * Logging HTTP estructurado, filtro global de errores y métricas en `/health/metrics`.
 */
@Module({
  controllers: [ObservabilityController],
  providers: [
    JsonLogWriter,
    MetricsService,
    {
      provide: APP_FILTER,
      useClass: HttpExceptionFilter,
    },
  ],
  exports: [JsonLogWriter, MetricsService],
})
export class ObservabilityModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(HttpLoggingMiddleware)
      .forRoutes({ path: '{*splat}', method: RequestMethod.ALL });
  }
}
