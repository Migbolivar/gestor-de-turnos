# Observabilidad — Gestor de Turnos

## Objetivos
- Detectar caídas rápido.
- Entender fallos de creación/llamado/notificación de turnos.
- Medir tiempos de espera y operación.

## Logs (estructurados)
Formato JSON (pino). Se emite una línea por petición completada desde el hook `onResponse`,
con campos en `snake_case`:

- `timestamp`, `level`, `msg` (`http_request`)
- `request_id`: se reutiliza `x-request-id` del cliente o se genera un UUID
- `trace_id`: W3C `traceparent` entrante o generado
- `method`, `route`, `status_code`, `latency_ms`
- `ticket_id` / `ticket_number` (cuando aplique)
- `service_id`, `counter_id`
- `error_code`, `error_message` (sin PII sensible)

Niveles según el resultado: `info` (2xx/3xx), `warn` (4xx), `error` (5xx).
El handler de errores añade `error_code` y `error_message` al log del fallo.

Reglas:
- No loguear tokens/secretos.
- PII mínima (evitar contacto completo en logs; enmascarar si se registra).

Correlación:
- La API responde siempre con `x-request-id` y `traceparent`
  (`00-<trace_id>-<span_id>-01`), de modo que web, API y logs comparten
  el mismo identificador de petición.

## Health checks
- `GET /healthz`: proceso vivo (liveness). `200 {"status":"ok"}`.
- `GET /readyz`: dependencias listas (DB + seed). Ejecuta `SELECT 1` y comprueba
  que haya servicios activos. Devuelve `200 {"status":"ready","db":true,"services":2}`
  o `503 {"status":"not_ready",...}`. Usarlo en el load balancer/orquestador.

## Métricas (Prometheus `/metrics`)
`GET /metrics` devuelve `text/plain; version=0.0.4; charset=utf-8` con el registro
en proceso (contadores/histogramas) más gauges calculados desde SQLite en cada scrape.

### Contadores
| Métrica | Labels | Descripción |
|---|---|---|
| `http_requests_total` | `method`, `route`, `status` | Peticiones HTTP completadas |
| `tickets_created_total` | `service` | Turnos creados |
| `tickets_called_total` | `service`, `counter` | Turnos llamados a taquilla |
| `tickets_served_total` | `service`, `counter` | Turnos atendidos |
| `tickets_absent_total` | `service`, `counter` | Turnos marcados ausentes |
| `notifications_sent_total` | `type`, `channel` | Notificaciones entregadas (SENT/EMITTED) |
| `notifications_failed_total` | `type`, `channel` | Notificaciones fallidas |

### Histogramas
| Métrica | Labels | Buckets | Descripción |
|---|---|---|---|
| `http_request_duration_seconds` | `method`, `route` | 5 ms … 2.5 s | Latencia de peticiones HTTP |
| `tickets_wait_minutes` | `service` | 1, 2, 5, 10, 15, 30, 60 min | Espera hasta el llamado |

### Gauges (calculados en el scrape)
| Métrica | Labels | Descripción |
|---|---|---|
| `tickets_total` | — | Turnos almacenados |
| `tickets_waiting` | — | Turnos en `WAITING`/`NEAR` |
| `tickets_called` | — | Turnos en `CALLED` |
| `tickets_served` | — | Turnos en `SERVED` |
| `tickets_absent` | — | Turnos en `ABSENT` |
| `queue_length` | `service` | Turnos esperando por servicio |
| `queue_oldest_wait_minutes` | `service` | Antigüedad del turno más antiguo en cola |

Notas:
- `service` usa el id (`svc_info`, `svc_docs`) y `counter` el nombre de la taquilla,
  igual que la API y los logs, para poder correlacionar.
- `route` es el patrón de ruta (`/api/tickets/:ticketNumber`, `unmatched` si no hay
  match), no la URL: mantiene la cardinalidad acotada.
