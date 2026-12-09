# Spec: Queue Management

## Description
Define the queue state, management operations, and realtime updates for the ticket system.

## Acceptance Criteria

### 1. Queue State Structure

The queue for each service must maintain:

```json
{
  "service_id": "uuid",
  "service_code": "A",
  "service_name": "Atención al público",
  "waiting_count": number,
  "nearly_count": number,       // tickets with people_ahead <= NOTIFY_NEAR_TURNS
  "currently_called": {
    "ticket_id": "uuid",
    "ticket_number": "A-014",
    "position": null,
    "people_ahead": null,
    "eta_minutes": number
  },
  "historic_today": number,     // tickets served today
  "average_wait_minutes": number,
  "last_updated": "ISO-8601"
}
```

### 2. Queue Operations

#### get-queue
- **Endpoint**: `GET /api/queue?service_id=...`
- **Returns**: Estructura de cola completa para un servicio
- **Includes**:
  - Count de turnos en cada estado (WAITING, NEAR, IN_ATTENTION, SERVED, ABSENT)
  - El turno actualmente en atención (si hay)
  - Promedio de tiempo de espera histórico
  - Próximos turnos Near

#### update-queue
- **Trigger**: Automático al cambiar estado de cualquier ticket
- **Emite**: `queue.updated` evento SSE/WS
- **Payload**: Nueva estructura resumida de la cola

### 3. Realtime Queue Updates

#### Eventos SSE/WS

| Evento | Cuándo se dispara | Payload mínimo |
|--------|-------------------|----------------|
| `queue.updated` | Cualquier cambio de estado de ticket | `{ service_id, waiting_count, nearly_count, currently_called { ticket_number } }` |
| `ticket.near` | Ticket pasa a NEAR (people_ahead <= threshold) | `{ ticket_id, ticket_number, people_ahead, eta_minutes }` |
| `ticket.called` | Ticket es llamado a atención | `{ ticket_id, ticket_number, counter_id, eta_minutes }` |
| `queue.empty` | Último ticket WAITING es llamado | `{ service_id }` |

#### Fallback Polling
- Cada 10-15 segundos el cliente fetch `GET /api/queue?service_id=...`
- Compara con último estado conocido
- Actualiza UI si hay diferencias

### 3. Near Threshold Configuration

- **Variable de entorno**: `NOTIFY_NEAR_TURNS` (default: 3)
- **Lógica**: Un ticket está "Near" cuando `people_ahead <= NOTIFY_NEAR_TURNS`
- **Comportamiento**:
  - Al crear un nuevo ticket, si people_ahead <= threshold, emitir `ticket.near` inmediatamente
  - Al llamar `call-next`, los tickets restantes son evaluados para `ticket.near`
  - El umbral es configurable por instancia

### 4. Queue Persistence

- Los datos de cola se persisten en la BD por servicio
- Al recargar la página o reconectar SSE, el cliente sincroniza vía `GET /api/queue`
- El estado histórico `historic_today` se reinicia al día siguiente (o según configuración de reset)

### 5. Rate Limiting

- `GET /api/queue` sin auth: rate limit de 60 requests/min por IP
- SSE connections: límite de 1 connection por client (múltiples channels posibles)

## Test Scenarios

1. **Consulta de cola**: `GET /api/queue?service_id=1` devuelve estructura completa
2. **Update en tiempo real**: Llamar `call-next` y ver `queue.updated` emitirse
3. **Threshold Near**: Configurar `NOTIFY_NEAR_TURNS=2` y verificar que tickets con 2 o menos personas ahead emitan `ticket.near`
4. **Reconexión**: Cerrar y reabrir SSE, los datos deben sincronizarse vía API
5. **Contadores históricos**: Ver que `historic_today` incremente al servir turnos