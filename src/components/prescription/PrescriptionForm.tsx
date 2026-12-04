import type { ChangeEvent } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { Prescription } from '../../types';
import {
  isPrescriptionStepDisabled,
  stepPrescriptionValue,
  type PrescriptionStepperField,
} from '../../utils/prescriptionFieldSteps';

type PrescriptionFormProps = {
  value: Prescription;
  errors: Record<string, string>;
  onChange: (value: Prescription) => void;
};

const fields = ['sph', 'cyl', 'axis', 'add'] as const;

const fieldLabels: Record<string, string> = {
  'rightEye.sph': 'SPH',
  'rightEye.cyl': 'CYL',
  'rightEye.axis': 'AXIS',
  'rightEye.add': 'ADD',
  'leftEye.sph': 'SPH',
  'leftEye.cyl': 'CYL',
  'leftEye.axis': 'AXIS',
  'leftEye.add': 'ADD',
  pd: 'PD',
  rightPd: 'Right PD',
  leftPd: 'Left PD',
};

export default function PrescriptionForm({ value, errors, onChange }: PrescriptionFormProps) {
  const updateEye = (eye: 'rightEye' | 'leftEye', field: 'sph' | 'cyl' | 'axis' | 'add', next: string) =>
    onChange({ ...value, [eye]: { ...value[eye], [field]: next } });

  const input = (
    name: string,
    fieldValue: string,
    change: (next: string) => void,
    field: PrescriptionStepperField,
    readOnly = false,
    integer = false,
  ) => {
    const label = fieldLabels[name] ?? name;
    const errorId = `${name}-error`;
    return (
      <div key={name} className="space-y-2 text-sm text-[var(--text-secondary)]">
        <label htmlFor={name}>{label}</label>
        <div className="relative">
          <input id={name} type="text" value={fieldValue}
            onChange={(event: ChangeEvent<HTMLInputElement>) => {
              const next = event.target.value;
              const validInput = integer
                ? /^[+-]?\d{0,3}(?:\.\d{0,2})?$/.test(next)
                : /^[+-]?\d{0,2}(?:\.\d{0,2})?$/.test(next);
              if (validInput) change(next);
            }}
            readOnly={readOnly}
            inputMode={integer ? 'numeric' : 'decimal'} placeholder="Not entered"
            aria-invalid={Boolean(errors[name])}
            aria-describedby={errors[name] ? errorId : undefined}
            className={`w-full rounded-xl border bg-[var(--bg-card)] py-3 pl-3 pr-12 text-[var(--text-primary)] outline-none transition focus:border-[var(--brand-green)] ${errors[name] ? 'border-red-400' : 'border-[var(--border-subtle)]'} ${readOnly ? 'cursor-not-allowed opacity-70' : ''}`} />
          <div className="absolute inset-y-0 right-2 flex flex-col justify-center gap-0.5">
            {([1, -1] as const).map((direction) => {
              const disabled = isPrescriptionStepDisabled(field, fieldValue, direction, readOnly);
              const Arrow = direction > 0 ? ChevronUp : ChevronDown;
              const action = direction > 0 ? 'Increase' : 'Decrease';
              return (
                <button key={direction} type="button" disabled={disabled}
                  aria-label={`${action} ${label}`}
                  title={`${action} ${label}`}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => change(stepPrescriptionValue(field, fieldValue, direction))}
                  className="flex h-5 w-8 items-center justify-center rounded text-[var(--text-secondary)] transition hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--brand-green)] disabled:cursor-not-allowed disabled:opacity-35">
                  <Arrow className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              );
            })}
          </div>
        </div>
        {errors[name] ? <span id={errorId} className="block text-xs text-red-300">{errors[name]}</span> : null}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <label className="block space-y-2 text-sm text-[var(--text-secondary)]">
        <span>Patient name</span>
        <input value={value.patientName ?? ''} onChange={(event) => onChange({ ...value, patientName: event.target.value })}
          maxLength={160} className={`w-full rounded-xl border bg-[var(--bg-card)] px-3 py-3 text-[var(--text-primary)] outline-none focus:border-[var(--brand-green)] ${errors.patientName ? 'border-red-400' : 'border-[var(--border-subtle)]'}`} />
        {errors.patientName ? <span className="block text-xs text-red-300">{errors.patientName}</span> : null}
      </label>
      <div className="grid gap-5 lg:grid-cols-2">
        {(['rightEye', 'leftEye'] as const).map((eye) => (
          <section key={eye} className="rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-5">
            <h3 className="font-semibold text-[var(--text-primary)]">{eye === 'rightEye' ? 'RIGHT EYE (OD)' : 'LEFT EYE (OS)'}</h3>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {fields.map((field) => {
                const key = `${eye}.${field}`;
                return input(key, value[eye][field], (next) => updateEye(eye, field, next), field, false, field === 'axis');
              })}
            </div>
          </section>
        ))}
      </div>
      <section className="rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5">
        <h3 className="font-semibold text-[var(--text-primary)]">Pupillary distance (PD)</h3>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">Enter IPD, or both monocular values. Total is calculated only when both eye values are present.</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          {input('pd', value.pd, (pd) => onChange({ ...value, pd }), 'pd', Boolean(value.rightPd && value.leftPd))}
          {input('rightPd', value.rightPd ?? '', (rightPd) => onChange({ ...value, rightPd }), 'rightPd')}
          {input('leftPd', value.leftPd ?? '', (leftPd) => onChange({ ...value, leftPd }), 'leftPd')}
        </div>
        {errors.pd ? <p className="mt-2 text-xs text-red-300">{errors.pd}</p> : null}
        {errors.rightPd ? <p className="mt-2 text-xs text-red-300">{errors.rightPd}</p> : null}
        {errors.leftPd ? <p className="mt-2 text-xs text-red-300">{errors.leftPd}</p> : null}
      </section>
      <p className="text-xs text-[var(--text-secondary)]">This information is not a diagnosis. Lens options are suggestions only; consult an optician for advice.</p>
    </div>
  );
}
