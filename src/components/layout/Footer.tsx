import { useEffect, useState, type ReactNode } from 'react';
import { ArrowRight, ChevronDown, MessageCircle, Send, Globe2, MapPin, CreditCard, Truck, ShieldCheck } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';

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

  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width: 767px)');
    const updateIsMobile = () => setIsMobile(mediaQuery.matches);
    mediaQuery.addEventListener('change', updateIsMobile);
    return () => mediaQuery.removeEventListener('change', updateIsMobile);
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
        <div className="col-span-2 min-w-0 md:col-span-1">
          <h3 className="text-sm font-semibold uppercase tracking-[0.22em] text-white">Visit Our Store</h3>
          <p className="mt-2 text-sm font-medium text-white md:mt-5">Dream Spex</p>
          <iframe
            src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d1903.1327154509477!2d78.57042614077469!3d17.44700537734677!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x3bcb9d5ca95ac6e9%3A0xcd9a353aaf0e61c1!2sDream%20Spex!5e0!3m2!1sen!2sin!4v1795757992496!5m2!1sen!2sin"
            width="600"
            height="450"
            style={{ border: 0 }}
            allowFullScreen
            loading="lazy"
            referrerPolicy="strict-origin-when-cross-origin"
            title="Dream Spex store location"
            className="mt-2 block h-[135px] w-full max-w-full rounded-lg sm:h-[145px] md:mt-3 md:h-[200px] md:max-w-[260px]"
          />
        </div>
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
      <div className="border-t border-[#315D91] bg-[#09284F]/80 px-4 py-4 text-center text-xs text-[#B9CCE5] sm:py-5 md:py-7 md:text-sm lg:px-8">
        <span>Copyright © 2026 Dream Spex.</span>
      </div>
    </footer>
  );
}
