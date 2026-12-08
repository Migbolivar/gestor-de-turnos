# Tareas: Gestor de Turnos (Fila Cero) — MVP

## Fase 0 — Documentación y validación
- [x] Extraer y revisar enunciado del reto (PDF/DOCX).
- [x] Definir propuesta OpenSpec (problema, alcance, riesgos, criterios de aceptación).
- [x] Definir diseño end-to-end (frontend, backend, DB gratis, deploy, observabilidad).
- [x] Definir especificaciones por capacidad (escenarios Given/When/Then).
- [x] Preparar README/docs de arquitectura, API, despliegue y observabilidad.
- [x] Crear repo GitHub público y mirror GitLab.
- [x] Realizar commits por hito y push a ambos remotos.

## Fase 1 — MVP funcional (completado)
### 1.1 Base del proyecto
- [x] Inicializar monorepo/app (`apps/api`, `apps/web`) con TypeScript.
- [x] Crear `docker-compose.yml` (api, web, volumen DB) y `.env.example`.
- [ ] Configurar lint/format/test unitarios (pendiente).

### 1.2 Backend y datos
- [x] Modelar DB base (services, counters, tickets, events, notifications) + migración/seed.
- [x] Implementar seed (≥2 servicios, ≥2 taquillas).
- [x] Implementar `POST /api/tickets` con anti-duplicado cédula+servicio activo.
- [x] Implementar consultas (`GET /api/tickets/{code}`, `/api/tickets/active`, `/api/queue`, `/api/display`).
- [x] Implementar acciones operador (call-next, recall, serve, miss).
- [x] Calcular posición y ETA dinámico.

### 1.3 Tiempo real y notificaciones
- [x] Implementar canal SSE (`/api/events`) + fallback polling.
- [x] Emitir eventos `queue.updated`, `ticket.near`, `ticket.called` (+ ciclo de vida).
- [x] Implementar regla N turnos antes (`NOTIFY_NEAR_TURNS`, default 3).
- [x] Implementar adaptador webhook/Telegram (configurable por env vars).

### 1.4 Frontend
- [x] Vista Ciudadano: solicitud + seguimiento de turno.
- [x] Vista Operador: llamar/re-llamar/atender/ausente.
- [x] Vista Pantalla pública: últimos llamados y taquilla.
- [x] Reconexión/actualización (SSE + polling) y consulta por código.

### 1.5 Verificación MVP
- [x] Prueba E2E manual del flujo completo (API smoke test).
- [x] Validar anti-duplicado y recuperación por consulta de código/cédula.
- [ ] Validar `docker compose up --build` en máquina con Docker (config lista; no disponible en este WSL).

## Fase 2 — Endurecimiento (en progreso)
- [x] CI básico: GitHub Actions + GitLab CI (build API/Web).
- [x] Observabilidad mínima: `/healthz`, `/readyz`, `/metrics`, logs JSON, Sentry por env var (API/Web), guía UptimeRobot/Better Stack.
- [x] Deploy público demo (Netlify web + Railway API) y smoke test.
- [ ] Configurar monitor UptimeRobot/Better Stack en la cuenta del equipo (instrucciones en docs/runbook.md).
- [ ] Configurar `SENTRY_DSN` / `VITE_SENTRY_DSN` en entornos desplegados (cuando exista proyecto Sentry).
- [ ] Migración DB a PostgreSQL/Turso para persistencia productiva.
- [ ] Autenticación básica operador (PIN/usuario) y roles.

## Fase 3 — Mejoras
- [ ] Multi-sede / multi-oficina.
- [ ] Reportes y analítica de tiempos de espera.
- [ ] Integración SMS/WhatsApp oficial.
- [ ] Accesibilidad WCAG y multi-idioma.

## Definición de hecho (DoD)
- Cumple criterios de aceptación del reto.
- Documentación actualizada (README + docs + OpenSpec).
- Demo reproducible localmente con Docker.
- Commits claros y trazables.
