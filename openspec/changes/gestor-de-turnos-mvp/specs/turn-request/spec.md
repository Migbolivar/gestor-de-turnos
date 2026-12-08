# Spec: Solicitud y generación de turno

## ADDED Requirements

### Requirement: Crear turno para un servicio
El sistema MUST permitir al ciudadano solicitar un turno seleccionando un servicio/trámite e ingresando datos mínimos (cédula, nombre y canal de contacto).

#### Scenario: Solicitud exitosa
- **GIVEN** los servicios "Información General" y "Recepción de Documentos" están activos
- **WHEN** el ciudadano selecciona "Información General" e ingresa cédula, nombre y contacto válidos
- **THEN** el sistema crea un turno activo con código único (formato `A-###`)
- **AND** responde con el código, servicio, posición actual y ETA estimado

### Requirement: Código único y trazable
El sistema MUST generar un código de turno único y trazable por servicio.

#### Scenario: Códigos secuenciales por servicio
- **GIVEN** existe el turno `A-014` para el servicio A
- **WHEN** se crea un nuevo turno para el servicio A
- **THEN** el nuevo código es único y no reutiliza un código activo (ej. `A-015`)

### Requirement: Anti-duplicado por cédula y servicio
El sistema MUST evitar turnos activos duplicados para la misma cédula en el mismo servicio.

#### Scenario: Duplicado activo rechazado
- **GIVEN** la cédula `V-12345678` tiene un turno activo en "Recepción de Documentos"
- **WHEN** la misma cédula solicita otro turno para "Recepción de Documentos"
- **THEN** el sistema rechaza la creación
- **AND** devuelve el turno activo existente para recuperación

#### Scenario: Cédula puede tener turno en servicio distinto
- **GIVEN** la cédula `V-12345678` tiene un turno activo en "Recepción de Documentos"
- **WHEN** solicita turno en "Información General"
- **THEN** el sistema permite la creación (servicio diferente)

### Requirement: Datos mínimos validados
El sistema MUST validar los campos mínimos antes de crear el turno.

#### Scenario: Datos incompletos
- **WHEN** el ciudadano intenta crear un turno sin cédula o sin servicio
- **THEN** el sistema responde con error de validación claro
- **AND** no crea el turno
