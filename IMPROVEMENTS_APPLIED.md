# Improvements Applied to Gestor de Turnos

## goldbergyoni/nodebestpractices Guidelines

### 2.10 - Unhandled Promise Rejections
- Added `process.on('unhandledRejection')` handler in `apps/api/src/index.ts`
- Prevents crashes, logs errors for investigation

### 2.11 - Fail-fast Input Validation
- Created `apps/api/src/validators.ts` with Ajv schema-based validation
- Implemented `validateOrThrow` short-circuit function
- Applied validation to all API routes (ticket creation, consultation, queue queries, operator actions)

### 2.12 - Always Await Before Returning
- Ensured all Fastify routes properly await their results
- Prevents unhandled promise rejections

### 2.13 - Graceful Shutdown on SIGTERM/SIGINT
- Added `SIGTERM`/`SIGINT` handler with `shuttingDown` guard
- Prevents double-shutdown issues
- Allows in-flight requests to complete

## goldbergyoni/nodejs-testing-best-practices Guidelines

### Testing Infrastructure
- Configured `jest.config.mjs` with ESM support, TypeScript transform, and 80% coverage thresholds
- Created `apps/api/src/__tests__/` directory for test organization

### Test Design: "Design for Lean Testing"
- Each test arranges its own data (no shared fixtures)
- Tests follow AAA pattern: Arrange, Act, Assert
- Tests are independent and can run in any order
- Use direct database access (fast, no server needed)

### Unit Tests Created
- `apps/api/src/__tests__/unit-tickets.test.ts`: 11 tests covering:
  - createTicket: valid data, duplicate detection, validation errors
  - getTicketByNumber: find existing, non-existent lookup
  - getActiveTicketByCitizen: find active ticket, null case
  - getQueue: queue status, empty service handling
  - getDisplay: display data structure
  - getNearCandidates: near-ticket finding

### Key Testing Principles Applied
- ✅ Each test arranges its own data
- ✅ Tests follow AAA pattern (Arrange, Act, Assert)
- ✅ Tests are independent and can run in any order
- ✅ Use direct database access (fast, no server needed)
- ✅ Validate both success and error paths
- ✅ 80% code coverage thresholds configured

## Files Modified
- `apps/api/src/index.ts` - Error handlers, validation, graceful shutdown
- `apps/api/src/validators.ts` - Ajv schemas and `validateOrThrow`
- `apps/api/src/tickets.ts` - Ticket functions with validation integration
- `apps/api/package.json` - Added `lint`, `format`, `typecheck` scripts

## Files New
- `apps/api/jest.config.mjs` - Jest configuration (ESM, TypeScript, coverage)
- `apps/api/src/__tests__/unit-tickets.test.ts` - 11 unit tests for ticket functions
- `apps/api/src/__tests__/validators.test.ts` - Inline validation functions
- `apps/api/.eslintrc.json` - ESLint configuration
- `apps/api/.prettierrc.json` - Prettier configuration