# Gestor de Turnos - Mejoras Node.js Best Practices

## Resumen de Aplicaciones desde goldbergyoni/nodebestpractices

### 1. Manejo de Errores (nodebestpractices #2.1 - #2.13)
- **AppError class hierarchy** con `code`, `statusCode`, `isCatastrophic`
- Errores operativos: `DuplicateTicketError`, `TicketNotFoundError`, `QueueEmptyError`, `UnauthorizedError`, `ValidationError`
- Errores catastróficos: `DatabaseError`, `ConfigurationError` (deben matar el proceso)
- `handleAppError` helper para Fastify que distingue errores catastróficos vs operacionales
- `process.on('unhandledRejection')` - no crashea el proceso, solo loguea
- `SIGTERM`/`SIGINT` handler con `shuttingDown` guard para cierre graceful

### 2. Validación Fallo-Rápido (nodebestpractices #2.11)
- **validators.ts** con Ajv para esquemas basados en JSON
- Esquemas: ticket creation, ticket by code, queue queries, operator actions
- `validateOrThrow` función cortocircuito que lanza `ValidationError` en entrada inválida
- Aplicado a todos los endpoints API

### 3. ESLint & Prettier
- `.eslintrc.json` con reglas: return types explícitos, no `any` explícito, booleans estrictos
- `.prettierrc.json` con `printWidth: 100`, `tabs: 2`, `semi: true`, `singleQuote`
- Config ESLint v9 compatible

### 4. TypeScript Strictness
- Type assertions correctas para `req.params`/`req.query` en todos los routes
- Manejo de importación Ajv compatible en ambos módulos CommonJS y ESM
- Build TypeScript exitoso sin errores

## Archivos Modificados
- `apps/api/src/index.ts` - Manejo de errores, validación, cierre graceful
- `apps/api/src/validators.ts` - Esquemas Ajv y `validateOrThrow`
- `apps/api/.eslintrc.json` - Configuración ESLint
- `apps/api/.prettierrc.json` - Configuración Prettier
- `apps/api/package.json` - Scripts `lint`, `format`, `typecheck`

## Archivos Nuevos
- `apps/api/src/validators.ts` - Validación centralizada con principio fallo-rápido
- `apps/api/.eslintrc.json` - Configuración ESLint
- `apps/api/.prettierrc.json` - Configuración Prettier

## Estados de las Guidelines nodebestpractices
| # | Guideline | Status |
|---|-----------|--------|
| 2.10 | Unhandled promise rejections | ✅ Implemented |
| 2.11 | Fail-fast input validation | ✅ Ajv schemas + validateOrThrow |
| 2.12 | Always await before returning | ✅ All routes properly await |
| 2.13 | Graceful shutdown on SIGTERM/SIGINT | ✅ With shuttingDown guard |

## Push Status
| Remote | Commit |
|--------|--------|
| **GitHub** | `6e46db3` (all improvements + previous history) |
| **GitLab** | `6e46db3` (same history, CLEAN - no token exposure) |