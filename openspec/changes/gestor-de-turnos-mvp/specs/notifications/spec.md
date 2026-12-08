# Spec: Notificaciones de proximidad

## ADDED Requirements

### Requirement: Alerta por proximidad
El sistema MUST emitir una alerta cuando falten N turnos para el llamado del ciudadano (N configurable, default 3).

#### Scenario: Faltan 3 turnos
- **GIVEN** el turno `A-014` está `En espera` y `NOTIFY_NEAR_TURNS=3`
- **WHEN** quedan 3 turnos delante de `A-014`
- **THEN** el turno cambia/marca estado `Próximo`
- **AND** se emite una notificación de proximidad al ciudadano

### Requirement: Alerta de turno exacto con taquilla
El sistema MUST emitir una alerta cuando sea el turno exacto del ciudadano indicando la taquilla.

#### Scenario: Turno llamado
- **GIVEN** el turno `A-014` es el siguiente
- **WHEN** el operador de Taquilla 1 llama al siguiente
- **THEN** se emite notificación "Es su turno" para `A-014` con `Taquilla 1`
- **AND** la vista del ciudadano muestra la taquilla asignada

### Requirement: Canales de notificación
El sistema MUST soportar notificación web en tiempo real y al menos un canal alterno simulado/integrable (webhook, Telegram Bot API o correo).

#### Scenario: Notificación web en tiempo real
- **GIVEN** el ciudadano tiene la vista abierta
- **WHEN** se dispara una alerta de proximidad
- **THEN** la interfaz muestra la alerta sin recarga

#### Scenario: Canal alterno webhook
- **GIVEN** `NOTIFY_WEBHOOK_URL` está configurado
- **WHEN** se dispara una alerta
- **THEN** el sistema envía un payload JSON al webhook con código de turno, tipo y taquilla (si aplica)

### Requirement: No duplicar notificaciones
El sistema MUST evitar enviar notificaciones duplicadas del mismo tipo para el mismo turno.

#### Scenario: Reintento seguro
- **GIVEN** ya se envió la notificación `NEAR` para `A-014`
- **WHEN** el sistema recalcula la cola
- **THEN** no vuelve a enviar la misma notificación `NEAR`
