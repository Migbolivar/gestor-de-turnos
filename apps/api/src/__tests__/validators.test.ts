// Unit Tests for Validators (real Ajv implementation)
// Based on goldbergyoni/nodejs-testing-best-practices #2.11 - fail-fast validation
// Tests the REAL validator module (component-level evaluation)

import {
  validateTicketCreate,
  validateTicketByCode,
  validateQueue,
  validateOperatorAction,
  validateOrThrow,
} from '../validators';

describe('Unit: Validators (real Ajv implementation)', () => {
  describe('validateTicketCreate', () => {
    test('accepts a valid camelCase ticket creation payload', () => {
      const result = validateTicketCreate({
        serviceId: 'svc_info',
        citizenIdNumber: 'V-12345678',
        citizenName: 'Juan Pérez',
        contact: 'juan.perez@email.com',
      });
      expect(result.valid).toBe(true);
      expect(result.failures).toEqual([]);
    });

    test('accepts a valid payload without optional contact', () => {
      const result = validateTicketCreate({
        serviceId: 'svc_docs',
        citizenIdNumber: 'V-87654321',
        citizenName: 'María García',
      });
      expect(result.valid).toBe(true);
    });

    test('rejects missing required fields', () => {
      const result = validateTicketCreate({ citizenIdNumber: 'V-12345678', citizenName: 'Juan Pérez' });
      expect(result.valid).toBe(false);
      expect(result.failures.length).toBeGreaterThan(0);
    });

    test('rejects empty required strings', () => {
      const result = validateTicketCreate({ serviceId: '', citizenIdNumber: '', citizenName: '' });
      expect(result.valid).toBe(false);
    });

    test('rejects additional properties (additionalProperties: false)', () => {
      const result = validateTicketCreate({
        serviceId: 'svc_info',
        citizenIdNumber: 'V-12345678',
        citizenName: 'Juan Pérez',
        evil: true,
      });
      expect(result.valid).toBe(false);
    });
  });

  describe('validateTicketByCode', () => {
    test('accepts a valid ticket code (new format)', () => {
      expect(validateTicketByCode({ code: 'A-X7K-042' }).valid).toBe(true);
      expect(validateTicketByCode({ code: 'B-ABC-001' }).valid).toBe(true);
    });

    test('rejects old sequential format', () => {
      expect(validateTicketByCode({ code: 'A-001' }).valid).toBe(false);
      expect(validateTicketByCode({ code: 'A-1' }).valid).toBe(false);
    });

    test('rejects missing code', () => {
      expect(validateTicketByCode({}).valid).toBe(false);
    });
  });

  describe('validateQueue', () => {
    test('accepts a valid serviceId query', () => {
      expect(validateQueue({ serviceId: 'svc_info' }).valid).toBe(true);
      expect(validateQueue({ serviceId: 'ctr_1' }).valid).toBe(true);
    });

    test('rejects missing serviceId', () => {
      expect(validateQueue({}).valid).toBe(false);
    });

    test('rejects invalid serviceId pattern', () => {
      expect(validateQueue({ serviceId: 'invalid id!' }).valid).toBe(false);
    });
  });

  describe('validateOperatorAction', () => {
    test('accepts a valid ticketNumber action (new format)', () => {
      expect(validateOperatorAction({ ticketNumber: 'A-X7K-042' }).valid).toBe(true);
      expect(validateOperatorAction({ ticketNumber: 'B-ABC-001' }).valid).toBe(true);
    });

    test('rejects old sequential format', () => {
      expect(validateOperatorAction({ ticketNumber: 'A-001' }).valid).toBe(false);
    });

    test('rejects missing ticketNumber', () => {
      expect(validateOperatorAction({}).valid).toBe(false);
    });
  });

  describe('validateOrThrow (fail-fast)', () => {
    test('returns data when valid', () => {
      const data = { serviceId: 'svc_info', citizenIdNumber: 'V-12345678', citizenName: 'Juan Pérez' };
      expect(validateOrThrow(validateTicketCreate, data)).toBe(data);
    });

    test('throws when invalid', () => {
      expect(() => validateOrThrow(validateTicketCreate, { citizenIdNumber: 'V-1', citizenName: 'X' })).toThrow('Datos de entrada inválidos');
    });
  });
});
