import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { apiReference } from '@scalar/nestjs-api-reference';
import helmet from 'helmet';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { Env } from './env.validation';

export interface ConfigureApiDocsOptions {
  writeOpenApiFile?: boolean;
}

/**
 * Configura cabeceras de seguridad HTTP (Helmet), trust proxy, CORS,
 * archivos estáticos y tubería global de validación.
 */
export function configureHttpSecurity(
  app: NestExpressApplication,
  configService: ConfigService<Env, true>,
): void {
  const isProduction =
    configService.get('NODE_ENV', { infer: true }) === 'production';

  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: isProduction ? undefined : false,
    }),
  );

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
}

/**
 * Monta la documentación interactiva OpenAPI/Scalar en /docs y escribe openapi.json
 * únicamente fuera del entorno de producción.
 */
export function configureApiDocs(
  app: NestExpressApplication,
  configService: ConfigService<Env, true>,
  options: ConfigureApiDocsOptions = {},
): void {
  if (configService.get('NODE_ENV', { infer: true }) === 'production') {
    return;
  }

  const config = new DocumentBuilder()
    .setTitle('BiblioTK API')
    .setDescription('Documentación de la API de BiblioTK')
    .setVersion('1.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, config);

  if (options.writeOpenApiFile !== false) {
    fs.writeFileSync('./openapi.json', JSON.stringify(document, null, 2));
  }

  app.use(
    '/docs',
    apiReference({
      content: document,
    }),
  );
}
