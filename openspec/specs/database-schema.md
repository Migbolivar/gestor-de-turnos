# Spec: Database Schema

## Description
Define the SQLite database schema for the Gestor de Turnos MVP, including tables, columns, constraints, and indexes.

## Acceptance Criteria

### 1. Tables Structure

#### `services` table
```sql
CREATE TABLE services (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  active BOOLEAN DEFAULT 1,
  avg_service_minutes INTEGER DEFAULT 5,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
```

**Columns**:
| Column | Type | Constraints | Descripción |
|--------|------|-------------|-------------|
| `id` | TEXT | PRIMARY KEY | UUID único para el servicio |
| `code` | TEXT | NOT NULL, UNIQUE | Código corto (A, B, C, etc.) |
| `name` | TEXT | NOT NULL | Nombre completo del servicio |
| `active` | BOOLEAN | DEFAULT 1 | Si el servicio está activo y recibe turnos |
| `avg_service_minutes` | INTEGER | DEFAULT 5 | Promedio móvil de tiempo de atención |
| `created_at` | TEXT | NOT NULL | ISO-8601 cuándo fue creado |
| `updated_at` | TEXT | NOT NULL | ISO-8601 último update |

**Índices**:
- `idx_services_active`: `CREATE INDEX idx_services_active ON services(active)`
- `idx_services_code`: Ya cubre UNIQUE

#### `counters` table
```sql
CREATE TABLE counters (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  service_id TEXT NOT NULL,
  active BOOLEAN DEFAULT 1,
  FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
```

**Columns**:
| Column | Type | Constraints | Descripción |
|--------|------|-------------|-------------|
| `id` | TEXT | PRIMARY KEY | UUID único para la taquilla |
| `name` | TEXT | NOT NULL | Nombre (Ventanilla 1, Ventanilla 2, etc.) |
| `service_id` | TEXT | NOT NULL, FK | Servicio al que pertenece |
| `active` | BOOLEAN | DEFAULT 1 | Si la taquilla está activa |
| `created_at` | TEXT | NOTIGIN | ISO-8601 |
| `updated_at` | TEXT | NOT NULL | ISO-8601 |

**Índices**:
- `idx_counters_service`: `CREATE INDEX idx_counters_service ON counters(service_id)`
- `idx_counters_active`: `CREATE INDEX idx_counters_active ON counters(active)`

#### `tickets` table
```sql
CREATE TABLE tickets (
  id TEXT PRIMARY KEY,
  ticket_number TEXT NOT NULL,
  service_id TEXT NOT NULL,
  counter_id TEXT,
  citizen_id_number TEXT NOT NULL,
  citizen_name TEXT NOT NULL,
  contact TEXT,
  status TEXT NOT NULL DEFAULT 'WAITING',
  position_snapshot INTEGER,
  eta_minutes_snapshot INTEGER,
  created_at TEXT NOT NULL,
  called_at TEXT,
  served_at TEXT,
  missed_at TEXT,
  updated_at TEXT NOT NULL,
  -- Anti-duplicado: índice parcial solo para turnos activos
  UNIQUE(citizen_id_number, service_id) WHERE status IN ('WAITING', 'NEAR', 'CALLED')
);
```

**Columns**:
| Column | Type | Constraints | Descripción |
|--------|------|-------------|-------------|
| `id` | TEXT | PRIMARY KEY | UUID único para el ticket |
| `ticket_number` | TEXT | NOT NULL | Formato: SERVICE-XXX (ej. A-014) |
| `service_id` | TEXT | NOT NULL, FK | FK a services.id |
| `counter_id` | TEXT | FK | FK a counters.id (nullable) |
| `citizen_id_number` | TEXT | NOT número de cédula/ID del ciudadano |
| `citizen_name` | TEXT | NOT NULL | Nombre del ciudadano |
| `contact` | TEXT | Contacto opcional (tel/email) |
| `status` | TEXT | NOT NULL DEFAULT 'WAITING' | WAITING|NEAR|CALLED|SERVED|ABSENT|CANCELLED |
| `position_snapshot` | INTEGER | Posición en cola al crear el ticket |
| `eta_minutes_snapshot` | INTEGER | ETA calculado al crear el ticket |
| `created_at` | TEXT | NOT NULL | ISO-8601 creación |
| `called_at` | TEXT | Cuándo fue llamado a atención (nullable) |
| `served_at` | TEXT | Cuándo fue atendido (nullable) |
| `missed_at` | TEXT | Cuándo se marcó ausente (nullable) |
| `updated_at` | TEXT | NOT NULL | ISO-8601 último update |

**Índices**:
- `idx_tickets_status`: `CREATE INDEX idx_tickets_status ON tickets(status)`
- `idx_tickets_service`: `CREATE INDEX idx_tickets_service ON tickets(service_id)`
- `idx_tickets_citizen`: `CREATE INDEX idx_tickets_citizen ON tickets(citizen_id_number, service_id)` -- cubre el UNIQUE partial
- `idx_tickets_status_service`: `CREATE INDEX idx_tickets_status_service ON tickets(status, service_id)` -- para queries de cola

#### `ticket_events` table (auditoría)
```sql
CREATE TABLE ticket_events (
  id TEXT PRIMARY KEY,
  ticket_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload TEXT, -- JSON stored as text
  created_at TEXT NOT NULL,
  FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE
);
```

