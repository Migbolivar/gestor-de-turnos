# Spec: API Contract

## Description
Define the complete API contract for the Gestor de Turnos backend, including all endpoints, request/response schemas, error handling, and authentication.

## Acceptance Criteria

### 1. Base Configuration

#### Base URL
- **Producción**: `https://gestor-de-turnos-production-ca4c0202.up.railway.app`
- **Desarrollo local**: `http://localhost:3000`
- **Base path**: `/api`

#### Error Response Standard
Todos los errores deben seguir este formato:
```json
{
  "error": {
    "message": "Descripción legible del error",
    "code": "ERROR_CODE",
    "status": 400
  }
}
```

#### Códigos de Error
| Código | Significado | HTTP Status | Cuándo usarse |
|--------|-------------|-------------|---------------|
| `VALIDATION_ERROR` | Datos de entrada inválidos | 400 | Faltan campos, formato incorrecto |
| `DUPLICATE_TICKET` | Intento de crear turno duplicado | 409 | citizen_id_number + servicio activo |
| `TICKET_NOT_FOUND` | ID de ticket no existe | 404 | `GET /api/tickets/{code}` |
| `SERVICE_NOT_FOUND` | Servicio no existe | 404 | `GET /api/tickets/{code}` |
| `QUEUE_EMPTY` | No hay turnos en espera | 404 | `call-next` sin turnos waiting |
| `UNAUTHORIZED` | Operador no autorizado | 401 | Endpoints de operador sin PIN |
| `RATE_LIMIT_EXCEEDED` | Demasiadas peticiones | 429 | Rate limiting activado |
| `SERVICE_UNAVAILABLE` | BD o servicio caído | 503 | DB connection failed |

### 2. Endpoints Públicos (Sin Auth)

#### `POST /api/tickets`
- **Descripción**: Crear un nuevo turno
- **Auth**: Público (solo validación de entrada)
- **Body**:
  ```json
  {
    "service_id": "uuid",
    "citizen_id_number": "string",
    "citizen_name": "string",
    "contact": "optional string (email or phone)"
  }
  ```
- **Responses**:
  - **201 Created**:
    ```json
    {
      "id": "uuid",
      "ticket_number": "A-014",
      "status": "WAITING",
      "position": 5,
      "eta_minutes": 12,
      "created_at": "ISO-8601"
    }
    ```
  - **400 Validation Error**: Datos inválidos
  - **409 Duplicate Ticket**: Ya tiene turno activo para este servicio

#### `GET /api/tickets/{code}`
- **Descripción**: Consultar un turno por su código numérico
- **Auth**: Público
- **Params**: `code` - el ticket_number (ej. "A-014")
- **Responses**:
  - **200 OK**: Ticket encontrado
  - **404 Not Found**: El ticket no existe

#### `GET /api/tickets`
- **Descripción**: Recuperar turno activo por cédula + servicio
- **Auth**: Público
- **Query Params**:
  - `cedula` - citizen_id_number
  - `service_id` - UUID del servicio
- **Responses**:
  - **200 OK**: `{ ticket: {...} }` - el turno activo
  - **404 Not Found**: No hay turno activo para esa cédula+servicio

#### `GET /api/queue`
- **Descripción**: Obtener estado completo de la cola
- **Auth**: Público
- **Query Params**:
  - `service_id` - UUID opcional del servicio
- **Responses**:
  - **200 OK**: Estructura de cola (ver spec queue-management.md)
  - **404 Not Found**: Servicio no existe

#### `GET /api/display`
- **Descripción**: Datos para la pantalla pública
- **Auth**: Público
- **Responses**:
  - **200 OK**: `{ now: {...}, last_called: [...] }`
  - **204 No Content**: No hay turnos en el sistema

### 3. Endpoints de Operador (Requiere Auth/Basic)

#### `POST /api/operator/counters/{id}/call-next`
- **Descripción**: Llamar el siguiente turno en espera
- **Auth**: Operador (PIN o sesión válida)
- **Params**: `id` - ID de la taquilla
- **Responses**:
  - **200 OK**: `{ ticket: {...}, queue: {...} }`
  - **404**: No hay turnos en espera para este servicio
  - **401**: Operador no autenticado

#### `POST /api/operator/tickets/{id}/recall`
- **Descripción**: Re-llamar un turno servido/ausente
- **Auth**: Operador
- **Params**: `id` - ID del ticket
- **Responses**:
  - **200 OK**: `{ ticket: {...} }`
  - **400**: Ticket en estado inválido para recall
  - **401**: Operador no autenticado

#### `POST /api/operator/tickets/{id}/serve`
- **Descripción**: Marcar ticket como atendido
- **Auth**: Operador
- **Params**: `id` - ID del ticket
- **Responses**:
  - **200 OK**: `{ ticket: {...} }`
  - **400**: Ticket en estado inválido
  - **401**: Operador no autenticado

