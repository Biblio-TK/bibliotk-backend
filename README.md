# Biblio-TK — Backend (API NestJS)

API REST del **Sistema Integral de Gestión Bibliotecaria Biblio-TK**. Atiende a la PWA Angular en tres roles (`LECTOR`, `BIBLIOTECARIO` y `ADMIN`) y cubre:

- catálogo con consulta de ISBN en servicios externos;
- inventario de ejemplares;
- préstamos, devoluciones y renovaciones;
- autopréstamo con credencial QR;
- multas, usuarios y personal;
- sincronización de operaciones hechas sin conexión;
- bitácora de auditoría;
- autenticación con JWT, MFA (TOTP), sesiones revocables y recuperación de contraseña.

Arquitectura de tres capas:

```text
PWA Angular  ──HTTP/JSON──▶  bibliotk-backend (NestJS 11)  ──Drizzle ORM──▶  PostgreSQL 16
(bibliotk-frontend)                  │                                       (esquema en bibliotk-infra, Flyway)
                                     ├──S3──▶ MinIO (fotos, documentos y portadas)
                                     └──SMTP──▶ Mailpit en desarrollo / proveedor SMTP en producción
```

- En producción, Nginx (`bibliotk-infra`) publica la API bajo `/api`.
- El esquema de la base **no** se crea desde este repositorio: lo controlan las migraciones Flyway de `bibliotk-infra`.
- Diseño completo en [`bibliotk-docs/Unidad3/03-arquitectura-front-back-bd.md`](https://github.com/Biblio-TK/bibliotk-docs/blob/main/Unidad3/03-arquitectura-front-back-bd.md).
- Patrones de diseño en [`bibliotk-docs/Unidad3/04-patrones-diseno.md`](https://github.com/Biblio-TK/bibliotk-docs/blob/main/Unidad3/04-patrones-diseno.md).

Repositorios relacionados: [`bibliotk-frontend`](https://github.com/Biblio-TK/bibliotk-frontend) (PWA Angular) · [`bibliotk-infra`](https://github.com/Biblio-TK/bibliotk-infra) (Docker, Nginx, BD y despliegue) · [`bibliotk-docs`](https://github.com/Biblio-TK/bibliotk-docs) (documentación por unidad).

---

## 1. Requisitos

- **Node.js 22**: la versión está fijada en `.nvmrc` y es la que usa CI. Con `nvm`, ejecuta `nvm use`.
- npm 10 o superior.
- **Docker** con Docker Compose v2, para PostgreSQL, Flyway, MinIO y Mailpit.
- Acceso al repositorio [`bibliotk-infra`](https://github.com/Biblio-TK/bibliotk-infra), clonado **junto a** este:

```text
BIBLIO-TK/
├── bibliotk-backend/   ← este repositorio
├── bibliotk-frontend/
└── bibliotk-infra/
```

## 2. Configuración (`.env`)

```bash
npm ci                 # también instala los hooks de Git (Husky)
cp .env.example .env   # en PowerShell: Copy-Item .env.example .env
```

- `.env` está en `.gitignore`: **nunca** lo subas.
- Los valores de `.env.example` son de ejemplo o de desarrollo local, no credenciales reales.
- `src/config/env.validation.ts` valida el entorno con Zod al arrancar: si falta algo obligatorio o un valor no es válido, la app no inicia y dice qué variable falla.

| Variable                                                                                       | ¿Obligatoria?                     | Default                                                              | Para qué sirve                                                                                                                                             |
| :--------------------------------------------------------------------------------------------- | :-------------------------------- | :------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                                                                 | **Sí**                            | —                                                                    | Cadena de conexión a PostgreSQL. En local: `postgresql://<DB_USER>:<DB_PASSWORD>@localhost:<DB_PORT>/<DB_NAME>`, con los valores de `bibliotk-infra/.env`. |
| `JWT_SECRET`                                                                                   | **Sí** (mín. 16 caracteres)       | —                                                                    | Firma de los JWT. Genera uno propio, por ejemplo `openssl rand -base64 48`.                                                                                |
| `NODE_ENV`                                                                                     | No                                | `development`                                                        | `development`, `test` o `production`. En `production` se apaga `/docs` y se vuelven obligatorias las variables marcadas abajo.                             |
| `PORT`                                                                                         | No                                | `3000`                                                               | Puerto HTTP.                                                                                                                                               |
| `LOG_FORMAT`                                                                                   | No                                | `json` en producción, `pretty` en el resto                           | Formato de los logs (§8.4).                                                                                                                                |
| `JWT_EXPIRES_IN`                                                                               | No                                | `8h`                                                                 | Vigencia del access token y de su sesión.                                                                                                                  |
| `CORS_ORIGIN`                                                                                  | No                                | `http://localhost:4200`                                              | Orígenes permitidos, separados por coma.                                                                                                                   |
| `MFA_ENCRYPTION_KEY`                                                                           | **En producción**                 | derivada de `JWT_SECRET`                                             | Clave AES-256 (32 bytes en base64, `openssl rand -base64 32`) que cifra los secretos TOTP.                                                                 |
| `MFA_ENFORCED`, `MFA_ISSUER`, `MFA_STEPUP_TTL_SECONDS`, `MFA_MAX_ATTEMPTS`, `MFA_LOCK_MINUTES` | No                                | `false`, `Biblio-TK`, `300`, `5`, `15`                               | Política de MFA (§8.1).                                                                                                                                    |
| `RECAPTCHA_SECRET_KEY`                                                                         | **En producción**                 | vacío                                                                | Clave de servidor de reCAPTCHA para la solicitud de registro. En desarrollo se usa la clave de prueba pública de Google.                                   |
| `RECAPTCHA_VERIFY_URL`                                                                         | No                                | endpoint `siteverify` de Google                                      | URL de verificación de reCAPTCHA.                                                                                                                          |
| `SMTP_HOST`                                                                                    | **En producción**                 | vacío                                                                | Servidor SMTP (`localhost` con Mailpit en local, §8.2).                                                                                                    |
| `FRONTEND_URL`                                                                                 | **En producción**                 | vacío                                                                | URL pública del frontend; se usa en los enlaces de los correos.                                                                                            |
| `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`                              | No                                | `1025`, `false`, vacío, vacío, `Biblio-TK <no-reply@bibliotk.local>` | Resto de la conexión SMTP. Usuario y contraseña solo con un proveedor real.                                                                                |
| `PASSWORD_RESET_TTL_MINUTES`                                                                   | No                                | `30` (de 5 a 1440)                                                   | Vigencia del enlace de recuperación por correo.                                                                                                            |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_FORCE_PATH_STYLE`                                 | No                                | MinIO local (`http://localhost:9000`)                                | Almacenamiento de archivos compatible con S3.                                                                                                              |
| `S3_ACCESS_KEY`, `S3_SECRET_KEY`                                                               | No en local; **sí en producción** | credenciales del MinIO local                                         | Deben coincidir con `MINIO_ROOT_USER` y `MINIO_ROOT_PASSWORD` de `bibliotk-infra`. En producción usa credenciales propias.                                 |
| `UPLOADS_PUBLIC_PREFIX`, `UPLOAD_MAX_FILE_SIZE_BYTES`, `UPLOAD_MAX_DOCUMENT_SIZE_BYTES`        | No                                | `/uploads`, 5 MiB, 10 MiB                                            | Ruta pública y límites de tamaño de los archivos subidos.                                                                                                  |
| `GOOGLE_BOOKS_API_URL`, `OPEN_LIBRARY_API_URL`, `CROSSREF_API_URL`, `EXTERNAL_API_TIMEOUT_MS`  | No                                | URLs públicas y `4000` ms                                            | Servicios de metadatos por ISBN (§7).                                                                                                                      |

> Las variables de producción viven en `bibliotk-infra/.env.prod`, en el VPS; los secretos de CI viven en GitHub (_Settings → Secrets_). Ninguno de los dos se versiona.

## 3. Levantar en local

**1. Infraestructura** (desde `bibliotk-infra/`, con su `.env` copiado de `.env.example`):

```bash
make up-db
```

Equivale a:

```bash
docker compose up -d db adminer minio mailpit
docker compose run --rm flyway migrate
docker compose run --rm minio-init
```

Esto levanta:

- PostgreSQL 16 en `localhost:5432`;
- todas las migraciones Flyway y los datos semilla `R__seed_dev_data.sql`;
- MinIO en `localhost:9000` (consola en `9001`);
- Mailpit en `http://localhost:8025`;
- Adminer en `http://localhost:8080`.

**2. Backend** (desde este repositorio):

```bash
npm ci
npm run db:seed       # opcional: usuarios, catálogo y configuración de prueba (idempotente)
npm run start:dev     # http://localhost:3000, con recarga automática
```

- `npm run db:seed` imprime en la consola las credenciales de los usuarios de prueba (`ADMIN`, `BIBLIOTECARIO` y `LECTOR`).
- **Swagger / Scalar:** <http://localhost:3000/docs>, solo fuera de producción.
- **Salud:** `GET http://localhost:3000/health`.

**Otros comandos:**

| Comando                                   | Qué hace                                                                                  |
| :---------------------------------------- | :---------------------------------------------------------------------------------------- |
| `npm run build`                           | Compila a `dist/`                                                                         |
| `npm run start:prod`                      | Ejecuta `dist/main`                                                                       |
| `npm run lint`                            | ESLint (TypeScript estricto, sin `any`) con `--fix`                                       |
| `npm run format`                          | Prettier sobre `src/` y `test/`                                                           |
| `npm run openapi:generate`                | Compila y regenera `openapi.json` (§5)                                                    |
| `npm run mfa:reset -- <matricula\|email>` | Quita el MFA de una cuenta desde el servidor: es la recuperación de último recurso (§8.1) |
| `npm run portadas:migrar`                 | Copia a MinIO las portadas que todavía apuntan a URLs externas                            |

> También puedes levantar todo en contenedores (BD, backend, frontend y Nginx) con `make up-full` desde `bibliotk-infra`.

## 4. Pruebas

| Comando            | Qué prueba                                                                                    | Necesita BD |
| :----------------- | :-------------------------------------------------------------------------------------------- | :---------: |
| `npm run test`     | Unitarias con Jest (`src/**/*.spec.ts`); servicios y controladores con dependencias simuladas |     No      |
| `npm run test:cov` | Las mismas unitarias con reporte de cobertura en `coverage/`                                  |     No      |
| `npm run test:e2e` | E2E con Jest y Supertest (`test/*.e2e-spec.ts`) sobre la app completa y PostgreSQL real       |   **Sí**    |

**Pruebas E2E.** La configuración está en `test/jest-e2e.json`. Cada suite crea sus propios usuarios, libros y préstamos con sufijos únicos y los borra al terminar. Tienes dos formas de correrlas:

- **PostgreSQL aislado (recomendado):** un contenedor temporal, migrado solo con las migraciones de `bibliotk-infra`. El procedimiento completo está en [`docs/GUIA_PRUEBAS_E2E.md`](docs/GUIA_PRUEBAS_E2E.md) (§3).
- **La BD local de desarrollo:** con `make up-db` y el `.env` del §2 basta con `npm run test:e2e`.

Nunca apuntes las E2E a la base de producción.

Para correr una sola suite:

```bash
npm run test:e2e -- test/seguridad.e2e-spec.ts   # SQLi, XSS, mass assignment, JWT, CORS, rate limit, /docs, métricas y logs
npm run test:e2e -- test/password-reset.e2e-spec.ts
```

**En CI**, cada push y PR a `develop` o `main` ejecuta `npm ci`, `npm run lint`, `npm run build` y `npm run test` (workflow _CI Develop_). Las E2E necesitan PostgreSQL y se corren en local antes de abrir el PR.

## 5. Contrato OpenAPI con el frontend

El frontend no escribe servicios HTTP a mano: genera su cliente desde el `openapi.json` de este repositorio. Si cambias un endpoint, un DTO o un enum:

1. Documenta el cambio con JSDoc en los DTOs y los controladores. El plugin de `@nestjs/swagger` está activo en `nest-cli.json` (ver [`AGENTS.md`](AGENTS.md)).
2. Regenera el contrato: `npm run openapi:generate`. `npm run start:dev` también reescribe `openapi.json` al arrancar fuera de producción.
3. Revisa el diff de `openapi.json` y súbelo en el **mismo PR** que el cambio. No lo subas si tu cambio no toca la API.
4. **Avisa al frontend** en el PR o en su issue. Allí se copia el archivo y se ejecuta `npm run generate:api` (ver el README de `bibliotk-frontend`, §6).

## 6. Despliegue

- **Imagen:** el `Dockerfile` es multi-etapa. La etapa `development` hace hot reload. La etapa `production` usa `node:22-alpine`, corre sin root e incluye un healthcheck sobre `/health`.
- **CD:** al fusionar en `develop`, el job _Build & Push GHCR + Deploy VPS_ hace lo siguiente:
  1. publica `ghcr.io/biblio-tk/bibliotk-backend` con los tags `develop` y `sha-<commit>`;
  2. entra al VPS por SSH;
  3. ejecuta `./scripts/deploy-vps.sh backend` dentro de `bibliotk-infra`.
- **`deploy-vps.sh`:** descarga la imagen, recrea el contenedor y espera a que el healthcheck pase.
- **Rollback:**
  - **Automático:** si el contenedor no queda _healthy_, `deploy-vps.sh` vuelve a la imagen anterior.
  - **Manual:** en el VPS, fija `BACKEND_IMAGE=ghcr.io/biblio-tk/bibliotk-backend:sha-<commit-estable>` en `bibliotk-infra/.env.prod` y vuelve a ejecutar `./scripts/deploy-vps.sh backend`.
- **Migraciones:** si un cambio necesita una migración nueva, despliega **antes** `bibliotk-infra` (`./scripts/deploy-vps.sh infra` corre Flyway). Si no, el backend arranca contra un esquema viejo.
- Producción: <https://biblio-tk.duckdns.org> (API en `/api`).
- Proceso completo de liberación: [`bibliotk-docs/Unidad4/09-proceso-release.md`](https://github.com/Biblio-TK/bibliotk-docs/blob/main/Unidad4/09-proceso-release.md).
- Operación en producción: [`10-despliegue-produccion.md`](https://github.com/Biblio-TK/bibliotk-docs/blob/main/Unidad4/10-despliegue-produccion.md).

## 7. Estructura del código y patrones

```text
src/
├── main.ts / app.module.ts   # Arranque, guards globales (APP_GUARD), Helmet, CORS y /docs
├── generate-openapi.ts       # Genera openapi.json sin levantar el servidor
├── auth/                     # Login JWT, MFA (TOTP + step-up), sesiones, recuperación de contraseña
│   ├── guards/  strategies/  decorators/   # JwtAuthGuard, RolesGuard, @Public, @Roles, @CurrentUser
│   └── mfa/                  # MfaService, MfaGuard, @RequireMfa
├── common/observability/     # Logs JSON, X-Request-Id, filtro de excepciones, métricas
├── config/                   # Validación de entorno (Zod), seguridad HTTP y configuración de /docs
├── database/                 # Proveedor Drizzle, schema/*.ts (espejo de las migraciones Flyway), seed
├── users/                    # UsersRepository compartido por auth y usuarios
└── modules/                  # Un módulo Nest por dominio
    ├── books/  catalogo/  prestamos/  circulacion/  autoprestamo/  sync-offline/
    └── multas/  usuarios/  auditoria/  storage/  mail/
test/                         # Suites E2E y helpers (e2e-helpers.ts)
docs/                         # Guía de pruebas E2E
```

| Patrón                        | Dónde                                                                                                                                                                                                   |
| :---------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Módulos y capas**           | Cada dominio tiene su `*.module.ts`. Los controladores solo manejan HTTP. La lógica vive en los servicios y el acceso a datos en los repositorios.                                                      |
| **Repository**                | `*.repository.ts` (por ejemplo `BooksRepository`, `SesionesRepository`) encapsulan las consultas Drizzle; los servicios no arman SQL.                                                                   |
| **Inyección de dependencias** | Contenedor de Nest. La BD se inyecta con el token `DRIZZLE_DB` y el transporte SMTP con `MAIL_TRANSPORTER`, así las pruebas los reemplazan con `overrideProvider`.                                      |
| **Strategy**                  | `IsbnMetadataProvider` consulta varias fuentes (Google Books, Open Library, Crossref) bajo una misma interfaz `ProviderStrategy`. Si una falla, sigue con la siguiente.                                 |
| **Guards y decoradores**      | `ThrottlerGuard`, `JwtAuthGuard` y `RolesGuard` son globales (seguro por defecto). `@Public()` abre un endpoint. `@Roles(...)` restringe por rol. `@RequireMfa(accion)` + `MfaGuard` piden step-up MFA. |
| **DTO y validación**          | `class-validator` y `class-transformer` en cada entrada, con `whitelist` + `forbidNonWhitelisted` contra la asignación masiva.                                                                          |

Reglas obligatorias de arquitectura, tipado y commits: [`AGENTS.md`](AGENTS.md).

## 8. Referencia técnica

### 8.1 Autenticación multifactor (MFA / TOTP)

El personal (`ADMIN` y `BIBLIOTECARIO`) usa un segundo factor TOTP. En las acciones delicadas además se le pide una verificación _step-up_ con el encabezado `X-MFA-Proof`.

Variables de entorno relevantes (ver [`.env.example`](.env.example)):

- **`MFA_ENFORCED`:** con `true`, todo el personal tiene que usar MFA en el login. Con `false`, solo quienes ya lo habilitaron.
- **`MFA_ENCRYPTION_KEY`:** clave de 32 bytes en base64 (`openssl rand -base64 32`) para cifrar los secretos TOTP con AES-256-GCM. **Obligatoria en producción.**
- **Ajustes con default:** `MFA_ISSUER` (`Biblio-TK`), `MFA_STEPUP_TTL_SECONDS` (`300`), `MFA_MAX_ATTEMPTS` (`5`) y `MFA_LOCK_MINUTES` (`15`).

Si un administrador pierde su autenticador y sus códigos de respaldo, como último recurso se le quita el MFA desde el servidor:

```bash
npm run mfa:reset -- <matricula|email>
```

### 8.2 Correo electrónico y recuperación de contraseña (SMTP / Mailpit)

Hay dos formas de recuperar la contraseña:

- **Por correo:** `POST /auth/password/solicitar` y `POST /auth/password/restablecer`. Usa **Nodemailer** sobre SMTP estándar. En `tokens_recuperacion_password` solo se guarda el hash SHA-256 del token.
- **Por pregunta secreta:** `POST /auth/password/pregunta` y `POST /auth/password/pregunta/verificar`. La respuesta se guarda solo como hash bcrypt. Cinco respuestas incorrectas bloquean el método 30 minutos. El personal con MFA tiene que dar también su código TOTP o uno de respaldo.

Variables de entorno relevantes (ver [`.env.example`](.env.example)):

- **`SMTP_HOST` y `FRONTEND_URL`:** **obligatorias cuando `NODE_ENV=production`**. En desarrollo con `bibliotk-infra`:
  - `SMTP_HOST=mailpit` si el backend corre en Docker, o `localhost` si corre en tu máquina;
  - `FRONTEND_URL=http://localhost:4200`.
- **`SMTP_PORT`:** default `1025`.
- **`SMTP_SECURE`:** `false` para Mailpit o para STARTTLS en `587`/`2525`; `true` para TLS implícito en `465`.
- **`SMTP_USER` y `SMTP_PASS`:** opcionales en local con Mailpit; necesarias con un proveedor SMTP real.
- **`SMTP_FROM`:** default `Biblio-TK <no-reply@bibliotk.local>`.
- **`PASSWORD_RESET_TTL_MINUTES`:** default `30`, entre `5` y `1440`.

Con Mailpit levantado desde `bibliotk-infra` (`make up-db`), los correos no se envían de verdad: quedan capturados en [http://localhost:8025](http://localhost:8025).

### 8.3 Seguridad por defecto, autorización y política de archivos (`/uploads`)

- **Seguro por defecto (`APP_GUARD`):**
  - `ThrottlerGuard`, `JwtAuthGuard` y `RolesGuard` están registrados globalmente en [`AppModule`](src/app.module.ts).
  - Un endpoint nuevo sin decoradores pide JWT por defecto.
  - Solo los endpoints marcados con [`@Public()`](src/auth/decorators/public.decorator.ts) responden sin token: salud, login, recuperación de contraseña, los pasos del flujo MFA (protegidos por `MfaTokenGuard`), catálogo público, solicitud de registro y `/uploads/:folder/:filename`.
- **Sesiones revocables:**
  - Cada access token lleva un `jti` registrado en `sesiones_usuario`. Un token cuya sesión se cerró o expiró recibe `401`.
  - Cada usuario lista y cierra sus propias sesiones en `/auth/sesiones`.
  - Un administrador cierra las de otro usuario con `DELETE /usuarios/:id/sesiones`.
- **Validación por propietario:**
  - La regla _"un lector solo accede a sus propios recursos"_ está centralizada en [`assertPropietarioORPersonal`](src/auth/utils/assert-propietario.util.ts). La usan los endpoints que comparten `LECTOR` y personal: recomendaciones por lector, multas por usuario, detalle y renovación de préstamos, credencial digital y cancelación de solicitudes de autopréstamo.
  - El lector tiene además `GET /catalogo/recomendaciones/mias`.
- **Archivos bajo `GET /uploads/:folder/:filename`** (`usuarios`, `documentos` y `portadas`):
  - **Son públicos** por compatibilidad: el frontend los carga en etiquetas `<img>` y en producción Nginx los pide directo a MinIO.
  - **Protección:** los nombres son UUID v4 aleatorios, imposibles de enumerar, y se envían las cabeceras `X-Content-Type-Options: nosniff` y `Content-Security-Policy: default-src 'none'`.
  - **Caché:** `usuarios` y `documentos` llevan `Cache-Control: private, max-age=3600`, para que no se guarden en cachés compartidas ni proxies públicos. `portadas` lleva `Cache-Control: public, max-age=604800`.
  - **A futuro:** si `documentos` llega a guardar material de acceso restringido por usuario, esta ruta tendrá que pasar a URLs firmadas temporales de S3/MinIO.

### 8.4 Observabilidad: logs estructurados y métricas

El módulo [`src/common/observability/`](src/common/observability) incluye:

- **`HttpLoggingMiddleware`:**
  - Escribe una línea JSON por petición con `requestId`, `method`, `path`, `status`, `ms`, `userId` e `ip`.
  - Es middleware y no interceptor para que también registre los 401, 403 y 429 que responden los guards globales.
  - Nunca escribe cuerpo, query string ni cabeceras, así que contraseñas, JWT y tokens de recuperación no llegan a los logs.
  - En rutas con parámetros registra el patrón (`/usuarios/qr/:token`) y no el valor.
- **`X-Request-Id`:** va en cada respuesta. Si Nginx u otro proxy manda uno seguro (`[A-Za-z0-9._-]{8,64}`), se reutiliza; si no, se genera un UUID.
- **`HttpExceptionFilter`:** registra los errores 5xx con `requestId`, mensaje y stack. Al cliente solo le llega `{ statusCode, message, requestId }`, sin stack ni detalles internos. Los 4xx responden igual que el filtro por defecto de Nest.
- **`MetricsService` + `GET /health/metrics` (solo `ADMIN`):**
  - Reporta uptime, peticiones por status y por clase (`2xx`, `4xx`, `5xx`), latencia p50/p95 de las últimas 1000 peticiones y estado y latencia de PostgreSQL.
  - Los contadores viven en memoria y se reinician en cada despliegue.
  - `GET /health` sigue siendo público para los healthchecks.

Formato de logs (`LOG_FORMAT`): `json` o `pretty`. Si no se define, es `json` con `NODE_ENV=production` y `pretty` en los demás entornos. Las líneas HTTP y las de errores siempre son JSON.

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

> `--no-log-prefix` quita el nombre del servicio que `docker compose logs` pone al inicio de cada línea; sin él, `jq` no puede leerlas.

## 9. Flujo de contribución

1. Toma o crea un issue y asígnatelo.
2. Crea la rama desde `develop`: `git switch -c feat/<descripcion> origin/develop`. También valen los prefijos `fix/`, `chore/`, `ci/`, `test/` y `docs/`.
3. Haz commits con _Conventional Commits_ (`feat(auth): ...`). Commitlint los valida. `lint-staged` corre ESLint y Prettier en cada commit.
4. Antes de abrir el PR:
   - corre `npm run lint`, `npm run build`, `npm run test` y, si tocaste flujos con BD, `npm run test:e2e`;
   - si cambió la API, regenera `openapi.json` (§5);
   - si agregaste variables, documéntalas en `.env.example` y en `env.validation.ts`.
5. Abre el PR hacia `develop`, llena la plantilla (`.github/pull_request_template.md`) y pon `Closes #N`.
6. El ruleset exige:
   - CI en verde;
   - la aprobación de un _code owner_: `@EGuereca` (Product Owner) o `@LGSUSDLR` (Scrum Master);
   - las conversaciones resueltas.

Política completa: [`bibliotk-docs/Unidad3/07-git-y-politicas-pr.md`](https://github.com/Biblio-TK/bibliotk-docs/blob/main/Unidad3/07-git-y-politicas-pr.md).

## Equipo

José Enrique Güereca Muñoz (_Product Owner_) · Jesús Manuel De La Rosa Guillén (_Scrum Master_) · David Jonatan Castañeda Valenzuela · Iker Jesús Flores Luna · Jesús Emilio Olvera Cortinas — Universidad Tecnológica de Torreón, Desarrollo Web Integral.
