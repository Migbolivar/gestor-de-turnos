# API (borrador) — Gestor de Turnos

Base URL local: `http://localhost:3000`

## Convenciones
- JSON request/response.
- Errores: `{ "error": { "code": "...", "message": "..." } }`
- Estados: `WAITING`, `NEAR`, `CALLED`, `SERVED`, `ABSENT`, `CANCELLED`.

## Endpoints

### Servicios
- `GET /api/services`
  - Lista servicios activos.

### Turnos (ciudadano)
- `POST /api/tickets`
  - Crea turno.
  - Body:
    ```json
    {
      "serviceId": "svc_1",
      "citizenIdNumber": "V-12345678",
      "citizenName": "Maria Perez",
      "contact": "telegram:@maria"
    }
    ```
  - 201:
    ```json
    {
      "ticketNumber": "A-014",
      "status": "WAITING",
      "position": 5,
      "etaMinutes": 25,
      "service": {"code":"A","name":"Información General"}
    }
    ```
  - 409: turno activo duplicado (incluye ticket existente).

- `GET /api/tickets/{ticketNumber}`
  - Consulta estado del turno.

- `GET /api/tickets/active?citizenIdNumber=V-12345678&serviceId=svc_1`
  - Recupera turno activo por cédula y servicio.

### Cola y pantalla
- `GET /api/queue?serviceId=svc_1`
  - Cola actual y turno en atención.
- `GET /api/display`
  - Últimos turnos llamados y taquilla (pantalla pública).

### Operador
- `POST /api/operator/counters/{counterId}/call-next`
  - Llama siguiente turno del servicio de la taquilla.
- `POST /api/operator/tickets/{ticketNumber}/recall`
  - Re-llama turno.
- `POST /api/operator/tickets/{ticketNumber}/serve`
  - Marca atendido.
- `POST /api/operator/tickets/{ticketNumber}/miss`
  - Marca ausente/cancelado.

### Tiempo real
- `GET /api/events` (SSE)
  - Eventos: `queue.updated`, `ticket.near`, `ticket.called`.

### Salud y observabilidad
- `GET /healthz` — liveness.
- `GET /readyz` — readiness (DB/seed OK).
- `GET /metrics` — métricas Prometheus.

## Códigos de error (ejemplos)
- `VALIDATION_ERROR` (400)
- `TICKET_NOT_FOUND` (404)
- `ACTIVE_TICKET_EXISTS` (409)
- `NO_TICKETS_IN_QUEUE` (409)
- `INTERNAL_ERROR` (500)

## Seguridad mínima (MVP)
- Validación de payload.
- Rate limit en `POST /api/tickets`.
- CORS restringido.
- Sin PII sensible innecesaria en logs.
