// Unit Tests for Gestor de Turnos Ticket Functions
// Based on goldbergyoni/nodejs-testing-best-practices
// Design: "Design for lean testing" - each test arranges its own data
// Tests the REAL implementation (component-level evaluation) via in-memory SQLite
// Following DeepEval's component-level eval philosophy: measure the real code, not a mock

import Database from 'better-sqlite3';
import type { DB } from '../db';
import {
  createTicket,
  getTicketByNumber,
  getActiveTicketByCitizen,
  getQueue,
  getDisplay,
  listServices,
  getNearCandidates,
  getTicketRow,
  callNext,
  recallTicket,
  markServed,
  markMissed,
} from '../tickets';

// ────────────────────────────────────────────────────────────────────────
// Test Database Setup (in-memory SQLite) - REAL schema from db.ts
// ────────────────────────────────────────────────────────────────────────

const testDb: DB = new Database(':memory:');

function setupTestDb() {
  testDb.exec(`
    CREATE TABLE services (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      avg_service_minutes INTEGER NOT NULL DEFAULT 5
    );

    CREATE TABLE counters (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      service_id TEXT NOT NULL REFERENCES services(id),
      active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE tickets (
      id TEXT PRIMARY KEY,
      service_id TEXT NOT NULL REFERENCES services(id),
      counter_id TEXT REFERENCES counters(id),
      ticket_number TEXT NOT NULL UNIQUE,
      citizen_id_number TEXT NOT NULL,
      citizen_name TEXT NOT NULL,
      contact TEXT,
      status TEXT NOT NULL,
      position_snapshot INTEGER,
      eta_minutes_snapshot INTEGER,
      created_at TEXT NOT NULL,
      called_at TEXT,
      served_at TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE ticket_events (
      id TEXT PRIMARY KEY,
      ticket_id TEXT NOT NULL REFERENCES tickets(id),
      event_type TEXT NOT NULL,
      payload TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE notifications (
      id TEXT PRIMARY KEY,
      ticket_id TEXT NOT NULL REFERENCES tickets(id),
      channel TEXT NOT NULL,
      type TEXT NOT NULL,
      status TEXT NOT NULL,
      sent_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_tickets_service_status ON tickets(service_id, status);
    CREATE INDEX IF NOT EXISTS idx_tickets_citizen_service ON tickets(citizen_id_number, service_id);
  `);

  const insertService = testDb.prepare(
    'INSERT INTO services (id, code, name, active, avg_service_minutes) VALUES (?, ?, ?, 1, ?)'
  );
  insertService.run('svc_info', 'A', 'Información General', 5);
  insertService.run('svc_docs', 'B', 'Recepción de Documentos', 7);

  const insertCounter = testDb.prepare(
    'INSERT INTO counters (id, name, service_id, active) VALUES (?, ?, ?, 1)'
  );
  insertCounter.run('ctr_1', 'Taquilla 1', 'svc_info');
  insertCounter.run('ctr_2', 'Taquilla 2', 'svc_docs');
}

function clean() {
  testDb.prepare('DELETE FROM notifications').run();
  testDb.prepare('DELETE FROM ticket_events').run();
  testDb.prepare('DELETE FROM tickets').run();
}

beforeAll(() => {
  setupTestDb();
});

beforeEach(() => {
  clean();
});

afterAll(() => {
  testDb.close();
});

// ────────────────────────────────────────────────────────────────────────
// Test Anatomy: Arrange, Act, Assert
// Each test is independent and arranges its own data (lean testing)
// ────────────────────────────────────────────────────────────────────────

