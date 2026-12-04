import { ClipboardCheck } from 'lucide-react';
import type { Prescription } from '../../types';
import PrescriptionTable from './PrescriptionTable';

export default function PrescriptionSummary({ prescription }: { prescription: Prescription }) {
  return <section className="rounded-2xl border border-[var(--brand-green)]/25 bg-[var(--bg-card)] p-5"><div className="flex items-center gap-3"><ClipboardCheck className="h-5 w-5 text-[var(--brand-green-dark)]" /><h2 className="text-lg font-semibold text-[var(--text-primary)]">Prescription Summary</h2></div><div className="mt-5 text-sm text-[var(--text-secondary)]">Patient: <span className="text-[var(--text-primary)]">{prescription.patientName || 'Not entered'}</span></div><div className="mt-5"><PrescriptionTable prescription={prescription} /></div></section>;
}
