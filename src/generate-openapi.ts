import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import type { Env } from './config/env.validation';
import { configureApiDocs } from './config/http-security.config';

/**
 * Genera `openapi.json` en la raíz del proyecto usando la compilación con el plugin de Swagger
 * sin requerir servidor HTTP activo ni conexión obligatoria a base de datos.
 */
async function generateOpenApi(): Promise<void> {
  process.env.NODE_ENV = 'development';
  process.env.DATABASE_URL ??=
    'postgresql://postgres:postgres@localhost:5432/bibliotk';
  process.env.JWT_SECRET ??= 'bibliotk-openapi-generation-secret-key';

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ['error', 'warn'],
  });

  try {
    const configService = app.get(ConfigService<Env, true>);
    configureApiDocs(app, configService, { writeOpenApiFile: true });
  } finally {
    await app.close();
  }
}

void generateOpenApi().catch((error: unknown) => {
  console.error('Error al generar openapi.json:', error);
  process.exit(1);
});
