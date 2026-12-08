import { ConsoleLogger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import type { Env } from './config/env.validation';
import {
  configureApiDocs,
  configureHttpSecurity,
} from './config/http-security.config';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
  });
  const configService = app.get(ConfigService<Env, true>);

  const logFormat =
    configService.get('LOG_FORMAT', { infer: true }) ??
    (configService.get('NODE_ENV', { infer: true }) === 'production'
      ? 'json'
      : 'pretty');
  app.useLogger(new ConsoleLogger({ json: logFormat === 'json' }));

  configureHttpSecurity(app, configService);
  configureApiDocs(app, configService);

  await app.listen(configService.get('PORT', { infer: true }));
}
void bootstrap();
