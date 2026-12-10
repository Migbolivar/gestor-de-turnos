# Gestor de Turnos (Fila Cero)

Sistema digital de gestión de turnos para atención ciudadana. Permite solicitar turnos, visualizar el avance de la cola en tiempo real y recibir notificaciones cuando el turno se aproxima.

> **Estado del repo:** MVP funcional implementado + demo desplegado + CI + observabilidad mínima (Sentry por env var, health/metrics, guía uptime). Pendiente: validación final de `docker compose up --build` en una máquina con Docker y guion/demo 3-5 min.

## Enlaces
- GitHub (principal): https://github.com/Migbolivar/gestor-de-turnos
- GitLab (mirror): https://gitlab.com/Migbolivar/gestor-de-turnos
- Demo Web (Netlify): https://gestor-de-turnos-fila-cero.netlify.app
- Demo API (Railway): https://gestor-de-turnos-production-ca4c0202.up.railway.app
- Health API: https://gestor-de-turnos-production-ca4c0202.up.railway.app/healthz

## El problema
En oficinas de atención ciudadana, las filas manuales obligan a las personas a esperar físicamente por horas, generando aglomeraciones y mala experiencia. Este proyecto propone una alternativa digital con trazabilidad, tiempo real y notificaciones.

## Solución (MVP)
- Solicitud de turno por servicio con datos mínimos (cédula, nombre, contacto).
- Código único de turno (ej. `A-014`), posición y ETA estimado.
- Monitor en tiempo real para ciudadano y pantalla pública.
- Notificación cuando faltan N turnos y cuando el turno es llamado (taquilla).
- Panel operador: llamar siguiente, re-llamar, atendido, ausente.
- Recuperación de estado por enlace/cédula ante pérdida de conexión.

## Stack objetivo (100% gratis)
| Capa | Tecnología | Opción gratis |
|---|---|---|
| Frontend | React + Vite + TypeScript | Vercel / Cloudflare Pages / Netlify |
| Backend | Node.js + TypeScript + Fastify/Express | Render / Fly.io / Koyeb (free tier) |
| Tiempo real | SSE o Socket.IO + fallback polling | Incluido en backend |
| DB local/MVP | SQLite (docker volume) | Gratis, sin costo |
| DB producción | Turso (libSQL) o Neon Postgres | Free tier |
| CI/CD | GitHub Actions | Free tier |
| Observabilidad | Logs JSON (pino), `/healthz`, `/metrics`, Sentry, UptimeRobot | Free tier |

## Arquitectura (resumen)
```text
Ciudadano / Operador / Pantalla
        |
        | HTTPS REST + SSE/WS
        v
    API Gestor de Turnos
        |
        +--> SQLite / Turso / Neon
        +--> Webhook / Telegram (notificaciones)
```

Más detalle: [`docs/architecture.md`](docs/architecture.md)

## Flujo del turno
`En espera -> Próximo -> En atención -> Atendido | Ausente` (con re-llamado).

## Documentación
- [Arquitectura y flujo de estados](docs/architecture.md)
- [API (endpoints)](docs/api.md)
- [OpenAPI (borrador)](docs/openapi.yaml)
- [Postman collection](docs/postman_collection.json)
- [Diseño visual](design.md) - Tokens de colores, tipografía, spacing, rounded y motion (Google DESIGN.md style)
- [Despliegue (idea a producción)](docs/deployment.md)
- [Observabilidad](docs/observability.md)
- [Runbook](docs/runbook.md)
- [Propuesta OpenSpec](openspec/changes/gestor-de-turnos-mvp/proposal.md)
- [Diseño OpenSpec](openspec/changes/gestor-de-turnos-mvp/design.md)
- [Tareas OpenSpec](openspec/changes/gestor-de-turnos-mvp/tasks.md)

## Demo rápida (flujo completo)
1. Crea la configuración y una clave de operador:
   ```bash
   cp .env.example .env
   openssl rand -hex 32   # pega el valor en OPERATOR_TOKEN dentro de .env
   ```
2. Levanta el sistema: `docker compose up --build`
3. Abre ciudadano: http://localhost:8080/#/ciudadano y crea un turno (servicio, cédula, nombre).
4. Abre operador: http://localhost:8080/#/operador, introduce la clave de operador y pulsa **Llamar siguiente**.
5. Verifica en ciudadano/pantalla la actualización en tiempo real y el estado `En atención`.
6. Prueba **Re-llamar**, luego **Atendido** o **Ausente**.
7. Prueba duplicado: intenta crear otro turno con la misma cédula y mismo servicio (debe rechazar).
8. Recuperación: consulta el turno por código en la vista ciudadano.

Datos seed: servicios `Información General (A)`, `Recepción de Documentos (B)`; taquillas `Taquilla 1`, `Taquilla 2`.

## Ejecución local (Paso 1 implementado: scaffold + Docker + seed)

```bash
cp .env.example .env
docker compose up --build
```

> `docker-compose.yml` exige `OPERATOR_TOKEN`. Genera uno con `openssl rand -hex 32`
> y pégalo en `.env`; sin él, compose no arranca y la API respondería `401` en
> los endpoints de operador (fail closed).

URLs:
- Web: http://localhost:8080
- API: http://localhost:3000
- Health: http://localhost:3000/healthz
- Seed (resumen): http://localhost:3000/api/seed

Seed automático (SQLite):
- 2 servicios: `Información General` (A), `Recepción de Documentos` (B)
- 2 taquillas: `Taquilla 1`, `Taquilla 2`

Desarrollo local (sin Docker):
```bash
# API
cd apps/api && npm install && npm run dev

# Web (otra terminal)
cd apps/web && npm install && npm run dev
```

## Variables de entorno
Ver [`.env.example`](.env.example). No commitear secretos.

## Observabilidad (objetivo)
- `GET /healthz` (liveness)
- `GET /readyz` (readiness)
- `GET /metrics` (Prometheus)
- Logs estructurados JSON con `request_id` y `ticket_id`
- Alertas de uptime (UptimeRobot/Better Stack) y errores (Sentry)

## Plan de commits / trabajo
El desarrollo se organiza por hitos (docs/OpenSpec -> backend -> frontend -> notificaciones -> docker -> verificación). Ver [tasks](openspec/changes/gestor-de-turnos-mvp/tasks.md).

## Licencia
Por definir (sugerida: MIT para hackatón).
