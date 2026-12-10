import { useState } from 'react';
import { Eye, Pencil, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import Button from '../ui/Button';
import AdminLensImageUpload from './AdminLensImageUpload';
import LensImageThumbnail from './LensImageThumbnail';
import type { LensCategory, LensOption } from '../../services/prescriptionService';
import type { AdminLensCategoryRequest } from '../../services/adminService';
import { formatINR } from '../../utils/currency';

type LensStatusFilter = 'ALL' | 'ACTIVE' | 'INACTIVE';

type Props = {
  categories: LensCategory[];
  options: LensOption[];
  searchTerm: string;
  statusFilter: LensStatusFilter;
  onSave: (id: string | null, value: AdminLensCategoryRequest) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onUploadImage: (file: File) => Promise<string>;
};

const emptyCategory: AdminLensCategoryRequest = {
  name: '',
  description: '',
  imageUrl: null,
  active: true,
  requiresPrescription: false,
  displayOrder: 0,
};

const fieldClass = 'mt-2 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--brand-green)]';

export default function AdminLensCategoryPanel({ categories, options, searchTerm, statusFilter, onSave, onDelete, onUploadImage }: Props) {
  const [editing, setEditing] = useState<LensCategory | null>(null);
  const [draft, setDraft] = useState<AdminLensCategoryRequest>(emptyCategory);
  const [modalOpen, setModalOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [busyCategoryId, setBusyCategoryId] = useState('');
  const [error, setError] = useState('');

  const open = (category?: LensCategory) => {
    setModalOpen(true);
    setEditing(category ?? null);
    setDraft(category ? {
      name: category.name,
      description: category.description,
      imageUrl: category.imageUrl,
      active: category.active,
      requiresPrescription: category.requiresPrescription,
      displayOrder: category.displayOrder,
    } : emptyCategory);
    setError('');
  };

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onSave(editing?.id ?? null, {
        ...draft,
        name: draft.name.trim(),
        description: draft.description.trim(),
        imageUrl: draft.imageUrl?.trim() || null,
      });
      setModalOpen(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to save lens category.');
    } finally {
      setBusy(false);
    }
  };

  const toggleStatus = async (category: LensCategory) => {
    setBusyCategoryId(category.id);
    setError('');
    try {
      await onSave(category.id, {
        name: category.name,
        description: category.description,
        imageUrl: category.imageUrl,
        active: !category.active,
        requiresPrescription: category.requiresPrescription,
        displayOrder: category.displayOrder,
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to update lens category status.');
    } finally {
      setBusyCategoryId('');
    }
  };

  const remove = async (category: LensCategory) => {
    if (!window.confirm(`Delete "${category.name}"? Categories in use cannot be deleted.`)) return;
    setBusyCategoryId(category.id);
    setError('');
    try {
      await onDelete(category.id);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to delete lens category.');
    } finally {
      setBusyCategoryId('');
    }
  };

  const search = searchTerm.trim().toLowerCase();
  const visibleCategories = categories.filter((category) => {
    const matchesSearch = !search || [category.name, category.description]
      .some((value) => value.toLowerCase().includes(search));
    const matchesStatus = statusFilter === 'ALL'
      || category.active === (statusFilter === 'ACTIVE');
    return matchesSearch && matchesStatus;
  });

  return <section className="mt-6">
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--brand-green-dark)]">Level 1</p><h2 className="mt-1 text-xl font-semibold">Main lens categories</h2><p className="mt-1 text-sm text-[var(--text-secondary)]">These are the top-level choices shown to customers. Prices are configured on each lens type, not on the main category.</p></div>
      <Button type="button" onClick={() => open()}><Plus className="mr-2 h-4 w-4" />Add category</Button>
    </div>
    <div className="grid gap-5 md:grid-cols-2">
      {visibleCategories.map((category) => {
        const lensTypes = options.filter((option) =>
          option.category === 'TYPE' && option.lensCategoryId === category.id)
          .slice()
          .sort((first, second) => first.displayOrder - second.displayOrder || first.name.localeCompare(second.name));
        const typeCount = lensTypes.length;
        const Icon = category.requiresPrescription ? Eye : ShieldCheck;
        return <article key={category.id} className="flex min-h-64 flex-col rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-sm">
          <div className="flex items-start justify-between gap-4">
            <div className="flex min-w-0 items-center gap-4">
              <LensImageThumbnail imageUrl={category.imageUrl} alt={category.name}
                className="h-12 w-12 shrink-0 rounded-2xl bg-[var(--brand-green)]/15 text-[var(--brand-green-dark)]"
                fallback={<Icon className="h-6 w-6" />} />
              <div className="min-w-0"><h3 className="truncate text-lg font-semibold text-[var(--text-primary)]">{category.name}</h3><p className="mt-1 text-xs text-[var(--text-secondary)]">Display order {category.displayOrder}</p></div>
            </div>
            <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${category.active ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-200' : 'bg-slate-500/10 text-[var(--text-secondary)]'}`}>{category.active ? 'Active' : 'Inactive'}</span>
          </div>
          <p className="mt-5 min-h-12 text-sm leading-6 text-[var(--text-secondary)]">{category.description}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <span className="rounded-full bg-[var(--bg-primary)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)]">{category.requiresPrescription ? 'Prescription required' : 'No prescription required'}</span>
            <span className="rounded-full bg-[var(--brand-green)]/10 px-3 py-1.5 text-xs font-semibold text-[var(--brand-green-dark)]">{typeCount} {typeCount === 1 ? 'lens type' : 'lens types'}</span>
          </div>
          {lensTypes.length ? <div className="mt-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3">
            <p className="text-xs font-semibold text-[var(--text-secondary)]">Lens types and additional prices</p>
            <ul className="mt-2 max-h-40 space-y-2 overflow-y-auto">
              {lensTypes.map((type) => <li key={type.id} className="flex items-center justify-between gap-3 text-sm">
                <span className="min-w-0 truncate text-[var(--text-primary)]">{type.name}{!type.available ? <span className="ml-1 text-xs text-[var(--text-secondary)]">(inactive)</span> : null}</span>
                <span className="shrink-0 font-semibold text-[var(--brand-green-dark)]">
                  {type.additionalCost == null ? 'Price not configured' : formatINR(type.additionalCost)}
                </span>
              </li>)}
            </ul>
          </div> : null}
          <div className="mt-auto flex flex-wrap gap-2 border-t border-[var(--border-subtle)] pt-5">
            <Button type="button" variant="secondary" className="flex-1" onClick={() => open(category)}><Pencil className="mr-2 h-4 w-4" />Edit</Button>
            <Button type="button" variant="ghost" disabled={busyCategoryId === category.id} onClick={() => void toggleStatus(category)}>{category.active ? 'Deactivate' : 'Activate'}</Button>
            <Button type="button" variant="ghost" className="text-red-600 dark:text-red-300" aria-label={`Delete ${category.name}`} title="Delete category"
              disabled={busyCategoryId === category.id} onClick={() => void remove(category)}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </article>;
      })}
      {!visibleCategories.length ? <div className="rounded-3xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-card)] p-10 text-center md:col-span-2">
        <p className="font-semibold text-[var(--text-primary)]">{categories.length ? 'No categories match these filters' : 'No main categories configured'}</p>
        <p className="mt-2 text-sm text-[var(--text-secondary)]">Try a different search or create a category to get started.</p>
      </div> : null}
    </div>
    {modalOpen ? <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4" role="presentation">
      <section role="dialog" aria-modal="true" aria-labelledby="lens-category-title" className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-2xl sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--brand-green-dark)]">Main category</p>
        <h2 id="lens-category-title" className="mt-2 text-2xl font-semibold text-[var(--text-primary)]">{editing ? 'Edit category' : 'Create category'}</h2>
        <p className="mt-2 text-sm text-[var(--text-secondary)]">Define the customer-facing category and whether it requires prescription details. Lens type prices are managed separately.</p>
        <form className="mt-5 space-y-4" onSubmit={(event) => void save(event)}>
          <label className="block text-sm">Name<input required maxLength={120} className={fieldClass} value={draft.name} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} /></label>
          <label className="block text-sm">Description<textarea required maxLength={1000} rows={3} className={fieldClass} value={draft.description} onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))} /></label>
          <AdminLensImageUpload imageUrl={draft.imageUrl ?? ''} disabled={busy}
            onChange={(imageUrl) => setDraft((current) => ({ ...current, imageUrl: imageUrl || null }))}
            onUpload={onUploadImage} onUploadingChange={setUploadingImage} />
          <label className="block text-sm">Display order<input required type="number" min="0" max="10000" className={fieldClass} value={draft.displayOrder} onChange={(event) => setDraft((current) => ({ ...current, displayOrder: Number(event.target.value) }))} /></label>
          <label className="flex items-center gap-3 text-sm"><input type="checkbox" checked={draft.requiresPrescription} onChange={(event) => setDraft((current) => ({ ...current, requiresPrescription: event.target.checked }))} />Require prescription details</label>
          <label className="flex items-center gap-3 text-sm"><input type="checkbox" checked={draft.active} onChange={(event) => setDraft((current) => ({ ...current, active: event.target.checked }))} />Active for customer selection</label>
          {error ? <p role="alert" className="text-sm text-red-300">{error}</p> : null}
          <div className="flex justify-end gap-3"><Button type="button" variant="ghost" disabled={busy || uploadingImage} onClick={() => setModalOpen(false)}>Cancel</Button><Button type="submit" disabled={busy || uploadingImage}>{busy ? 'Saving…' : uploadingImage ? 'Uploading image...' : 'Save category'}</Button></div>
        </form>
      </section>
    </div> : null}
  </section>;
}
