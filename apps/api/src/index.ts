import Fastify from 'fastify';
import * as Sentry from '@sentry/node';
import cors from '@fastify/cors';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { openDb, getSeedSummary } from './db.js';
import {
  createTicket, getTicketByNumber, getActiveTicketByCitizen,
  getQueue, getDisplay, listServices, callNext, recallTicket, markServed, markMissed,
  getNearCandidates, getTicketRow
} from './tickets.js';
import { bus } from './events.js';
import { notifyNear, notifyCalled } from './notify.js';
import { validateOrThrow, validateTicketCreate, validateTicketByCode, validateQueue, validateOperatorAction } from './validators.js';

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const DATABASE_URL = process.env.DATABASE_URL || 'file:./data/gestor_turnos.db';
const CORS_ORIGIN = process.env.CORS_ORIGIN || true;
const NEAR_TURNS = Number(process.env.NOTIFY_NEAR_TURNS || 3);

// Ajv for input validation (fail-fast principle) - nodebestpractices #2.11
// Uses the Ajv instance from validators.ts via validateOrThrow
/** Validation schemas for API endpoints */
const ticketCreateSchema = {
  type: 'object',
  properties: {
    service_id: { type: 'string', minLength: 1 },
    citizen_id_number: { type: 'string', minLength: 1 },
    citizen_name: { type: 'string', minLength: 1 },
    contact: { type: 'string', nullable: true, default: null },
  },
  required: ['service_id', 'citizen_id_number', 'citizen_name'],
  additionalProperties: false,
};

/** Fastify instance */
const app = Fastify({ logger: true });
await app.register(cors, { origin: CORS_ORIGIN === 'true' ? true : CORS_ORIGIN });

// Sentry initialization
if (process.env.SENTRY_DSN) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.NODE_ENV || 'development',
  });
  app.setErrorHandler((error, _req, reply) => {
    Sentry.captureException(error);
    app.log.error(error);
    // Fallback error handling without handleAppError
    const appError = error as { statusCode?: number; code?: string; message?: unknown };
    const status = appError.statusCode ?? 500;
    reply.status(status).send({ error: { code: appError.code ?? 'INTERNAL_ERROR', message: String(appError.message ?? 'Error interno') } });
  });
  app.log.info('Sentry enabled');
}

/** DB connection */
const db = openDb(DATABASE_URL);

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

app.get('/readyz', async () => {
  const row = db.prepare('SELECT 1 as ok').get() as { ok: number };
  return { status: 'ready', db: row.ok === 1 };
});

