<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Project setup

```bash
$ npm install
```

## Compile and run the project

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

## Run tests

```bash
# unit tests
$ npm run test

# e2e tests
$ npm run test:e2e

# Guía de ejecución y redacción de pruebas E2E
# Ver: docs/GUIA_PRUEBAS_E2E.md

# solo la suite de seguridad (SQLi, XSS, mass assignment, JWT, CORS, rate limit, /docs, métricas y logs)
$ npm run test:e2e -- test/seguridad.e2e-spec.ts

# test coverage
$ npm run test:cov
```

## Autenticación Multifactor (MFA / TOTP)

El personal (`ADMIN` y `BIBLIOTECARIO`) utiliza un segundo factor TOTP y verificación *step-up* (`X-MFA-Proof`) en acciones delicadas.

Variables de entorno relevantes (ver [`.env.example`](.env.example)):
- `MFA_ENFORCED`: `true` exige MFA en el login a todo el personal; `false` lo exige solo a quienes ya lo habilitaron.
- `MFA_ENCRYPTION_KEY`: clave de 32 bytes en base64 (`openssl rand -base64 32`) para cifrar secretos TOTP con AES-256-GCM. **Obligatoria en producción.**
- `MFA_ISSUER` (default `Biblio-TK`), `MFA_STEPUP_TTL_SECONDS` (default `300`), `MFA_MAX_ATTEMPTS` (default `5`), `MFA_LOCK_MINUTES` (default `15`).

Recuperación de último recurso en servidor (si un administrador pierde su autenticador y códigos de respaldo):

```bash
npm run mfa:reset -- <matricula|email>
```

## Correo Electrónico y Recuperación de Contraseña (SMTP / Mailpit)

El flujo de recuperación (`POST /auth/password/solicitar` y `POST /auth/password/restablecer`) utiliza **Nodemailer** sobre SMTP estándar y almacena únicamente el hash SHA-256 de los tokens en `tokens_recuperacion_password`.

Variables de entorno relevantes (ver [`.env.example`](.env.example)):
- `SMTP_HOST` y `FRONTEND_URL`: **obligatorias cuando `NODE_ENV=production`**. En desarrollo con `bibliotk-infra`, usa `SMTP_HOST=mailpit` (en Docker) o `localhost` (ejecución local) y `FRONTEND_URL=http://localhost:4200`.
- `SMTP_PORT` (default `1025`), `SMTP_SECURE` (`false` para Mailpit o STARTTLS en `587`/`2525`; `true` para TLS implícito en `465`).
- `SMTP_USER` y `SMTP_PASS`: opcionales en local con Mailpit; requeridas al conectar un proveedor SMTP real.
- `SMTP_FROM` (default `Biblio-TK <no-reply@bibliotk.local>`) y `PASSWORD_RESET_TTL_MINUTES` (default `30`, rango `5`–`1440`).

Con Mailpit levantado desde `bibliotk-infra` (`make up-db`), los correos enviados quedan capturados en [http://localhost:8025](http://localhost:8025) sin realizar envíos reales.

## Seguridad por Defecto, Autorización y Política de Archivos (`/uploads`)

- **Seguro por defecto (`APP_GUARD`):** `ThrottlerGuard`, `JwtAuthGuard` y `RolesGuard` están registrados globalmente en [`AppModule`](src/app.module.ts). Cualquier endpoint nuevo sin decoradores exige autenticación JWT por defecto; únicamente los endpoints explícitamente anotados con [`@Public()`](src/auth/decorators/public.decorator.ts) son accesibles sin token (salud, login, recuperación de contraseña, endpoints de flujo MFA protegidos por `MfaTokenGuard`, catálogo público, solicitud de registro y `/uploads/:folder/:filename`).
- **Validación por propietario:** los endpoints accesibles por `LECTOR` y personal (`ADMIN` / `BIBLIOTECARIO`) centralizan la regla *"un lector solo accede a sus propios recursos"* en [`assertPropietarioORPersonal`](src/auth/utils/assert-propietario.util.ts) (recomendaciones por lector, multas por usuario, detalle/renovación de préstamos, credencial digital y cancelación de solicitudes de autopréstamo). Adicionalmente, el lector dispone de `GET /catalogo/recomendaciones/mias`.
- **Archivos bajo `GET /uploads/:folder/:filename` (`usuarios`, `documentos` y `portadas`):** se mantienen públicos para compatibilidad directa con etiquetas `<img>` del frontend y el proxy directo de Nginx hacia MinIO en producción, apoyados en nombres UUID v4 aleatorios no enumerables y sanitización de cabeceras (`X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'`). Para `usuarios` y `documentos` se emite `Cache-Control: private, max-age=3600` (evitando su almacenamiento en cachés compartidas o proxies públicos), mientras que `portadas` conserva `Cache-Control: public, max-age=604800`. Si en futuras iteraciones `documentos` almacena material con acceso restringido por usuario, esta ruta deberá migrarse a URLs firmadas temporales en S3/MinIO.

## Observabilidad: Logs Estructurados y Métricas

El módulo [`src/common/observability/`](src/common/observability) agrega:

- **`HttpLoggingMiddleware`:** una línea JSON por petición con `requestId`, `method`, `path`, `status`, `ms`, `userId` e `ip`. Es middleware (no interceptor) para registrar también los 401/403/429 que responden los guards globales. Nunca escribe cuerpo, query string ni cabeceras, así que contraseñas, JWT y tokens de recuperación no llegan a los logs; para rutas con parámetros registra el patrón (`/usuarios/qr/:token`) en vez del valor.
- **`X-Request-Id`:** cada respuesta lo incluye. Si Nginx u otro proxy envía uno seguro (`[A-Za-z0-9._-]{8,64}`) se reutiliza; si no, se genera un UUID.
- **`HttpExceptionFilter`:** los errores 5xx se registran con `requestId`, mensaje y stack; al cliente solo le llega `{ statusCode, message, requestId }`, sin stack ni detalles internos. Los 4xx responden igual que el filtro por defecto de Nest.
- **`MetricsService` + `GET /health/metrics` (solo `ADMIN`):** uptime, peticiones por status y por clase (`2xx`, `4xx`, `5xx`), latencia p50/p95 de las últimas 1000 peticiones y estado/latencia de PostgreSQL. Los contadores viven en memoria y se reinician con cada despliegue. `GET /health` sigue siendo público para los healthchecks.

Formato de logs (`LOG_FORMAT`): `json` o `pretty`. Si no se define, es `json` con `NODE_ENV=production` y `pretty` en los demás entornos. Las líneas HTTP y de errores siempre son JSON.

```bash
# todas las peticiones del backend en producción
docker compose -f docker-compose.prod.yml logs -f --no-log-prefix backend | jq -c 'select(.context == "HTTP")'

# solo errores 5xx con su stack
docker compose -f docker-compose.prod.yml logs --no-log-prefix backend | jq 'select(.context == "ExceptionFilter")'

# rastrear una petición por el X-Request-Id que reportó el usuario
docker compose -f docker-compose.prod.yml logs --no-log-prefix backend | jq 'select(.requestId == "<id>")'

# en desarrollo, donde los logs de Nest no son JSON, ignorar las líneas que no lo sean
docker compose logs --no-log-prefix backend | jq -R 'fromjson? | select(.context == "HTTP")'
```

> `--no-log-prefix` quita el nombre del servicio que `docker compose logs` antepone a cada línea; sin él `jq` no puede parsearlas.

## Deployment

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ npm install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).

