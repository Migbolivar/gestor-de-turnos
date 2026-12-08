# Diseño: Gestor de Turnos (Fila Cero) — MVP

## 1. Arquitectura (alto nivel)
Solución web de 3 capas, simple y desplegable gratis:

- **Frontend (React + Vite + TypeScript):**
  - Vista Ciudadano: solicitar turno y seguimiento.
  - Vista Operador: gestión de cola por servicio/taquilla.
  - Vista Pantalla Pública: últimos turnos llamados.
- **Backend (Node.js + TypeScript + Fastify/Express):**
  - API REST (comandos/consultas).
  - Canal tiempo real: SSE (simple) o Socket.IO (bidireccional) con fallback a polling.
  - Motor de reglas: anti-duplicado, transición de estados, cálculo ETA, notificaciones.
- **Base de datos (gratis):**
  - MVP/local/docker: **SQLite** (archivo persistente en volumen).
  - Producción gratis: **Turso (libSQL)** o **Neon Postgres** (según preferencia).

```text
[Ciudadano/Operador/Pantalla]
        |  HTTPS (REST) + SSE/WS
        v
   [API Gestor de Turnos]
        |  SQL
        v
 [SQLite / Turso / Neon]
        |
        +--> [Webhook/Telegram/Email] (notificación simulada/integrada)
```

## 2. Modelo de datos (mínimo)
- **services**: id, code (A/B), name, active, avg_service_minutes.
- **counters**: id, name, service_id, active.
- **tickets**:
  - id (uuid), service_id, counter_id (nullable)
  - ticket_number (ej. A-014), citizen_id_number, citizen_name, contact
  - status (`WAITING|NEAR|CALLED|SERVED|ABSENT|CANCELLED`)
  - position_snapshot, eta_minutes_snapshot
  - created_at, called_at, served_at, updated_at
- **ticket_events** (auditoría): id, ticket_id, event_type, payload, created_at.
- **notifications**: id, ticket_id, channel, type (`NEAR`, `CALLED`), status, sent_at.

**Anti-duplicado:** índice/constraint lógico por `citizen_id_number + service_id` con estados activos (`WAITING, NEAR, CALLED`).

## 3. Máquina de estados del turno
```text
          crear
            |
            v
        [En espera] --(faltan N)--> [Próximo] --(llamar)--> [En atención]
            |                          |                        |      \
            |                          |                        |       \--(ausente)--> [Ausente]
            |                          |                        \--(atendido)--> [Atendido]
            \--------------------------(llamar directo)----------/
```
- **Re-llamar:** mantiene/retorna a `En atención` y reemite notificación.
- **Ausente/cancelar:** estado terminal para el turno activo.

## 4. API (borrador)
- `POST /api/tickets` — crear turno (service_id, cedula, nombre, contacto).
- `GET /api/tickets/{code}` — consultar turno por código.
- `GET /api/tickets?cedula=...&service_id=...` — recuperar turno activo.
- `GET /api/queue?service_id=...` — estado de cola.
- `GET /api/display` — últimos llamados/pantalla pública.
- `POST /api/operator/counters/{id}/call-next` — llamar siguiente.
- `POST /api/operator/tickets/{id}/recall` — re-llamar.
- `POST /api/operator/tickets/{id}/serve` — marcar atendido.
- `POST /api/operator/tickets/{id}/miss` — marcar ausente/cancelar.
- `GET /api/events` (SSE) / `ws` — eventos en tiempo real.
- `GET /healthz`, `GET /readyz`, `GET /metrics`.

## 5. Tiempo real y notificaciones
- Evento de dominio al cambiar cola/turno:
  - `queue.updated` (refresca monitores).
  - `ticket.near` (faltan N turnos).
  - `ticket.called` (turno exacto + taquilla).
- Entrega:
  - **Web:** push inmediato (SSE/Socket.IO); fallback polling cada 10-15s.
  - **Externa (simulada/integrable):** webhook HTTP; adaptador Telegram Bot API/correo.
- Umbral configurable: `NOTIFY_NEAR_TURNS=3`.

## 6. Cálculo de ETA
- `ETA = personas_delante * promedio_atencion_servicio`.
- `promedio_atencion_servicio`: promedio móvil de últimos K tickets atendidos (fallback al valor seed `avg_service_minutes`).
- Se muestra como estimado (no compromiso exacto).

## 7. Frontend (pantallas)
- **Ciudadano:** formulario simple (servicio, cédula, nombre, contacto) + tarjeta de estado (mi código, turno actual, faltan, ETA, estado).
- **Operador:** selector de taquilla/servicio, botón grande “Llamar siguiente”, lista de espera, acciones Re-llamar/Atendido/Ausente.
- **Pantalla pública:** turno grande en atención + últimos llamados + taquilla.
- UX para baja alfabetización digital: lenguaje claro, contraste alto, botones grandes, feedback visible.

## 8. Resiliencia y reconexión
- El enlace del ticket (`/t/A-014` o token) permite recuperar estado.
- Búsqueda por cédula+servicio devuelve turno activo.
- Al reconectar, cliente re-sincroniza estado vía `GET` y reabre SSE/WS.
- Operaciones de operador idempotentes (evitar doble avance por doble click).

## 9. Seguridad mínima (MVP)
- Validación de entrada (cedula/nombre/servicio).
- Rate limit básico en creación de turnos.
- CORS restringido a dominios del frontend.
- No exponer secretos; `.env.example`.
- PII mínima (solo datos necesarios).

## 10. Deploy y producción (todo gratis)
- **Local/entregable:** Docker Compose (`api`, `web`, volumen SQLite) + seed automático.
- **Producción:**
  - Frontend: Vercel / Cloudflare Pages (free).
  - Backend: Render / Fly.io / Koyeb (free tier).
  - DB: Turso o Neon (free tier); SQLite para demo local.
  - CI/CD: GitHub Actions (build/test/lint, deploy).
  - Mirror GitLab: push espejo para cumplir enunciado.

## 11. Observabilidad
- **Logs:** JSON estructurado (pino), con `request_id`, `ticket_id`, `service_id`, `counter_id`.
- **Health:** `/healthz` (proceso vivo), `/readyz` (DB conectada/seed ok).
- **Métricas:** `/metrics` Prometheus (tickets_created_total, tickets_called_total, tickets_served_total, tickets_absent_total, wait_minutes_histogram).
- **Errores:** Sentry (free tier).
- **Disponibilidad:** UptimeRobot/Better Stack (free) monitorizando `/healthz`.
- **Trazas (opcional):** OpenTelemetry export OTLP (Grafana Cloud free).

## 12. Evolución
- Fase 1 (hackatón): MVP completo + docker compose + docs.
- Fase 2: auth operador, multi-sede, reportes.
- Fase 3: SMS/WhatsApp oficial, accesibilidad avanzada, analítica.
