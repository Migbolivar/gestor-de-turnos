# Tareas: Gestor de Turnos (Fila Cero) — MVP

> Estado actual: **fase de documentación/OpenSpec solamente** (no implementación de código en esta entrega).

## Fase 0 — Documentación y validación (actual)
- [x] Extraer y revisar enunciado del reto (PDF/DOCX).
- [x] Definir propuesta OpenSpec (problema, alcance, riesgos, criterios de aceptación).
- [x] Definir diseño end-to-end (frontend, backend, DB gratis, deploy, observabilidad).
- [x] Definir especificaciones por capacidad (escenarios Given/When/Then).
- [x] Preparar README/docs de arquitectura, API, despliegue y observabilidad.
- [ ] Crear repo GitHub público y mirror GitLab.
- [ ] Realizar commits por hito y push a ambos remotos.

## Fase 1 — MVP funcional (en progreso)
### 1.1 Base del proyecto
- [x] Inicializar monorepo/app (`apps/api`, `apps/web`) con TypeScript.
- [ ] Configurar lint/format/test básico y scripts.
- [x] Crear `docker-compose.yml` (api, web, volumen DB) y `.env.example` real.

### 1.2 Backend y datos
- [x] Modelar DB base (services, counters, tickets, events, notifications) + migración inicial.
- [x] Implementar seed (≥2 servicios, ≥2 taquillas).
- [x] Implementar `POST /api/tickets` con anti-duplicado cédula+servicio activo.
- [x] Implementar consultas de ticket/cola/pantalla (`GET /api/tickets/{code}`, `/api/queue`, `/api/display`, `/api/tickets/active`).
- [x] Implementar acciones operador (call-next, recall, serve, miss).
- [x] Calcular posición y ETA dinámico.
- [ ] Implementar `POST /api/tickets` con anti-duplicado cédula+servicio activo.
- [ ] Implementar consultas de ticket/cola/pantalla (`GET /api/tickets/{code}`, `/api/queue`, `/api/display`).
- [ ] Implementar acciones operador (call-next, recall, serve, miss).
- [ ] Calcular posición y ETA dinámico.

### 1.3 Tiempo real y notificaciones
- [x] Implementar canal SSE (`/api/events`) + fallback polling (GET endpoints).
- [x] Emitir eventos `queue.updated`, `ticket.near`, `ticket.called` (y eventos de ciclo de vida).
- [x] Implementar regla N turnos antes (`NOTIFY_NEAR_TURNS`, default 3).
- [x] Implementar adaptador webhook/Telegram (configurable por env vars).

### 1.4 Frontend
- [x] Vista Ciudadano: solicitud + seguimiento de turno.
- [x] Vista Operador: llamar/re-llamar/atender/ausente.
- [x] Vista Pantalla pública: últimos llamados y taquilla.
- [x] Manejo de reconexión/actualización (SSE + polling fallback) y consulta por código.

### 1.5 Verificación MVP
- [x] Prueba E2E manual del flujo completo (API smoke test: crear, duplicado, consultar, llamar, re-llamar, atender, ausente, display, métricas).
- [x] Validar anti-duplicado y recuperación por consulta de código/cédula.
- [ ] Validar `docker compose up --build` en entorno con Docker (no disponible en este WSL; config lista).

## Fase 2 — Hardening y producción
- [ ] Autenticación básica operador (PIN/usuario) y roles.
- [ ] Rate limiting y validaciones reforzadas.
- [ ] Persistencia productiva en Turso/Neon + migraciones CI.
- [ ] CI/CD GitHub Actions (build/test/deploy).
- [ ] Configurar Sentry, UptimeRobot/Better Stack, métricas/dashboards.
- [ ] Runbook de incidentes y rollback.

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
