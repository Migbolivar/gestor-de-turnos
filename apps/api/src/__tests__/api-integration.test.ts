// Integration Tests for Gestor de Turnos API
// Based on goldbergyoni/nodejs-testing-best-practices
// Tests the real Fastify app via app.inject against an isolated test DB
// Design: "Design for lean testing" - each test is independent, arranges its own data

import { app, db } from '../index';

// ────────────────────────────────────────────────────────────────────────
// Helpers
// ────────────────────────────────────────────────────────────────────────

const inject = async (method: 'GET' | 'POST', url: string, payload?: unknown) => {
  const options: any = { method, url };
  if (payload !== undefined) options.payload = payload;
  const res = (await app.inject(options)) as any;
  const response = await res;
  return { status: response.statusCode, body: response.json() as any };
};

const cleanDb = () => {
  db.prepare('DELETE FROM notifications').run();
  db.prepare('DELETE FROM ticket_events').run();
  db.prepare('DELETE FROM tickets').run();
};

beforeAll(async () => {
  await app.ready();
});

afterAll(async () => {
  await app.close();
  db.close();
});

beforeEach(() => {
  cleanDb();
});

// ────────────────────────────────────────────────────────────────────────
// Section 1: Health & infrastructure
// ────────────────────────────────────────────────────────────────────────

describe('API: infrastructure', () => {
  test('GET /healthz returns ok', async () => {
    const res = await inject('GET', '/healthz');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  test('GET /unknown-route returns 404', async () => {
    const res = await inject('GET', '/unknown-route');
    expect(res.status).toBe(404);
  });

  test('GET /api/services returns the seeded services', async () => {
    const res = await inject('GET', '/api/services');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.services)).toBe(true);
    expect(res.body.services.length).toBe(2);
  });

  test('GET /readyz reports readiness only when the DB is up and seeded', async () => {
    const res = await inject('GET', '/readyz');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ready');
    expect(res.body.db).toBe(true);
    expect(res.body.services).toBeGreaterThan(0);
  });

  test('GET /metrics exposes Prometheus text with HTTP, queue and ticket series', async () => {
    // Arrange: hit a known route so http_requests_total has a sample to expose
    await inject('GET', '/healthz');

    // Act: scrape raw (text/plain, not JSON)
    const res = await app.inject({ method: 'GET', url: '/metrics' });

    // Assert: exposition format and the documented series
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/plain');
    expect(res.body).toContain('# TYPE http_requests_total counter');
    expect(res.body).toContain('http_requests_total{method="GET",route="/healthz",status="200"}');
    expect(res.body).toContain('# TYPE tickets_total gauge');
    expect(res.body).toContain('queue_length{service="svc_info"}');
  });

  test('propagates client x-request-id and emits a W3C traceparent header', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/healthz',
      headers: { 'x-request-id': 'test-correlation-123' },
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers['x-request-id']).toBe('test-correlation-123');
    expect(res.headers['traceparent']).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/);
  });
});

// ────────────────────────────────────────────────────────────────────────
// Section 2: Ticket lifecycle (Arrange, Act, Assert)
// ────────────────────────────────────────────────────────────────────────

