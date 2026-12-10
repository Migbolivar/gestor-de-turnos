import Fastify, { LogController, type FastifyReply, type FastifyRequest } from 'fastify';
import * as Sentry from '@sentry/node';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { openDb, getSeedSummary } from './db.js';
import {
  createTicket, getTicketByNumber, getActiveTicketByCitizen,
  getQueue, getOperatorQueue, getDisplay, listServices, callNext, recallTicket, markServed, markMissed,
  getNearCandidates, getTicketRow
} from './tickets.js';
import { bus } from './events.js';
import { notifyNear, notifyCalled } from './notify.js';
import { validateOrThrow, validateTicketCreate, validateTicketByCode, validateQueue, validateOperatorAction, validateCounterId } from './validators.js';
import {
  incCounter, observeHistogram, renderMetrics, renderGauges,
  HTTP_DURATION_BUCKETS, WAIT_MINUTES_BUCKETS,
} from './metrics.js';

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const DATABASE_URL = process.env.DATABASE_URL || 'file:./data/gestor_turnos.db';
const NODE_ENV = process.env.NODE_ENV || 'development';
const NEAR_TURNS = Number(process.env.NOTIFY_NEAR_TURNS || 3);
const OPERATOR_TOKEN = process.env.OPERATOR_TOKEN || '';

/**
 * CORS allowlist (A-01): explicit origins from CORS_ORIGIN env var.
 * Format: comma-separated list, e.g. "http://localhost:5173,https://app.example.com"
 * In development, defaults to localhost:5173 and localhost:3000.
 * In production, wildcard is refused - must be explicitly configured.
 */
function buildCorsOrigin(): string[] | boolean {
  const raw = process.env.CORS_ORIGIN?.trim();
  if (!raw) {
    // Defaults for development only
    if (NODE_ENV === 'production') {
      throw new Error('CORS_ORIGIN must be explicitly set in production (no wildcard allowed)');
    }
    return ['http://localhost:5173', 'http://localhost:3000', 'http://127.0.0.1:5173', 'http://127.0.0.1:3000'];
  }
  if (raw === 'true' || raw === '*') {
    if (NODE_ENV === 'production') {
      throw new Error('CORS_ORIGIN wildcard ("true" or "*") is not allowed in production');
    }
    return true; // Allow all in dev only
  }
  return raw.split(',').map(s => s.trim()).filter(Boolean);
}

const CORS_ORIGIN = buildCorsOrigin();

/**
 * Operator authentication (C-01): constant-time comparison against
 * OPERATOR_TOKEN. Fails closed when the variable is not configured, so a
 * forgotten environment variable can never leave queue management open.
 */
function isOperatorAuthorized(req: FastifyRequest): boolean {
  if (!OPERATOR_TOKEN) return false;
  const authorization = String(req.headers.authorization ?? '');
  const legacyHeader = String(req.headers['x-operator-token'] ?? '');
  const providedToken = authorization.startsWith('Bearer ')
    ? authorization.slice('Bearer '.length).trim()
    : legacyHeader.trim();
  const provided = Buffer.from(providedToken, 'utf8');
  const expected = Buffer.from(OPERATOR_TOKEN, 'utf8');
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

async function requireOperator(req: FastifyRequest, reply: FastifyReply) {
  if (isOperatorAuthorized(req)) return;
  // Never log the presented credential, only the failed attempt metadata.
  req.log.warn(
    {
      request_id: (req as any).requestId,
      trace_id: (req as any).traceId,
      route: (req as any).routeOptions?.url,
      event: 'operator_auth_failed',
    },
    'operator_auth_failed'
  );
  return reply.status(401).send({
    error: { code: 'UNAUTHORIZED', message: 'Se requiere autenticación de operador' },
  });
}

// Ajv for input validation (fail-fast principle) - nodebestpractices #2.11
// Uses the Ajv instance from validators.ts via validateOrThrow

/** Fastify instance (exported so integration tests can use app.inject) */
export const app = Fastify({
  // Request/response logs are emitted by our own onResponse hook in a
  // stable structured shape (snake_case fields) to keep log-based metrics simple.
  logger: { level: process.env.LOG_LEVEL || 'info' },
  // Fastify 5: top-level `disableRequestLogging` is deprecated (FSTDEP023);
  // the supported way is a LogController instance.
  logController: new LogController({ disableRequestLogging: true }),
});

// ─── CORS (A-01): registered at app construction so tests exercise it ───
// Note: app.register returns Promise but we don't await here; Fastify processes
// plugins before routes are added, so CORS will be ready when routes execute.
app.register(cors, { origin: CORS_ORIGIN });

// ─── Rate Limiting (A-02): 60 req/min per IP on public write/lookup routes ───
// Per spec: openspec/specs/queue-management.md
// Applied globally with custom keyGenerator to limit per IP.
// We'll add route-specific limits via skipSuccessfulRequests/skipFailedRequests or
// by checking route in the hook. Simpler: global limit with higher threshold for health checks.
// Note: plugin options typed as any to satisfy TypeScript (fastify-rate-limit types incomplete)
app.register(rateLimit, {
  global: true,
  max: 60,
  timeWindow: '1 minute',
  keyGenerator: (req: any) => req.ip,
  allowList: ['127.0.0.1', '::1'], // Allow localhost unlimited in dev
  // Skip rate limiting for health checks and metrics
  skip: (req: any) => req.url.startsWith('/healthz') || req.url.startsWith('/readyz') || req.url.startsWith('/metrics'),
  // Custom error response
  errorResponseBuilder: (req: any, context: any) => ({
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: `Demasiadas peticiones. Límite: ${context.max} por minuto. Reintente en ${Math.ceil(context.ttl / 1000)}s.`
    }
  }),
  addHeaders: {
    'x-ratelimit-limit': true,
    'x-ratelimit-remaining': true,
    'x-ratelimit-reset': true,
  },
} as any);

