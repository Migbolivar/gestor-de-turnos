# Despliegue — de idea a producción (gratis)

## Objetivo
Permitir levantar el MVP localmente con un solo comando y tener una ruta clara a producción con servicios de free tier.

## Fase A — Local / Hackatón (entregable)
**Requisito:** `docker compose up --build`

Servicios esperados:
- `web`: frontend (React/Vite build o dev server)
- `api`: backend Node.js/TS
- `db`: SQLite (archivo en volumen) o contenedor ligero

Seed automático al iniciar:
- Servicios: "Información General" (A), "Recepción de Documentos" (B)
- Taquillas: "Taquilla 1" (A), "Taquilla 2" (B)

Comando objetivo:
```bash
docker compose up --build
```

## Fase B — CI/CD (GitHub Actions, gratis)
Pipeline mínimo:
1. `lint` + `typecheck`
2. `test`
3. `build` (web/api)
4. `docker build` (validación imagen)
5. Deploy (main) a entorno free

Secretos: guardados en GitHub Secrets / GitLab CI Variables (nunca en repo).

## Fase C — Producción (free tier)
### Opción recomendada (simple)
- **Frontend:** Cloudflare Pages o Vercel (gratis)
  - build: `npm run build`
  - output: `dist`
- **Backend:** Render (free) o Fly.io/Koyeb
  - healthcheck: `/healthz`
  - env vars desde panel seguro
- **DB:** Turso (libSQL, gratis) o Neon Postgres (gratis)
  - migraciones en CI/CD
  - backups/export según plataforma

### Variables de entorno (producción)
- `NODE_ENV=production`
- `PORT`
- `BASE_URL`
- `OPERATOR_TOKEN` (**obligatoria**; token largo aleatorio, p. ej. `openssl rand -hex 32`). Sin ella, `/api/operator/*` responde `401`: el despliegue falla cerrado.
- `DATABASE_URL` / `TURSO_DATABASE_URL` / `NEON_DATABASE_URL`
- `NOTIFY_NEAR_TURNS`
- `NOTIFY_WEBHOOK_URL` / `TELEGRAM_*`
- `SENTRY_DSN`

## Fase D — Operación
- Verificar `/healthz` y `/readyz` después de deploy.
- Ejecutar smoke test: crear turno, llamar turno, notificar, cerrar.
- Monitorear errores (Sentry) y uptime (UptimeRobot/Better Stack).

## Estrategia de rollback
- Frontend: rollback al deploy anterior (Vercel/Cloudflare).
- Backend: redeploy imagen/tag anterior.
- DB: migraciones forward-only; backup antes de cambios de esquema.

## Mirror GitHub/GitLab
- `origin`: GitHub
- `gitlab`: GitLab
- Push a ambos remotos en cada hito para mantener historial sincronizado.

## Configuración de mirror (GitHub -> GitLab)
```bash
# una vez
git remote add gitlab https://gitlab.com/Migbolivar/gestor-de-turnos.git

# push a ambos
git push origin main
git push gitlab main
```

> Para automatizar mirror en CI, usar un secret `GITLAB_TOKEN` (nunca commitear tokens).
> Ejemplo (GitHub Actions): configurar remote con `https://oauth2:${GITLAB_TOKEN}@gitlab.com/Migbolivar/gestor-de-turnos.git` solo en runtime del workflow.
