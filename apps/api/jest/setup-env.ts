// Jest Setup: environment variables for integration tests
// Based on goldbergyoni/nodejs-testing-best-practices
// Sets deterministic test environment before any module is loaded

process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.DATABASE_URL = 'file:./data/test_gestor_turnos.db';
process.env.CORS_ORIGIN = 'true';
process.env.NOTIFY_NEAR_TURNS = '3';
process.env.SENTRY_DSN = '';
process.env.TELEGRAM_BOT_TOKEN = '';
process.env.TELEGRAM_CHAT_ID = '';
process.env.NOTIFY_WEBHOOK_URL = '';
// Operator auth (C-01 regression tests use this deterministic token)
process.env.OPERATOR_TOKEN = 'test-operator-token';
