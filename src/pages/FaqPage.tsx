import { useCallback, useEffect, useState } from 'react';
import { ChevronDown, Printer } from 'lucide-react';
import Footer from '../components/layout/Footer';
import Navbar from '../components/layout/Navbar';
import SectionTitle from '../components/ui/SectionTitle';
import { fetchWebsitePolicies, type WebsitePoliciesBlock, type WebsitePoliciesDocument } from '../services/websitePoliciesService';
import { useLocation } from 'react-router-dom';

function LinkedText({ text }: { text: string }) {
  const parts = text.split(/((?:https?:\/\/|mailto:|tel:)[^\s]+)/g);
  return parts.map((part, index) => {
    if (/^(?:https?:\/\/|mailto:|tel:)/.test(part)) {
      const external = /^https?:\/\//.test(part);
      const label = part.replace(/^(?:mailto:|tel:)/, '');
      return <a key={`${part}-${index}`} href={part} target={external ? '_blank' : undefined} rel={external ? 'noreferrer' : undefined} className="break-all text-[var(--brand-green-dark)] underline underline-offset-2">{label}</a>;
    }
    return part;
  });
}

function ContentBlock({ block }: { block: WebsitePoliciesBlock }) {
  if (block.type === 'heading') {
    return <h3 className="pt-3 text-lg font-semibold text-[var(--text-primary)]">{block.text}</h3>;
  }
  if (block.type === 'list') {
    const List = block.style === 'number' ? 'ol' : 'ul';
    return (
      <List className={`space-y-2 pl-6 text-sm leading-7 text-[var(--text-secondary)] ${block.style === 'number' ? 'list-decimal' : 'list-disc'}`}>
        {block.items.map((item) => <li key={item}><LinkedText text={item} /></li>)}
      </List>
    );
  }
  return <p className="text-sm leading-7 text-[var(--text-secondary)] sm:text-base"><LinkedText text={block.text} /></p>;
}

function PolicySections({ document }: { document: WebsitePoliciesDocument }) {
  return (
    <div className="mt-8 space-y-5">
      {document.sections.map((section, index) => (
        <details id={section.id} key={`${section.id}-${index}`} className="group scroll-mt-28 rounded-[24px] border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-5 [&::-webkit-details-marker]:hidden sm:p-7">
            <h2 className="text-lg font-semibold tracking-tight text-[var(--text-primary)] sm:text-xl">{section.title}</h2>
            <ChevronDown aria-hidden="true" className="h-5 w-5 shrink-0 text-[var(--text-secondary)] transition-transform duration-200 group-open:rotate-180" />
          </summary>
          <div className="space-y-4 break-words px-5 pb-6 [overflow-wrap:anywhere] sm:px-7 sm:pb-8">
            {section.blocks.map((block, blockIndex) => <ContentBlock key={`${section.title}-${blockIndex}`} block={block} />)}
          </div>
        </details>
      ))}
    </div>
  );
}

const policyRoutes: Record<string, string> = {
  '/terms': 'policy-terms',
  '/privacy-policy': 'policy-privacy',
  '/shipping-policy': 'policy-shipping',
  '/return-policy': 'policy-returns',
};

export default function FaqPage() {
  const location = useLocation();
  const [document, setDocument] = useState<WebsitePoliciesDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const targetSectionId = location.hash.slice(1) || policyRoutes[location.pathname] || '';

  const loadDocument = useCallback(async (signal?: AbortSignal) => {
    try {
      const content = await fetchWebsitePolicies(signal);
      setDocument(content);
      setError(null);
    } catch (loadError) {
      if (loadError instanceof DOMException && loadError.name === 'AbortError') return;
      setError(loadError instanceof Error ? loadError.message : 'Website policies could not be loaded.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadDocument(controller.signal);
    const refresh = window.setInterval(() => {
      if (window.document.visibilityState === 'visible') void loadDocument();
    }, 60_000);
    return () => {
      controller.abort();
      window.clearInterval(refresh);
    };
  }, [loadDocument]);

  useEffect(() => {
    if (loading || !targetSectionId) return;
    const target = window.document.getElementById(targetSectionId);
    if (!(target instanceof HTMLDetailsElement)) return;
    target.open = true;
    window.requestAnimationFrame(() => target.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }, [loading, targetSectionId]);

  const hasSections = Boolean(document?.sections.length);

  return (
    <div className="website-policies-page min-h-screen bg-[var(--bg-primary)] text-[var(--text-primary)]">
      <div className="no-print"><Navbar /></div>
      <main className="website-policies-print mx-auto max-w-5xl px-4 py-10 sm:py-14 lg:px-8">
        <div className="no-print">
          <SectionTitle eyebrow="Help & information" title="FAQs & website policies" description="Clear information about your DreamSpex account, orders, payments, delivery, returns and privacy." />
          <div className="mt-6 flex flex-col gap-4 rounded-[24px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div>
              <p className="text-sm font-semibold text-[var(--text-primary)]">Policies effective 10 December 2026</p>
              <p className="mt-1 text-sm text-[var(--text-secondary)]">Order-specific options and eligibility are confirmed in checkout or your account before you submit a request.</p>
            </div>
            <button type="button" onClick={() => window.print()} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full border border-[var(--border-subtle)] px-4 py-2 text-sm font-semibold text-[var(--text-primary)] transition hover:border-[var(--brand-green)]/50 hover:bg-[var(--bg-secondary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-green)]">
              <Printer aria-hidden="true" className="h-4 w-4" /> Print / Save as PDF
            </button>
          </div>
          {document?.sections.length ? <nav aria-label="Policy contents" className="mt-6 rounded-[24px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 sm:p-6">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">On this page</h2>
            <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {document.sections.map((section) => <li key={section.id}>
                <a href={`#${section.id}`} onClick={() => {
                  const target = window.document.getElementById(section.id);
                  if (target instanceof HTMLDetailsElement) target.open = true;
                }} className="inline-flex min-h-11 items-center text-sm text-[var(--brand-green-dark)] underline-offset-4 hover:underline">
                  {section.title}
                </a>
              </li>)}
            </ul>
          </nav> : null}
        </div>
        {loading && !document ? (
          <p role="status" className="mt-8 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 text-sm text-[var(--text-secondary)]">Loading website information…</p>
        ) : null}
        {error ? (
          <div role="alert" className="mt-8 rounded-2xl border border-red-300/30 bg-red-400/10 p-6 text-sm text-[var(--text-primary)]">
            <p>{error}</p>
            <button type="button" onClick={() => { setLoading(true); void loadDocument(); }} className="mt-4 rounded-full border border-[var(--border-subtle)] px-4 py-2 font-semibold">Try again</button>
          </div>
        ) : null}
        {!loading && !error && !hasSections ? (
          <p className="mt-8 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 text-sm text-[var(--text-secondary)]">No website information is available yet.</p>
        ) : null}
        {document && hasSections ? (
          <>
            <div className="mt-8 rounded-[24px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 text-sm leading-7 text-[var(--text-primary)] sm:p-6">
              <h2 className="font-semibold">{document.title}</h2>
              <p className="mt-1 text-[var(--text-secondary)]">{document.subtitle}</p>
            </div>
            <PolicySections document={document} />
          </>
        ) : null}
      </main>
      <div className="no-print"><Footer /></div>
    </div>
  );
}