app.get('/metrics', async (_req, reply) => {
  const totals = db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM tickets) as tickets_total,
      (SELECT COUNT(*) FROM tickets WHERE status = 'SERVED') as tickets_served,
      (SELECT COUNT(*) FROM tickets WHERE status = 'ABSENT') as tickets_absent,
      (SELECT COUNT(*) FROM tickets WHERE status = 'CALLED') as tickets_called
  `).get() as { tickets_total: number; tickets_served: number; tickets_absent: number; tickets_called: number };

  const body = [
    '# HELP gestor_tickets_total Total tickets created',
    '# TYPE gestor_tickets_total gauge',
    `gestor_tickets_total ${totals.tickets_total}`,
    '# HELP gestor_tickets_called_total Current tickets in called status',
    '# TYPE gestor_tickets_called_total gauge',
    `gestor_tickets_called_total ${totals.tickets_called}`,
    '# HELP gestor_tickets_served_total Total tickets served',
    '# TYPE gestor_tickets_served_total gauge',
    `gestor_tickets_served_total ${totals.tickets_served}`,
    '# HELP gestor_tickets_absent_total Total tickets absent',
    '# TYPE gestor_tickets_absent_total gauge',
    `gestor_tickets_absent_total ${totals.tickets_absent}`,
    ''
  ].join('\n');

  reply.type('text/plain; version=0.0.4').send(body);
});

app.get('/api/services', async () => ({ services: listServices(db) }));
app.get('/api/seed', async () => getSeedSummary(db));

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
  const ticket = (result as any).ticket;
  bus.publish({ type: 'ticket.created', serviceId: ticket.service?.id, ticketNumber: ticket.ticketNumber, ts: new Date().toISOString() });
  bus.publish({ type: 'queue.updated', serviceId: ticket.service?.id, ts: new Date().toISOString() });
  await emitNearForService(ticket.service?.id);
  return reply.status(201).send(ticket);
});

app.get('/api/tickets/:ticketNumber', async (req, reply) => {
  // Validate input using Ajv (nodebestpractices #2.11)
  const { ticketNumber } = req.params as { ticketNumber: string };
  validateOrThrow(validateTicketByCode, { code: ticketNumber });
  const ticket = getTicketByNumber(db, ticketNumber);
  if (!ticket) return reply.status(404).send({ error: { code: 'TICKET_NOT_FOUND', message: 'Turno no encontrado' } });
  return ticket;
});

app.get('/api/tickets/active', async (req, reply) => {
  // Validate input using Ajv (nodebestpractices #2.11)
  const { serviceId: serviceIdQuery, citizenIdNumber: citizenIdNumberQuery } = req.query as { serviceId: string; citizenIdNumber: string };
  validateOrThrow(validateQueue, { service_id: serviceIdQuery || '' });
  const citizenIdNumber = citizenIdNumberQuery || '';
  const serviceId = serviceIdQuery || '';
  if (!citizenIdNumber || !serviceId) return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'citizenIdNumber y serviceId son obligatorios' } });
  const ticket = getActiveTicketByCitizen(db, citizenIdNumber, serviceId);
  if (!ticket) return reply.status(404).send({ error: { code: 'TICKET_NOT_FOUND', message: 'No hay turno activo' } });
  return ticket;
});

app.get('/api/queue', async (req, reply) => {
  const { serviceId } = req.query as any;
  if (!serviceId) return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'serviceId es obligatorio' } });
  const queue = getQueue(db, String(serviceId));
  if (!queue) return reply.status(404).send({ error: { code: 'SERVICE_NOT_FOUND', message: 'Servicio no encontrado' } });
  return queue;
});

app.get('/api/display', async () => getDisplay(db));

app.post('/api/operator/counters/:counterId/call-next', async (req, reply) => {
  // Validate input using Ajv (nodebestpractices #2.11)
  const { counterId } = req.params as { counterId: string };
  validateOrThrow(validateOperatorAction, { ticketNumber: counterId });
  const result = callNext(db, counterId, NEAR_TURNS);
  if ('error' in result) { const err = (result as any).error; return reply.status(err.status).send({ error: err }); }
  const r = result as any;
  bus.publish({ type: 'queue.updated', serviceId: r.ticket.service?.id, ts: new Date().toISOString() });
  const row = getTicketRow(db, r.ticket.ticketNumber);
  if (row) await notifyCalled(db, row, r.counter.name);
  await emitNearForService(r.ticket.service?.id);
  return result;
});

app.post('/api/operator/tickets/:ticketNumber/recall', async (req, reply) => {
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

app.post('/api/operator/tickets/:ticketNumber/serve', async (req, reply) => {
  const { ticketNumber } = req.params as { ticketNumber: string };
  const result = markServed(db, ticketNumber, NEAR_TURNS);
  if ('error' in result) { const err = (result as any).error; return reply.status(err.status).send({ error: err }); }
  const r = result as any;
  bus.publish({ type: 'ticket.served', serviceId: r.ticket.service?.id, ticketNumber: r.ticket.ticketNumber, ts: new Date().toISOString() });
  bus.publish({ type: 'queue.updated', serviceId: r.ticket.service?.id, ts: new Date().toISOString() });
  await emitNearForService(r.ticket.service?.id);
  return result;
});

app.post('/api/operator/tickets/:ticketNumber/miss', async (req, reply) => {
  const { ticketNumber } = req.params as { ticketNumber: string };
  const result = markMissed(db, ticketNumber, NEAR_TURNS);
  if ('error' in result) { const err = (result as any).error; return reply.status(err.status).send({ error: err }); }
  const r = result as any;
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

try {
  await app.listen({ port: PORT, host: HOST });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}

