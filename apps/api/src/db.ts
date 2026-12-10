import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

export type DB = Database.Database;

export function openDb(dbUrl: string): DB {
  const file = dbUrl.startsWith('file:') ? dbUrl.slice('file:'.length) : dbUrl;
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  migrate(db);
  seed(db);
  return db;
}

/** Additive migration for databases created before a column existed. */
export function ensureColumn(db: DB, table: string, column: string, definition: string) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  if (columns.some((c) => c.name === column)) return;
  db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}

function migrate(db: DB) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS services (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      avg_service_minutes INTEGER NOT NULL DEFAULT 5
    );

    CREATE TABLE IF NOT EXISTS counters (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      service_id TEXT NOT NULL REFERENCES services(id),
      active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS tickets (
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
      updated_at TEXT NOT NULL,
      lookup_pin TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_tickets_service_status ON tickets(service_id, status);
    CREATE INDEX IF NOT EXISTS idx_tickets_citizen_service ON tickets(citizen_id_number, service_id);

    CREATE TABLE IF NOT EXISTS ticket_events (
      id TEXT PRIMARY KEY,
      ticket_id TEXT NOT NULL REFERENCES tickets(id),
      event_type TEXT NOT NULL,
      payload TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      ticket_id TEXT NOT NULL REFERENCES tickets(id),
      channel TEXT NOT NULL,
      type TEXT NOT NULL,
      status TEXT NOT NULL,
      sent_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_notifications_ticket_type ON notifications(ticket_id, type);
  `);

  // Additive migration for existing databases: add lookup_pin column if missing
  ensureColumn(db, 'tickets', 'lookup_pin', 'TEXT');
}

function seed(db: DB) {
  const count = db.prepare('SELECT COUNT(*) as c FROM services').get() as { c: number };
  if (count.c > 0) return;

  const insertService = db.prepare(
    'INSERT INTO services (id, code, name, active, avg_service_minutes) VALUES (?, ?, ?, 1, ?)'
  );
  const insertCounter = db.prepare(
    'INSERT INTO counters (id, name, service_id, active) VALUES (?, ?, ?, 1)'
  );

  const tx = db.transaction(() => {
    insertService.run('svc_info', 'A', 'Información General', 5);
    insertService.run('svc_docs', 'B', 'Recepción de Documentos', 7);
    insertCounter.run('ctr_1', 'Taquilla 1', 'svc_info');
    insertCounter.run('ctr_2', 'Taquilla 2', 'svc_docs');
  });
  tx();
}

export function getSeedSummary(db: DB) {
  const services = db.prepare('SELECT id, code, name FROM services ORDER BY code').all();
  const counters = db.prepare('SELECT id, name, service_id FROM counters ORDER BY name').all();
  return { services, counters };
}