describe('API: tickets', () => {
  test('POST /api/tickets creates a ticket (201) with shaped response', async () => {
    // Arrange + Act
    const res = await inject('POST', '/api/tickets', {
      serviceId: 'svc_info',
      citizenIdNumber: 'V-12345678',
      citizenName: 'Juan Pérez',
      contact: 'juan.perez@email.com',
    });

    // Assert - first ticket in clean DB gets sequential number and shape
    expect(res.status).toBe(201);
    expect(res.body.ticketNumber).toBe('A-001');
    expect(res.body.status).toBe('NEAR');
    expect(res.body.citizenIdNumber).toBe('V-12345678');
    expect(res.body.citizenName).toBe('Juan Pérez');
    expect(res.body.contact).toBe('juan.perez@email.com');
    expect(res.body.position).toBe(1);
    expect(res.body.peopleAhead).toBe(0);
    expect(res.body.etaMinutes).toBe(0);
  });

  test('POST /api/tickets returns 409 ACTIVE_TICKET_EXISTS for duplicate citizen + service', async () => {
    // Arrange
    const first = await inject('POST', '/api/tickets', {
      serviceId: 'svc_info',
      citizenIdNumber: 'V-12345678',
      citizenName: 'Juan Pérez',
    });
    expect(first.status).toBe(201);

    // Act
    const second = await inject('POST', '/api/tickets', {
      serviceId: 'svc_info',
      citizenIdNumber: 'V-12345678',
      citizenName: 'Juan Pérez',
    });

    // Assert
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('ACTIVE_TICKET_EXISTS');
    expect(second.body.error.status).toBe(409);
  });

  test('POST /api/tickets returns 400 VALIDATION_ERROR when required fields are missing', async () => {
    const res = await inject('POST', '/api/tickets', { citizenIdNumber: 'V-1', citizenName: 'X' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('GET /api/tickets/:ticketNumber returns the ticket (200) or 404 (TICKET_NOT_FOUND)', async () => {
    // Arrange: create then consult
    const created = await inject('POST', '/api/tickets', {
      serviceId: 'svc_docs',
      citizenIdNumber: 'V-87654321',
      citizenName: 'María García',
    });
    const ticketNumber = created.body.ticketNumber as string;

    const found = await inject('GET', `/api/tickets/${ticketNumber}`);
    expect(found.status).toBe(200);
    expect(found.body.ticketNumber).toBe(ticketNumber);

    const missing = await inject('GET', '/api/tickets/B-999');
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('TICKET_NOT_FOUND');
  });

  test('GET /api/tickets/active returns active ticket by citizen + service', async () => {
    // Arrange
    const created = await inject('POST', '/api/tickets', {
      serviceId: 'svc_docs',
      citizenIdNumber: 'V-11111111',
      citizenName: 'Carlos Rodríguez',
    });

    // Act
    const res = await inject('GET', '/api/tickets/active?serviceId=svc_docs&citizenIdNumber=V-11111111');

    // Assert
    expect(res.status).toBe(200);
    expect(res.body.ticketNumber).toBe(created.body.ticketNumber);

    const missing = await inject('GET', '/api/tickets/active?serviceId=svc_docs&citizenIdNumber=V-00000000');
    expect(missing.status).toBe(404);
  });
});

// ────────────────────────────────────────────────────────────────────────
// Section 3: Queue & operator workflow
// ────────────────────────────────────────────────────────────────────────

describe('API: queue and operator workflow', () => {
  test('GET /api/queue returns queue status for a service', async () => {
    // Arrange: one waiting ticket
    const created = await inject('POST', '/api/tickets', {
      serviceId: 'svc_info',
      citizenIdNumber: 'V-22222222',
      citizenName: 'Luis Torres',
    });

    // Act
    const res = await inject('GET', '/api/queue?serviceId=svc_info');

    // Assert
    expect(res.status).toBe(200);
    expect(res.body.service.id).toBe('svc_info');
    expect(Array.isArray(res.body.waiting)).toBe(true);
    expect(res.body.waiting.length).toBe(1);
    expect(res.body.waiting[0].ticketNumber).toBe(created.body.ticketNumber);
    expect(res.body.current).toBeNull();

    const unknown = await inject('GET', '/api/queue?serviceId=missing');
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.code).toBe('SERVICE_NOT_FOUND');
  });

  test('operator call-next moves next ticket to CALLED and blocks counter', async () => {
    // Arrange: ticket waiting
    const created = await inject('POST', '/api/tickets', {
      serviceId: 'svc_info',
      citizenIdNumber: 'V-33333333',
      citizenName: 'Ana López',
    });

    // Act: call next
    const called = await inject('POST', '/api/operator/counters/ctr_1/call-next');
    expect(called.status).toBe(200);
    expect(called.body.ticket.status).toBe('CALLED');
    expect(called.body.counter.name).toBe('Taquilla 1');
    expect(called.body.ticket.ticketNumber).toBe(created.body.ticketNumber);

    // Act: counter busy now
    const busy = await inject('POST', '/api/operator/counters/ctr_1/call-next');
    expect(busy.status).toBe(409);
    expect(busy.body.error.code).toBe('COUNTER_BUSY');

    // Assert: queue current reflects the called ticket
    const queue = await inject('GET', '/api/queue?serviceId=svc_info');
    expect(queue.status).toBe(200);
    expect(queue.body.current).not.toBeNull();
    expect(queue.body.current.status).toBe('CALLED');
    expect(queue.body.waiting.length).toBe(0);
  });

  test('operator serve marks CALLED ticket as SERVED', async () => {
    // Arrange: ticket called
    const created = await inject('POST', '/api/tickets', {
      serviceId: 'svc_info',
      citizenIdNumber: 'V-44444444',
      citizenName: 'Luis Torres',
    });
    const called = await inject('POST', '/api/operator/counters/ctr_1/call-next');
    expect(called.status).toBe(200);

    // Act
    const served = await inject('POST', `/api/operator/tickets/${created.body.ticketNumber}/serve`);
    expect(served.status).toBe(200);
    expect(served.body.ticket.status).toBe('SERVED');

    const invalid = await inject('POST', '/api/operator/tickets/A-999/serve');
    expect(invalid.status).toBe(404);
    expect(invalid.body.error.code).toBe('TICKET_NOT_FOUND');
  });

  test('operator miss marks ticket as ABSENT', async () => {
    // Arrange: ticket waiting
    const created = await inject('POST', '/api/tickets', {
      serviceId: 'svc_info',
      citizenIdNumber: 'V-55555555',
      citizenName: 'Pedro Gómez',
    });

    // Act
    const missed = await inject('POST', `/api/operator/tickets/${created.body.ticketNumber}/miss`);
    expect(missed.status).toBe(200);
    expect(missed.body.ticket.status).toBe('ABSENT');
  });

  test('operator recall re-queues a CALLED ticket back to NEAR', async () => {
    // Arrange: ticket called
    const created = await inject('POST', '/api/tickets', {
      serviceId: 'svc_info',
      citizenIdNumber: 'V-66666666',
      citizenName: 'Sofía Ruiz',
    });
    const called = await inject('POST', '/api/operator/counters/ctr_1/call-next');
    expect(called.status).toBe(200);

    // Act
    const recalled = await inject('POST', `/api/operator/tickets/${created.body.ticketNumber}/recall`);
    expect(recalled.status).toBe(200);
    expect(recalled.body.ticket.status).toBe('NEAR');
  });

  test('operator call-next returns 409 NO_TICKETS_IN_QUEUE when queue is empty', async () => {
    // Act: clean DB -> empty queue
    const res = await inject('POST', '/api/operator/counters/ctr_2/call-next');
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('NO_TICKETS_IN_QUEUE');
  });
});

// ────────────────────────────────────────────────────────────────────────
// Section 4: Display & events
// ────────────────────────────────────────────────────────────────────────

describe('API: display and events', () => {
  test('GET /api/display returns display data', async () => {
    const res = await inject('GET', '/api/display');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('recent');
    expect(res.body).toHaveProperty('services');
  });
});
