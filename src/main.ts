import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { apiReference } from '@scalar/nestjs-api-reference';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { AppModule } from './app.module';
import type { Env } from './config/env.validation';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const configService = app.get(ConfigService<Env, true>);

  app.enableCors({
    origin: configService
      .get('CORS_ORIGIN', { infer: true })
      .split(',')
      .map((origin) => origin.trim()),
    credentials: true,
  });

  app.useStaticAssets(path.join(process.cwd(), 'public', 'assets'), {
    prefix: '/assets/',
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const config = new DocumentBuilder()
    .setTitle('BiblioTK API')
    .setDescription('Documentación de la API de BiblioTK')
    .setVersion('1.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, config);

  if (configService.get('NODE_ENV', { infer: true }) !== 'production') {
    fs.writeFileSync('./openapi.json', JSON.stringify(document, null, 2));
  }

  app.use(
    '/docs',
    apiReference({
      content: document,
    }),
  );

  await app.listen(configService.get('PORT', { infer: true }));
}
void bootstrap();
