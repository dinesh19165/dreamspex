import { useCallback, useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import Footer from '../components/layout/Footer';
import Navbar from '../components/layout/Navbar';
import SectionTitle from '../components/ui/SectionTitle';
import { fetchWebsitePolicies, type WebsitePoliciesBlock, type WebsitePoliciesDocument } from '../services/websitePoliciesService';

function LinkedText({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s]+)/g);
  return parts.map((part, index) => {
    if (/^https?:\/\//.test(part)) {
      return <a key={`${part}-${index}`} href={part} target="_blank" rel="noreferrer" className="break-all text-cyan-300 underline underline-offset-2">{part}</a>;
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
        <details key={`${section.title}-${index}`} className="group scroll-mt-28 rounded-[24px] border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm">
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

export default function FaqPage() {
  const [document, setDocument] = useState<WebsitePoliciesDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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

  const hasSections = Boolean(document?.sections.length);

  return (
    <div className="min-h-screen bg-[var(--bg-primary)] text-[var(--text-primary)]">
      <Navbar />
      <main className="mx-auto max-w-5xl px-4 py-12 sm:py-16 lg:px-8">
        <SectionTitle eyebrow="Help & information" title="Frequently asked questions" description="Browse DreamSpex help information and the website policy drafts." />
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
            <div className="mt-8 rounded-[24px] border border-amber-400/30 bg-amber-400/10 p-5 text-sm leading-7 text-[var(--text-primary)] sm:p-6">
              <h2 className="font-semibold">{document.title}</h2>
              <p className="mt-1 text-[var(--text-secondary)]">{document.subtitle}</p>
              <p className="mt-3 text-amber-700 dark:text-amber-200">Draft for business confirmation and legal review.</p>
            </div>
            <PolicySections document={document} />
          </>
        ) : null}
      </main>
      <Footer />
    </div>
  );
}
