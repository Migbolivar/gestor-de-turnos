// Integration Tests for Gestor de Turnos API
// Based on goldbergyoni/nodejs-testing-best-practices
// Tests the real Fastify app via app.inject against an isolated test DB
// Design: "Design for lean testing" - each test is independent, arranges its own data

import { app, db } from '../index';

// ────────────────────────────────────────────────────────────────────────
// Helpers
// ────────────────────────────────────────────────────────────────────────

const inject = async (
  method: 'GET' | 'POST',
  url: string,
  payload?: unknown,
  headers?: Record<string, string>
) => {
  const options: any = { method, url };
  if (payload !== undefined) options.payload = payload;
  if (headers !== undefined) options.headers = headers;
  const res = (await app.inject(options)) as any;
  const response = await res;
  return { status: response.statusCode, body: response.json() as any };
};

// The token must match apps/api/jest/setup-env.ts (OPERATOR_TOKEN).
const OPERATOR_TOKEN = 'test-operator-token';

/** Inject an operator request with valid credentials. */
const operatorInject = (method: 'GET' | 'POST', url: string, payload?: unknown) =>
  inject(method, url, payload, { authorization: `Bearer ${OPERATOR_TOKEN}` });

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

  test('GET /metrics exposes Prometheus text with HTTP, queue and ticket series (requires operator auth)', async () => {
    // Arrange: hit a known route so http_requests_total has a sample to expose
    await inject('GET', '/healthz');

    // Act: scrape raw (text/plain, not JSON) with operator auth
    const res = await app.inject({
      method: 'GET',
      url: '/metrics',
      headers: { authorization: `Bearer ${OPERATOR_TOKEN}` },
    });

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
  test('POST /api/tickets creates a ticket (201) with ticket + lookupPin', async () => {
    // Arrange + Act
    const res = await inject('POST', '/api/tickets', {
      serviceId: 'svc_info',
      citizenIdNumber: 'V-12345678',
      citizenName: 'Juan Pérez',
      contact: 'juan.perez@email.com',
    });

    // Assert
    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('ticket');
    expect(res.body).toHaveProperty('lookupPin');
    const ticket = res.body.ticket;
    const lookupPin = res.body.lookupPin;

    // Ticket number format: A-X7K-001 (serviceCode-random3-seq3)
    expect(ticket.ticketNumber).toMatch(/^A-[A-Z0-9]{3}-\d{3}$/);
    expect(ticket.status).toBe('NEAR'); // nearTurns=3, first ticket is NEAR
    // Operator shape includes PII
    expect(ticket.citizenIdNumber).toBe('V-12345678');
    expect(ticket.citizenName).toBe('Juan Pérez');
    expect(ticket.contact).toBe('juan.perez@email.com');
    expect(ticket.position).toBe(1);
    expect(ticket.peopleAhead).toBe(0);
    expect(ticket.etaMinutes).toBe(0);
    expect(ticket.service).toEqual({ id: 'svc_info', code: 'A', name: 'Información General' });

    // lookupPin is 6 digits
    expect(lookupPin).toMatch(/^\d{6}$/);
  });

  test('POST /api/tickets returns 409 ACTIVE_TICKET_EXISTS with PUBLIC shape (no PII)', async () => {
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
    // 409 returns PUBLIC shape (no citizenIdNumber, citizenName, contact)
    const ticket = second.body.error.ticket;
    expect(ticket).toHaveProperty('ticketNumber');
    expect(ticket).toHaveProperty('status');
    expect(ticket).not.toHaveProperty('citizenIdNumber');
    expect(ticket).not.toHaveProperty('citizenName');
    expect(ticket).not.toHaveProperty('contact');
  });

  test('POST /api/tickets returns 400 VALIDATION_ERROR when required fields are missing', async () => {
    const res = await inject('POST', '/api/tickets', { citizenIdNumber: 'V-1', citizenName: 'X' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('GET /api/tickets/:ticketNumber returns operator shape (with PII) without PIN', async () => {
    // Arrange: create then consult
    const created = await inject('POST', '/api/tickets', {
      serviceId: 'svc_docs',
      citizenIdNumber: 'V-87654321',
      citizenName: 'María García',
    });
    const ticketNumber = created.body.ticket.ticketNumber as string;

    // Act: no PIN (backward compat for operator)
    const found = await inject('GET', `/api/tickets/${ticketNumber}`);
    expect(found.status).toBe(200);
    expect(found.body.ticketNumber).toBe(ticketNumber);
    expect(found.body).toHaveProperty('citizenIdNumber');
    expect(found.body).toHaveProperty('citizenName');

    // Act: with wrong PIN -> public shape
    const foundWrongPin = await inject('GET', `/api/tickets/${ticketNumber}?pin=000000`);
    expect(foundWrongPin.status).toBe(200);
    expect(foundWrongPin.body.ticketNumber).toBe(ticketNumber);
    expect(foundWrongPin.body).not.toHaveProperty('citizenIdNumber');
    expect(foundWrongPin.body).not.toHaveProperty('citizenName');

    // Act: with correct PIN -> operator shape
    const correctPin = created.body.lookupPin;
    const foundCorrectPin = await inject('GET', `/api/tickets/${ticketNumber}?pin=${correctPin}`);
    expect(foundCorrectPin.status).toBe(200);
    expect(foundCorrectPin.body).toHaveProperty('citizenIdNumber');
    expect(foundCorrectPin.body).toHaveProperty('citizenName');
  });

  test('GET /api/tickets/active requires PIN and returns operator shape with correct PIN', async () => {
    // Arrange
    const created = await inject('POST', '/api/tickets', {
      serviceId: 'svc_docs',
      citizenIdNumber: 'V-11111111',
      citizenName: 'Carlos Rodríguez',
    });
    const lookupPin = created.body.lookupPin;

    // Act: without PIN -> 400
    const noPin = await inject('GET', '/api/tickets/active?serviceId=svc_docs&citizenIdNumber=V-11111111');
    expect(noPin.status).toBe(400);
    expect(noPin.body.error.code).toBe('VALIDATION_ERROR');

    // Act: with wrong PIN -> 200 with PUBLIC shape (no PII, prevents enumeration)
    const wrongPin = await inject('GET', '/api/tickets/active?serviceId=svc_docs&citizenIdNumber=V-11111111&pin=000000');
    expect(wrongPin.status).toBe(200);
    expect(wrongPin.body).toHaveProperty('ticketNumber');
    expect(wrongPin.body).not.toHaveProperty('citizenIdNumber');
    expect(wrongPin.body).not.toHaveProperty('citizenName');

    // Act: with correct PIN -> 200 with operator shape
    const res = await inject('GET', `/api/tickets/active?serviceId=svc_docs&citizenIdNumber=V-11111111&pin=${lookupPin}`);
    expect(res.status).toBe(200);
    expect(res.body.ticketNumber).toBe(created.body.ticket.ticketNumber);
    expect(res.body).toHaveProperty('citizenIdNumber');
    expect(res.body).toHaveProperty('citizenName');
  });

  test('GET /api/tickets/active returns 404 for unknown citizen', async () => {
    const res = await inject('GET', '/api/tickets/active?serviceId=svc_docs&citizenIdNumber=V-00000000&pin=123456');
    expect(res.status).toBe(404);
  });
});

// ────────────────────────────────────────────────────────────────────────
// Section 3: Queue & operator workflow
// ────────────────────────────────────────────────────────────────────────

describe('API: queue and operator workflow', () => {
  test('GET /api/queue returns PUBLIC queue (no PII) for a service', async () => {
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
    // Public shape: no PII
    expect(res.body.waiting[0].ticketNumber).toBe(created.body.ticket.ticketNumber);
    expect(res.body.waiting[0]).not.toHaveProperty('citizenIdNumber');
    expect(res.body.waiting[0]).not.toHaveProperty('citizenName');
    expect(res.body.current).toBeNull();

    const unknown = await inject('GET', '/api/queue?serviceId=missing');
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.code).toBe('SERVICE_NOT_FOUND');
  });

  test('GET /api/operator/queue returns OPERATOR queue (with PII) for authenticated operator', async () => {
    // Arrange: one waiting ticket
    const created = await inject('POST', '/api/tickets', {
      serviceId: 'svc_info',
      citizenIdNumber: 'V-22222222',
      citizenName: 'Luis Torres',
    });

    // Act: authenticated operator
    const res = await operatorInject('GET', '/api/operator/queue?serviceId=svc_info');

    // Assert
    expect(res.status).toBe(200);
    expect(res.body.service.id).toBe('svc_info');
    expect(res.body.waiting.length).toBe(1);
    // Operator shape: includes PII
    expect(res.body.waiting[0].ticketNumber).toBe(created.body.ticket.ticketNumber);
    expect(res.body.waiting[0]).toHaveProperty('citizenIdNumber');
    expect(res.body.waiting[0]).toHaveProperty('citizenName');
  });

  test('operator call-next moves next ticket to CALLED and blocks counter', async () => {
    // Arrange: ticket waiting
    const created = await inject('POST', '/api/tickets', {
      serviceId: 'svc_info',
      citizenIdNumber: 'V-33333333',
      citizenName: 'Ana López',
    });

    // Act: call next
    const called = await operatorInject('POST', '/api/operator/counters/ctr_1/call-next');
    expect(called.status).toBe(200);
    expect(called.body.ticket.status).toBe('CALLED');
    expect(called.body.counter.name).toBe('Taquilla 1');
    expect(called.body.ticket.ticketNumber).toBe(created.body.ticket.ticketNumber);

    // Act: counter busy now
    const busy = await operatorInject('POST', '/api/operator/counters/ctr_1/call-next');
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
    const called = await operatorInject('POST', '/api/operator/counters/ctr_1/call-next');
    expect(called.status).toBe(200);

    // Act
    const served = await operatorInject('POST', `/api/operator/tickets/${created.body.ticket.ticketNumber}/serve`);
    expect(served.status).toBe(200);
    expect(served.body.ticket.status).toBe('SERVED');

    const invalid = await operatorInject('POST', '/api/operator/tickets/A-ABC-999/serve');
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
    const missed = await operatorInject('POST', `/api/operator/tickets/${created.body.ticket.ticketNumber}/miss`);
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
    const called = await operatorInject('POST', '/api/operator/counters/ctr_1/call-next');
    expect(called.status).toBe(200);

    // Act
    const recalled = await operatorInject('POST', `/api/operator/tickets/${created.body.ticket.ticketNumber}/recall`);
    expect(recalled.status).toBe(200);
    expect(recalled.body.ticket.status).toBe('NEAR');
  });

  test('operator call-next returns 409 NO_TICKETS_IN_QUEUE when queue is empty', async () => {
    // Act: clean DB -> empty queue
    const res = await operatorInject('POST', '/api/operator/counters/ctr_2/call-next');
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('NO_TICKETS_IN_QUEUE');
  });
});

// ────────────────────────────────────────────────────────────────────────
// Section 3b: Operator authentication (regression for C-01)
// ────────────────────────────────────────────────────────────────────────

describe('API: operator authentication', () => {
  const operatorRoutes = [
    { method: 'POST' as const, url: '/api/operator/counters/ctr_1/call-next' },
    { method: 'POST' as const, url: '/api/operator/tickets/A-ABC-001/recall' },
    { method: 'POST' as const, url: '/api/operator/tickets/A-ABC-001/serve' },
    { method: 'POST' as const, url: '/api/operator/tickets/A-ABC-001/miss' },
  ];

  test.each(operatorRoutes)('$url returns 401 without an operator token', async ({ method, url }) => {
    const res = await inject(method, url);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  test.each(operatorRoutes)('$url returns 401 with an invalid operator token', async ({ method, url }) => {
    const res = await inject(method, url, undefined, {
      authorization: 'Bearer not-the-operator-token',
    });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  test('accepts the configured token via the x-operator-token header', async () => {
    // Arrange: a waiting ticket that the operator can mark absent
    const created = await inject('POST', '/api/tickets', {
      serviceId: 'svc_info',
      citizenIdNumber: 'V-77777777',
      citizenName: 'Carla Méndez',
    });

    // Act
    const res = await inject(
      'POST',
      `/api/operator/tickets/${created.body.ticket.ticketNumber}/miss`,
      undefined,
      { 'x-operator-token': OPERATOR_TOKEN }
    );

    // Assert
    expect(res.status).toBe(200);
    expect(res.body.ticket.status).toBe('ABSENT');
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