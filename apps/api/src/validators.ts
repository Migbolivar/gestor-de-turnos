// Validators for input validation (fail-fast principle)
// Based on nodebestpractices #2.11: "Fail fast, validate arguments using a dedicated library"

// Single Ajv instance for performance - nodebestpractices #2.11
// @ts-ignore - ajv type definitions have different constructor signature
import Ajv from 'ajv';
// @ts-ignore - ajv-formats types have different call signature
import addFormats from 'ajv-formats';
// @ts-ignore - ajv type definitions have different constructor pattern
const ajv = new Ajv({ strict: false });
// @ts-ignore - ajv-formats types have different call pattern
addFormats(ajv);
/* eslint-enable @typescript-eslint/no-explicit-any */
/* eslint-enable @typescript-eslint/no-unused-vars */

/** Schema for ticket creation */
const ticketCreateSchema = {
  type: 'object',
  properties: {
    service_id: { type: 'string', minLength: 1 },
    citizen_id_number: { type: 'string', minLength: 1 },
    citizen_name: { type: 'string', minLength: 1 },
    contact: { type: 'string', nullable: true },
  },
  required: ['service_id', 'citizen_id_number', 'citizen_name'],
  additionalProperties: false,
};

/** Schema for ticket consultation by code */
const ticketByCodeSchema = {
  type: 'object',
  properties: {
    code: { type: 'string', minLength: 1 },
  },
  required: ['code'],
  additionalProperties: false,
};

/** Schema for queue query */
const queueSchema = {
  type: 'object',
  properties: {
    service_id: { type: 'string', minLength: 1 },
  },
  required: false,
  additionalProperties: false,
};

/** Schema for operator actions */
const operatorActionSchema = {
  type: 'object',
  properties: {
    ticketNumber: { type: 'string', minLength: 1 },
  },
  required: ['ticketNumber'],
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

/** Short-circuit: throws ValidationError if invalid */
export function validateOrThrow<T>(validator: (data: any) => { valid: boolean; failures: any }, data: T): T {
  const result = validator(data);
  if (!result.valid) {
    throw new Error('Datos de entrada inválidos');
  }
  return data;
}

export default {
  validateTicketCreate,
  validateTicketByCode,
  validateQueue,
  validateOperatorAction,
  validateOrThrow,
}