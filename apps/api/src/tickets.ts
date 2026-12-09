import { randomUUID } from 'node:crypto';
import type { DB } from './db.js';
import { validateOrThrow, validateTicketCreate } from './validators.js';

export type TicketStatus = 'WAITING' | 'NEAR' | 'CALLED' | 'SERVED' | 'ABSENT' | 'CANCELLED';
const ACTIVE = ['WAITING', 'NEAR', 'CALLED'] as const;
const QUEUE = ['WAITING', 'NEAR'] as const;

type ServiceRow = { id: string; code: string; name: string; avg_service_minutes: number; active: number };
type CounterRow = { id: string; name: string; service_id: string; active: number };
type TicketRow = {
  id: string; service_id: string; counter_id: string | null; ticket_number: string;
  citizen_id_number: string; citizen_name: string; contact: string | null;
  status: TicketStatus; position_snapshot: number | null; eta_minutes_snapshot: number | null;
  created_at: string; called_at: string | null; served_at: string | null; updated_at: string;
};

function now() { return new Date().toISOString(); }

function normalizeCedula(v: string) {
  return v.trim().toUpperCase().replace(/\s+/g, '');
}

function makeTicketNumber(serviceCode: string, seq: number) {
  return `${serviceCode}-${String(seq).padStart(3, '0')}`;
}

function nextSequence(db: DB, serviceId: string, serviceCode: string) {
  const row = db.prepare(
    `SELECT ticket_number FROM tickets WHERE service_id = ? ORDER BY created_at DESC LIMIT 1`
  ).get(serviceId) as { ticket_number: string } | undefined;
  if (!row) return 1;
  const m = row.ticket_number.match(/(\d+)$/);
  const last = m ? parseInt(m[1], 10) : 0;
  return last + 1;
}

function getService(db: DB, serviceId: string) {
  return db.prepare('SELECT * FROM services WHERE id = ? AND active = 1').get(serviceId) as ServiceRow | undefined;
}

function getCounter(db: DB, counterId: string) {
  return db.prepare('SELECT * FROM counters WHERE id = ? AND active = 1').get(counterId) as CounterRow | undefined;
}

