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

/** Schema for ticket creation (camelCase per OpenAPI contract + frontend) */
const ticketCreateSchema = {
  type: 'object',
  properties: {
    serviceId: { type: 'string', minLength: 1 },
    citizenIdNumber: { type: 'string', minLength: 1 },
    citizenName: { type: 'string', minLength: 1 },
    contact: { type: 'string', nullable: true },
  },
  required: ['serviceId', 'citizenIdNumber', 'citizenName'],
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

/** Schema for queue query (camelCase `serviceId` per OpenAPI contract) */
const queueSchema = {
  type: 'object',
  properties: {
    serviceId: { type: 'string', minLength: 1 },
  },
  required: ['serviceId'],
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
  validateOrThrow,
}