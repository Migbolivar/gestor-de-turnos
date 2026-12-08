# Observabilidad — Gestor de Turnos

## Objetivos
- Detectar caídas rápido.
- Entender fallos de creación/llamado/notificación de turnos.
- Medir tiempos de espera y operación.

## Logs (estructurados)
Formato JSON (pino), campos mínimos:
- `timestamp`, `level`, `msg`
- `request_id`, `route`, `method`, `status_code`, `latency_ms`
- `ticket_id` / `ticket_number` (cuando aplique)
- `service_id`, `counter_id`
- `error_code`, `error_message` (sin PII sensible)

Reglas:
- No loguear tokens/secretos.
- PII mínima (evitar contacto completo en logs; enmascarar si se registra).

## Health checks
- `GET /healthz`: proceso vivo (liveness).
- `GET /readyz`: dependencias listas (DB + seed/migraciones).

## Métricas (Prometheus `/metrics`)
Mínimas:
- `tickets_created_total{service}`
- `tickets_called_total{service,counter}`
- `tickets_served_total{service,counter}`
- `tickets_absent_total{service,counter}`
- `tickets_wait_minutes` (histogram)
- `notifications_sent_total{type,channel}`
- `http_requests_total{route,method,status}`

## Trazas (opcional, free)
- OpenTelemetry SDK.
- Export OTLP a Grafana Cloud (free tier) o collector local.

## Sentry (errores) — implementado por env var
- API: definir `SENTRY_DSN` (runtime). Activa captura de excepciones en Fastify.
- Web: definir `VITE_SENTRY_DSN` **al momento del build** (Vite lo incrusta). Requiere rebuild para activarlo/desactivarlo.
- Sin DSN, la app funciona igual (Sentry queda desactivado).

## Monitoreo de uptime (configurar en servicio externo)
### Opción A: UptimeRobot (free)
1. Crear monitor tipo **HTTP(s)**.
2. URL: `https://<TU-API>/healthz`
3. Intervalo: 5 min (free).
4. Alerta por email/Telegram/Slack cuando no retorne 200.

### Opción B: Better Stack Uptime (free tier)
1. Crear monitor HTTP para `https://<TU-API>/healthz`.
2. (Opcional) segundo monitor para la web: `https://<TU-WEB>/`.
3. Configurar canal de alerta (email/Slack).

### Umbrales sugeridos
- API down > 2 min
- tasa 5xx > 5% por 5 min
- fallos de notificación consecutivos

## Dashboards (mínimo)
- Turnos creados vs atendidos por hora.
- Tiempo de espera promedio por servicio.
- Turnos ausentes.
- Errores 4xx/5xx.

## Verificación post-deploy
1. `/healthz` = 200
2. `/readyz` = 200
3. Crear turno de prueba
4. Llamar turno desde operador
5. Confirmar evento tiempo real + notificación
6. Revisar log con `request_id`