describe('Unit: Ticket domain logic (real implementation)', () => {
  describe('createTicket', () => {
    test('creates a new ticket with valid data and returns shaped ticket', () => {
      // Arrange + Act
      const result = createTicket(
        testDb,
        { serviceId: 'svc_info', citizenIdNumber: 'V-12345678', citizenName: 'Juan Pérez', contact: 'juan.perez@email.com' },
        0
      );

      // Assert
      expect(result).toHaveProperty('ticket');
      const ticket = (result as any).ticket;
      expect(ticket.ticketNumber).toBe('A-001');
      expect(ticket.status).toBe('WAITING');
      expect(ticket.citizenIdNumber).toBe('V-12345678');
      expect(ticket.citizenName).toBe('Juan Pérez');
      expect(ticket.contact).toBe('juan.perez@email.com');
      expect(ticket.position).toBe(1);
      expect(ticket.peopleAhead).toBe(0);
      expect(ticket.etaMinutes).toBe(0);
      expect(ticket.service).toEqual({ id: 'svc_info', code: 'A', name: 'Información General' });
    });

    test('assigns sequential ticket numbers per service', () => {
      // Arrange + Act
      const first = createTicket(testDb, { serviceId: 'svc_docs', citizenIdNumber: 'V-11111111', citizenName: 'Ana López' }, 2);
      const second = createTicket(testDb, { serviceId: 'svc_docs', citizenIdNumber: 'V-22222222', citizenName: 'Luis Torres' }, 2);

      // Assert
      expect((first as any).ticket.ticketNumber).toBe('B-001');
      expect((second as any).ticket.ticketNumber).toBe('B-002');
    });

    test('returns ACTIVE_TICKET_EXISTS error on duplicate citizen + service', () => {
      // Arrange
      createTicket(testDb, { serviceId: 'svc_info', citizenIdNumber: 'V-12345678', citizenName: 'Juan Pérez' }, 2);

      // Act
      const result = createTicket(testDb, { serviceId: 'svc_info', citizenIdNumber: 'V-12345678', citizenName: 'Juan Pérez' }, 2);

      // Assert
      expect(result).toHaveProperty('error');
      expect((result as any).error.code).toBe('ACTIVE_TICKET_EXISTS');
      expect((result as any).error.status).toBe(409);
      expect((result as any).error.ticket).toHaveProperty('ticketNumber');
    });

    test('returns error for unknown service', () => {
      // Act
      const result = createTicket(testDb, { serviceId: 'missing', citizenIdNumber: 'V-12345678', citizenName: 'Juan Pérez' }, 2);

      // Assert
      expect(result).toHaveProperty('error');
      expect((result as any).error.code).toBe('VALIDATION_ERROR');
      expect((result as any).error.status).toBe(400);
    });

    test('throws ValidationError-shaped error when required fields are missing (fail-fast)', () => {
      // Act + Assert
      expect(() =>
        createTicket(testDb, { serviceId: 'svc_info', citizenIdNumber: 'V-12345678', citizenName: '' }, 2)
      ).toThrow('Datos de entrada inválidos');
    });
  });

  describe('getTicketByNumber', () => {
    test('returns the shaped ticket for an existing code', () => {
      // Arrange
      const created = createTicket(testDb, { serviceId: 'svc_info', citizenIdNumber: 'V-12345678', citizenName: 'Juan Pérez' }, 2);

      // Act
      const result = getTicketByNumber(testDb, (created as any).ticket.ticketNumber);

      // Assert
      expect(result).toHaveProperty('ticketNumber');
      expect(result).toHaveProperty('status');
      expect(result).toHaveProperty('citizenIdNumber');
      expect(result).toHaveProperty('citizenName');
    });

    test('returns null when ticket does not exist', () => {
      // Act
      const result = getTicketByNumber(testDb, 'A-999');

      // Assert
      expect(result).toBeNull();
    });
  });

  describe('getActiveTicketByCitizen', () => {
    test('returns active ticket for citizen + service', () => {
      // Arrange
      createTicket(testDb, { serviceId: 'svc_info', citizenIdNumber: 'V-12345678', citizenName: 'Juan Pérez' }, 2);

      // Act
      const result = getActiveTicketByCitizen(testDb, 'V-12345678', 'svc_info');

      // Assert
      expect(result).toHaveProperty('ticketNumber');
      expect(result).toHaveProperty('status');
    });

    test('returns null when no active ticket exists', () => {
      // Act
      const result = getActiveTicketByCitizen(testDb, 'V-00000000', 'svc_info');

      // Assert
      expect(result).toBeNull();
    });
  });

  describe('getQueue', () => {
    test('returns queue status with waiting tickets', () => {
      // Arrange
      createTicket(testDb, { serviceId: 'svc_info', citizenIdNumber: 'V-11111111', citizenName: 'Ana López' }, 2);
      createTicket(testDb, { serviceId: 'svc_info', citizenIdNumber: 'V-22222222', citizenName: 'Luis Torres' }, 2);

      // Act
      const queue = getQueue(testDb, 'svc_info');

      // Assert
      expect(queue).toHaveProperty('service');
      expect(queue).toHaveProperty('current');
      expect(queue).toHaveProperty('waiting');
      expect((queue as any).waiting).toHaveLength(2);
      expect((queue as any).waiting[0]).toHaveProperty('ticketNumber');
    });

    test('returns null for unknown service', () => {
      // Act
      const queue = getQueue(testDb, 'missing');

      // Assert
      expect(queue).toBeNull();
    });
  });

  describe('getDisplay', () => {
    test('returns display data structure', () => {
      // Act
      const display = getDisplay(testDb);

      // Assert
      expect(display).toHaveProperty('recent');
      expect(display).toHaveProperty('services');
      expect(Array.isArray((display as any).services)).toBe(true);
    });
  });

  describe('listServices', () => {
    test('lists active services', () => {
      // Act
      const services = listServices(testDb);

      // Assert
      expect(Array.isArray(services)).toBe(true);
      expect((services as any).length).toBe(2);
    });
  });

  describe('getNearCandidates', () => {
    test('returns near candidates with positions', () => {
      // Arrange
      createTicket(testDb, { serviceId: 'svc_info', citizenIdNumber: 'V-11111111', citizenName: 'Ana López' }, 2);
      createTicket(testDb, { serviceId: 'svc_info', citizenIdNumber: 'V-22222222', citizenName: 'Luis Torres' }, 2);

      // Act
      const candidates = getNearCandidates(testDb, 'svc_info', 2);

      // Assert
      expect(Array.isArray(candidates)).toBe(true);
      expect((candidates as any).length).toBe(2);
      expect((candidates as any)[0]).toHaveProperty('position');
    });
  });

  describe('operator workflow: callNext / recall / serve / miss', () => {
    test('callNext returns COUNTER_NOT_FOUND for unknown counter', () => {
      // Act
      const result = callNext(testDb, 'ctr_missing', 2);

      // Assert
      expect(result).toHaveProperty('error');
      expect((result as any).error.code).toBe('COUNTER_NOT_FOUND');
    });

    test('callNext returns NO_TICKETS_IN_QUEUE when queue is empty', () => {
      // Act
      const result = callNext(testDb, 'ctr_1', 2);

      // Assert
      expect(result).toHaveProperty('error');
      expect((result as any).error.code).toBe('NO_TICKETS_IN_QUEUE');
    });

    test('callNext moves next ticket to CALLED and blocks counter afterwards', () => {
      // Arrange
      createTicket(testDb, { serviceId: 'svc_info', citizenIdNumber: 'V-12345678', citizenName: 'Juan Pérez' }, 2);

      // Act
      const result = callNext(testDb, 'ctr_1', 2);
      const busy = callNext(testDb, 'ctr_1', 2);

      // Assert
      expect(result).toHaveProperty('ticket');
      expect((result as any).ticket.status).toBe('CALLED');
      expect((result as any).ticket.counter).toHaveProperty('name');
      expect(busy).toHaveProperty('error');
      expect((busy as any).error.code).toBe('COUNTER_BUSY');
    });

    test('recallTicket re-queues a CALLED ticket (status NEAR) and recalls safely', () => {
      // Arrange: create + call
      const created = createTicket(testDb, { serviceId: 'svc_info', citizenIdNumber: 'V-12345678', citizenName: 'Juan Pérez' }, 2);
      const called = callNext(testDb, 'ctr_1', 2);
      const ticketNumber = (called as any).ticket.ticketNumber;

      // Act
      const result = recallTicket(testDb, ticketNumber);

      // Assert
      expect(result).toHaveProperty('ticket');
      expect((result as any).ticket.status).toBe('NEAR');
    });

    test('markServed moves CALLED ticket to SERVED', () => {
      // Arrange
      const created = createTicket(testDb, { serviceId: 'svc_info', citizenIdNumber: 'V-12345678', citizenName: 'Juan Pérez' }, 2);
      const called = callNext(testDb, 'ctr_1', 2);
      const ticketNumber = (called as any).ticket.ticketNumber;

      // Act
      const result = markServed(testDb, ticketNumber, 2);

      // Assert
      expect(result).toHaveProperty('ticket');
      expect((result as any).ticket.status).toBe('SERVED');
    });

    test('markMissed marks ticket as ABSENT', () => {
      // Arrange
      const created = createTicket(testDb, { serviceId: 'svc_info', citizenIdNumber: 'V-12345678', citizenName: 'Juan Pérez' }, 2);
      const called = callNext(testDb, 'ctr_1', 2);
      const ticketNumber = (called as any).ticket.ticketNumber;

      // Act
      const result = markMissed(testDb, ticketNumber, 2);

      // Assert
      expect(result).toHaveProperty('ticket');
      expect((result as any).ticket.status).toBe('ABSENT');
    });

    test('markServed rejects tickets that are not in CALLED state', () => {
      // Arrange: ticket still WAITING
      const created = createTicket(testDb, { serviceId: 'svc_info', citizenIdNumber: 'V-12345678', citizenName: 'Juan Pérez' }, 2);
      const ticketNumber = (created as any).ticket.ticketNumber;

      // Act
      const result = markServed(testDb, ticketNumber, 2);

      // Assert
      expect(result).toHaveProperty('error');
      expect((result as any).error.code).toBe('INVALID_STATE');
    });
  });
});
