# Reglas de Arquitectura y Estándares para Asistentes de IA (AGENTS.md)

Este documento define las directrices técnicas, arquitectónicas y de calidad obligatorias para cualquier asistente de IA o desarrollador que contribuya a este repositorio.

## 1. Arquitectura Modular Estricta de NestJS
- **Separación de responsabilidades:** Los **Controllers** únicamente deben gestionar la capa HTTP (recepción de solicitudes, rutas, códigos de estado y delegación). Toda la lógica de negocio, orquestación y reglas de dominio deben residir exclusivamente en los **Services**.
- **Modularidad:** Cada dominio funcional debe encapsularse en su propio módulo (`@Module`), exportando únicamente los proveedores necesarios e importando explícitamente sus dependencias.

## 2. Tipado Estricto (Cero `any`)
- **Prohibido el uso de `any`:** Está estrictamente prohibido utilizar el tipo `any` de forma explícita o implícita (`noImplicitAny: true`, `strictNullChecks: true`).
- Utiliza tipos explícitos, interfaces, genéricos o `unknown` (con validación o *type narrowing* apropiado) cuando la estructura de un dato sea dinámica.

## 3. DTOs, Validación y Documentación OpenAPI
- **Uso obligatorio de DTOs:** Toda entrada de datos (`@Body()`, `@Query()`, `@Param()` complejos) debe estar definida mediante clases DTO validadas con decoradores de `class-validator` y transformadas con `class-transformer`.
- **Aprovechamiento del CLI Plugin de OpenAPI:** El proyecto tiene habilitado el plugin `@nestjs/swagger` con `classValidatorShim: true` e `introspectComments: true` en `nest-cli.json`.
- **Evitar decoradores redundantes:** Documenta las propiedades y endpoints utilizando bloques de comentarios **JSDoc** estándar (`/** Descripción y @example ... */`). Evita ensuciar los DTOs con decoradores `@ApiProperty()` redundantes salvo en casos donde la inferencia automática de tipos no sea suficiente (por ejemplo, tipos polimórficos complejos).

## 4. Manejo de Errores y Excepciones
- **Excepciones HTTP nativas:** Utiliza siempre las excepciones integradas de `@nestjs/common` (`NotFoundException`, `BadRequestException`, `ConflictException`, `UnauthorizedException`, `ForbiddenException`, `InternalServerErrorException`, etc.) o filtros de excepción personalizados (`ExceptionFilter`).
- **Prohibidos los bloques `try/catch` silenciosos:** No captures errores en los controladores para ocultarlos ni devuelvas respuestas HTTP exitosas con payloads de error manuales. Deja que la capa de filtros de excepciones de NestJS procese y formatee los errores de manera uniforme.

## 5. Flujo de Trabajo y Conventional Commits
- **Conventional Commits obligatorios:** Todos los mensajes de commit de Git deben cumplir con la especificación [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `style:`, `refactor:`, `perf:`, `test:`, `build:`, `ci:`, `chore:`, `revert:`).
- **Calidad previa al commit:** El código debe pasar sin errores por ESLint, Prettier, compilación de TypeScript y pruebas unitarias antes de integrarse.