**Columns**:
| Column | Type | Constraints | Descripción |
|--------|------|-------------|-------------|
| `id` | TEXT | PRIMARY KEY | UUID único para el evento |
| `ticket_id` | TEXT | NOT NULL, FK | FK a tickets.id |
| `event_type` | TEXT | NOT NULL | CREATE|STATE_TRANSITION|CALL_NEXT|RECALL|SERVE|MISS|
| `payload` | TEXT | JSON | Cambios de estado en formato JSON |
| `created_at` | TEXT | NOT NULL | ISO-8601 cuándo fue creado |

**Índices**:
- `idx_ticket_events_ticket`: `CREATE INDEX idx_ticket_events_ticket ON ticket_events(ticket_id)`
- `idx_ticket_events_type`: `CREATE INDEX idx_ticket_events_type ON ticket_events(event_type)`

### 2. Notifications table (optional/extensible)
```sql
CREATE TABLE notifications (
  id TEXT PRIMARY KEY,
  ticket_id TEXT,
  channel TEXT NOT NULL, -- 'webhook'|'telegram'|'email'|'sms'
  type NEAR|CALLED,
  status PENDING|SENT|ERROR,
  sent_at TEXT,
  attempt_count INTEGER DEFAULT 0,
  created_at TEXT NOT NULL,
  FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE SET NULL
);
```

**Columns**:
| Column | Type | Constraints | Descripción |
|--------|------|-------------|-------------|
| `id` | TEXT | PRIMARY KEY | UUID único para la notificación |
| `ticket_id` | TEXT | FK a tickets.id (nullable) | Ticket asociado (nullable para notificaciones globales) |
| `channel` | TEXT | NOT Canal de envío |
| `type` | NEAR|CALLED | Tipo de notificación |
| `status` | PENDING|SENT|ERROR | Estado del envío |
| `sent_at` | TEXT | Cuándo se envió (nullable) |
| `attempt_count` | INTEGER | Número de intentos fallidos |
| `created_at` | TEXT | NOT NULL | ISO-8601 |

**Índices**:
- `idx_notifications_ticket`: `CREATE INDEX idx_notifications_ticket ON notifications(ticket_id)`
- `idx_notifications_channel_status`: `CREATE INDEX idx_notifications_channel_status ON notifications(channel, status)`

### 3. Schema Migration Strategy

#### Versionado
- Los archivos de migración se guardan en `apps/api/src/db/migrations/`
- Cada archivo: `V<numero>__<descripcion>.sql`
- Usar herramienta: `node-pg-migrate` adapted for SQLite, o scripts manuales

#### Seed inicial (run once)
```sql
-- Insertar servicios base
INSERT INTO services (id, code, name, active, avg_service_minutes, created_at, updated_at)
VALUES
  (gen_random_uuid(), 'A', 'Atención al público', 1, 5, datetime('now'), datetime('now')),
  (gen_random_uuid(), 'B', 'Emisión de documentos', 1, 3, datetime('now'), datetime('now'));

-- Insertar taquillas
INSERT INTO counters (id, name, service_id, active, created_at, updated_at)
VALUES
  (gen_random_uuid(), 'Ventanilla 1', (SELECT id FROM services WHERE code='A'), 1, datetime('now'), datetime('now')),
  (gen_random_uuid(), 'Ventanilla 2', (SELECT id FROM services WHERE code='A'), 1, datetime('now'), datetime('now'));
```

### 4. Query Patterns (optimizados)

#### Obtener turno activo por cédula+servicio
```sql
SELECT * FROM tickets 
WHERE citizen_id_number = ? AND service_id = ? 
  AND status IN ('WAITING', 'NEAR', 'CALLED')
LIMIT 1;
```

#### Obtener cola activa por servicio
```sql
SELECT * FROM tickets 
WHERE service_id = ? AND status = 'WAITING'
ORDER BY created_at ASC
LIMIT 1;
```

#### Contar turnos por estado
```sql
SELECT status, COUNT(*) as count 
FROM tickets 
WHERE service_id = ?
GROUP BY status;
```

#### Obtener último ticket llamado
```sql
SELECT * FROM tickets 
WHERE service_id = ? AND status = 'IN_ATTENTION'
ORDER BY called_at DESC
LIMIT 1;
```

#### Actualizar estado con timestamp
```sql
UPDATE tickets 
SET status = ?, called_at = datetime('now'), updated_at = datetime('now')
WHERE id = ?;
```

### 5. Backup and Recovery

#### Backup automático
- El archivo SQLite (`./data/turnos.db`) se incluye en el volumen de Docker Compose
- Recomendado: hacer snapshots periódicos del archivo
- Script de backup ejemplo:
```bash
#!/bin/bash
cp data/turnos.db data/turnos_$(date +%Y%m%d_%H%M%S).db.bak
# Mantener solo los últimos 7 backups
ls -t data/turnos_*.db.bak | tail -n +8 | xargs rm
```

#### Recovery
- Restaurar desde backup: `cp turnos_20240115_103000.db.bak data/turnos.db`
- Verificar integridad: `sqlite3 data/turnos.db "PRAGMA integrity_check;"`