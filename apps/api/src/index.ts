import Fastify from 'fastify';
import cors from '@fastify/cors';
import { openDb, getSeedSummary } from './db.js';
import {
  createTicket, getTicketByNumber, getActiveTicketByCitizen,
  getQueue, getDisplay, listServices, callNext, recallTicket, markServed, markMissed
} from './tickets.js';

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const DATABASE_URL = process.env.DATABASE_URL || 'file:./data/gestor_turnos.db';
const CORS_ORIGIN = process.env.CORS_ORIGIN || true;
const NEAR_TURNS = Number(process.env.NOTIFY_NEAR_TURNS || 3);

const app = Fastify({ logger: true });
await app.register(cors, { origin: CORS_ORIGIN === 'true' ? true : CORS_ORIGIN });

const db = openDb(DATABASE_URL);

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
    '# HELP gestor_tickets_called_total Total tickets currently/ever called (current called count)',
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
  const body = (req.body || {}) as any;
  const result = createTicket(db, {
    serviceId: String(body.serviceId || ''),
    citizenIdNumber: String(body.citizenIdNumber || ''),
    citizenName: String(body.citizenName || ''),
    contact: body.contact ? String(body.contact) : undefined
  }, NEAR_TURNS);
  if ('error' in result) { const err = (result as any).error; return reply.status(err.status).send({ error: err }); }
  return reply.status(201).send(result.ticket);
});

app.get('/api/tickets/:ticketNumber', async (req, reply) => {
  const { ticketNumber } = req.params as { ticketNumber: string };
  const ticket = getTicketByNumber(db, ticketNumber);
  if (!ticket) return reply.status(404).send({ error: { code: 'TICKET_NOT_FOUND', message: 'Turno no encontrado' } });
  return ticket;
});

app.get('/api/tickets/active', async (req, reply) => {
  const q = req.query as any;
  const citizenIdNumber = String(q.citizenIdNumber || '');
  const serviceId = String(q.serviceId || '');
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
  const { counterId } = req.params as { counterId: string };
  const result = callNext(db, counterId, NEAR_TURNS);
  if ('error' in result) { const err = (result as any).error; return reply.status(err.status).send({ error: err }); }
  return result;
});

app.post('/api/operator/tickets/:ticketNumber/recall', async (req, reply) => {
  const { ticketNumber } = req.params as { ticketNumber: string };
  const result = recallTicket(db, ticketNumber);
  if ('error' in result) { const err = (result as any).error; return reply.status(err.status).send({ error: err }); }
  return result;
});

app.post('/api/operator/tickets/:ticketNumber/serve', async (req, reply) => {
  const { ticketNumber } = req.params as { ticketNumber: string };
  const result = markServed(db, ticketNumber, NEAR_TURNS);
  if ('error' in result) { const err = (result as any).error; return reply.status(err.status).send({ error: err }); }
  return result;
});

app.post('/api/operator/tickets/:ticketNumber/miss', async (req, reply) => {
  const { ticketNumber } = req.params as { ticketNumber: string };
  const result = markMissed(db, ticketNumber, NEAR_TURNS);
  if ('error' in result) { const err = (result as any).error; return reply.status(err.status).send({ error: err }); }
  return result;
});

app.get('/', async () => ({
  name: 'Gestor de Turnos API',
  status: 'ok',
  docs: ['/healthz','/readyz','/metrics','/api/services','/api/tickets','/api/queue','/api/display']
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
