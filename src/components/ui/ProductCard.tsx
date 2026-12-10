import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Check, Copy, FileText, Glasses, Heart, Image, MessageCircle, Share2, ShoppingCart, Star } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useShop } from '../../context/ShopContext';
import type { Product } from '../../types';
import { formatINR } from '../../utils/currency';
import { getDiscountPercentage } from '../../utils/pricing';
import { formatColorLabel, normalizeColorCombination, uniqueColorCombinations } from '../../utils/colorSwatches';
import { getFacebookShareUrl, getProductShareMessage, getProductShareText, getProductShareUrl, getWhatsAppShareUrl } from '../../utils/productSharing';
import ColorSwatch from './ColorSwatch';

function getNativeShare(): ((data: ShareData) => Promise<void>) | undefined {
  const share: unknown = Reflect.get(navigator, 'share');
  if (typeof share !== 'function') return undefined;
  return (data) => Reflect.apply(share, navigator, [data]) as Promise<void>;
}

type ProductCardProps = {
  product: Product;
  layout?: 'grid' | 'list';
};

export default function ProductCard({ product, layout = 'grid' }: ProductCardProps) {
  const { toggleWishlist, addToCart, isInWishlist, isInCart } = useShop();
  const [added, setAdded] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareNotice, setShareNotice] = useState('');
  const [imageUnavailable, setImageUnavailable] = useState(false);
  const shareButtonRef = useRef<HTMLButtonElement>(null);
  const shareMenuRef = useRef<HTMLDivElement>(null);
  const supportsPrescription = product.category !== 'Contact Lenses';
  const unavailable = product.stock === 'Out of Stock' || !product.variantId;
  const discountPercentage = getDiscountPercentage(product.price, product.oldPrice);
  const colorOptions = uniqueColorCombinations(product.colors);
  const productUrl = getProductShareUrl(product);
  const productUrlObject = new URL(productUrl);
  const productPath = `${productUrlObject.pathname}${productUrlObject.search}`;
  const shareMessage = getProductShareMessage(product, productUrl);
  const shareText = getProductShareText(product);
  const nativeShare = getNativeShare();

  useEffect(() => {
    if (!shareOpen) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node
        && !shareMenuRef.current?.contains(target)
        && !shareButtonRef.current?.contains(target)) setShareOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShareOpen(false);
        shareButtonRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [shareOpen]);

  useEffect(() => {
    setImageUnavailable(false);
  }, [product.image]);

  const copyProductLink = async (notice: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(productUrl);
      } else {
        const input = document.createElement('textarea');
        input.value = productUrl;
        input.setAttribute('readonly', '');
        input.style.position = 'fixed';
        input.style.opacity = '0';
        document.body.appendChild(input);
        try {
          input.select();
          if (!document.execCommand('copy')) throw new Error('Copy command was not accepted.');
        } finally {
          input.remove();
        }
      }
      setShareNotice(notice);
    } catch {
      setShareNotice('Could not copy the product link. Please copy it from the address bar.');
    }
  };

  const shareWithDevice = async () => {
    if (!nativeShare) {
      setShareNotice('Device sharing is not available in this browser.');
      return;
    }
    try {
      await nativeShare({ title: product.name, text: shareText, url: productUrl });
      setShareOpen(false);
      setShareNotice('');
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === 'AbortError') return;
      setShareNotice('Could not open the device share menu. Choose another option below.');
      setShareOpen(true);
    }
  };

  const handleShareClick = () => {
    if (window.matchMedia('(max-width: 767px)').matches && nativeShare) {
      void shareWithDevice();
      return;
    }
    setShareOpen((open) => !open);
    setShareNotice('');
  };

  const handleAddToCart = () => {
    if (unavailable) return;
    addToCart(product);
    setAdded(true);
    window.setTimeout(() => setAdded(false), 1200);
  };

  return (
    <>
      <motion.article whileHover={{ y: -3 }} transition={{ type: 'spring', stiffness: 220, damping: 18 }} className={`product-card group relative flex h-full flex-col rounded-[22px] border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-[0_12px_30px_-24px_rgba(2,6,23,0.55)] transition-shadow duration-300 hover:shadow-[0_20px_40px_-26px_rgba(11,43,80,0.55)] ${layout === 'list' ? 'sm:flex-row' : ''}`}>
        <div className={`product-card__media relative flex items-center justify-center overflow-hidden bg-[var(--bg-secondary)] ${layout === 'list' ? 'aspect-[4/3] h-auto rounded-t-2xl sm:aspect-auto sm:min-h-64 sm:w-2/5 sm:shrink-0 sm:h-[170px] sm:rounded-l-2xl sm:rounded-tr-none lg:h-[190px]' : 'aspect-[4/3] h-auto w-full rounded-t-2xl sm:aspect-auto sm:h-[240px] lg:h-[250px]'}`}>
          {imageUnavailable || !product.image ? <div aria-label={`${product.name} image unavailable`} className="absolute inset-0 grid place-items-center bg-gradient-to-br from-[#eef3f6] via-[#f8fafb] to-[#e9eff3] text-[#8293a1]">
            <div className="flex flex-col items-center gap-2">
              <Glasses aria-hidden="true" className="h-10 w-10 stroke-[1.25] sm:h-12 sm:w-12" />
              <span className="text-[10px] font-medium tracking-wide sm:text-xs">Image coming soon</span>
            </div>
          </div> : null}
          <Link to={productPath} aria-label={`View details for ${product.name}`} className="block h-full w-full overflow-hidden rounded-t-2xl sm:rounded-t-none sm:rounded-l-2xl">
            {product.image && !imageUnavailable ? <img
              src={product.image}
              alt={`${product.brand} ${product.name} ${product.category}${product.frameShape ? `, ${product.frameShape} frame` : ''}`}
              loading="lazy"
              onError={() => setImageUnavailable(true)}
              className="h-full w-full object-contain p-0 transition duration-500 sm:p-2 sm:group-hover:scale-[1.03]"
            /> : null}
          </Link>
          <div className="absolute left-2 top-2 max-w-[70%] truncate rounded-full bg-[var(--bg-primary)]/90 px-2 py-1 text-[9px] font-semibold uppercase tracking-[0.12em] text-[var(--text-primary)]">{product.badge}</div>
          <div className="absolute right-2 top-2 z-20 flex items-center gap-1.5">
            <button ref={shareButtonRef} type="button" onClick={handleShareClick} className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)]/90 p-1.5 text-[var(--text-primary)] transition hover:text-[var(--brand-green-dark)]" aria-label={`Share ${product.name}`} aria-controls={`share-menu-${product.backendId ?? product.id}`} aria-expanded={shareOpen}>
              <Share2 className="h-3.5 w-3.5" />
            </button>
            <button type="button" onClick={() => toggleWishlist(product)} className={`rounded-full border p-1.5 transition ${isInWishlist(product.id) ? 'border-[var(--brand-green)]/40 bg-[var(--brand-green)]/15 text-[var(--brand-green-dark)]' : 'border-[var(--border-subtle)] bg-[var(--bg-primary)]/90 text-[var(--text-primary)]'}`} aria-label={isInWishlist(product.id) ? 'Remove from wishlist' : 'Add to wishlist'}>
              <Heart className={`h-3.5 w-3.5 ${isInWishlist(product.id) ? 'fill-current' : ''}`} />
            </button>
          </div>
          {shareOpen ? <div id={`share-menu-${product.backendId ?? product.id}`} ref={shareMenuRef} role="group" aria-label={`Share ${product.name}`} className="absolute right-2 top-11 z-30 w-40 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-1.5 text-[var(--text-primary)] shadow-xl">
            {nativeShare ? <button type="button" onClick={() => void shareWithDevice()} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium hover:bg-[var(--bg-secondary)]">
              <Share2 className="h-4 w-4 text-[var(--brand-green-dark)]" /> Share with device
            </button> : null}
            <a href={getWhatsAppShareUrl(shareMessage)} target="_blank" rel="noopener noreferrer" onClick={() => setShareOpen(false)} className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium hover:bg-[var(--bg-secondary)]">
              <MessageCircle className="h-4 w-4 text-[var(--brand-green-dark)]" /> WhatsApp
            </a>
            <a href={getFacebookShareUrl(productUrl)} target="_blank" rel="noopener noreferrer" onClick={() => setShareOpen(false)} className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium hover:bg-[var(--bg-secondary)]">
              <Share2 className="h-4 w-4 text-[var(--brand-green-dark)]" /> Facebook
            </a>
            <button type="button" onClick={() => void copyProductLink('Product link copied. Paste it into Instagram to share.')} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium hover:bg-[var(--bg-secondary)]">
              <Image className="h-4 w-4 text-[var(--brand-green-dark)]" /> Instagram
            </button>
            <button type="button" onClick={() => void copyProductLink('Product link copied.')} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium hover:bg-[var(--bg-secondary)]">
              <Copy className="h-4 w-4 text-[var(--brand-green-dark)]" /> Copy product link
            </button>
            {shareNotice ? <p role="status" className="mt-1 border-t border-[var(--border-subtle)] px-2.5 py-2 text-[10px] leading-4 text-[var(--text-secondary)]">
              {shareNotice.startsWith('Product link copied') ? <Check className="mr-1 inline h-3 w-3 text-[var(--brand-green-dark)]" /> : null}
              {shareNotice}
            </p> : null}
          </div> : null}
          {added ? <div className="absolute inset-x-2 bottom-2 rounded-full border border-[var(--brand-green)]/30 bg-[var(--bg-card)] px-2 py-1 text-center text-[11px] text-[var(--brand-green-dark)]">Added to bag</div> : null}
        </div>
        <div className={`product-card__details flex flex-1 flex-col p-3 sm:p-4 ${layout === 'list' ? 'sm:min-w-0 sm:p-5' : ''}`}>
          <div className="flex items-center">
          <p className="product-card__category truncate text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--brand-green-dark)]">{product.category}</p>
          </div>
        <Link to={productPath} className="product-card__name mt-1 line-clamp-2 text-sm font-semibold leading-5 text-[var(--text-primary)] hover:text-[var(--brand-green-dark)]">
            {product.name}
          </Link>
        <p className="product-card__brand mt-0.5 truncate text-[11px] text-[var(--text-secondary)]">{product.brand}</p>
          {colorOptions.length ? <div className="mt-1 flex flex-wrap gap-x-2 gap-y-1" aria-label="Available frame colours">
            {colorOptions.map((color) => (
              <span key={normalizeColorCombination(color)} title={formatColorLabel(color)} className="inline-flex max-w-full items-center gap-1 text-[9px] text-[var(--text-secondary)]">
                <ColorSwatch color={color} className="h-3.5 w-3.5 border border-black/15" />
                <span className="max-w-28 truncate">{formatColorLabel(color)}</span>
              </span>
            ))}
          </div> : null}
          <p className="product-card__rating mt-1 flex items-center gap-1 text-[11px] leading-4 text-[var(--text-secondary)]" aria-label={`${product.rating.toFixed(1)} out of 5 from ${product.reviews} verified reviews`}><Star className="h-3 w-3 shrink-0 fill-amber-400 text-amber-400" /> <span className="font-semibold text-[var(--text-primary)]">{product.rating.toFixed(1)}</span><span title={`${product.reviews} verified reviews`}>· {product.reviews} verified</span></p>
          {supportsPrescription ? <div className="mt-1 flex flex-wrap gap-x-1 gap-y-1 text-[9px] font-semibold"><span aria-label="Prescription available" className="inline-flex items-center gap-1 text-[var(--brand-green-dark)]"><FileText className="h-3 w-3" /> Prescription</span><Link to={`/virtual-try-on?productId=${product.id}`} aria-label="Virtual Try-On" className="inline-flex items-center gap-1 text-[var(--brand-green-dark)] hover:underline"><Glasses className="h-3 w-3" /> Try-on</Link></div> : null}
          <div className="product-card__price-row mt-auto flex items-end justify-between gap-2 pt-2">
            <div className="min-w-0 flex-1">
              <p className="product-card__price text-lg font-bold leading-tight text-[var(--text-primary)]">{formatINR(product.price)}</p>
              {product.oldPrice && discountPercentage != null ? <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                <p className="text-xs leading-4 text-[var(--text-secondary)] line-through">{formatINR(product.oldPrice)}</p>
                <span className="inline-flex shrink-0 whitespace-nowrap rounded-full bg-[var(--brand-green)]/15 px-1.5 py-0.5 text-[9px] font-bold leading-3 tracking-wide text-[var(--brand-green-dark)]">{discountPercentage}% OFF</span>
              </div> : null}
              {product.gstEnabled === false
                ? <p className="mt-1 text-[10px] text-[var(--text-secondary)]">GST disabled</p>
                : product.gstRate != null
                  ? <p className="mt-1 text-[10px] text-[var(--text-secondary)]">GST rate: {product.gstRate}%{product.hsnCode ? ` · HSN ${product.hsnCode}` : ''}</p>
                  : null}
            </div>
            <button onClick={handleAddToCart} disabled={unavailable} className={`rounded-full p-2 text-[var(--brand-green-dark)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 ${isInCart(product.id) ? 'bg-emerald-500' : 'bg-[var(--brand-green)]'}`} aria-label={unavailable ? `${product.name} is out of stock` : `Add ${product.name} to cart`}>
              <ShoppingCart className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="product-card__stock-row mt-2 flex items-center justify-between gap-2 text-[10px] text-[var(--text-secondary)]">
            <span className="truncate">{product.stock}</span>
            <Link to={productPath} className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full bg-[#0B2B50] px-3 text-[11px] font-semibold text-white transition-colors hover:bg-[#16436c] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7CBF00]">
              View product <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
        </div>
      </motion.article>
    </>
  );
}
