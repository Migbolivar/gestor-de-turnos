# Spec: Realtime Events (SSE/WebSockets)

## Description
Define the realtime event system using SSE with polling fallback, including all event types, delivery mechanisms, and configuration.

## Acceptance Criteria

### 1. Server-Sent Events (SSE) Endpoint

#### GET /api/events
- **Description**: Endpoint SSE para suscripción a eventos en tiempo real
- **Headers**: `Content-Type: text/event-stream`, `Cache-Control: no-cache`, `Connection: keep-alive`
- **Query Parameters**:
  - `?type=ticket` - filtrar solo eventos de tickets
  - `?type=queue` - filtrar solo eventos de cola
  - `?service_id=XXX` - filtrar por servicio específico
  - `?since=ISO-8601` - solo eventos desde esta marca de tiempo

#### Formato de Evento SSE

```
event: ticket.updated
data: {"id":"uuid","ticket_number":"A-014","status":"NEAR","people_ahead":2}

event: queue.updated
data: {"waiting_count":5,"nearly_count":1,"currently_called":{"ticket_number":"A-014"}}

event: ticket.called
data: {"id":"uuid","ticket_number":"A-014","counter_id":"1","eta_minutes":3}

event: heartbeat
data: {"timestamp":"2024-01-15T10:30:00Z"}
```

#### Comportamiento del Servidor

1. **Connection persistente**: El SSE connection se mantiene abierto
2. **Heartbeat cada 30 segundos**: Envía evento `data: {"timestamp":"..."}` para mantener el connection vivo
3. **Reconexión automática**: El cliente debe manejar disconnections y reconectar
4. **Fallback polling**: Si SSE falla o no es compatible, el cliente usa `GET /api/tickets/active` cada 10-15s

### 2. Event Types and Payloads

#### `queue.updated`
- **Dispara**: Cualquier cambio en el estado de la cola
- **Payload**:
  ```json
  {
    "service_id": "uuid",
    "waiting_count": number,
    "nearly_count": number,
    "currently_called": {
      "ticket_id": "uuid",
      "ticket_number": "A-014",
      "position": number | null,
      "people_ahead": number | null,
      "eta_minutes": number | null
    },
    "last_updated": "ISO-8601"
  }
  ```

#### `ticket.near`
- **Dispara**: Cuando un ticket entra en el rangoNear (`people_ahead <= NOTIFY_NEAR_TURNS`)
- **Payload**:
  ```json
  {
    "ticket_id": "uuid",
    "ticket_number": "A-014",
    "people_ahead": number,
    "eta_minutes": number,
    "service_id": "uuid"
  }
  ```

#### `ticket.called`
- **Dispara**: Cuando un ticket es llamado a atención (operador click "Llamar siguiente")
- **Payload**:
  ```json
  {
    "ticket_id": "uuid",
    "ticket_number": "A-014",
    "status": "IN_ATTENTION",
    "counter_id": number,
    "counter_name": "Ventanilla 1",
    "eta_minutes": number,
    "called_at": "ISO-8601"
  }
  ```

#### `ticket.served`
- **Dispara**: Cuando el operador marca el ticket como atendido
- **Payload**:
  ```json
  {
    "ticket_id": "uuid",
    "ticket_number": "A-014",
    "status": "SERVED",
    "served_at": "ISO-8601",
    "service_id": "uuid"
  }
  ```

#### `ticket.absent`
- **Dispara**: Cuando el operador marca el ticket como ausente/no atendido
- **Payload**:
  ```json
  {
    "ticket_id": "uuid",
    "ticket_number": "A-014",
    "status": "ABSENT",
    "missed_at": "ISO-8601",
    "service_id": "uuid"
  }
  ```

#### `heartbeat`
- **Dispara**: Cada 30 segundos para mantener conexión SSE viva
- **Payload**:
  ```json
  {"type": "heartbeat", "timestamp": "ISO-8601"}
  ```

### 3. Delivery Mechanisms

#### Prioridad 1: SSE nativo
- Ventajas: Conexión persistente, bajas latencias, eventos en orden
- Desventajas: No compatible con todos los browsers viejos, requiere JavaScript

#### Prioridad 2: Fallback Polling
- **Mecanismo**: `setInterval(fetch('/api/events'), 15000)`
- **Behavior**: Poll every 15s, comparar último evento con estado conocido
- **Ventajas**: Compatible con cualquier browser
- **Desventajas**: Mayor latencia, más tráfico HTTP

#### Detectando compatibilidad
```javascript
// En el frontend
const isSSESupported = 'EventSource' in window;
if (isSSESupported) {
  usarSSE();
} else {
  usarPolling();
}
```

### 4. Configuration

#### Environment Variables

| Variable | Default | Descripción |
|----------|---------|-------------|
| `NOTIFY_NEAR_TURNS` | `3` | Umbral para evento `ticket.near` |
| `SSE_HEARTBEAT_INTERVAL` | `30000` | Milisegundos entre heartbeats |
| `POLLING_INTERVAL` | `15000` | Milisegundos entre polls de fallback |
| `EVENTS_TIMEOUT` | `45000` | Milisegundos antes de considerar SSE timeout |

#### Rate Limits
- Conexiones SSE por IP: límite de 5 concurrentes
- If exceeding: HTTP 429 con `Retry-After` header

### 5. Client Implementation

#### Suscripción SSE

```javascript
const source = new EventSource(`/api/events?type=ticket&service_id=${serviceId}`);

source.onopen = () => {
  console.log('SSE connection opened');
};

source.onmessage = (event) => {
  const data = JSON.parse(event.data);
  manejarEvento(data);
};

source.onerror = (error) => {
  console.error('SSE error', error);
  // Fallback a polling
  usarPolling();
};

source.onheartbeat = () => {
  // Mantener connection viva
};
```

#### Manejador de Eventos

```javascript
function manejarEvento(data) {
  switch (data.type) {
    case 'ticket.near':
      mostrarNotificacionNear(data);
      break;
    case 'ticket.called':
      actualizarTurnoEnAtencion(data);
      break;
    case 'queue.updated':
      actualizarVistaCola(data);
      break;
    case 'heartbeat':
      // mantener conexión
      break;
    default:
      console.log('Evento desconocido', data);
  }
}
```

### 6. Error Handling

#### SSE Timeout
- Si no hay eventos por `EVENTS_TIMEOUT` (45s), considerar connection caída
- Reintentar conexión automáticamente

#### Error del Servidor
- HTTP 500 en `/api/events`: registrar error, intentar polling fallback
- Events con payload inválido: loguear, ignorar, continuar

#### Reconnection Strategy
```javascript
let reconnectAttempts = 0;
const maxAttempts = 10;

function reconectar() {
  if (reconnectAttempts >= maxAttempts) {
    console.error('Max reconnection attempts reached');
    return;
  }
  setTimeout(() => {
    source = new EventSource('/api/events');
    reconectar();
  }, 2000 * (reconnectAttempts + 1)); // exponential backoff
}
```

## Test Scenarios

1. **SSE connection**: Abrir `/api/events` y mantener connection por 2 minutos sin errores
2. **Evento ticket.near**: Crear ticket con people_ahead <= NOTIFY_NEAR_TURNS y verificar evento
3. **Evento ticket.called**: Llamar siguiente y verificar `ticket.called` emitirse
4. **Fallback polling**: Desactivar SSE (compatible flag) y verificar polling funciona
5. **Heartbeat**: Verificar que connection no se cierre por timeout por 5 minutos
6. **Múltiples filtros**: Probar con `?service_id=XXX` y `?type=queue` filtros simultáneos