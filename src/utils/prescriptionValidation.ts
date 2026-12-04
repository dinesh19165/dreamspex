import type { PrescriptionValues } from '../services/prescriptionService';

const decimalPattern = /^[+-]?\d+(?:\.\d{1,2})?$/;

export function validatePrescription(values: PrescriptionValues, legacyPd: number | null = null): Record<string, string> {
  const errors: Record<string, string> = {};
  const checkNumber = (field: string, value: string, min: number, max: number, integer = false) => {
    if (!value.trim()) return null;
    if (!integer && !decimalPattern.test(value.trim())) {
      errors[field] = 'Enter a number with no more than two decimal places.';
      return null;
    }
    const number = Number(value);
    if (!Number.isFinite(number) || number < min || number > max || (integer && !Number.isInteger(number))) {
      errors[field] = `Enter a value between ${min} and ${max}${integer ? ' (whole number)' : ''}.`;
      return null;
    }
    return number;
  };

  if (!values.patientName.trim()) errors.patientName = 'Enter the patient name.';

  const rightCyl = checkNumber('rightEye.cyl', values.rightCyl, -8, 6);
  const leftCyl = checkNumber('leftEye.cyl', values.leftCyl, -8, 6);
  if (!values.rightSph.trim()) errors['rightEye.sph'] = 'Enter the right-eye SPH value.';
  if (!values.leftSph.trim()) errors['leftEye.sph'] = 'Enter the left-eye SPH value.';
  if (!values.rightCyl.trim()) errors['rightEye.cyl'] = 'Enter the right-eye CYL value (use 0 if none).';
  if (!values.leftCyl.trim()) errors['leftEye.cyl'] = 'Enter the left-eye CYL value (use 0 if none).';
  checkNumber('rightEye.sph', values.rightSph, -15, 15);
  checkNumber('leftEye.sph', values.leftSph, -15, 15);

  for (const [field, value] of [['rightEye.add', values.rightAdd], ['leftEye.add', values.leftAdd]] as const) {
    const add = checkNumber(field, value, 0, 3.5);
    if (add != null && add > 0 && add < 1) {
      errors[field] = 'Enter 0.00 or a value from 1.00 to 3.50.';
    }
  }

  const rightAxis = checkNumber('rightEye.axis', values.rightAxis, 0, 180, true);
  const leftAxis = checkNumber('leftEye.axis', values.leftAxis, 0, 180, true);
  if (rightCyl != null && rightCyl !== 0 && rightAxis == null && !errors['rightEye.axis']) errors['rightEye.axis'] = 'Enter an AXIS when CYL is non-zero.';
  if (leftCyl != null && leftCyl !== 0 && leftAxis == null && !errors['leftEye.axis']) errors['leftEye.axis'] = 'Enter an AXIS when CYL is non-zero.';

  const rightPd = checkNumber('rightPd', values.rightPd ?? '', 15, 40);
  const leftPd = checkNumber('leftPd', values.leftPd ?? '', 15, 40);
  const hasMonocularPd = Boolean(values.rightPd?.trim() && values.leftPd?.trim());
  const unchangedLegacyPd = !hasMonocularPd && legacyPd != null && Number(values.pd) === legacyPd && legacyPd > 40;
  const pd = hasMonocularPd || unchangedLegacyPd ? null : checkNumber('pd', values.pd, 15, 40);
  if (!hasMonocularPd && !unchangedLegacyPd && pd == null && (rightPd == null || leftPd == null)) {
    errors.pd = 'Enter a PD between 15 and 40 mm, or both right and left PD values between 15 and 40 mm.';
  }
  return errors;
}
