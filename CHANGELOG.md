# Changelog

Todos los cambios relevantes de `bibliotk-backend` se registran en este archivo.

El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y el proyecto usa [Versionado Semántico](https://semver.org/lang/es/).

## [1.0.0] - 2026-12-08

Primera versión de producción de la API de Biblio-TK (NestJS 11 + Drizzle ORM + PostgreSQL 16). Requiere las migraciones Flyway `V1..V11` de `bibliotk-infra` `v1.0.0`.

### Added

- **Catálogo e inventario:** alta de libros por ISBN con metadatos de Google Books, Open Library y Crossref; ejemplares con ubicación por pasillo y estante; costo estimado por libro; inventario con búsqueda por código de barras; catálogo público con filtros, recomendaciones e índices `pg_trgm` (#2, #4, #6, #19, #20, #41, #53, #71, #72).
- **Usuarios y credenciales:** solicitud pública de acceso con reCAPTCHA y consentimiento, dictamen de cuentas, credencial digital QR, fotografía en MinIO, contraseña robusta y topes de préstamo (#5, #8, #43, #50, #51).
- **Circulación:** préstamos y devoluciones en mostrador, devolución por ejemplar, una renovación por préstamo dentro de los 3 días previos al vencimiento y autopréstamo con autorización obligatoria del bibliotecario (#9, #37, #52, #73, #74).
- **Multas y auditoría:** multas por retraso y daño, pago en efectivo, condonación, parámetros globales y bitácora `logs_sistema` con metadatos forenses (#17, #36).
- **Modo offline:** `SyncOfflineModule` con sincronización idempotente por lote en `POST /sync/batch` (#39).
- **MFA:** TOTP con secretos cifrados AES-256-GCM, 10 códigos de respaldo, verificación *step-up* con `X-MFA-Proof`, estado MFA del personal y reinicio administrativo (#57, #81).
- **Recuperación de contraseña:** enlace por correo SMTP (Nodemailer) con tokens SHA-256 de un solo uso y 30 min de vigencia (#83), y pregunta secreta como segundo método, con anti-enumeración, bloqueo tras 5 fallos y MFA para el personal (#92).
- **Sesiones:** cada token lleva un `jti` registrado en `sesiones_usuario`; listado de sesiones activas, cierre remoto, `POST /auth/logout` y revocación al suspender la cuenta o restablecer la contraseña (#91).
- **Observabilidad:** `GET /health`, logs HTTP en JSON con `X-Request-Id`, filtro de errores `5xx` sin fuga de stack y `GET /health/metrics` solo para `ADMIN` (#35, #90).
- **Operación:** Dockerfile multi-stage, contrato `openapi.json` generado con `npm run openapi:generate`, imagen en GHCR y despliegue automático en la VPS (#42, #45, #61, #62, #64).

### Fixed

- Doble multa `RETRASO`, préstamos vencidos invisibles y condiciones de carrera en préstamos (#34).
- Portadas por ISBN descargadas y guardadas en MinIO en lugar de enlazar URLs externas (#82).
- Topes de parámetros globales: máximo 31 días de préstamo y $100 MXN de multa diaria (#80).
- Bloqueo `MFA_NOT_CONFIGURED` en acciones sensibles cuando el usuario no tiene MFA (#70).
- Límite de subida de imágenes ampliado a 5 MB con validación de MIME y *magic bytes* (#60).

### Security

- API segura por defecto: `JwtAuthGuard` y `RolesGuard` globales, `@Public()` explícito y validación de propietario (`assertPropietario`) contra IDOR (#84).
- Protección de endpoints de libros y credenciales, e identidad del operador tomada del JWT para evitar *spoofing* (#32, #33).
- Helmet, CORS restringido, `ValidationPipe` con lista blanca y *rate limiting* con `ThrottlerGuard` (#44).
- Suite `test/seguridad.e2e-spec.ts` con inyección SQL, XSS almacenado, *mass assignment*, JWT manipulado, CORS y fuerza bruta (#90).

[1.0.0]: https://github.com/Biblio-TK/bibliotk-backend/releases/tag/v1.0.0
