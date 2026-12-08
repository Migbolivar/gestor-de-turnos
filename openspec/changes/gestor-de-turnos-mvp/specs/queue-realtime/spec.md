# Spec: Monitor de fila en tiempo real

## ADDED Requirements

### Requirement: Consulta de estado de turno para ciudadano
El sistema MUST permitir al ciudadano consultar su turno y ver: código, turno actual en atención, personas delante y estado.

#### Scenario: Ciudadano consulta su turno
- **GIVEN** el ciudadano tiene el turno `A-014` en estado `En espera`
- **WHEN** abre su enlace o consulta por código
- **THEN** ve su código, el turno actual en atención, la cantidad de personas delante y su estado

### Requirement: Estados de turno definidos
El sistema MUST manejar los estados `En espera`, `Próximo`, `En atención`, `Atendido`, `Ausente`.

#### Scenario: Cambio de estado visible
- **GIVEN** un turno está `En espera`
- **WHEN** el operador lo llama
- **THEN** el estado pasa a `En atención`
- **AND** el cambio se refleja en la vista del ciudadano y la pantalla pública

### Requirement: Actualización en tiempo real
El sistema MUST actualizar la información de cola sin recarga manual mediante canal en tiempo real (SSE/WebSocket) con fallback de polling.

#### Scenario: Actualización por evento
- **GIVEN** el ciudadano está viendo su turno en la web
- **WHEN** el operador avanza la cola
- **THEN** la vista del ciudadano se actualiza automáticamente en menos de 2 segundos

#### Scenario: Fallback por conectividad limitada
- **GIVEN** el canal en tiempo real no está disponible
- **WHEN** el cliente entra en modo fallback
- **THEN** actualiza el estado por polling periódicamente sin perder la consulta

### Requirement: Pantalla pública de llamados
El sistema MUST ofrecer una vista pública con los últimos turnos llamados y la taquilla asignada.

#### Scenario: Mostrar llamados recientes
- **GIVEN** se han llamado los turnos `A-012` (Taquilla 1) y `B-003` (Taquilla 2)
- **WHEN** se abre la pantalla pública
- **THEN** se muestran los últimos turnos llamados y su taquilla
