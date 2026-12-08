# Arquitectura — Gestor de Turnos

## Vista general
```text
+--------------------+      +---------------------------+      +-------------------+
| Ciudadano (Web)    | ---> |                           | ---> | SQLite / Turso /  |
| Operador (Web)     | ---> | API Gestor de Turnos      |      | Neon (DB)         |
| Pantalla Pública   | <--- | REST + SSE/WS + Reglas    | <--- |                   |
+--------------------+      +-------------+-------------+      +-------------------+
                                          |
                                          +--> Webhook / Telegram / Email (notificaciones)
```

## Componentes
- **Frontend Web (React + Vite):**
  - `/` solicitud y seguimiento ciudadano.
  - `/operador` panel de taquilla.
  - `/pantalla` vista pública.
- **Backend API (Node + TS):**
  - Gestión de turnos y cola.
  - Cálculo de posición/ETA.
  - Emisión de eventos en tiempo real.
  - Adaptadores de notificación.
- **DB:** persistencia de servicios, taquillas, tickets, eventos y notificaciones.

## Modelo de datos (MVP)
- `services(id, code, name, active, avg_service_minutes)`
- `counters(id, name, service_id, active)`
- `tickets(id, service_id, counter_id, ticket_number, citizen_id_number, citizen_name, contact, status, position_snapshot, eta_minutes_snapshot, created_at, called_at, served_at, updated_at)`
- `ticket_events(id, ticket_id, event_type, payload, created_at)`
- `notifications(id, ticket_id, channel, type, status, sent_at)`

## Flujo de estados
```text
[En espera] --(faltan N)--> [Próximo] --(llamar)--> [En atención] --(atendido)--> [Atendido]
     \                         /                        \
      \----(llamar directo)---/                          \--(ausente)--> [Ausente]

[En atención] --(re-llamar)--> [En atención]
```

## Reglas clave
- Código único por servicio (ej. `A-014`).
- No duplicar turno activo por `cédula + servicio`.
- ETA = `personas_delante * promedio_atención_servicio` (estimado).
- Notificación `NEAR` al faltar `N` turnos (default 3).
- Notificación `CALLED` al llamar turno, incluye taquilla.

## Tiempo real
- Canal principal: SSE (`/api/events`) o Socket.IO.
- Fallback: polling cada 10-15s.
- Eventos: `queue.updated`, `ticket.near`, `ticket.called`.

## Resiliencia
- Recuperación por código/enlace (`/t/{ticket}`) o cédula+servicio.
- Re-sincronización al reconectar (GET + re-suscripción).
- Idempotencia en acciones de operador.
