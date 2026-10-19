## Descripción

Describe de forma clara y concisa los cambios introducidos en este Pull Request y el problema o requerimiento que resuelven.

## Tipo de cambio

Marca con una `x` las opciones que correspondan:

- [ ] `feat`: Nueva funcionalidad (cambio no disruptivo que añade funcionalidad)
- [ ] `fix`: Corrección de error (cambio no disruptivo que soluciona un bug)
- [ ] `refactor`: Refactorización de código (sin cambios funcionales ni corrección de errores)
- [ ] `docs`: Cambios únicamente en la documentación
- [ ] `test`: Adición o actualización de pruebas
- [ ] `chore` / `ci` / `build`: Tareas de mantenimiento, configuración o CI/CD
- [ ] `BREAKING CHANGE`: Cambio disruptivo que modifica la compatibilidad existente

## Checklist

Antes de solicitar revisión, verifica que se cumplan los siguientes puntos:

- [ ] **Variables en `.env.example`:** Se han documentado las nuevas variables de entorno en `.env.example` y su validación en `src/config/env.validation.ts`.
- [ ] **Documentación OpenAPI verificada:** Los DTOs, controladores y respuestas cuentan con tipado y comentarios JSDoc para su correcta generación en `/docs` y `openapi.json`.
- [ ] **Tests pasando:** `npm run lint`, `npm run build` y `npm run test` se ejecutan localmente sin errores.
