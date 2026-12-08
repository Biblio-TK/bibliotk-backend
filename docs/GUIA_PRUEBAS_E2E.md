# Guía Práctica de Pruebas End-to-End (E2E) en Biblio-TK Backend

Esta guía explica cómo preparar, ejecutar y redactar correctamente pruebas **End-to-End (E2E)** sobre la API NestJS de **Biblio-TK** usando Jest, Supertest, Drizzle ORM y PostgreSQL real.

---

## 1. Diferencia entre pruebas unitarias y pruebas E2E en este proyecto

| Tipo | Ubicación | Qué valida | Dependencias |
| --- | --- | --- | --- |
| **Unitarias** | `src/**/*.spec.ts` | Lógica aislada de servicios, DTOs, guards o helpers | Repositorios y clientes externos completamente mockeados |
| **E2E** | `test/*.e2e-spec.ts` | Ciclo HTTP completo: rutas, middleware de seguridad (Helmet, CORS, `trust proxy`, `ValidationPipe`), JWT, `RolesGuard`, transacciones ACID en PostgreSQL y bitácora de auditoría | **PostgreSQL real** (migrado con Flyway) + instancia real de `AppModule`; solo se mockean APIs HTTP externas (Google Books / OpenLibrary) |

---

## 2. Arquitectura actual de la suite E2E

- `test/jest-e2e.json`: Configuración de Jest E2E (`transformIgnorePatterns` alineado con dependencias ESM de NestJS/cron y `testTimeout: 30000`).
- `test/e2e-helpers.ts`: Utilidades compartidas:
  - `createE2eApp()`: levanta `AppModule` sustituyendo `IsbnMetadataProvider` por un mock determinista sin red externa y aplica `configureHttpSecurity(app, configService)` (omitiendo `configureApiDocs` / Scalar en Jest).
  - `createE2eUser(db, options)`: inserta usuarios temporales únicos (`ADMIN`, `BIBLIOTECARIO`, `LECTOR`) con contraseña bcrypt directamente en PostgreSQL.
  - `cleanupE2eRecords(db, targets)`: limpia únicamente los registros creados por la corrida E2E respetando el orden inverso de llaves foráneas.
  - `buildTestIsbn13(...)` y `buildClientIpHeader(...)`: generan ISBN-13 válidos únicos e IPs sintéticas en `X-Forwarded-For` para evitar colisiones de rate limit.
- `test/app.e2e-spec.ts`: smoke test de `GET /` y `GET /health` (conectividad real con PostgreSQL).
- `test/flujos-criticos.e2e-spec.ts`: valida de punta a punta:
  1. Login y matriz RBAC (`401`/`403`/`200` entre `ADMIN`, `BIBLIOTECARIO` y `LECTOR`).
  2. Solicitud de inscripción (`aceptaTerminos: true`), dictamen a `ACTIVO`, emisión de credencial QR y consulta de `/usuarios/mi-credencial`.
  3. Consulta y alta de libros por ISBN (externo mockeado + `LOCAL_DB`) y alta manual (`isbn: null`).
  4. Registro de préstamo (`POST /prestamos`), devolución con daño físico y multa (`POST /prestamos/:id/devolver`) y verificación de adeudo en `GET /multas`.
  5. Consulta de eventos reales en la bitácora de auditoría (`GET /auditoria/logs` y `GET /auditoria/logs/:id`).

---

## 3. Cómo preparar una base de datos aislada y ejecutar la suite

> [!IMPORTANT]
> Nunca ejecutes pruebas E2E apuntando a una base de datos de producción. Lo recomendable es usar un PostgreSQL temporal en Docker migrado únicamente con los scripts de `bibliotk-infra/database/migrations`.

### Paso 1: Levantar PostgreSQL 16 temporal (opcional si no usas tu entorno local)

```bash
docker run -d --name bibliotk-pg-e2e \
  -e POSTGRES_USER=bibliotk \
  -e POSTGRES_PASSWORD=bibliotk_e2e_pass \
  -e POSTGRES_DB=bibliotk_e2e \
  -p 5439:5432 \
  postgres:16-alpine
```

### Paso 2: Aplicar todas las migraciones Flyway (`V*`, sin seeds obligatorios)

Desde `bibliotk-infra/`:

