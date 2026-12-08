import Fastify from 'fastify';
import cors from '@fastify/cors';
import { openDb, getSeedSummary } from './db.js';

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const DATABASE_URL = process.env.DATABASE_URL || 'file:./data/gestor_turnos.db';
const CORS_ORIGIN = process.env.CORS_ORIGIN || true;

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
      (SELECT COUNT(*) FROM tickets WHERE status = 'ABSENT') as tickets_absent
  `).get() as { tickets_total: number; tickets_served: number; tickets_absent: number };

  const body = [
    '# HELP gestor_tickets_total Total tickets created',
    '# TYPE gestor_tickets_total gauge',
    `gestor_tickets_total ${totals.tickets_total}`,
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

app.get('/api/services', async () => {
  const services = db.prepare('SELECT id, code, name, active, avg_service_minutes FROM services WHERE active = 1 ORDER BY code').all();
  return { services };
});

app.get('/api/seed', async () => {
  return getSeedSummary(db);
});

app.get('/', async () => ({
  name: 'Gestor de Turnos API',
  status: 'ok',
  docs: '/healthz, /readyz, /metrics, /api/services, /api/seed'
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
