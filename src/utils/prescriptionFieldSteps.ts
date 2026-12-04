export type PrescriptionStepperField = 'sph' | 'cyl' | 'add' | 'axis' | 'pd' | 'rightPd' | 'leftPd';
export type StepDirection = -1 | 1;

const fieldLimits: Record<PrescriptionStepperField, { min: number; max: number; step: number; decimals: number }> = {
  sph: { min: -15, max: 15, step: 0.25, decimals: 2 },
  cyl: { min: -8, max: 6, step: 0.25, decimals: 2 },
  add: { min: 0, max: 3.5, step: 0.25, decimals: 2 },
  axis: { min: 0, max: 180, step: 1, decimals: 0 },
  pd: { min: 15, max: 40, step: 0.5, decimals: 2 },
  rightPd: { min: 15, max: 40, step: 0.5, decimals: 2 },
  leftPd: { min: 15, max: 40, step: 0.5, decimals: 2 },
};

function currentValue(field: PrescriptionStepperField, value: string) {
  const parsed = Number(value);
  if (value.trim() && Number.isFinite(parsed)) return parsed;
  return fieldLimits[field].min > 0 ? fieldLimits[field].min : 0;
}

export function isPrescriptionStepDisabled(
  field: PrescriptionStepperField,
  value: string,
  direction: StepDirection,
  readOnly = false,
) {
  if (readOnly) return true;
  const { min, max } = fieldLimits[field];
  const current = currentValue(field, value);
  return direction > 0 ? current >= max : current <= min;
}

export function stepPrescriptionValue(field: PrescriptionStepperField, value: string, direction: StepDirection) {
  const { min, max, step, decimals } = fieldLimits[field];
  const scale = 100;
  const minimum = Math.round(min * scale);
  const maximum = Math.round(max * scale);
  const parsed = Number(value);
  const current = value.trim() && Number.isFinite(parsed)
    ? field === 'axis'
      ? (direction > 0 ? Math.floor(parsed) : Math.ceil(parsed)) * scale
      : Math.round(parsed * scale)
    : min > 0 ? minimum : 0;
  const boundedCurrent = Math.min(maximum, Math.max(minimum, current));
  let next = boundedCurrent + direction * Math.round(step * scale);

  if (field === 'add' && next > 0 && next < scale) {
    next = direction > 0 ? scale : 0;
  }

  next = Math.min(maximum, Math.max(minimum, next));
  const result = next / scale;
  return decimals === 0 ? String(result) : result.toFixed(decimals);
}
