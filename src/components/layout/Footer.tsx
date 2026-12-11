import { useEffect, useState, type ReactNode } from 'react';
import { ArrowRight, ChevronDown, MessageCircle, Send, Globe2, MapPin, CreditCard, Truck, ShieldCheck } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { fetchWebsitePolicies, type WebsitePoliciesDocument } from '../../services/websitePoliciesService';

function FooterLinkGroup({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="min-w-0">
      <h3 className="hidden text-sm font-semibold uppercase tracking-[0.22em] text-white md:block">{title}</h3>
      <button
        type="button"
        aria-controls={id}
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className="flex min-h-11 w-full items-center justify-between border-b border-white/15 py-2 text-left text-xs font-semibold uppercase tracking-[0.16em] text-white md:hidden"
      >
        {title}
        <ChevronDown aria-hidden="true" className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      <div id={id} className={open ? 'block' : 'hidden md:block'}>{children}</div>
    </div>
  );
}

export default function Footer() {
  const { pathname } = useLocation();
  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches);
  const [policySections, setPolicySections] = useState<WebsitePoliciesDocument['sections']>([]);
  const [policyEffectiveDate, setPolicyEffectiveDate] = useState<string | null>(null);
  const [policyError, setPolicyError] = useState<string | null>(null);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width: 767px)');
    const updateIsMobile = () => setIsMobile(mediaQuery.matches);
    mediaQuery.addEventListener('change', updateIsMobile);
    return () => mediaQuery.removeEventListener('change', updateIsMobile);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void fetchWebsitePolicies(controller.signal)
      .then((document) => {
        setPolicySections(document.sections);
        const effectiveDateText = document.sections
          .flatMap((section) => section.blocks)
          .find((block) => block.type === 'paragraph' && block.text.startsWith('Effective date:'));
        const effectiveDate = effectiveDateText?.type === 'paragraph'
          ? effectiveDateText.text.match(/Effective date:\s*([^|]+)/)?.[1]?.trim()
          : undefined;
        setPolicyEffectiveDate(effectiveDate || null);
      })
      .catch((loadError: unknown) => {
        if (loadError instanceof DOMException && loadError.name === 'AbortError') return;
        setPolicyError(loadError instanceof Error ? loadError.message : 'Website policies could not be loaded.');
      });
    return () => controller.abort();
  }, []);

  if (isMobile && pathname !== '/') return null;

  return (
    <footer className="border-t border-[#16416f] bg-gradient-to-br from-[#061B3A] to-[#0B3470] text-[#B9CCE5]">
      <div className="mx-auto grid max-w-7xl grid-cols-2 gap-x-4 gap-y-5 px-4 py-6 sm:px-6 sm:py-8 md:grid-cols-2 md:gap-x-6 md:gap-y-10 md:py-12 xl:grid-cols-[minmax(280px,1.4fr)_repeat(4,minmax(0,1fr))] xl:gap-y-12 xl:px-8 xl:py-14">
        <div className="col-span-2 min-w-0 md:col-span-1">
          <p className="font-serif text-[24px] font-bold italic leading-[1.08] tracking-tight text-[#F2F7FF] sm:text-[36px] lg:text-[40px] xl:text-[42px]">
            <span className="block whitespace-nowrap">Your Vision</span>
            <span className="block whitespace-nowrap">Our Passion.</span>
          </p>
        </div>
        <FooterLinkGroup id="footer-customer-care" title="Customer Care">
          <ul className="mt-2 space-y-2 text-sm md:mt-5 md:space-y-3">
            <li><Link to="/contact" className="inline-flex min-h-11 items-center transition duration-200 hover:translate-x-1 hover:text-[#93C5FD] md:min-h-0">Support</Link></li>
            <li><Link to="/faq" className="inline-flex min-h-11 items-center transition duration-200 hover:translate-x-1 hover:text-[#93C5FD] md:min-h-0">FAQ</Link></li>
            <li><Link to="/shipping-policy" className="inline-flex min-h-11 items-center transition duration-200 hover:translate-x-1 hover:text-[#93C5FD] md:min-h-0">Shipping</Link></li>
          </ul>
        </FooterLinkGroup>
        <FooterLinkGroup id="footer-services" title="Services">
          <ul className="mt-2 space-y-2 text-sm md:mt-5 md:space-y-3">
            <li><Link to="/about" className="inline-flex min-h-11 items-center transition duration-200 hover:translate-x-1 hover:text-[#93C5FD] md:min-h-0">About</Link></li>
            <li><Link to="/services" className="inline-flex min-h-11 items-center transition duration-200 hover:translate-x-1 hover:text-[#93C5FD] md:min-h-0">Services</Link></li>
            <li><Link to="/franchise" className="inline-flex min-h-11 items-center transition duration-200 hover:translate-x-1 hover:text-[#93C5FD] md:min-h-0">Franchise</Link></li>
          </ul>
          <div className="mt-3 flex flex-wrap gap-2 md:mt-6" aria-label="Dream Spex services">
            {[CreditCard, Truck, ShieldCheck].map((Icon, index) => <div key={index} className="rounded-full border border-[#2F78B8] bg-[#0D3F72]/60 p-2.5 text-[#93C5FD]"><Icon className="h-4 w-4" /></div>)}
          </div>
        </FooterLinkGroup>
        <FooterLinkGroup id="footer-help-policies" title="Help & Policies">
          <ul className="mt-2 space-y-1 text-sm md:mt-5 md:space-y-2">
            {policySections.map((section) => (
              <li key={section.id}>
                <Link to={`/faq#${section.id}`} className="inline-flex min-h-11 max-w-full items-center break-words transition duration-200 hover:translate-x-1 hover:text-[#93C5FD] md:min-h-0">
                  {section.title}
                </Link>
              </li>
            ))}
            <li><Link to="/faq" className="inline-flex min-h-11 items-center transition duration-200 hover:translate-x-1 hover:text-[#93C5FD] md:min-h-0">FAQs</Link></li>
          </ul>
          {policyError ? <p role="status" className="mt-3 text-xs leading-5 text-[#F2B8B8]">{policyError}</p> : null}
        </FooterLinkGroup>
        <div className="col-span-2 min-w-0 md:col-span-1">
          <h3 className="text-sm font-semibold uppercase tracking-[0.22em] text-white">Stay Inspired</h3>
          <div className="mt-2 flex flex-nowrap items-center gap-3 md:mt-5" aria-label="Dream Spex social links">
            {[['https://wa.me/+918885681789', MessageCircle], ['mailto:dreamspex2025@gmail.com', Send], ['/about', Globe2]].map(([href, Icon]) => (
              (href as string).startsWith('/') ? (
                <Link key={href as string} to={href as string} aria-label="Visit Dream Spex" className="flex h-11 w-11 items-center justify-center rounded-full border border-[#2F78B8] bg-[#0D3F72]/60 text-[#93C5FD] transition duration-300 hover:-translate-y-1 hover:border-[#93C5FD] hover:bg-[#17558C]">
                  <Icon className="h-4 w-4" />
                </Link>
              ) : (
                <a key={href as string} href={href as string} target={(href as string).startsWith('http') ? '_blank' : undefined} rel={(href as string).startsWith('http') ? 'noreferrer noopener' : undefined} aria-label={(href as string).includes('mailto') ? 'Email Dream Spex' : 'Chat with Dream Spex on WhatsApp'} className="flex h-11 w-11 items-center justify-center rounded-full border border-[#2F78B8] bg-[#0D3F72]/60 text-[#93C5FD] transition duration-300 hover:-translate-y-1 hover:border-[#93C5FD] hover:bg-[#17558C]">
                  <Icon className="h-4 w-4" />
                </a>
              )
            ))}
          </div>
          <div className="mt-4 flex flex-col items-start gap-3 text-sm font-medium md:mt-6 md:gap-4">
            <Link to="/offers" className="group inline-flex min-h-11 items-center gap-2 font-semibold text-white transition duration-200 hover:text-[#93C5FD] md:min-h-0">Explore Current Offers <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" /></Link>
            <Link to="/stores" className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[#66A4E5] px-4 py-2.5 text-sm font-semibold text-white transition duration-300 hover:-translate-y-0.5 hover:border-[#93C5FD] hover:bg-[#174D82] hover:shadow-[0_10px_25px_rgba(8,47,94,0.35)] md:px-5 md:py-3">
              <MapPin className="h-4 w-4 text-[#93C5FD]" /> Find a Dream Spex Store
            </Link>
          </div>
        </div>
      </div>
      {policyEffectiveDate ? (
        <div className="border-t border-[#315D91] px-4 py-3 text-center text-xs text-[#B9CCE5] sm:px-6">
          Website Policies Effective From: {policyEffectiveDate}
        </div>
      ) : null}
      <div className="border-t border-[#315D91] bg-[#09284F]/80 px-4 py-4 text-center text-xs text-[#B9CCE5] sm:py-5 md:py-7 md:text-sm lg:px-8">
        <span>Copyright © 2026 Dream Spex.</span>
      </div>
    </footer>
  );
}
