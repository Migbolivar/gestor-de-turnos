# Spec: Resiliencia y recuperación de turno

## ADDED Requirements

### Requirement: Recuperación por enlace de turno
El sistema MUST permitir recuperar el estado de un turno mediante un enlace o código único.

#### Scenario: Reapertura de enlace
- **GIVEN** el ciudadano recibió el código `A-014`
- **WHEN** reabre el enlace del turno tras perder conexión
- **THEN** el sistema muestra el estado actual del turno

### Requirement: Recuperación por cédula
El sistema MUST permitir consultar el turno activo por cédula y servicio.

#### Scenario: Consulta por cédula
- **GIVEN** la cédula `V-12345678` tiene un turno activo
- **WHEN** el ciudadano consulta su cédula en el portal
- **THEN** el sistema muestra el turno activo y su estado actual

### Requirement: Re-sincronización tras reconexión
El sistema MUST re-sincronizar el estado del cliente cuando se recupera la conectividad.

#### Scenario: Reconexión
- **GIVEN** el cliente perdió conexión temporalmente
- **WHEN** la conexión se restablece
- **THEN** el cliente obtiene el estado actualizado (REST) y reanuda el canal tiempo real

### Requirement: Manejo de errores claro
El sistema MUST mostrar mensajes claros cuando no se pueda recuperar un turno.

#### Scenario: Turno no encontrado
- **WHEN** el ciudadano consulta un código inexistente
- **THEN** el sistema indica que no encontró el turno y sugiere verificar el código o consultar por cédula
