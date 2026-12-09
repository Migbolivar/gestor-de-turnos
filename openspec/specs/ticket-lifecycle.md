# Spec: Ticket Lifecycle

## Description
Define the complete lifecycle of a ticket from creation to completion, including all state transitions, operator actions, and audit logging.

## Acceptance Criteria

### 1. Ticket Creation
- **Given**: A citizen with ID number and name requests a turn for a service
- **When**: The citizen submits the form with valid service_id, citizen_id_number, and citizen_name
- **Then**: A new ticket is created with:
  - Unique ticket number (format: SERVICE-XXX)
  - Status: WAITING
  - Position in queue calculated dynamically
  - ETA calculated based on average service time and people ahead
  - Creation timestamp recorded
- **And**: Duplicate submissions (same citizen_id_number + active service) are rejected

### 2. State Transitions
The ticket follows this state machine:

```
WAITING --(call-next)--> NEAR --(called)--> IN_ATTENTION --(serve/miss)--> SERVED/ABSENT
```

#### Transitions and Rules:

| From → To | Trigger | Conditions | Emits |
|-----------|---------|------------|-------|
| WAITING → NEAR | Automatic | `people_ahead <= NOTIFY_NEAR_TURNS` | `ticket.near` |
| WAITING → NEAR | Manual | Operator calls `call-next` on this ticket | `ticket.near` |
| NEAR → IN_ATTENTION | Manual | Operator calls `call-next` | `ticket.called` |
| IN_ATTENTION → SERVED | Manual | Operator marks `serve` | `ticket.served` |
| IN_ATTENTION → ABSENT | Manual | Operator marks `miss` or no response | `ticket.absent` |
| WAITING → SERVED | Manual | Operator calls and serves directly | Rare, edge case |
| Any → CANCELLED | Manual | Operator or system cancels | Audit log |

### 3. Operator Actions

#### call-next
- **Description**: Move the next waiting ticket to IN_ATTENTION
- **Rules**:
  - Selects the ticket with oldest creation time among WAITING tickets for the service
  - If no waiting tickets: returns error "No hay turnos en espera"
  - Emits `queue.updated` and `ticket.near` for affected tickets
  - Idempotent: double-click does not advance twice

#### recall
- **Description**: Re-activate a served/absent ticket back to IN_ATTENTION
- **Rules**:
  - Only tickets in SERVED or ABSENT state can be recalled
  - Returns ticket to IN_ATTENTION position
  - Re-emits `ticket.near` if within NEAR threshold
  - Logs the recall event for audit

#### serve
- **Description**: Mark the current ticket as served
- **Rules**:
  - Ticket must be in IN_ATTENTION state
  - Records `served_at` timestamp
  - Emits `ticket.served`
  - Updates counter statistics

#### miss
- **Description**: Mark the current ticket as missed/absent
- **Rules**:
  - Ticket must be in IN_ATTENTION state
  - Records `missed_at` timestamp
  - Emits `ticket.absent`
  - Moves ticket to ABSENT state

### 4. Audit Logging

Every state change must create a `ticket_events` record:

```json
{
  "id": "uuid",
  "ticket_id": "uuid",
  "event_type": "STATE_TRANSITION|CALL_NEXT|RECALL|SERVE|MISS|CREATE",
  "payload": {
    "from": "previous_state",
    "to": "new_state",
    "operator_id": "optional",
    "timestamp": "ISO-8601"
  },
  "created_at": "ISO-8601"
}
```

### 5. ETA Calculation

```
ETA = personas_delante * promedio_atencion_servicio

promedio_atencion_servicio:
  - Base: valor seed avg_service_minutes
  - Actualizado cada K tickets atendidos (promedio móvil)
  - Formato: number (minutos, puede ser decimal: 2.5)
```

### 6. Anti-duplicado

- **Constraint**: Índice único sobre (citizen_id_number + service_id) WHERE status IN ('WAITING', 'NEAR', 'CALLED')
- **Message**: "Ya tienes un turno activo para este servicio"
- **Recuperación**: Consultar por `cedula + service_id` devuelve el turno activo

## Test Scenarios

1. **Flujo completo**: Crear turno → Ver en pantalla → Llamar → Marcar atendido → Ver en pantalla pública
2. **Duplicado**: Intentar crear dos turnos con misma cédula+servicio → Error
3. **Recuperación por código**: Consultar `GET /api/tickets/{code}` devuelve estado correcto
4. **Recuperación por cédula**: Consultar `GET /api/tickets?cedula=...&service_id=...` devuelve turno activo
5. **ETA preciso**: Después de 3 tickets, el promedio móvil se actualiza
6. **Notificación near**: Cuando faltan N turnos, emitir `ticket.near`