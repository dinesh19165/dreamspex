import { describe, expect, it } from 'vitest';
import { isPrescriptionStepDisabled, stepPrescriptionValue } from './prescriptionFieldSteps';

describe('prescription field steppers', () => {
  it('steps negative SPH and CYL values by exact quarter increments within bounds', () => {
    expect(stepPrescriptionValue('sph', '-0.25', -1)).toBe('-0.50');
    expect(stepPrescriptionValue('cyl', '-8.00', 1)).toBe('-7.75');
    expect(isPrescriptionStepDisabled('sph', '-15.00', -1)).toBe(true);
    expect(isPrescriptionStepDisabled('sph', '15.00', 1)).toBe(true);
    expect(stepPrescriptionValue('cyl', '6.00', 1)).toBe('6.00');
  });

  it('steps ADD between the single-vision zero and valid 1.00–3.50 range', () => {
    expect(stepPrescriptionValue('add', '0.00', 1)).toBe('1.00');
    expect(stepPrescriptionValue('add', '1.00', -1)).toBe('0.00');
    expect(stepPrescriptionValue('add', '1.25', 1)).toBe('1.50');
    expect(stepPrescriptionValue('add', '3.50', 1)).toBe('3.50');
    expect(isPrescriptionStepDisabled('add', '0.00', -1)).toBe(true);
  });

  it('keeps AXIS integer steps and PD half-millimetre steps within their limits', () => {
    expect(stepPrescriptionValue('axis', '179', 1)).toBe('180');
    expect(stepPrescriptionValue('axis', '180', 1)).toBe('180');
    expect(stepPrescriptionValue('axis', '90.5', -1)).toBe('90');
    expect(stepPrescriptionValue('pd', '15.00', -1)).toBe('15.00');
    expect(stepPrescriptionValue('rightPd', '39.50', 1)).toBe('40.00');
    expect(stepPrescriptionValue('leftPd', '30.10', 1)).toBe('30.60');
  });

  it('initializes blank fields at a valid value and disables read-only PD controls', () => {
    expect(stepPrescriptionValue('sph', '', 1)).toBe('0.25');
    expect(stepPrescriptionValue('pd', '', 1)).toBe('15.50');
    expect(isPrescriptionStepDisabled('pd', '30.00', 1, true)).toBe(true);
  });
});
