# Propuesta: Gestor de Turnos (Fila Cero) — MVP

## Resumen
Gestor de Turnos es un sistema digital para gestionar filas de atención ciudadana. Permite a las personas solicitar un turno (remoto o presencial), ver el avance de la cola en tiempo real y recibir avisos cuando su turno se aproxima, reduciendo esperas físicas, aglomeraciones y pérdida de tiempo.

## Problema
En oficinas de atención ciudadana en Venezuela la gestión de turnos suele ser manual (listas en papel, tickets físicos sin trazabilidad o espera en sitio). Esto obliga a permanecer horas para no perder el puesto, genera aglomeraciones y afecta la experiencia del ciudadano y del operador.

## Usuarios
- **Ciudadano:** solicita turno, consulta estado/posición y recibe avisos.
- **Operador de taquilla:** llama y gestiona turnos por servicio.
- **Supervisor/Oficina (opcional):** observa la pantalla pública de llamados.

## Objetivos del MVP
1. Permitir solicitud de turno con datos mínimos y código único.
2. Mostrar estado de la cola en tiempo real (ciudadano y pantalla pública).
3. Notificar proximidad (N turnos antes) y turno exacto con taquilla.
4. Dar al operador un panel simple para gestionar el flujo.
5. Soportar reconexión/recuperación de turno por enlace o cédula.

## Alcance (incluido)
- Selección de servicio/trámite (ej. Información General, Recepción de Documentos, Entrega de Certificados).
- Registro mínimo: cédula, nombre, canal de contacto (opcional según canal).
- Generación de ticket único (ej. `A-014`), posición actual y ETA dinámico.
- Regla anti-duplicado: no permitir turno activo para la misma cédula en el mismo servicio.
- Vista ciudadano: mi turno, turno actual, personas delante, estado (`En espera`, `Próximo`, `En atención`, `Atendido`, `Ausente`).
- Vista sala/pantalla pública: últimos turnos llamados y taquilla.
- Alertas: cuando faltan N turnos (configurable, default 3) y cuando es el turno exacto (con taquilla).
- Canal web en tiempo real (SSE/WebSocket) + fallback de polling; integración/simulación de mensajería (webhook/Telegram/correo).
- Panel operador: llamar siguiente, re-llamar, marcar atendido, marcar ausente/cancelar.
- Recuperación por enlace/código/cédula tras pérdida de conexión.
- Seed inicial: ≥2 servicios y ≥2 taquillas.
- Documentación técnica/API y plan de deploy/producción/observabilidad (fase actual: solo docs).

## Fuera de alcance (MVP)
- Autenticación ciudadana compleja o cuentas de usuario.
- Integración real con sistemas gubernamentales/SIGOB.
- Analítica avanzada/BI (solo métricas básicas).
- Multi-sede/multi-oficina distribuida (diseño preparado, implementación posterior).
- Envío SMS real (se deja webhook/simulación; SMS como mejora).

## Riesgos y mitigaciones
| Riesgo | Impacto | Mitigación |
|---|---|---|
| Conectividad intermitente | Ciudadano pierde estado del turno | Enlace persistente + consulta por cédula + fallback polling |
| Baja alfabetización digital | Abandono del flujo | UI simple, pocos campos, textos claros, botones grandes |
| Duplicidad de turnos | Cola injusta/saturada | Restricción por cédula+servicio activo (idempotencia) |
| ETA impreciso | Desconfianza | ETA dinámico por promedio móvil/servicio y mensaje “estimado” |
| Notificación no entregada | Ciudadano pierde turno | Doble canal (web + simulación webhook/Telegram) y estado “Próximo” visible |
| Caída de servicio | Interrupción operativa | Healthchecks, logs, despliegue simple, respaldo DB/SQLite/Turso |

## Criterios de aceptación (mapeados al reto)
- [ ] Se puede crear turno seleccionando servicio e ingresando datos mínimos.
- [ ] Se genera código único (ej. `A-014`) con posición y ETA.
- [ ] No se permite duplicado activo por misma cédula en mismo servicio.
- [ ] Ciudadano ve turno actual, posición, faltantes y estado en tiempo real.
- [ ] Pantalla pública muestra últimos llamados y taquilla.
- [ ] Se dispara alerta al faltar N turnos y al ser llamado (con taquilla).
- [ ] Operador puede llamar siguiente, re-llamar, atender, ausente/cancelar.
- [ ] Ciudadano recupera su estado tras reconexión (enlace/cédula).
- [ ] Existe seed con ≥2 servicios y ≥2 taquillas.
- [ ] Existe documentación (README/arquitectura/API/deploy/observabilidad).

## Métricas de éxito
- Tiempo de solicitud de turno < 60 segundos.
- Actualización de estado visible < 2 segundos (canal real-time).
- 0 duplicados activos por cédula+servicio.
- Flujo demo completo ejecutable de punta a punta.
