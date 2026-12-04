import { UploadCloud } from 'lucide-react';
import type { DragEvent, ChangeEvent } from 'react';

type PrescriptionUploadProps = { onFile: (file: File) => void };

export default function PrescriptionUpload({ onFile }: PrescriptionUploadProps) {
  const accept = '.jpg,.jpeg,.png,.pdf';
  const handleDrop = (event: DragEvent<HTMLLabelElement>) => { event.preventDefault(); const file = event.dataTransfer.files[0]; if (file) onFile(file); };
  const handleChange = (event: ChangeEvent<HTMLInputElement>) => { const file = event.target.files?.[0]; if (file) onFile(file); };
  return <label onDragOver={(event) => event.preventDefault()} onDrop={handleDrop} className="flex min-h-56 cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-primary)] p-6 text-center transition hover:border-[var(--brand-green)]/60 hover:bg-[var(--brand-green)]/5"><UploadCloud className="h-9 w-9 text-[var(--brand-green-dark)]" /><p className="mt-4 text-lg font-semibold text-[var(--text-primary)]">Upload prescription</p><p className="mt-2 text-sm text-[var(--text-secondary)]">Drag and drop your prescription or browse files</p><span className="mt-5 inline-flex items-center gap-2 rounded-full bg-[var(--brand-green)] px-5 py-3 text-sm font-semibold text-[#101810]">Choose a file</span><p className="mt-4 text-xs text-[var(--text-secondary)]">JPG, JPEG, PNG or PDF · Maximum 10 MB</p><input type="file" accept={accept} onChange={handleChange} className="sr-only" /></label>;
}