# Tareas: Gestor de Turnos (Fila Cero) — MVP

## Fase 0 — Documentación y validación
- [x] Extraer y revisar enunciado del reto (PDF/DOCX).
- [x] Definir propuesta OpenSpec (problema, alcance, riesgos, criterios de aceptación).
- [x] Definir diseño end-to-end (frontend, backend, DB gratis, deploy, observabilidad).
- [x] Definir especificaciones por capacidad (escenarios Given/When/Then).
- [x] Preparar README/docs de arquitectura, API, despliegue y observabilidad.
- [x] Crear repo GitHub público y mirror GitLab.
- [x] Realizar commits por hito y push a ambos remotos.
- [x] **Añadir licencia, CODE_OF_CONDUCT, CONTRIBUTING y plantillas GitHub** (mejoras post-comparativa).
- [x] **Aplicar tokens de diseño desde design.md** (colors, typography, spacing, motion).

## Fase 1 — MVP funcional (completado)
### 1.1 Base del proyecto
- [x] Inicializar monorepo/app (`apps/api`, `apps/web`) con TypeScript.
- [x] Crear `docker-compose.yml` (api, web, volumen DB) y `.env.example`.
- [x] Aplicar diseño visual desde `design.md` (tokens colores, tipografía, rounded, spacing).
- [ ] Configurar lint/format/test unitarios (pendiente).

### 1.2 Backend y datos
- [x] Modelar DB base (services, counters, tickets, events, notifications) + migración/seed.
- [x] Implementar seed (≥2 servicios, ≥2 taquillas).
- [x] Implementar `POST /api/tickets` con anti-duplicado cédula+servicio activo.
- [x] Implementar consultas (`GET /api/tickets/{code}`, `/api/tickets/active`, `/api/queue`, `/api/display`).
- [x] Implementar acciones operador (call-next, recall, serve, miss).
- [x] Calcular posición y ETA dinámico.
- [x] Implementar SSE realtime (`/api/events`) con fallback polling.

### 1.3 Tiempo real y notificaciones
- [x] Implementar canal SSE (`/api/events`) + fallback polling.
- [x] Emitir eventos `queue.updated`, `ticket.near`, `ticket.called` (+ ciclo de vida).
- [x] Implementar regla `NOTIFY_NEAR_TURNS` (default 3).
- [x] Registro en DB + envío opcional por webhook/Telegram; si no hay canal externo: marcar `EMITTED`.
- [x] Integrar especifications OpenSpec en `openspec/specs/`.

### 1.4 Frontend
- [x] Vista Ciudadano: crear turno, consultar por código, seguimiento SSE+polling.
- [x] Vista Operador: ver turno en atención y cola, acciones llamar/re-llamar/atender/ausente.
- [x] Vista Pantalla pública: turno actual y últimos llamados.
- [x] Aplicar diseño visual desde `design.md` (sin eyebrow, tokens consistentes).
- [x] Reconexión/actualización (SSE + polling) y consulta por código.

### 1.5 Verificación MVP
- [x] Prueba E2E manual del flujo completo (API smoke test).
- [x] Validar anti-duplicado y recuperación por consulta de código/cédula.
- [x] Build web OK y `npm run build` en ambos apps.
- [ ] Validar `docker compose up --build` en máquina con Docker (config lista; no disponible en este WSL).
- [ ] **Verificar design.md tokens aplicados en la UI desplegada** (Netlify/Railway).

## Fase 2 — Endurecimiento (en progreso)
- [x] CI básico: GitHub Actions + GitLab CI (build API/Web).
- [x] Observabilidad mínima: `/healthz`, `/readyz`, `/metrics`, logs JSON, Sentry por env var (API/Web), guía UptimeRobot/Better Stack.
- [x] Deploy público demo (Netlify web + Railway API) y smoke test.
- [ ] Configurar monitor UptimeRobot/Better Stack en la cuenta del equipo (instrucciones en docs/runbook.md).
- [ ] Configurar `SENTRY_DSN` / `VITE_SENTRY_DSN` en entornos desplegados (cuando exista proyecto Sentry).
- [ ] Migración DB a PostgreSQL/Turso para persistencia productiva.
- [ ] Autenticación básica operador (PIN/usuario) y roles.
- [x] **Aplicar mejoras post-comparativa con developer-roadmap** (licencia, code_of_conduct, contributing, plantillas, OpenSpec specs).

## Fase 3 — Mejoras
- [ ] Multi-sede / multi-oficina.
- [ ] Reportes y analítica de tiempos de espera.
- [ ] Integración SMS/WhatsApp oficial.
- [ ] Accesibilidad WCAG y multi-idioma.
- [ ] Expandir OpenSpec specs (autenticación, reportes, multi-sede).
- [ ] Design system v2 con componentes reutilizables.

## Definición de hecho (DoD)
- Cumple criterios de aceptación del reto.
- Documentación actualizada (README + docs + OpenSpec).
- Demo reproducible localmente con Docker.
- Commits claros y trazables.
- **Licencia y estándares de proyecto aplicados** (MIT, CODE_OF_CONDUCT, CONTRIBUTING).
- **Diseño visual consistente** (tokens design.md aplicados en UI).
- **Especificaciones OpenSpec completas** (specs/ con specs por capacidad).