- Los contadores viven en memoria y se reinician con el proceso; Prometheus los trata
  como resets y `rate()`/`increase()` siguen siendo correctos.

## SLOs y umbrales de alerta
| Señal | Objetivo | Alerta |
|---|---|---|
| Disponibilidad | 99.5% mensual | `/healthz` o `/readyz` fallando > 2 min |
| Latencia API p95 | < 250 ms | p95 > 250 ms durante 5 min |
| Tasa 5xx | < 1% | > 5% durante 5 min |
| Cola | < 30 min de espera | `queue_oldest_wait_minutes > 30` durante 10 min |
| Notificaciones | < 5% fallos | ratio de fallos > 5% durante 15 min |

## Scrape de Prometheus
```yaml
scrape_configs:
  - job_name: gestor-de-turnos-api
    metrics_path: /metrics
    static_configs:
      - targets: ["api:3001"]   # ajustar host/puerto
```

## Reglas de alerta (ejemplo)
```yaml
groups:
  - name: gestor-de-turnos
    rules:
      - alert: ApiDown
        expr: up{job="gestor-de-turnos-api"} == 0
        for: 2m
        labels: { severity: critical }
        annotations:
          summary: "API caída o inalcanzable"

      - alert: High5xxRate
        expr: |
          sum(rate(http_requests_total{status=~"5.."}[5m]))
            / sum(rate(http_requests_total[5m])) > 0.05
        for: 5m
        labels: { severity: critical }
        annotations:
          summary: "Más del 5% de peticiones con 5xx"

      - alert: ApiLatencyP95High
        expr: |
          histogram_quantile(0.95,
            sum(rate(http_request_duration_seconds_bucket[5m])) by (le)) > 0.25
        for: 5m
        labels: { severity: warning }
        annotations:
          summary: "Latencia p95 por encima de 250 ms"

      - alert: QueueOldestWaitHigh
        expr: max(queue_oldest_wait_minutes) > 30
        for: 10m
        labels: { severity: warning }
        annotations:
          summary: "Hay un turno esperando más de 30 minutos"

      - alert: NotificationFailures
        expr: |
          sum(rate(notifications_failed_total[15m]))
            / (sum(rate(notifications_sent_total[15m]))
               + sum(rate(notifications_failed_total[15m]))) > 0.05
        for: 15m
        labels: { severity: warning }
        annotations:
          summary: "Más del 5% de notificaciones fallidas"
```

## Trazas (opcional)
- La API propaga un contexto W3C mínimo: acepta `traceparent`, genera `trace_id`/`span_id`
  si falta y devuelve `traceparent` en la respuesta. Los logs incluyen `trace_id`.
- Para trazas completas, añadir OpenTelemetry SDK + export OTLP a Grafana Cloud (free)
  o a un collector local; el `trace_id` ya emitido sirve como punto de unión.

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

## Dashboards (mínimo)
- Turnos creados vs atendidos por hora:
  `sum(increase(tickets_created_total[1h])) by (service)` /
  `sum(increase(tickets_served_total[1h])) by (service)`.
- Tiempo de espera promedio por servicio:
  `sum(rate(tickets_wait_minutes_sum[5m])) by (service)`
  `/ sum(rate(tickets_wait_minutes_count[5m])) by (service)`.
- Turnos ausentes: `sum(increase(tickets_absent_total[1h])) by (service)`.
- Errores 4xx/5xx: `sum(rate(http_requests_total{status=~"4.."}[5m]))` y `{status=~"5.."}`.
- Profundidad de cola: `queue_length` y `queue_oldest_wait_minutes` por `service`.

## Verificación post-deploy
1. `/healthz` = 200
2. `/readyz` = 200
3. `/metrics` = 200 y contiene `http_requests_total` y los gauges de cola
4. Crear turno de prueba
5. Llamar turno desde operador
6. Confirmar evento tiempo real + notificación
7. Revisar log con `request_id` / `trace_id`