#### `POST /api/operator/tickets/{id}/miss`
- **Descripción**: Marcar ticket como ausente/cancelado
- **Auth**: Operador
- **Params**: `id` - ID del ticket
- **Responses**:
  - **200 OK**: `{ ticket: {...} }`
  - **400**: Ticket en estado inválido
  - **401**: Operador no autenticado

### 4. Endpoints de Tiempo Real

#### `GET /api/events`
- **Descripción**: Suscripción SSE a eventos en tiempo real
- **Auth**: No requerido (conexión pública)
- **Query Params**:
  - `?type=ticket` - filtrar eventos de tickets
  - `?type=queue` - filtrar eventos de cola
  - `?service_id=XXX` - filtrar por servicio
  - `?since=ISO-8601` - solo desde esta marca de tiempo
- **Responses**: Stream SSE (no hay respuesta JSON única, es una conexión persistente)
- **Headers**: `Content-Type: text/event-stream`

### 5. Health & Metrics Endpoints

#### `GET /healthz`
- **Descripción**: Verificar que el proceso está vivo
- **Auth**: No requerido
- **Responses**:
  - **200 OK**: `{"status": "ok"}` - proceso vivo
  - **500**: Proceso unhealthy (aunque alive)

#### `GET /readyz`
- **Descripción**: Verificar que la DB está conectada y seeded
- **Auth**: No requerido
- **Responses**:
  - **200 OK**: `{"status": "ready", "db": "connected", "seed": "applied"}` - listo para recibir peticiones
  - **503**: DB desconectada o seed no aplicado

#### `GET /metrics`
- **Descripción**: Métricas Prometheus para monitoreo
- **Auth**: No requerido
- **Responses**:
  - **200 OK**: Métricas en formato Prometheus
  - **Series temporales esperadas**:
    - `tickets_created_total` - total de tickets creados
    - `tickets_called_total` - total de tickets llamados
    - `tickets_served_total` - total de tickets atendidos
    - `tickets_absent_total` - total de tickets ausentes
    - `wait_minutes_histogram` - histograma de tiempos de espera
    - `queue_waiting_count` - count de turnos waiting por servicio

### 6. Rate Limiting

| Endpoint | Límite | Política |
|----------|--------|----------|
| `POST /api/tickets` | 10 requests/min por IP | Prevenir spam de creación de turnos |
| `GET /api/tickets/{code}` | 60 requests/min por IP | Consulta libre |
| `GET /api/queue` | 30 requests/min por IP | Consultas de cola |
| `GET /api/events` (SSE) | 5 conexiones concurrentes por IP | Prevenir abuse de SSE |
| `/healthz`, `/readyz`, `/metrics` | Sin límite | Health checks deben ser rápidos |

### 7. CORS Configuration

- **Permitidos**: `http://localhost:5173` (Vite dev), `https://gestor-de-turnos-fila-cero.netlify.app` (producción)
- **Métodos**: `GET, POST, PUT, DELETE, OPTIONS`
- **Headers**: `Content-Type, Authorization`
- **Credenciales**: `true` (cuando auth sea implementado)

### 8. Authentication (Fase 2+)

Cuando se implemente autenticación operador:

#### Flujos soportados:
1. **PIN simple**: Operador ingresa PIN de 4 dígitos en la UI
2. **Sesión JWT**: Token Bearer en headers `Authorization: Bearer <token>`
3. **Basic Auth**: Credenciales en header `Authorization: Basic <base64>`

#### Endpoints protegidos requieren:
- `Authorization: Bearer <token>` o `Authorization: Basic credentials`
- Rate limiting más estricto en endpoints de operador
- Log de todas las operaciones de operador en `ticket_events`

## Test Scenarios

1. **Crear turno válido**: `POST /api/tickets` con datos completos → 201
2. **Duplicado**: Crear dos turnos con misma cédula+servicio → 409
3. **Consultar por código**: `GET /api/tickets/A-014` → 200 con datos del ticket
4. **Consultar por cédula**: `GET /api/tickets?cedula=12345678&service_id=UUID` → 200 o 404
5. **Cola vacía**: `call-next` cuando no hay waiting → 404 "No hay turnos en espera"
6. **Health check**: `/healthz` → 200 `{"status":"ok"}`
7. **Ready check**: `/readyz` → 200 `{"status":"ready","db":"connected","seed":"applied"}`
8. ** métricas**: `/metrics` → 200 con series Prometheus
9. **SSE connection**: `/api/events?type=ticket` → conexión persistente con eventos
10. **CORS**: Peticiones desde el frontend Netlify a la API Railway deben funcionar