function recordEvent(db: DB, ticketId: string, eventType: string, payload: unknown) {
  db.prepare(
    'INSERT INTO ticket_events (id, ticket_id, event_type, payload, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(randomUUID(), ticketId, eventType, JSON.stringify(payload ?? null), now());
}

function queuePosition(db: DB, serviceId: string, ticketId: string) {
  const rows = db.prepare(
    `SELECT id FROM tickets WHERE service_id = ? AND status IN ('WAITING','NEAR') ORDER BY created_at ASC`
  ).all(serviceId) as { id: string }[];
  const idx = rows.findIndex(r => r.id === ticketId);
  return idx === -1 ? null : idx + 1; // 1-based among waiting
}

function peopleAhead(db: DB, serviceId: string, ticketId: string) {
  const pos = queuePosition(db, serviceId, ticketId);
  return pos === null ? null : Math.max(0, pos - 1);
}

function calcEtaMinutes(db: DB, serviceId: string, ahead: number) {
  const svc = getService(db, serviceId);
  const avg = svc?.avg_service_minutes ?? 5;
  return Math.max(0, ahead * avg);
}

function shapeTicket(db: DB, t: TicketRow) {
  const svc = db.prepare('SELECT id, code, name FROM services WHERE id = ?').get(t.service_id) as any;
  const counter = t.counter_id ? db.prepare('SELECT id, name FROM counters WHERE id = ?').get(t.counter_id) as any : null;
  const ahead = (t.status === 'WAITING' || t.status === 'NEAR') ? peopleAhead(db, t.service_id, t.id) : 0;
  const eta = (t.status === 'WAITING' || t.status === 'NEAR') ? calcEtaMinutes(db, t.service_id, ahead ?? 0) : 0;
  return {
    id: t.id,
    ticketNumber: t.ticket_number,
    status: t.status,
    citizenIdNumber: t.citizen_id_number,
    citizenName: t.citizen_name,
    contact: t.contact,
    service: svc ? { id: svc.id, code: svc.code, name: svc.name } : null,
    counter: counter ? { id: counter.id, name: counter.name } : null,
    position: (t.status === 'WAITING' || t.status === 'NEAR') ? queuePosition(db, t.service_id, t.id) : null,
    peopleAhead: ahead,
    etaMinutes: eta,
    createdAt: t.created_at,
    calledAt: t.called_at,
    servedAt: t.served_at,
    updatedAt: t.updated_at
  };
}

export function refreshNearStatuses(db: DB, serviceId: string, nearTurns: number) {
  const rows = db.prepare(
    `SELECT id, status, ticket_number, contact, service_id FROM tickets WHERE service_id = ? AND status IN ('WAITING','NEAR') ORDER BY created_at ASC`
  ).all(serviceId) as { id: string; status: TicketStatus; ticket_number: string; contact: string | null; service_id: string }[];
  const becameNear: { id: string; ticket_number: string; contact: string | null; service_id: string; position: number }[] = [];
  const upd = db.prepare('UPDATE tickets SET status = ?, updated_at = ? WHERE id = ?');
  const tx = db.transaction(() => {
    rows.forEach((r, idx) => {
      const ahead = idx; // 0 means next
      const shouldBeNear = ahead < nearTurns; // within N
      if (shouldBeNear && r.status === 'WAITING') { upd.run('NEAR', now(), r.id); becameNear.push({ ...r, position: idx + 1 }); }
      if (!shouldBeNear && r.status === 'NEAR') { upd.run('WAITING', now(), r.id); }
    });
  });
  tx();
  return becameNear;
}

export function createTicket(db: DB, input: { serviceId: string; citizenIdNumber: string; citizenName: string; contact?: string }, nearTurns: number) {
  // Fail-fast validation using dedicated validator (nodebestpractices #2.11)
  validateOrThrow(validateTicketCreate, input);

  const service = getService(db, input.serviceId);
  if (!service) return { error: { status: 400, code: 'VALIDATION_ERROR', message: 'Servicio inválido o inactivo' } } as const;
  const citizenIdNumber = normalizeCedula(input.citizenIdNumber || '');
  const citizenName = (input.citizenName || '').trim();
  const contact = (input.contact || '').trim() || null;
  if (!citizenIdNumber || !citizenName) return { error: { status: 400, code: 'VALIDATION_ERROR', message: 'Cédula y nombre son obligatorios' } } as const;

  const existing = db.prepare(
    `SELECT * FROM tickets WHERE citizen_id_number = ? AND service_id = ? AND status IN ('WAITING','NEAR','CALLED') ORDER BY created_at DESC LIMIT 1`
  ).get(citizenIdNumber, input.serviceId) as TicketRow | undefined;
  if (existing) {
    return { error: { status: 409, code: 'ACTIVE_TICKET_EXISTS', message: 'Ya existe un turno activo para esta cédula en este servicio', ticket: shapeTicket(db, existing) } } as const;
  }

  const created = db.transaction(() => {
    const seq = nextSequence(db, service.id, service.code);
    const ticketNumber = makeTicketNumber(service.code, seq);
    const id = randomUUID();
    const ts = now();
    // position among waiting + 1
    const aheadRow = db.prepare(
      `SELECT COUNT(*) as c FROM tickets WHERE service_id = ? AND status IN ('WAITING','NEAR')`
    ).get(service.id) as { c: number };
    const ahead = aheadRow.c;
    const eta = calcEtaMinutes(db, service.id, ahead);
    db.prepare(`
      INSERT INTO tickets (id, service_id, counter_id, ticket_number, citizen_id_number, citizen_name, contact, status, position_snapshot, eta_minutes_snapshot, created_at, called_at, served_at, updated_at)
      VALUES (?, ?, NULL, ?, ?, ?, ?, 'WAITING', ?, ?, ?, NULL, NULL, ?)
    `).run(id, service.id, ticketNumber, citizenIdNumber, citizenName, contact, ahead + 1, eta, ts, ts);
    recordEvent(db, id, 'CREATED', { ticketNumber, serviceId: service.id });
    refreshNearStatuses(db, service.id, nearTurns);
    return db.prepare('SELECT * FROM tickets WHERE id = ?').get(id) as TicketRow;
  })();

  return { ticket: shapeTicket(db, created) } as const;
}

export function getTicketByNumber(db: DB, ticketNumber: string) {
  const row = db.prepare('SELECT * FROM tickets WHERE ticket_number = ?').get(ticketNumber.toUpperCase()) as TicketRow | undefined;
  if (!row) return null;
  return shapeTicket(db, row);
}

export function getActiveTicketByCitizen(db: DB, citizenIdNumber: string, serviceId: string) {
  const row = db.prepare(
    `SELECT * FROM tickets WHERE citizen_id_number = ? AND service_id = ? AND status IN ('WAITING','NEAR','CALLED') ORDER BY created_at DESC LIMIT 1`
  ).get(normalizeCedula(citizenIdNumber), serviceId) as TicketRow | undefined;
  return row ? shapeTicket(db, row) : null;
}

export function getQueue(db: DB, serviceId: string) {
  const service = getService(db, serviceId);
  if (!service) return null;
  const waiting = (db.prepare(
    `SELECT * FROM tickets WHERE service_id = ? AND status IN ('WAITING','NEAR') ORDER BY created_at ASC`
  ).all(serviceId) as TicketRow[]).map(t => shapeTicket(db, t));
  const current = (db.prepare(
    `SELECT * FROM tickets WHERE service_id = ? AND status = 'CALLED' ORDER BY called_at DESC LIMIT 1`
  ).get(serviceId) as TicketRow | undefined);
  return {
    service: { id: service.id, code: service.code, name: service.name },
    current: current ? shapeTicket(db, current) : null,
    waiting
  };
}

export function getDisplay(db: DB) {
  const recent = db.prepare(`
    SELECT t.ticket_number, t.status, t.called_at, t.updated_at, c.name as counter_name, s.code as service_code, s.name as service_name
    FROM tickets t
    LEFT JOIN counters c ON c.id = t.counter_id
    LEFT JOIN services s ON s.id = t.service_id
    WHERE t.status IN ('CALLED','SERVED','ABSENT')
    ORDER BY COALESCE(t.called_at, t.updated_at) DESC
    LIMIT 10
  `).all();
  const services = db.prepare('SELECT id, code, name FROM services WHERE active = 1 ORDER BY code').all();
  return { recent, services };
}

export function listServices(db: DB) {
  return db.prepare('SELECT id, code, name, active, avg_service_minutes FROM services WHERE active = 1 ORDER BY code').all();
}

export function getNearCandidates(db: DB, serviceId: string, nearTurns: number) {
  const rows = db.prepare(
    `SELECT id, ticket_number, contact, service_id FROM tickets WHERE service_id = ? AND status IN ('WAITING','NEAR') ORDER BY created_at ASC LIMIT ?`
  ).all(serviceId, nearTurns) as { id: string; ticket_number: string; contact: string | null; service_id: string }[];
  return rows.map((r, idx) => ({ ...r, position: idx + 1 }));
}

export function getTicketRow(db: DB, ticketNumber: string) {
  return db.prepare('SELECT * FROM tickets WHERE ticket_number = ?').get(ticketNumber.toUpperCase()) as TicketRow | undefined;
}


export function callNext(db: DB, counterId: string, nearTurns: number) {
  const counter = getCounter(db, counterId);
  if (!counter) return { error: { status: 404, code: 'COUNTER_NOT_FOUND', message: 'Taquilla no encontrada' } } as const;
  const service = getService(db, counter.service_id);
  if (!service) return { error: { status: 400, code: 'SERVICE_NOT_FOUND', message: 'Servicio no encontrado' } } as const;

  const result = db.transaction(() => {
    // if there is already a called ticket for this counter, do not call another
    const current = db.prepare(
      `SELECT * FROM tickets WHERE counter_id = ? AND status = 'CALLED' LIMIT 1`
    ).get(counterId) as TicketRow | undefined;
    if (current) {
      return { error: { status: 409, code: 'COUNTER_BUSY', message: 'La taquilla ya tiene un turno en atención', ticket: shapeTicket(db, current) } } as const;
    }
    const next = db.prepare(
      `SELECT * FROM tickets WHERE service_id = ? AND status IN ('WAITING','NEAR') ORDER BY created_at ASC LIMIT 1`
    ).get(counter.service_id) as TicketRow | undefined;
    if (!next) return { error: { status: 409, code: 'NO_TICKETS_IN_QUEUE', message: 'No hay turnos en espera' } } as const;

    const ts = now();
    db.prepare(`UPDATE tickets SET status='CALLED', counter_id=?, called_at=?, updated_at=? WHERE id=?`).run(counterId, ts, ts, next.id);
    recordEvent(db, next.id, 'CALLED', { counterId, counterName: counter.name });
    refreshNearStatuses(db, counter.service_id, nearTurns);
    const updated = db.prepare('SELECT * FROM tickets WHERE id = ?').get(next.id) as TicketRow;
    return { ticket: shapeTicket(db, updated), counter: { id: counter.id, name: counter.name } } as const;
  })();

  return result;
}

export function recallTicket(db: DB, ticketNumber: string) {
  const row = db.prepare('SELECT * FROM tickets WHERE ticket_number = ?').get(ticketNumber.toUpperCase()) as TicketRow | undefined;
  if (!row) return { error: { status: 404, code: 'TICKET_NOT_FOUND', message: 'Turno no encontrado' } } as const;
  if (row.status !== 'CALLED') return { error: { status: 409, code: 'INVALID_STATE', message: 'Solo se puede re-llamar un turno en atención' } } as const;
  recordEvent(db, row.id, 'RECALLED', { counterId: row.counter_id });
  const ts = now();
  db.prepare(`UPDATE tickets SET status='NEAR', updated_at=? WHERE id=?`).run(ts, row.id);
  const updated = db.prepare('SELECT * FROM tickets WHERE id = ?').get(row.id) as TicketRow;
  return { ticket: shapeTicket(db, updated) } as const;
}

export function markServed(db: DB, ticketNumber: string, nearTurns: number) {
  const row = db.prepare('SELECT * FROM tickets WHERE ticket_number = ?').get(ticketNumber.toUpperCase()) as TicketRow | undefined;
  if (!row) return { error: { status: 404, code: 'TICKET_NOT_FOUND', message: 'Turno no encontrado' } } as const;
  if (row.status !== 'CALLED') return { error: { status: 409, code: 'INVALID_STATE', message: 'Solo se puede marcar atendido un turno en atención' } } as const;
  const ts = now();
  db.prepare(`UPDATE tickets SET status='SERVED', served_at=?, updated_at=? WHERE id=?`).run(ts, ts, row.id);
  recordEvent(db, row.id, 'SERVED', {});
  refreshNearStatuses(db, row.service_id, nearTurns);
  const updated = db.prepare('SELECT * FROM tickets WHERE id = ?').get(row.id) as TicketRow;
  return { ticket: shapeTicket(db, updated) } as const;
}

export function markMissed(db: DB, ticketNumber: string, nearTurns: number) {
  const row = db.prepare('SELECT * FROM tickets WHERE ticket_number = ?').get(ticketNumber.toUpperCase()) as TicketRow | undefined;
  if (!row) return { error: { status: 404, code: 'TICKET_NOT_FOUND', message: 'Turno no encontrado' } } as const;
  if (!['CALLED','WAITING','NEAR'].includes(row.status)) return { error: { status: 409, code: 'INVALID_STATE', message: 'No se puede marcar ausente en el estado actual' } } as const;
  const ts = now();
  db.prepare(`UPDATE tickets SET status='ABSENT', updated_at=? WHERE id=?`).run(ts, row.id);
  recordEvent(db, row.id, 'MISSED', {});
  refreshNearStatuses(db, row.service_id, nearTurns);
  const updated = db.prepare('SELECT * FROM tickets WHERE id = ?').get(row.id) as TicketRow;
  return { ticket: shapeTicket(db, updated) } as const;
}
