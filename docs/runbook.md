# Runbook — Gestor de Turnos

## Arranque local (objetivo MVP)
```bash
cp .env.example .env
docker compose up --build
```

## Verificación rápida
- API viva: `GET /healthz`
- API lista: `GET /readyz`
- UI ciudadano: `/`
- UI operador: `/operador`
- Pantalla pública: `/pantalla`

## Smoke test funcional
1. Crear turno en servicio A (cédula + nombre).
2. Confirmar código, posición y ETA.
3. Abrir panel operador y llamar siguiente.
4. Confirmar cambio a `En atención` y notificación.
5. Marcar atendido.
6. Repetir y marcar ausente.
7. Validar que no permite duplicado activo por cédula+servicio.

## Incidentes comunes
### API no responde
- Revisar logs del contenedor API.
- Verificar `/healthz`.
- Revisar variables de entorno/DB.

### No llegan actualizaciones en tiempo real
- Verificar conexión SSE/WS.
- Confirmar fallback polling activo.
- Revisar CORS y proxy.

### Notificaciones no salen
- Verificar `NOTIFY_NEAR_TURNS`.
- Revisar `NOTIFY_WEBHOOK_URL` / credenciales Telegram.
- Revisar tabla/log de `notifications`.

### DB corrupta (SQLite local)
- Detener servicio.
- Respaldar archivo DB.
- Restaurar backup o reiniciar volumen (pierde datos locales).

## Rollback
- Replegar versión anterior (tag/imagen previa).
- Validar `/healthz` y smoke test.
- Comunicar estado.
