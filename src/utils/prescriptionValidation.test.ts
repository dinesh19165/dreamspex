import { describe, expect, it } from 'vitest';
import type { PrescriptionValues } from '../services/prescriptionService';
import { validatePrescription } from './prescriptionValidation';

const validValues = (overrides: Partial<PrescriptionValues> = {}): PrescriptionValues => ({
  patientName: 'Patient',
  prescriptionDate: '',
  expiryDate: '',
  rightSph: '-15.00',
  rightCyl: '-8.00',
  rightAxis: '90',
  rightAdd: '0',
  leftSph: '15.00',
  leftCyl: '6.00',
  leftAxis: '0',
  leftAdd: '3.50',
  pd: '15',
  rightPd: '',
  leftPd: '',
  ...overrides,
});

describe('prescription validation', () => {
  it('accepts inclusive SPH, CYL, ADD, and PD boundaries for both eyes', () => {
    expect(validatePrescription(validValues())).toEqual({});
  });

  it('rejects SPH and CYL values outside their limits on either eye', () => {
    const errors = validatePrescription(validValues({ rightSph: '-15.01', leftCyl: '6.01' }));
    expect(errors['rightEye.sph']).toBeTruthy();
    expect(errors['leftEye.cyl']).toBeTruthy();
  });

  it('allows ADD zero or values from 1.00 to 3.50, and permits omitted ADD', () => {
    expect(validatePrescription(validValues({ rightAdd: '', leftAdd: '1.00' }))).toEqual({});
    expect(validatePrescription(validValues({ rightAdd: '0.50' }))['rightEye.add']).toBeTruthy();
    expect(validatePrescription(validValues({ leftAdd: '3.51' }))['leftEye.add']).toBeTruthy();
  });

  it('validates total and monocular PD boundaries', () => {
    expect(validatePrescription(validValues({ pd: '40' }))).toEqual({});
    expect(validatePrescription(validValues({ pd: '14.99' })).pd).toBeTruthy();
    expect(validatePrescription(validValues({ pd: '', rightPd: '15', leftPd: '40' }))).toEqual({});
    expect(validatePrescription(validValues({ pd: '', rightPd: '14.99', leftPd: '40' }))['rightPd']).toBeTruthy();
  });

  it('allows an unchanged legacy total PD above the new entry limit', () => {
    expect(validatePrescription(validValues({ pd: '62' }), 62)).toEqual({});
    expect(validatePrescription(validValues({ pd: '61' }), 62).pd).toBeTruthy();
  });

  it('limits entered decimals to two places', () => {
    expect(validatePrescription(validValues({ rightSph: '1.001' }))['rightEye.sph']).toBeTruthy();
  });
});