// Global error handler: maps domain errors (statusCode/code) to JSON responses
// B-04: Sanitize error messages - don't leak internal details on 5xx errors
app.setErrorHandler((error, req, reply) => {
  const appError = error as { statusCode?: number; code?: string; message?: unknown };
  const status = appError.statusCode ?? 500;
  const code = appError.code ?? 'INTERNAL_ERROR';
  const message = String(appError.message ?? 'Error interno');
  const logPayload = {
    request_id: (req as any).requestId,
    trace_id: (req as any).traceId,
    error_code: code,
    error_message: message,
    status_code: status,
  };
  if (status >= 500) req.log.error(logPayload, 'request_error');
  else req.log.warn(logPayload, 'request_error');
  if (process.env.SENTRY_DSN) {
    Sentry.captureException(error);
  }
  // Don't leak internal error details on 5xx responses
  const safeMessage = status >= 500 ? 'Error interno del servidor' : message;
  reply.status(status).send({ error: { code, message: safeMessage } });
});

// ─── Observability: correlation id, W3C trace context & structured request logs ───
// Implements docs/observability.md: request_id, trace_id, route, method,
// status_code and latency_ms on every completed request, plus Prometheus series.
const TRACEPARENT_RE = /^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})(?:-.*)?$/i;

app.addHook('onRequest', async (req, reply) => {
  const requestId = String(req.headers['x-request-id'] ?? '').trim() || randomUUID();
  const traceMatch = TRACEPARENT_RE.exec(String(req.headers['traceparent'] ?? ''));
  const traceId = traceMatch ? traceMatch[1].toLowerCase() : randomUUID().replace(/-/g, '');
  const spanId = randomUUID().replace(/-/g, '').slice(0, 16);
  Object.assign(req, { requestId, traceId, startedAt: Date.now() });
  reply.header('x-request-id', requestId);
  reply.header('traceparent', `00-${traceId}-${spanId}-01`);
});

app.addHook('onResponse', async (req, reply) => {
  const latencyMs = Math.round(reply.elapsedTime * 1000) / 1000;
  const statusCode = reply.statusCode;
  // req.routeOptions.url is the route pattern (e.g. /api/tickets/:ticketNumber),
  // keeping metric cardinality bounded. Unmatched URLs are labelled 'unmatched'.
  const route = (req as any).routeOptions?.url || 'unmatched';
  incCounter('http_requests_total', 'Total HTTP requests handled', {
    method: req.method,
    route,
    status: String(statusCode),
  });
  observeHistogram(
    'http_request_duration_seconds',
    'HTTP request latency in seconds',
    reply.elapsedTime / 1000,
    { method: req.method, route },
    HTTP_DURATION_BUCKETS
  );
  const logPayload = {
    request_id: (req as any).requestId,
    trace_id: (req as any).traceId,
    method: req.method,
    route,
    status_code: statusCode,
    latency_ms: latencyMs,
  };
  if (statusCode >= 500) app.log.error(logPayload, 'http_request');
  else if (statusCode >= 400) app.log.warn(logPayload, 'http_request');
  else app.log.info(logPayload, 'http_request');
});

// Sentry initialization
if (process.env.SENTRY_DSN) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.NODE_ENV || 'development',
    tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE || 0.1),
  });
  app.log.info('Sentry enabled');
}

/** DB connection */
export const db = openDb(DATABASE_URL);

