// Validators for input validation (fail-fast principle)
// Based on nodebestpractices #2.11: "Fail fast, validate arguments using a dedicated library"

// Single Ajv instance for performance - nodebestpractices #2.11
// @ts-ignore - ajv type definitions have different constructor signature
import Ajv from 'ajv';
// @ts-ignore - ajv-formats types have different call signature
import addFormats from 'ajv-formats';
// @ts-ignore - ajv type definitions have different constructor pattern
const ajv = new Ajv({ strict: true, allowUnionTypes: true });
// @ts-ignore - ajv-formats types have different call pattern
addFormats(ajv);
/* eslint-enable @typescript-eslint/no-explicit-any */
/* eslint-enable @typescript-eslint/no-unused-vars */

// Venezuelan cédula pattern: V-12345678 or E-12345678 (1-2 letter prefix, dash, 7-8 digits)
const CEDULA_PATTERN = '^[VE]-\\d{7,8}$';
// Ticket number pattern: {code}-{random3}-{seq3} e.g. A-X7K-042
const TICKET_NUMBER_PATTERN = '^[A-Z]-[A-Z0-9]{3}-\\d{3}$';
// Service ID: safe slug (alphanumeric, underscore, hyphen) 1-64 chars - accepts seed IDs
const SERVICE_ID_PATTERN = '^[a-zA-Z0-9_-]{1,64}$';
// Counter ID: same pattern
const COUNTER_ID_PATTERN = '^[a-zA-Z0-9_-]{1,64}$';
// PIN: 6 digits
const PIN_PATTERN = '^\\d{6}$';

/** Schema for ticket creation (camelCase per OpenAPI contract + frontend) */
const ticketCreateSchema = {
  type: 'object',
  properties: {
    serviceId: { type: 'string', pattern: SERVICE_ID_PATTERN },
    citizenIdNumber: { type: 'string', pattern: CEDULA_PATTERN },
    citizenName: { type: 'string', minLength: 2, maxLength: 120 },
    contact: { type: 'string', maxLength: 200, nullable: true },
  },
  required: ['serviceId', 'citizenIdNumber', 'citizenName'],
  additionalProperties: false,
};

/** Schema for ticket consultation by code */
const ticketByCodeSchema = {
  type: 'object',
  properties: {
    code: { type: 'string', pattern: TICKET_NUMBER_PATTERN },
  },
  required: ['code'],
  additionalProperties: false,
};

/** Schema for queue query (camelCase `serviceId` per OpenAPI contract) */
const queueSchema = {
  type: 'object',
  properties: {
    serviceId: { type: 'string', pattern: SERVICE_ID_PATTERN },
  },
  required: ['serviceId'],
  additionalProperties: false,
};

/** Schema for operator actions (recall, serve, miss) */
const operatorActionSchema = {
  type: 'object',
  properties: {
    ticketNumber: { type: 'string', pattern: TICKET_NUMBER_PATTERN },
  },
  required: ['ticketNumber'],
  additionalProperties: false,
};

/** Schema for counter ID param validation */
const counterIdSchema = {
  type: 'object',
  properties: {
    counterId: { type: 'string', pattern: COUNTER_ID_PATTERN },
  },
  required: ['counterId'],
  additionalProperties: false,
};

/** Validate using Ajv and return standardized errors */
export function validateTicketCreate(data: any) {
  const valid = ajv.validate(ticketCreateSchema, data);
  if (!valid) {
    const failures = ajv.errors?.map((err: any) => ({
      path: err.path,
      message: err.message,
    })) ?? [];
    return { valid: false, failures };
  }
  return { valid: true, failures: [] };
}

export function validateTicketByCode(data: any) {
  const valid = ajv.validate(ticketByCodeSchema, data);
  if (!valid) {
    const failures = ajv.errors?.map((err: any) => ({
      path: err.path,
      message: err.message,
    })) ?? [];
    return { valid: false, failures };
  }
  return { valid: true, failures: [] };
}

export function validateQueue(data: any) {
  const valid = ajv.validate(queueSchema, data);
  if (!valid) {
    const failures = ajv.errors?.map((err: any) => ({
      path: err.path,
      message: err.message,
    })) ?? [];
    return { valid: false, failures };
  }
  return { valid: true, failures: [] };
}

export function validateOperatorAction(data: any) {
  const valid = ajv.validate(operatorActionSchema, data);
  if (!valid) {
    const failures = ajv.errors?.map((err: any) => ({
      path: err.path,
      message: err.message,
    })) ?? [];
    return { valid: false, failures };
  }
  return { valid: true, failures: [] };
}

export function validateCounterId(data: any) {
  const valid = ajv.validate(counterIdSchema, data);
  if (!valid) {
    const failures = ajv.errors?.map((err: any) => ({
      path: err.path,
      message: err.message,
    })) ?? [];
    return { valid: false, failures };
  }
  return { valid: true, failures: [] };
}

/** Short-circuit: throws ValidationError if invalid */
export function validateOrThrow<T>(validator: (data: any) => { valid: boolean; failures: any }, data: T): T {
  const result = validator(data);
  if (!result.valid) {
    const err = new Error('Datos de entrada inválidos') as Error & { statusCode?: number; code?: string };
    err.statusCode = 400;
    err.code = 'VALIDATION_ERROR';
    throw err;
  }
  return data;
}

export default {
  validateTicketCreate,
  validateTicketByCode,
  validateQueue,
  validateOperatorAction,
  validateCounterId,
  validateOrThrow,
}