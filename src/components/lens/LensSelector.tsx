import { Check, ChevronDown, ChevronUp, Eye, Layers3, PackageOpen, Sparkles } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import type { LensOption } from '../../services/prescriptionService';
import { resolveCmsMediaUrl } from '../../config/api';
import { formatINR } from '../../utils/currency';

type LensSelectorProps = {
  options: LensOption[];
  selectedCodes: string[];
  onChange: (codes: string[]) => void;
  onReview?: () => void;
};

type LensSelectionSection = 'type' | 'variant' | 'coating' | 'material' | 'review' | 'closed';

type LensSelectionImageProps = {
  imageUrl: string | null | undefined;
  alt: string;
  className: string;
  fallback: ReactNode;
};

export function LensSelectionImage({ imageUrl, alt, className, fallback }: LensSelectionImageProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const src = imageUrl ? resolveCmsMediaUrl(imageUrl) ?? imageUrl : '';

  useEffect(() => {
    setImageFailed(false);
  }, [src]);

  return <span className={`flex shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[var(--bg-primary)] ${className}`}>
    {src && !imageFailed
      ? <img src={src} alt={alt} className="h-full w-full object-contain p-1" loading="lazy" decoding="async" onError={() => setImageFailed(true)} />
      : <span className="flex h-full w-full items-center justify-center text-[var(--brand-green-dark)]" role="img" aria-label={`${alt} image unavailable`}>{fallback}</span>}
  </span>;
}

