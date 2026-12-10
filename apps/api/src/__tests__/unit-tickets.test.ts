// Unit Tests for Gestor de Turnos Ticket Functions
// Based on goldbergyoni/nodejs-testing-best-practices
// Design: "Design for lean testing" - each test arranges its own data
// Tests the REAL implementation (component-level evaluation) via in-memory SQLite
// Following DeepEval's component-level eval philosophy: measure the real code, not a mock

import Database from 'better-sqlite3';
import type { DB } from '../db';
import { ensureColumn } from '../db';
import {
  createTicket,
  getTicketByNumber,
  getActiveTicketByCitizen,
  getQueue,
  getOperatorQueue,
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
      lookup_pin TEXT,
      status TEXT NOT NULL,
      position_snapshot INTEGER,
      eta_minutes_snapshot INTEGER,
      created_at TEXT NOT NULL,
      called_at TEXT,
      served_at TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_tickets_service_status ON tickets(service_id, status);
    CREATE INDEX IF NOT EXISTS idx_tickets_citizen_service ON tickets(citizen_id_number, service_id);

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
    CREATE INDEX IF NOT EXISTS idx_notifications_ticket_type ON notifications(ticket_id, type);
  `);

  // Seed services and counters
  const insertService = testDb.prepare(
    'INSERT INTO services (id, code, name, active, avg_service_minutes) VALUES (?, ?, ?, 1, ?)'
  );
  const insertCounter = testDb.prepare(
    'INSERT INTO counters (id, name, service_id, active) VALUES (?, ?, ?, 1)'
  );

  const tx = testDb.transaction(() => {
    insertService.run('svc_info', 'A', 'Información General', 5);
    insertService.run('svc_docs', 'B', 'Recepción de Documentos', 7);
    insertCounter.run('ctr_1', 'Taquilla 1', 'svc_info');
    insertCounter.run('ctr_2', 'Taquilla 2', 'svc_docs');
  });
  tx();

  // Add lookup_pin column (migration simulation)
  ensureColumn(testDb, 'tickets', 'lookup_pin', 'TEXT');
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
    test('creates a new ticket with valid data and returns ticket + lookupPin', () => {
      // Arrange + Act
      const result = createTicket(
        testDb,
        { serviceId: 'svc_info', citizenIdNumber: 'V-12345678', citizenName: 'Juan Pérez', contact: 'juan.perez@email.com' },
        0
      );

      // Assert
      expect(result).toHaveProperty('ticket');
      expect(result).toHaveProperty('lookupPin');
      const ticket = (result as any).ticket;
      const lookupPin = (result as any).lookupPin;

      // Ticket number format: A-X7K-001 (serviceCode-random3-seq3)
      expect(ticket.ticketNumber).toMatch(/^A-[A-Z0-9]{3}-\d{3}$/);
      expect(ticket.status).toBe('WAITING');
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

    test('assigns sequential ticket numbers per service (seq part only)', () => {
      // Arrange + Act
      const first = createTicket(testDb, { serviceId: 'svc_docs', citizenIdNumber: 'V-11111111', citizenName: 'Ana López' }, 2);
      const second = createTicket(testDb, { serviceId: 'svc_docs', citizenIdNumber: 'V-22222222', citizenName: 'Luis Torres' }, 2);

      // Assert - random part differs, seq part increments
      const firstNum = (first as any).ticket.ticketNumber;
      const secondNum = (second as any).ticket.ticketNumber;

      expect(firstNum).toMatch(/^B-[A-Z0-9]{3}-\d{3}$/);
      expect(secondNum).toMatch(/^B-[A-Z0-9]{3}-\d{3}$/);

      // Extract seq part (last 3 digits)
      const firstSeq = parseInt(firstNum.split('-')[2], 10);
      const secondSeq = parseInt(secondNum.split('-')[2], 10);
      expect(secondSeq).toBe(firstSeq + 1);
    });

    test('returns ACTIVE_TICKET_EXISTS error with PUBLIC shape (no PII) on duplicate', () => {
      // Arrange
      createTicket(testDb, { serviceId: 'svc_info', citizenIdNumber: 'V-12345678', citizenName: 'Juan Pérez' }, 2);

      // Act
      const result = createTicket(testDb, { serviceId: 'svc_info', citizenIdNumber: 'V-12345678', citizenName: 'Juan Pérez' }, 2);

      // Assert
      expect(result).toHaveProperty('error');
      expect((result as any).error.code).toBe('ACTIVE_TICKET_EXISTS');
      expect((result as any).error.status).toBe(409);
      // 409 returns PUBLIC shape (no citizenIdNumber, citizenName, contact)
      const ticket = (result as any).error.ticket;
      expect(ticket).toHaveProperty('ticketNumber');
      expect(ticket).toHaveProperty('status');
      expect(ticket).not.toHaveProperty('citizenIdNumber');
      expect(ticket).not.toHaveProperty('citizenName');
      expect(ticket).not.toHaveProperty('contact');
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
    test('returns operator shape (with PII) when no PIN provided', () => {
      // Arrange
      const created = createTicket(testDb, { serviceId: 'svc_info', citizenIdNumber: 'V-12345678', citizenName: 'Juan Pérez' }, 2);
      const ticketNumber = (created as any).ticket.ticketNumber;

      // Act - no PIN provided (backward compat for operator)
      const result = getTicketByNumber(testDb, ticketNumber);

      // Assert
      expect(result).toHaveProperty('ticketNumber');
      expect(result).toHaveProperty('status');
      expect(result).toHaveProperty('citizenIdNumber');
      expect(result).toHaveProperty('citizenName');
    });

    test('returns operator shape (with PII) when correct PIN provided', () => {
      // Arrange
      const created = createTicket(testDb, { serviceId: 'svc_info', citizenIdNumber: 'V-12345678', citizenName: 'Juan Pérez' }, 2);
      const ticketNumber = (created as any).ticket.ticketNumber;
      const lookupPin = (created as any).lookupPin;

      // Act - correct PIN
      const result = getTicketByNumber(testDb, ticketNumber, lookupPin);

      // Assert
      expect(result).toHaveProperty('citizenIdNumber');
      expect(result).toHaveProperty('citizenName');
    });

    test('returns public shape (no PII) when incorrect PIN provided', () => {
      // Arrange
      const created = createTicket(testDb, { serviceId: 'svc_info', citizenIdNumber: 'V-12345678', citizenName: 'Juan Pérez' }, 2);
      const ticketNumber = (created as any).ticket.ticketNumber;

      // Act - wrong PIN
      const result = getTicketByNumber(testDb, ticketNumber, '000000');

      // Assert
      expect(result).toHaveProperty('ticketNumber');
      expect(result).toHaveProperty('status');
      expect(result).not.toHaveProperty('citizenIdNumber');
      expect(result).not.toHaveProperty('citizenName');
    });

    test('returns null when ticket does not exist', () => {
      // Act
      const result = getTicketByNumber(testDb, 'A-ABC-999');

      // Assert
      expect(result).toBeNull();
    });
  });

  describe('getActiveTicketByCitizen', () => {
    test('returns null when no PIN provided (C-02: PIN required)', () => {
      // Arrange
      createTicket(testDb, { serviceId: 'svc_info', citizenIdNumber: 'V-12345678', citizenName: 'Juan Pérez' }, 2);

      // Act - no PIN
      const result = getActiveTicketByCitizen(testDb, 'V-12345678', 'svc_info');

      // Assert
      expect(result).toBeNull();
    });

    test('returns operator shape (with PII) when correct PIN provided', () => {
      // Arrange
      const created = createTicket(testDb, { serviceId: 'svc_info', citizenIdNumber: 'V-12345678', citizenName: 'Juan Pérez' }, 2);
      const lookupPin = (created as any).lookupPin;

      // Act - correct PIN
      const result = getActiveTicketByCitizen(testDb, 'V-12345678', 'svc_info', lookupPin);

      // Assert
      expect(result).toHaveProperty('ticketNumber');
      expect(result).toHaveProperty('citizenIdNumber');
      expect(result).toHaveProperty('citizenName');
    });

    test('returns public shape (no PII) when incorrect PIN provided', () => {
      // Arrange
      createTicket(testDb, { serviceId: 'svc_info', citizenIdNumber: 'V-12345678', citizenName: 'Juan Pérez' }, 2);

      // Act - wrong PIN
      const result = getActiveTicketByCitizen(testDb, 'V-12345678', 'svc_info', '000000');

      // Assert
      expect(result).toHaveProperty('ticketNumber');
      expect(result).not.toHaveProperty('citizenIdNumber');
      expect(result).not.toHaveProperty('citizenName');
    });

    test('returns null when no active ticket exists', () => {
      // Act
      const result = getActiveTicketByCitizen(testDb, 'V-00000000', 'svc_info', '123456');

      // Assert
      expect(result).toBeNull();
    });
  });

  describe('getQueue', () => {
    test('returns PUBLIC shape (no PII) for waiting tickets', () => {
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
      // Public shape: no citizenIdNumber, citizenName, contact
      expect((queue as any).waiting[0]).toHaveProperty('ticketNumber');
      expect((queue as any).waiting[0]).not.toHaveProperty('citizenIdNumber');
      expect((queue as any).waiting[0]).not.toHaveProperty('citizenName');
    });

    test('returns null for unknown service', () => {
      // Act
      const queue = getQueue(testDb, 'missing');

      // Assert
      expect(queue).toBeNull();
    });
  });

  describe('getOperatorQueue', () => {
    test('returns OPERATOR shape (with PII) for authenticated operator', () => {
      // Arrange
      createTicket(testDb, { serviceId: 'svc_info', citizenIdNumber: 'V-11111111', citizenName: 'Ana López' }, 2);
      createTicket(testDb, { serviceId: 'svc_info', citizenIdNumber: 'V-22222222', citizenName: 'Luis Torres' }, 2);

      // Act
      const queue = getOperatorQueue(testDb, 'svc_info');

      // Assert
      expect(queue).toHaveProperty('service');
      expect(queue).toHaveProperty('waiting');
      expect((queue as any).waiting).toHaveLength(2);
      // Operator shape: includes PII
      expect((queue as any).waiting[0]).toHaveProperty('citizenIdNumber');
      expect((queue as any).waiting[0]).toHaveProperty('citizenName');
    });

    test('returns null for unknown service', () => {
      // Act
      const queue = getOperatorQueue(testDb, 'missing');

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
      expect((candidates as any)[0]).toHaveProperty('position', 1);
    });
  });
});