// Catch unhandled promise rejections (nodebestpractices #2.10)
process.on('unhandledRejection', (reason: any) => {
  app.log.error({ reason }, 'Unhandled promise rejection');
  // Do not crash the process, just log and keep running
});

async function emitNearForService(serviceId: string) {
  const candidates = getNearCandidates(db, serviceId, NEAR_TURNS);
  for (const c of candidates) {
    await notifyNear(db, c, c.position);
  }
}

app.get('/healthz', async () => ({ status: 'ok' }));

app.get('/readyz', async (_req, reply) => {
  try {
    const dbOk = (db.prepare('SELECT 1 as ok').get() as { ok: number }).ok === 1;
    const seeded = (db.prepare('SELECT COUNT(*) as c FROM services WHERE active = 1').get() as { c: number }).c;
    if (!dbOk || seeded === 0) {
      // Not ready: load balancers must stop routing traffic here (HTTP 503).
      return reply.status(503).send({ status: 'not_ready', db: dbOk, services: seeded });
    }
    return { status: 'ready', db: dbOk, services: seeded };
  } catch (err) {
    return reply.status(503).send({
      status: 'not_ready',
      db: false,
      error: String((err as Error).message ?? 'database unavailable'),
    });
  }
});

// Protected endpoints (B-04): require operator auth for sensitive info
app.get('/api/services', async () => ({ services: listServices(db) }));
app.get('/api/seed', { preHandler: requireOperator }, async () => getSeedSummary(db));
app.get('/metrics', { preHandler: requireOperator }, async (_req, reply) => {
  // Point-in-time gauges derived from the DB at scrape time.
  const totals = db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM tickets) as tickets_total,
      (SELECT COUNT(*) FROM tickets WHERE status = 'SERVED') as tickets_served,
      (SELECT COUNT(*) FROM tickets WHERE status = 'ABSENT') as tickets_absent,
      (SELECT COUNT(*) FROM tickets WHERE status = 'CALLED') as tickets_called,
      (SELECT COUNT(*) FROM tickets WHERE status IN ('WAITING','NEAR')) as tickets_waiting
  `).get() as {
    tickets_total: number;
    tickets_served: number;
    tickets_absent: number;
    tickets_called: number;
    tickets_waiting: number;
  };

  const perService = db.prepare(`
    SELECT
      s.id as service,
      COUNT(t.id) as waiting,
      CASE
        WHEN COUNT(t.id) = 0 THEN 0
        ELSE ROUND((julianday('now') - julianday(MIN(t.created_at))) * 24 * 60, 2)
      END as oldest_wait_minutes
    FROM services s
    LEFT JOIN tickets t ON t.service_id = s.id AND t.status IN ('WAITING','NEAR')
    WHERE s.active = 1
    GROUP BY s.id
    ORDER BY s.code
  `).all() as { service: string; waiting: number; oldest_wait_minutes: number }[];

  const gaugeSamples = [
    { name: 'tickets_total', help: 'Total tickets stored', value: totals.tickets_total },
    { name: 'tickets_waiting', help: 'Tickets currently waiting (WAITING or NEAR)', value: totals.tickets_waiting },
    { name: 'tickets_called', help: 'Tickets currently in CALLED status', value: totals.tickets_called },
    { name: 'tickets_served', help: 'Tickets currently in SERVED status', value: totals.tickets_served },
    { name: 'tickets_absent', help: 'Tickets currently in ABSENT status', value: totals.tickets_absent },
    ...perService.flatMap((s) => [
      { name: 'queue_length', help: 'Tickets waiting per service', value: s.waiting, labels: { service: s.service } },
      { name: 'queue_oldest_wait_minutes', help: 'Age in minutes of the oldest waiting ticket per service', value: s.oldest_wait_minutes, labels: { service: s.service } },
    ]),
  ];

  const body = renderMetrics() + renderGauges(gaugeSamples);
  reply.type('text/plain; version=0.0.4; charset=utf-8').send(body);
});

app.post('/api/tickets', async (req, reply) => {
  // Validate input using Ajv (nodebestpractices #2.11)
  validateOrThrow(validateTicketCreate, req.body as any);
  const body = req.body as { serviceId: string; citizenIdNumber: string; citizenName: string; contact?: string };
  const result = createTicket(db, {
    serviceId: String(body.serviceId),
    citizenIdNumber: String(body.citizenIdNumber),
    citizenName: String(body.citizenName),
    contact: body.contact ? String(body.contact) : undefined
  }, NEAR_TURNS);
  if ('error' in result) { const err = (result as any).error; return reply.status(err.status).send({ error: err }); }
  const { ticket, lookupPin } = result as any;
  incCounter('tickets_created_total', 'Tickets created', { service: ticket.service?.id ?? 'unknown' });
  bus.publish({ type: 'ticket.created', serviceId: ticket.service?.id, ticketNumber: ticket.ticketNumber, ts: new Date().toISOString() });
  bus.publish({ type: 'queue.updated', serviceId: ticket.service?.id, ts: new Date().toISOString() });
  await emitNearForService(ticket.service?.id);
  // 201 returns ticket (operator shape with PII) + lookupPin (only once)
  return reply.status(201).send({ ticket, lookupPin });
});

app.get('/api/tickets/:ticketNumber', async (req, reply) => {
  // Validate input using Ajv (nodebestpractices #2.11)
  const { ticketNumber } = req.params as { ticketNumber: string };
  validateOrThrow(validateTicketByCode, { code: ticketNumber });
  // Optional PIN for ownership proof (C-02). If provided and valid, returns operator shape (with PII).
  // If provided but invalid, returns public shape (no PII). If not provided, returns operator shape (backward compat for operator).
  const pin = (req.query as any).pin as string | undefined;
  const ticket = getTicketByNumber(db, ticketNumber, pin);
  if (!ticket) return reply.status(404).send({ error: { code: 'TICKET_NOT_FOUND', message: 'Turno no encontrado' } });
  return ticket;
});

app.get('/api/tickets/active', async (req, reply) => {
  // Validate input using Ajv (nodebestpractices #2.11)
  const { serviceId: serviceIdQuery, citizenIdNumber: citizenIdNumberQuery, pin: pinQuery } = req.query as { serviceId: string; citizenIdNumber: string; pin?: string };
  validateOrThrow(validateQueue, { serviceId: serviceIdQuery || '' });
  const citizenIdNumber = citizenIdNumberQuery || '';
  const serviceId = serviceIdQuery || '';
  const pin = pinQuery;
  if (!citizenIdNumber || !serviceId) return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'citizenIdNumber y serviceId son obligatorios' } });
  // PIN is required for citizen lookup (C-02)
  if (!pin) return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'PIN de verificación es obligatorio' } });
  const ticket = getActiveTicketByCitizen(db, citizenIdNumber, serviceId, pin);
  if (!ticket) return reply.status(404).send({ error: { code: 'TICKET_NOT_FOUND', message: 'No hay turno activo o PIN incorrecto' } });
  return ticket;
});

app.get('/api/queue', async (req, reply) => {
  const { serviceId } = req.query as any;
  if (!serviceId) return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'serviceId es obligatorio' } });
  const queue = getQueue(db, String(serviceId));
  if (!queue) return reply.status(404).send({ error: { code: 'SERVICE_NOT_FOUND', message: 'Servicio no encontrado' } });
  return queue;
});

// Authenticated operator queue (C-02): returns operator shape with PII
app.get('/api/operator/queue', { preHandler: requireOperator }, async (req, reply) => {
  const { serviceId } = req.query as { serviceId: string };
  if (!serviceId) return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'serviceId es obligatorio' } });
  const queue = getOperatorQueue(db, String(serviceId));
  if (!queue) return reply.status(404).send({ error: { code: 'SERVICE_NOT_FOUND', message: 'Servicio no encontrado' } });
  return queue;
});

app.get('/api/display', async () => getDisplay(db));

app.post('/api/operator/counters/:counterId/call-next', { preHandler: requireOperator }, async (req, reply) => {
  // Validate input using Ajv (nodebestpractices #2.11)
  const { counterId } = req.params as { counterId: string };
  validateOrThrow(validateCounterId, { counterId });
  const result = callNext(db, counterId, NEAR_TURNS);
  if ('error' in result) { const err = (result as any).error; return reply.status(err.status).send({ error: err }); }
  const r = result as any;
  const serviceId = r.ticket.service?.id ?? 'unknown';
  incCounter('tickets_called_total', 'Tickets called by an operator', { service: serviceId, counter: r.counter.name });
  if (r.ticket.createdAt && r.ticket.calledAt) {
    const waitMinutes = Math.max(0, (Date.parse(r.ticket.calledAt) - Date.parse(r.ticket.createdAt)) / 60000);
    observeHistogram('tickets_wait_minutes', 'Minutes a citizen waited before being called', waitMinutes, { service: serviceId }, WAIT_MINUTES_BUCKETS);
  }
  bus.publish({ type: 'queue.updated', serviceId: r.ticket.service?.id, ts: new Date().toISOString() });
  const row = getTicketRow(db, r.ticket.ticketNumber);
  if (row) await notifyCalled(db, row, r.counter.name);
  await emitNearForService(r.ticket.service?.id);
  return result;
});

app.post('/api/operator/tickets/:ticketNumber/recall', { preHandler: requireOperator }, async (req, reply) => {
  // Validate input using Ajv (nodebestpractices #2.11)
  const { ticketNumber } = req.params as { ticketNumber: string };
  validateOrThrow(validateOperatorAction, { ticketNumber });
  const result = recallTicket(db, ticketNumber);
  if ('error' in result) { const err = (result as any).error; return reply.status(err.status).send({ error: err }); }
  const r = result as any;
  bus.publish({ type: 'ticket.recalled', serviceId: r.ticket.service?.id, ticketNumber: r.ticket.ticketNumber, counterName: r.ticket.counter?.name, ts: new Date().toISOString() });
  const row = getTicketRow(db, r.ticket.ticketNumber);
  if (row && r.ticket.counter?.name) await notifyCalled(db, row, r.ticket.counter.name, true); // re-emit
  return result;
});

app.post('/api/operator/tickets/:ticketNumber/serve', { preHandler: requireOperator }, async (req, reply) => {
  const { ticketNumber } = req.params as { ticketNumber: string };
  validateOrThrow(validateOperatorAction, { ticketNumber });
  const result = markServed(db, ticketNumber, NEAR_TURNS);
  if ('error' in result) { const err = (result as any).error; return reply.status(err.status).send({ error: err }); }
  const r = result as any;
  incCounter('tickets_served_total', 'Tickets served by an operator', {
    service: r.ticket.service?.id ?? 'unknown',
    counter: r.ticket.counter?.name ?? 'unknown',
  });
  bus.publish({ type: 'ticket.served', serviceId: r.ticket.service?.id, ticketNumber: r.ticket.ticketNumber, ts: new Date().toISOString() });
  bus.publish({ type: 'queue.updated', serviceId: r.ticket.service?.id, ts: new Date().toISOString() });
  await emitNearForService(r.ticket.service?.id);
  return result;
});

app.post('/api/operator/tickets/:ticketNumber/miss', { preHandler: requireOperator }, async (req, reply) => {
  const { ticketNumber } = req.params as { ticketNumber: string };
  validateOrThrow(validateOperatorAction, { ticketNumber });
  const result = markMissed(db, ticketNumber, NEAR_TURNS);
  if ('error' in result) { const err = (result as any).error; return reply.status(err.status).send({ error: err }); }
  const r = result as any;
  incCounter('tickets_absent_total', 'Tickets marked absent by an operator', {
    service: r.ticket.service?.id ?? 'unknown',
    counter: r.ticket.counter?.name ?? 'unknown',
  });
  bus.publish({ type: 'ticket.missed', serviceId: r.ticket.service?.id, ticketNumber: r.ticket.ticketNumber, ts: new Date().toISOString() });
  bus.publish({ type: 'queue.updated', serviceId: r.ticket.service?.id, ts: new Date().toISOString() });
  await emitNearForService(r.ticket.service?.id);
  return result;
});

// SSE events
app.get('/api/events', async (req, reply) => {
  reply.raw.setHeader('Content-Type', 'text/event-stream');
  reply.raw.setHeader('Cache-Control', 'no-cache');
  reply.raw.setHeader('Connection', 'keep-alive');
  reply.raw.flushHeaders?.();
  reply.raw.write(`event: hello\ndata: ${JSON.stringify({ ok: true, ts: new Date().toISOString() })}\n\n`);

  const onEvent = (event: any) => {
    reply.raw.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
  };
  bus.on('event', onEvent);

  const heartbeat = setInterval(() => {
    reply.raw.write(`: ping ${Date.now()}\n\n`);
  }, 15000);

  req.raw.on('close', () => {
    clearInterval(heartbeat);
    bus.off('event', onEvent);
  });

  return reply.hijack();
});

app.get('/', async () => ({
  name: 'Gestor de Turnos API',
  status: 'ok',
  docs: ['/healthz','/readyz','/metrics','/api/services','/api/tickets','/api/queue','/api/display','/api/events']
}));

const close = async () => {
  app.log.info('closing server');
  await app.close();
  db.close();
  process.exit(0);
};

process.on('SIGINT', close);
process.on('SIGTERM', close);

/** Starts the Fastify server (exported for testability) */
export async function startServer() {
  await app.ready();
  try {
    await app.listen({ port: PORT, host: HOST });
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

// Only bind a port when executed directly; when imported by tests (NODE_ENV === 'test')
// the app is used programmatically via app.inject without opening sockets.
if (process.env.NODE_ENV !== 'test') {
  startServer();
}