export default function LensSelector({ options, selectedCodes, onChange, onReview }: LensSelectorProps) {
  const [expandedSection, setExpandedSection] = useState<LensSelectionSection | null>(null);
  const types = options.filter((option) => option.category === 'TYPE' && option.available);
  const selectedType = types.find((option) => selectedCodes.includes(option.code));
  const childCategories = options.filter((option) =>
    option.category === 'MODEL' && option.available && option.parentCode === selectedType?.code);
  const selectedChildCategory = childCategories.find((option) => selectedCodes.includes(option.code));
  const optionIsApplicable = (option: LensOption) => Boolean(selectedType && option.applicableTo.some((mapping) =>
    mapping.lensCategoryId === selectedType.lensCategoryId
      && (mapping.lensTypeCode === null || mapping.lensTypeCode === selectedType.code)));
  const applicableCoatings = options.filter((option) =>
    option.category === 'COATING' && option.available && optionIsApplicable(option));
  const applicableMaterials = options.filter((option) =>
    option.category === 'MATERIAL' && option.available && optionIsApplicable(option));
  const selectedCoatings = applicableCoatings.filter((option) => selectedCodes.includes(option.code));
  const selectedMaterial = applicableMaterials.find((option) => selectedCodes.includes(option.code));

  const defaultSection: LensSelectionSection | null = !selectedType ? 'type'
    : childCategories.length && !selectedChildCategory ? 'variant'
      : applicableCoatings.length && !selectedCoatings.length ? 'coating'
        : applicableMaterials.length && !selectedMaterial ? 'material'
          : null;
  const activeSection = expandedSection === null ? defaultSection
    : expandedSection === 'closed' || expandedSection === 'review' ? null
      : expandedSection;
  const toggleSection = (section: Exclude<LensSelectionSection, 'review' | 'closed'>) => {
    setExpandedSection(activeSection === section ? 'closed' : section);
  };
  const nextAfterType = (typeCode: string): Exclude<LensSelectionSection, 'type' | 'closed' | 'review'> | 'review' => {
    const type = types.find((option) => option.code === typeCode);
    if (!type) return 'review';
    const children = options.filter((option) =>
      option.category === 'MODEL' && option.available && option.parentCode === type.code);
    if (children.length) return 'variant';
    const applies = (option: LensOption) => option.applicableTo.some((mapping) =>
      mapping.lensCategoryId === type.lensCategoryId
        && (mapping.lensTypeCode === null || mapping.lensTypeCode === type.code));
    if (options.some((option) => option.category === 'COATING' && option.available && applies(option))) return 'coating';
    if (options.some((option) => option.category === 'MATERIAL' && option.available && applies(option))) return 'material';
    return 'review';
  };
  const nextAfterVariant = (): 'coating' | 'material' | 'review' => applicableCoatings.length ? 'coating'
    : applicableMaterials.length ? 'material' : 'review';
  const sectionHeader = (
    section: Exclude<LensSelectionSection, 'review' | 'closed'>,
    number: number,
    title: string,
    summary: string,
    complete: boolean,
  ) => {
    const open = activeSection === section;
    const Chevron = open ? ChevronUp : ChevronDown;
    return <button type="button" aria-expanded={open} onClick={() => toggleSection(section)}
      className={`flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition ${open ? 'bg-[var(--brand-green)]/10' : 'hover:bg-[var(--bg-primary)]'}`}>
      <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${complete ? 'bg-[var(--brand-green)] text-[#101810]' : 'bg-[var(--bg-primary)] text-[var(--text-secondary)]'}`}>{complete ? <Check className="h-4 w-4" /> : number}</span>
      <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-[var(--text-primary)]">{title}</span><span className="block truncate text-xs text-[var(--text-secondary)]">{summary}</span></span>
      <Chevron className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" />
    </button>;
  };

  const chooseType = (code: string) => {
    const type = types.find((option) => option.code === code);
    if (!type) return;
    const retained = selectedCodes.filter((selected) => {
      const option = options.find((item) => item.code === selected);
      if (!option || option.category === 'TYPE' || option.category === 'MODEL') return false;
      return option.category !== 'COATING' && option.category !== 'MATERIAL'
        || option.applicableTo.some((mapping) => mapping.lensCategoryId === type.lensCategoryId
          && (mapping.lensTypeCode === null || mapping.lensTypeCode === type.code));
    });
    onChange([...retained, code]);
    setExpandedSection(nextAfterType(code));
  };

  const chooseChildCategory = (code: string) => {
    if (selectedCodes.includes(code)) {
      onChange(selectedCodes.filter((selected) => selected !== code));
      setExpandedSection('variant');
      return;
    }
    onChange([...selectedCodes.filter((selected) =>
      !options.some((option) => option.category === 'MODEL' && option.code === selected)), code]);
    setExpandedSection(nextAfterVariant());
  };

  const chooseOption = (option: LensOption) => {
    if (!option.available || option.additionalCost == null || !optionIsApplicable(option)) return;
    if (selectedCodes.includes(option.code)) {
      onChange(selectedCodes.filter((code) => code !== option.code));
      setExpandedSection(option.category === 'COATING' ? 'coating' : 'material');
      return;
    }
    const withoutSameGroup = option.category === 'MATERIAL'
      ? selectedCodes.filter((code) => !options.some((item) => item.code === code && item.category === 'MATERIAL'))
      : selectedCodes;
    onChange([...withoutSameGroup, option.code]);
    if (option.category === 'COATING') {
      setExpandedSection(applicableMaterials.length ? 'material' : 'review');
    } else {
      setExpandedSection('review');
    }
  };

  return (
    <div className="space-y-3">
      <section className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)]">
        {sectionHeader('type', 3, 'Lens type', selectedType?.name ?? 'Choose a lens type', Boolean(selectedType))}
        {activeSection === 'type' ? <div className="border-t border-[var(--border-subtle)] p-3">
          {types.length ? <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {types.map((type) => {
              const selected = selectedType?.code === type.code;
              return <button key={type.code} type="button" aria-pressed={selected}
                onClick={() => chooseType(type.code)}
                className={`min-w-0 rounded-xl border p-3 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-green)] ${selected ? 'border-[var(--brand-green)] bg-[var(--brand-green)]/10' : 'border-[var(--border-subtle)] bg-[var(--bg-primary)] hover:border-[var(--brand-green)]/50'}`}>
                <span className="relative mb-3 block aspect-[4/3] w-full">
                  <LensSelectionImage imageUrl={type.imageUrl} alt={type.name} className="h-full w-full rounded-lg"
                    fallback={<Eye className="h-7 w-7" />} />
                  {selected ? <span className="absolute right-2 top-2 rounded-full bg-[var(--bg-card)] p-1.5"><Check className="h-4 w-4 text-[var(--brand-green-dark)]" /></span> : null}
                </span>
                <span className="block break-words text-sm font-semibold text-[var(--text-primary)]">{type.name}</span>
                {type.benefits ? <span className="mt-1 block text-xs leading-4 text-[var(--text-secondary)]">{type.benefits}</span> : null}
                <span className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[var(--brand-green-dark)]">{type.additionalCost == null ? 'Price not configured' : type.additionalCost === 0 ? 'Included' : `+${formatINR(type.additionalCost)}`}</span>
                  {type.preparationDays ? <span className="text-[var(--text-secondary)]">{type.preparationDays} days</span> : null}
                </span>
              </button>;
            })}
          </div> : <p className="rounded-xl border border-dashed border-[var(--border-subtle)] p-3 text-sm text-[var(--text-secondary)]">No active lens types are configured for this category.</p>}
        </div> : null}
      </section>

      {selectedType && childCategories.length ? <section className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)]">
        {sectionHeader('variant', 4, 'Lens variant', selectedChildCategory?.name ?? 'Choose a lens variant', Boolean(selectedChildCategory))}
        {activeSection === 'variant' ? <div className="border-t border-[var(--border-subtle)] p-3">
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {childCategories.map((child) => {
              const selected = selectedChildCategory?.code === child.code;
              return <button key={child.code} type="button" aria-pressed={selected}
                onClick={() => chooseChildCategory(child.code)}
                className={`flex min-w-0 flex-col rounded-xl border p-3 text-left transition ${selected ? 'border-[var(--brand-green)] bg-[var(--brand-green)]/10' : 'border-[var(--border-subtle)] bg-[var(--bg-primary)] hover:border-[var(--brand-green)]/50'}`}>
                <LensSelectionImage imageUrl={child.imageUrl} alt={child.name} className="mb-3 aspect-[4/3] w-full"
                  fallback={<Layers3 className="h-5 w-5" />} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="flex items-start justify-between gap-2"><span className="break-words text-sm font-semibold text-[var(--text-primary)]">{child.name}</span>{selected ? <Check className="h-4 w-4 shrink-0 text-[var(--brand-green-dark)]" /> : null}</span>
                  {child.benefits ? <span className="mt-1 block break-words text-xs leading-4 text-[var(--text-secondary)]">{child.benefits}</span> : null}
                  <span className="mt-auto pt-2 text-xs font-semibold text-[var(--brand-green-dark)]">{child.additionalCost == null ? 'Price not configured' : child.additionalCost === 0 ? 'Included' : `+${formatINR(child.additionalCost)}`}{child.preparationDays ? ` · ${child.preparationDays} days` : ''}</span>
                </span>
              </button>;
            })}
          </div>
        </div> : null}
      </section> : null}

      {selectedType && applicableCoatings.length ? <section className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)]">
        {sectionHeader('coating', 5, 'Coating', selectedCoatings.length ? selectedCoatings.map((option) => option.name).join(', ') : 'Optional — choose if needed', Boolean(selectedCoatings.length))}
        {activeSection === 'coating' ? <div className="border-t border-[var(--border-subtle)] p-3">
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {applicableCoatings.map((option) => {
              const selected = selectedCodes.includes(option.code);
              const canSelect = option.additionalCost != null;
              return <button key={option.code} type="button" aria-pressed={selected} disabled={!canSelect}
                onClick={() => chooseOption(option)}
                className={`min-w-0 rounded-xl border p-3 text-left transition disabled:cursor-not-allowed disabled:opacity-50 ${selected ? 'border-[var(--brand-green)] bg-[var(--brand-green)]/10' : 'border-[var(--border-subtle)] bg-[var(--bg-primary)] hover:border-[var(--brand-green)]/50'}`}>
                <LensSelectionImage imageUrl={option.imageUrl} alt={option.name} className="mb-3 aspect-[4/3] w-full"
                  fallback={<Sparkles className="h-7 w-7" />} />
                <span className="flex items-start justify-between gap-2"><span className="text-sm font-semibold text-[var(--text-primary)]">{option.name}</span>{selected ? <Check className="h-4 w-4 shrink-0 text-[var(--brand-green-dark)]" /> : null}</span>
                {option.benefits ? <span className="mt-1 block text-xs leading-4 text-[var(--text-secondary)]">{option.benefits}</span> : null}
                <span className="mt-2 block text-xs font-semibold text-[var(--brand-green-dark)]">{option.additionalCost == null ? 'Price not configured' : option.additionalCost === 0 ? 'Included' : `+${formatINR(option.additionalCost)}`}</span>
              </button>;
            })}
          </div>
        </div> : null}
      </section> : null}

      {selectedType && applicableMaterials.length ? <section className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)]">
        {sectionHeader('material', 6, 'Lens material', selectedMaterial?.name ?? 'Optional — choose if needed', Boolean(selectedMaterial))}
        {activeSection === 'material' ? <div className="border-t border-[var(--border-subtle)] p-3">
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {applicableMaterials.map((option) => {
              const selected = selectedCodes.includes(option.code);
              const canSelect = option.additionalCost != null;
              return <button key={option.code} type="button" aria-pressed={selected} disabled={!canSelect}
                onClick={() => chooseOption(option)}
                className={`min-w-0 rounded-xl border p-3 text-left transition disabled:cursor-not-allowed disabled:opacity-50 ${selected ? 'border-[var(--brand-green)] bg-[var(--brand-green)]/10' : 'border-[var(--border-subtle)] bg-[var(--bg-primary)] hover:border-[var(--brand-green)]/50'}`}>
                <LensSelectionImage imageUrl={option.imageUrl} alt={option.name} className="mb-3 aspect-[4/3] w-full"
                  fallback={<PackageOpen className="h-7 w-7" />} />
                <span className="flex items-start justify-between gap-2"><span className="text-sm font-semibold text-[var(--text-primary)]">{option.name}</span>{selected ? <Check className="h-4 w-4 shrink-0 text-[var(--brand-green-dark)]" /> : null}</span>
                {option.benefits ? <span className="mt-1 block text-xs leading-4 text-[var(--text-secondary)]">{option.benefits}</span> : null}
                <span className="mt-2 block text-xs font-semibold text-[var(--brand-green-dark)]">{option.additionalCost == null ? 'Price not configured' : option.additionalCost === 0 ? 'Included' : `+${formatINR(option.additionalCost)}`}</span>
              </button>;
            })}
          </div>
        </div> : null}
      </section> : null}
      <button type="button" onClick={() => {
        setExpandedSection('review');
        onReview?.();
        document.getElementById('lens-configuration-review')?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
      }}
        className="flex min-h-12 w-full items-center justify-between rounded-xl border border-[var(--brand-green)]/30 bg-[var(--brand-green)]/5 px-4 py-3 text-left text-sm font-semibold text-[var(--brand-green-dark)]">
        <span>7. Review configuration and price</span><ChevronDown className="h-4 w-4" />
      </button>
      <p className="text-xs leading-5 text-[var(--text-secondary)]">Suggestions are informational and are not medical advice. An optician should review complex prescriptions.</p>
    </div>
  );
}