```bash
docker run --rm --network host \
  -v "$(pwd)/database/migrations:/flyway/sql/migrations:ro" \
  flyway/flyway:10-alpine \
  -url="jdbc:postgresql://127.0.0.1:5439/bibliotk_e2e" \
  -user="bibliotk" \
  -password="bibliotk_e2e_pass" \
  -locations="filesystem:/flyway/sql/migrations" \
  migrate
```

### Paso 3: Ejecutar las pruebas E2E

Desde `bibliotk-backend/`:

```bash
DATABASE_URL="postgresql://bibliotk:bibliotk_e2e_pass@127.0.0.1:5439/bibliotk_e2e" \
JWT_SECRET="clave-super-secreta-e2e-minimo-16-caracteres" \
CORS_ORIGIN="http://localhost:4200" \
NODE_ENV="test" \
npm run test:e2e
```

Para ejecutar solo un archivo o caso específico:

```bash
npx jest --config ./test/jest-e2e.json test/flujos-criticos.e2e-spec.ts
```

Al terminar, elimina el contenedor temporal:

```bash
docker rm -f bibliotk-pg-e2e
```

---

## 4. Buenas prácticas para redactar nuevas pruebas E2E

1. **Aplica `configureHttpSecurity`, pero no `configureApiDocs`:**
   `configureHttpSecurity` activa `ValidationPipe` (`whitelist`, `forbidNonWhitelisted`, `transform`), Helmet, CORS y `trust proxy`. Evita montar Scalar (`/docs`) en tests porque su paquete ESM puede fallar bajo el runner CommonJS de Jest.
2. **Aísla datos por ejecución y limpia en `afterAll`:**
   Usa sufijos con timestamp o UUIDs propios para correos, matrículas e ISBNs. Registra cada ID creado en `cleanupTargets` y elimínalo en `afterAll` en orden inverso de llaves foráneas (`logs_sistema` → `multas` → `prestamos` → `ejemplares` → `libros_autores` → `libros` → `autores` → `categorias` → `credenciales_qr` → `usuarios`), usando `try/finally` si es necesario para no dejar datos huérfanos incluso cuando un `expect` falla.
3. **Mockea solo los límites externos de red:**
   No mockees servicios o repositorios internos en pruebas E2E. Limítate a proveedores HTTP externos (como `IsbnMetadataProvider` o `StorageService` si no hay MinIO activo) usando `.overrideProvider(...)`.
4. **Controla el `ThrottlerGuard` (`429 Too Many Requests`):**
   Endpoints como `POST /auth/login` y `POST /usuarios/solicitud` permiten 5 peticiones por minuto por IP. Usa `buildClientIpHeader(indice)` en `X-Forwarded-For` en cada flujo para evitar falsos `429` cuando varios tests autentican o registran solicitudes en menos de un minuto (y reserva una prueba dedicada si quieres comprobar explícitamente el `429`).
5. **Prueba siempre el contrato RBAC negativo además del feliz:**
   Para cada nuevo endpoint protegido verifica tres casos: sin token (`401`), con un rol sin privilegios (`403`) y con el rol autorizado (`200`/`201`).
6. **Tipado estricto (cero `any`):**
   Importa los DTOs de respuesta desde `src/modules/**/dto/*.dto.ts` (por ejemplo `as LoginResponseDto`, `as CreatedBookBatchResponseDto`) al inspeccionar `response.body` para mantener `npm run lint` limpio sin advertencias `@typescript-eslint/no-unsafe-*`.

---

## 5. Solución rápida de problemas frecuentes

- **`SyntaxError: Unexpected token 'export'` con `@nestjs/*` o `@scalar/*`:** verifica que `test/jest-e2e.json` conserve `transformIgnorePatterns` y que la prueba utilice `createE2eApp()` (sin `configureApiDocs`).
- **Error `429 Too Many Requests` inesperado:** el `ThrottlerGuard` comparte ventana por IP si no envías un `X-Forwarded-For` distinto por petición sensible.
- **Error de llave foránea al limpiar en `afterAll` (`violates foreign key constraint`):** revisa el orden de borrado; `multas` y `prestamos` tienen `ON DELETE RESTRICT` hacia `usuarios` y `ejemplares`, por lo que deben borrarse antes que `ejemplares` y `usuarios`.
- **Error de validación de variables de entorno al iniciar `AppModule`:** asegúrate de definir `DATABASE_URL` válida y `JWT_SECRET` de al menos 16 caracteres según `src/config/env.validation.ts`.
