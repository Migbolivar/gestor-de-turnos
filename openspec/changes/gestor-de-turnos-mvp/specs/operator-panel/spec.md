# Spec: Panel de control para operador de taquilla

## ADDED Requirements

### Requirement: Llamar siguiente turno
El sistema MUST permitir al operador llamar al siguiente turno disponible según el servicio asignado a su taquilla.

#### Scenario: Llamado normal
- **GIVEN** la Taquilla 1 atiende "Información General" y hay turnos en espera
- **WHEN** el operador presiona "Llamar siguiente"
- **THEN** el sistema asigna el turno más antiguo en espera a Taquilla 1
- **AND** cambia su estado a `En atención`

### Requirement: Re-llamar turno
El sistema MUST permitir re-llamar un turno cuando el ciudadano no se presenta de inmediato.

#### Scenario: Re-llamado
- **GIVEN** el turno `A-014` está `En atención` en Taquilla 1
- **WHEN** el operador presiona "Re-llamar"
- **THEN** el sistema reemite la notificación/aviso de llamado para `A-014`

### Requirement: Marcar atendido o ausente
El sistema MUST permitir al operador marcar un turno como `Atendido` o `Ausente`.

#### Scenario: Turno atendido
- **GIVEN** el turno `A-014` está `En atención`
- **WHEN** el operador lo marca como atendido
- **THEN** el turno pasa a `Atendido` y queda registrado el cierre

#### Scenario: Turno ausente
- **GIVEN** el turno `A-014` está `En atención`
- **WHEN** el operador lo marca como ausente
- **THEN** el turno pasa a `Ausente` y la cola continúa

### Requirement: Visibilidad operativa
El sistema MUST mostrar al operador la cola pendiente y el turno actual de su taquilla.

#### Scenario: Vista de cola
- **GIVEN** hay turnos en espera para el servicio de la taquilla
- **WHEN** el operador abre el panel
- **THEN** ve el turno actual, los siguientes en cola y acciones disponibles
