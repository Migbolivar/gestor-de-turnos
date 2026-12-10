# API — Gestor de Turnos

Base URL local: `http://localhost:3000`

## Convenciones
- JSON request/response.
- Errores: `{ "error": { "code": "...", "message": "..." } }`
- Estados: `WAITING`, `NEAR`, `CALLED`, `SERVED`, `ABSENT`, `CANCELLED`.
- **Número de turno**: formato `A-X7K-042` (código servicio - 3 chars aleatorios - secuencia 3 dígitos). No secuencial puro.
- **PIN de verificación**: 6 dígitos devuelto solo en `POST /api/tickets` (201). Requerido para `GET /api/tickets/active` y opcional para `GET /api/tickets/{ticketNumber}`.

## Formas de respuesta (C-02: control de PII)

### Forma Pública (`TicketPublic`) — sin PII
Usada en: `GET /api/queue`, `GET /api/tickets/active` con PIN incorrecto, 409 duplicado.
```json
{
  "ticketNumber": "A-X7K-042",
  "status": "WAITING",
  "service": {"id":"svc_info","code":"A","name":"Información General"},
  "counter": {"id":"ctr_1","name":"Taquilla 1"},
  "position": 5,
  "peopleAhead": 4,
  "etaMinutes": 20,
  "createdAt": "2026-01-15T10:30:00.000Z",
  "calledAt": null,
  "servedAt": null,
  "updatedAt": "2026-01-15T10:30:00.000Z"
}
```

### Forma Operador (`TicketOperator`) — con PII
Usada en: `POST /api/tickets` (201), `GET /api/operator/queue`, `GET /api/tickets/{ticketNumber}` sin PIN o con PIN correcto, `GET /api/tickets/active` con PIN correcto.
```json
{
  "id": "uuid",
  "ticketNumber": "A-X7K-042",
  "status": "WAITING",
  "citizenIdNumber": "V-12345678",
  "citizenName": "Juan Pérez",
  "contact": "juan@email.com",
  "service": {"id":"svc_info","code":"A","name":"Información General"},
  "counter": {"id":"ctr_1","name":"Taquilla 1"},
  "position": 5,
  "peopleAhead": 4,
  "etaMinutes": 20,
  "createdAt": "2026-01-15T10:30:00.000Z",
  "calledAt": null,
  "servedAt": null,
  "updatedAt": "2026-01-15T10:30:00.000Z"
}
```

## Endpoints

### Servicios
- `GET /api/services` — Lista servicios activos.

### Turnos (ciudadano)
- `POST /api/tickets` — Crea turno.
  - Body:
    ```json
    {
      "serviceId": "svc_info",
      "citizenIdNumber": "V-12345678",
      "citizenName": "Juan Pérez",
      "contact": "juan@email.com"
    }
    ```
  - 201: `{ "ticket": <TicketOperator>, "lookupPin": "123456" }` — PIN de 6 dígitos (solo una vez).
  - 409: turno activo duplicado → devuelve `TicketPublic` (sin PII).
  - 400: validación fallida (`VALIDATION_ERROR`).

- `GET /api/tickets/{ticketNumber}` — Consulta estado.
  - Query opcional: `pin` (6 dígitos).
    - Sin PIN → `TicketOperator` (compatibilidad operador).
    - PIN correcto → `TicketOperator`.
    - PIN incorrecto → `TicketPublic`.
  - 404: `TICKET_NOT_FOUND`.

- `GET /api/tickets/active?citizenIdNumber=V-12345678&serviceId=svc_info&pin=123456` — Recupera turno activo.
  - **PIN obligatorio** (query param `pin`).
  - PIN correcto → `TicketOperator`.
  - PIN incorrecto → `TicketPublic`.
  - 400: `VALIDATION_ERROR` (PIN faltante).
  - 404: `TICKET_NOT_FOUND`.

### Cola y pantalla
- `GET /api/queue?serviceId=svc_info` — Cola **pública** (forma `TicketPublic`, sin PII).
- `GET /api/operator/queue?serviceId=svc_info` — Cola **operador** (forma `TicketOperator`, con PII). **Requiere autenticación** (Bearer `OPERATOR_TOKEN`).
- `GET /api/display` — Últimos turnos llamados y taquilla (pantalla pública, sin PII).

### Operador (requieren `Authorization: Bearer <OPERATOR_TOKEN>` o `x-operator-token`)
- `POST /api/operator/counters/{counterId}/call-next` — Llama siguiente turno.
- `POST /api/operator/tickets/{ticketNumber}/recall` — Re-llama turno.
- `POST /api/operator/tickets/{ticketNumber}/serve` — Marca atendido.
- `POST /api/operator/tickets/{ticketNumber}/miss` — Marca ausente/cancelado.

### Tiempo real
- `GET /api/events` (SSE) — Eventos: `queue.updated`, `ticket.near`, `ticket.called`, `ticket.recalled`, `ticket.served`, `ticket.missed`, `ticket.created`.

### Salud y observabilidad
- `GET /healthz` — Liveness.
- `GET /readyz` — Readiness (DB/seed OK).
- `GET /metrics` — Métricas Prometheus (público, sin auth).

## Códigos de error
- `VALIDATION_ERROR` (400) — Payload inválido o PIN faltante.
- `TICKET_NOT_FOUND` (404) — Turno no existe.
- `ACTIVE_TICKET_EXISTS` (409) — Duplicado (respuesta incluye ticket en forma pública).
- `COUNTER_BUSY` (409) — Taquilla ya tiene turno en atención.
- `NO_TICKETS_IN_QUEUE` (409) — Cola vacía.
- `INVALID_STATE` (409) — Transición de estado inválida.
- `UNAUTHORIZED` (401) — Token de operador faltante o incorrecto (fail closed si no configurado).
- `INTERNAL_ERROR` (500) — Error interno.

## Seguridad (MVP + fixes)
- C-01: Autenticación operador con `OPERATOR_TOKEN` (fail closed, timing-safe, sin logs de credencial).
- C-02: Control de PII — cola pública sin PII, PIN de propiedad para consultas ciudadanas, numeración no secuencial.
- A-01: CORS con allowlist explícita (no wildcard en producción).
- A-02: Rate limit 60 req/min por IP en rutas públicas de escritura/consulta.
- M-01: Validación estricta (cédula VE, ticketNumber pattern, serviceId slug, PIN 6 dígitos).
- M-02..M-05, B-01..B-04: Headers de seguridad, Docker hardening, error handling, etc.