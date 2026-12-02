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
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const configService = app.get(ConfigService<Env, true>);

  configureHttpSecurity(app, configService);
  configureApiDocs(app, configService);

  await app.listen(configService.get('PORT', { infer: true }));
}
void bootstrap();
