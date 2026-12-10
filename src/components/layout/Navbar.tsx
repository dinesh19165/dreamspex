import { useEffect, useId, useRef, useState, type SyntheticEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, ArrowLeft, Eye, Gift, Glasses, Grid2X2, Home, LogOut, MapPin, Menu, MessageCircle, Package, Search, Settings, ShoppingCart, Heart, Star, Sun, UserRound, X, Sparkles, Truck, ShieldCheck, RotateCcw } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useShop } from '../../context/ShopContext';
import { useAuth } from '../../context/useAuth';
import { useFranchiseLocation } from '../../context/FranchiseLocationContext';
import BrandLogo from '../ui/BrandLogo';
import { resolveCmsMediaUrl } from '../../config/api';
import { catalogService, getCatalogProductImage, type CatalogCategory, type CatalogProduct } from '../../services/catalogService';
import { fetchOffers, type Offer } from '../../services/offerService';
import { fetchMembershipPlans, type MembershipPlan } from '../../services/membershipService';
import type { StorefrontFranchise } from '../../services/franchiseStoreService';
import { formatColorLabel, uniqueColorComponents } from '../../utils/colorSwatches';
import ColorSwatch from '../ui/ColorSwatch';
import {
  membershipDiscountLabel,
  membershipPlanDescription,
  membershipValidityLabel,
} from '../../utils/membershipPlanDisplay';

const utilityNavItems = [
  { label: 'Collections', path: '/categories' },
  { label: 'Offers', path: '/offers' },
  { label: 'Eye Care', path: '/services' },
  { label: 'Services', path: '/services' },
];

function isExcludedHeaderCategory(slug: string, label: string) {
  const category = `${slug} ${label}`.toLowerCase().replace(/[^a-z0-9]/g, '');
  return category.includes('contactlens')
    || category.includes('eyeglass')
    || category.includes('sunglass');
}

function mobileCategoryPresentation(slug: string, label: string) {
  const category = `${slug} ${label}`.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (category.includes('contactlens')) {
    return { key: 'contact-lenses', label: 'Contact Lenses', Icon: Eye };
  }
  if (category.includes('eyeglass')) {
    return { key: 'eyeglasses', label: 'Eyeglasses', Icon: Glasses };
  }
  if (category.includes('sunglass')) {
    return { key: 'sunglasses', label: 'Sunglasses', Icon: Sun };
  }
  return null;
}

function FranchiseLocationPicker({
  locations,
  selectedLocation,
  selectedLocationId,
  selectLocation,
  error,
}: {
  locations: StorefrontFranchise[];
  selectedLocation: StorefrontFranchise | null;
  selectedLocationId: string;
  selectLocation: (id: string) => void;
  error: string;
}) {
  const selectId = useId();
  if (!locations.length) return null;

  return <div
    className="navbar-location-selector relative flex h-10 w-[min(42vw,180px)] shrink-0 items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-[var(--text-secondary)] shadow-inner shadow-black/10 transition hover:border-cyan-400/40 lg:w-[190px]"
    title={error || (selectedLocation ? `${selectedLocation.name}, ${selectedLocation.city}` : 'Select a store')}
  >
    <MapPin className="h-4 w-4 shrink-0 text-cyan-300" aria-hidden="true" />
    <span className="min-w-0 flex-1 truncate text-left text-xs font-medium text-[var(--text-primary)]">
      {selectedLocation ? `${selectedLocation.name} · ${selectedLocation.city}` : 'Select a store'}
    </span>
    <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
    <select
      id={selectId}
      aria-label="Shopping location"
      aria-invalid={Boolean(error)}
      value={selectedLocationId}
      onChange={(event) => selectLocation(event.target.value)}
      className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
    >
      {locations.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.city}</option>)}
    </select>
    {error ? <span role="alert" className="absolute right-0 top-full z-20 mt-1 w-56 rounded-lg border border-rose-400/30 bg-[var(--bg-card)] p-2 text-xs text-rose-500 shadow-lg">{error}</span> : null}
  </div>;
}

type MegaMenuGroupKind = 'products' | 'shapes' | 'brands' | 'materials' | 'colors' | 'featured' | 'categories' | 'offer-categories' | 'offers' | 'membership' | 'links';
type MegaMenuItem = { label: string; path: string; imageUrl?: string; imageFit?: 'contain' | 'cover' };
type MegaMenuGroup = { title: string; kind: MegaMenuGroupKind; items: MegaMenuItem[] };
type MegaMenu = { label: string; groups: MegaMenuGroup[] };

const MEGA_MENU_FALLBACK_IMAGE = '/assets/images/why-dreamspex/browse-products.png';
const MEGA_MENU_CATEGORY_FALLBACKS: Record<string, string> = {
  'contact-lenses': 'https://images.unsplash.com/photo-1616422285623-13ff0162193c?auto=format&fit=crop&w=900&q=90',
};

function getProductImage(product: CatalogProduct) {
  return getCatalogProductImage(product) || null;
}

function getFirstProductImage(products: CatalogProduct[]) {
  for (const product of products) {
    const imageUrl = getProductImage(product);
    if (imageUrl) return imageUrl;
  }
  return '';
}

function getCategoryImage(category: CatalogCategory, products: CatalogProduct[]) {
  const categoryImage = category.imageUrl
    ? resolveCmsMediaUrl(category.imageUrl) ?? category.imageUrl
    : '';
  const fallbackCategoryImage = MEGA_MENU_CATEGORY_FALLBACKS[category.slug];
  return categoryImage
    || getFirstProductImage(products)
    || (fallbackCategoryImage ? resolveCmsMediaUrl(fallbackCategoryImage) ?? fallbackCategoryImage : '')
    || MEGA_MENU_FALLBACK_IMAGE;
}

function getCategoryImageFit(category: CatalogCategory, products: CatalogProduct[]): 'contain' | 'cover' {
  return category.imageUrl || !getFirstProductImage(products) ? 'cover' : 'contain';
}

function handleMegaMenuImageError(event: SyntheticEvent<HTMLImageElement>) {
  const image = event.currentTarget;
  if (image.dataset.fallbackApplied === 'true') {
    image.hidden = true;
    return;
  }
  image.dataset.fallbackApplied = 'true';
  image.src = MEGA_MENU_FALLBACK_IMAGE;
}

function MegaMenuBrowseCard({
  item,
  compact = false,
  variant = 'default',
  onClick,
}: {
  item: MegaMenuItem;
  compact?: boolean;
  variant?: 'default' | 'shape' | 'brand';
  onClick?: () => void;
}) {
  return <Link
    to={item.path}
    onClick={onClick}
    className={`customer-mega-menu__browse-card customer-mega-menu__browse-card--${variant}${compact ? ' customer-mega-menu__browse-card--compact' : ''}`}
  >
    <span className={`customer-mega-menu__browse-image customer-mega-menu__browse-image--${item.imageFit ?? 'contain'}`}>
      <img
        src={item.imageUrl || MEGA_MENU_FALLBACK_IMAGE}
        alt=""
        loading="lazy"
        onError={handleMegaMenuImageError}
      />
    </span>
    <span className="customer-mega-menu__browse-title">{item.label}</span>
  </Link>;
}

function getProductCardColor(product: CatalogProduct) {
  const color = product.variants.find((variant) => variant.status.toUpperCase() === 'ACTIVE' && variant.color?.trim())?.color?.trim();
  return color && !product.name.toLowerCase().includes(color.toLowerCase()) ? color : undefined;
}

export default function Navbar({ homepageOverlay = false }: { homepageOverlay?: boolean }) {
  const { wishlist, cart } = useShop();
  const { isAuthenticated, clearAuthenticated, logout: logoutSession } = useAuth();
  const { locations, selectedLocation, selectedLocationId, selectLocation, error: locationError } = useFranchiseLocation();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [megaMenuOpen, setMegaMenuOpen] = useState<string | null>(null);
  const [selectedMegaGroupTitle, setSelectedMegaGroupTitle] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<string | null>(null);
  const [catalogCategories, setCatalogCategories] = useState<CatalogCategory[]>([]);
  const [offerCategories, setOfferCategories] = useState<CatalogCategory[]>([]);
  const [catalogProducts, setCatalogProducts] = useState<CatalogProduct[]>([]);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [membershipPlans, setMembershipPlans] = useState<MembershipPlan[]>([]);
  const [membershipError, setMembershipError] = useState('');
  const [membershipLoading, setMembershipLoading] = useState(true);
  const [searchResults, setSearchResults] = useState<CatalogProduct[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState('');
  const megaMenuRef = useRef<HTMLDivElement>(null);
  const profileMenuRef = useRef<HTMLDivElement>(null);
  const closeMegaMenuTimer = useRef<number | null>(null);

  const cancelMegaMenuClose = () => {
    if (closeMegaMenuTimer.current !== null) {
      window.clearTimeout(closeMegaMenuTimer.current);
      closeMegaMenuTimer.current = null;
    }
  };
  const scheduleMegaMenuClose = () => {
    cancelMegaMenuClose();
    closeMegaMenuTimer.current = window.setTimeout(() => {
      closeMegaMenuTimer.current = null;
      setMegaMenuOpen(null);
    }, 180);
  };

  const openMegaMenu = (label: string) => {
    cancelMegaMenuClose();
    if (label !== megaMenuOpen) setSelectedMegaGroupTitle(null);
    setMegaMenuOpen(label);
  };

  const openSearch = () => setSearchOpen(true);
  const closeSearch = () => { setSearchOpen(false); setSearchQuery(''); };
  const openProduct = (productId: string) => { closeSearch(); navigate(`/product/${productId}`); };
  const submitSearch = () => {
    const query = searchQuery.trim();
    if (!query) return;
    closeSearch();
    navigate(`/shop?search=${encodeURIComponent(query)}`);
  };

  const categoryNavItems = catalogCategories
    .filter((category) => !isExcludedHeaderCategory(category.slug, category.name))
    .map((category) => ({
      label: category.name,
      slug: category.slug,
      path: `/shop?category=${encodeURIComponent(category.slug)}`,
    }));
  const prescriptionCategory = catalogCategories.find((category) => category.slug === 'eyeglasses')
    ?? catalogCategories.find((category) => /eye.?glass|frame/i.test(category.name));
  const navItems = [...categoryNavItems, ...utilityNavItems];
  const megaMenus: MegaMenu[] = [
    ...catalogCategories.map((category) => {
      const categoryProducts = catalogProducts.filter((product) =>
        product.categories.some((productCategory) => productCategory.slug === category.slug));
      const categoryImage = getCategoryImage(category, categoryProducts);
      const categoryImageFit = getCategoryImageFit(category, categoryProducts);
      const shapeImages = new Map<string, string>();
      const brandImages = new Map<string, string>();
      const materialImages = new Map<string, string>();
      categoryProducts.forEach((product) => {
        const imageUrl = getProductImage(product);
        if (!imageUrl) return;
        if (product.frameShape && !shapeImages.has(product.frameShape)) shapeImages.set(product.frameShape, imageUrl);
        if (product.brand && !brandImages.has(product.brand)) brandImages.set(product.brand, imageUrl);
        if (product.material && !materialImages.has(product.material)) materialImages.set(product.material, imageUrl);
      });
      const shapes = [...new Set(categoryProducts.map((product) => product.frameShape).filter((value): value is string => Boolean(value)))];
      const brands = [...new Set(categoryProducts.map((product) => product.brand).filter(Boolean))];
      const materials = [...new Set(categoryProducts.map((product) => product.material).filter((value): value is string => Boolean(value)))];
      const colors = uniqueColorComponents(categoryProducts.flatMap((product) => product.variants
        .filter((variant) => variant.status.toUpperCase() === 'ACTIVE')
        .map((variant) => variant.color)
        .filter((value): value is string => Boolean(value))));
      const featuredBadges = [...new Set(categoryProducts.map((product) => product.badge).filter((value): value is string => Boolean(value)))];
      return {
        label: category.name,
        groups: [
          { title: 'Shop Category', kind: 'products' as const, items: [{ label: category.name, path: `/shop?category=${encodeURIComponent(category.slug)}`, imageUrl: categoryImage, imageFit: categoryImageFit }] },
          ...(shapes.length ? [{ title: 'By Shape', kind: 'shapes' as const, items: shapes.map((shape) => ({ label: shape, path: `/shop?category=${encodeURIComponent(category.slug)}&shape=${encodeURIComponent(shape)}`, imageUrl: shapeImages.get(shape) || categoryImage })) }] : []),
          ...(brands.length ? [{ title: 'By Brand', kind: 'brands' as const, items: brands.map((brand) => ({ label: brand, path: `/shop?category=${encodeURIComponent(category.slug)}&brand=${encodeURIComponent(brand)}`, imageUrl: brandImages.get(brand) || categoryImage })) }] : []),
          ...(materials.length ? [{ title: 'Shop by Material', kind: 'materials' as const, items: materials.map((material) => ({ label: material, path: `/shop?category=${encodeURIComponent(category.slug)}&material=${encodeURIComponent(material)}`, imageUrl: materialImages.get(material) || categoryImage, imageFit: 'contain' as const })) }] : []),
          ...(colors.length ? [{ title: 'Shop by Colour', kind: 'colors' as const, items: colors.map((color) => ({ label: formatColorLabel(color), path: `/shop?category=${encodeURIComponent(category.slug)}&color=${encodeURIComponent(color)}` })) }] : []),
          ...(featuredBadges.length ? [{ title: 'Featured', kind: 'featured' as const, items: featuredBadges.map((badge) => ({ label: badge, path: `/shop?category=${encodeURIComponent(category.slug)}&badge=${encodeURIComponent(badge)}` })) }] : []),
        ],
      };
    }),
    {
      label: 'Collections',
      groups: [{ title: 'Explore categories', kind: 'categories', items: [
        {
          label: 'All collections',
          path: '/categories',
          imageUrl: catalogCategories[0]
            ? getCategoryImage(catalogCategories[0], catalogProducts.filter((product) => product.categories.some((productCategory) => productCategory.slug === catalogCategories[0].slug)))
            : getFirstProductImage(catalogProducts) || MEGA_MENU_FALLBACK_IMAGE,
          imageFit: catalogCategories[0]
            ? getCategoryImageFit(catalogCategories[0], catalogProducts.filter((product) => product.categories.some((productCategory) => productCategory.slug === catalogCategories[0].slug)))
            : 'contain' as const,
        },
        ...catalogCategories.map((category) => {
          const categoryProducts = catalogProducts.filter((product) => product.categories.some((productCategory) => productCategory.slug === category.slug));
          return {
            label: category.name,
            path: `/shop?category=${encodeURIComponent(category.slug)}`,
            imageUrl: getCategoryImage(category, categoryProducts),
            imageFit: getCategoryImageFit(category, categoryProducts),
          };
        }),
      ] }],
    },
    {
      label: 'Offers',
      groups: [
        { title: 'Offer categories', kind: 'offer-categories', items: offerCategories.map((category) => ({ label: category.name, path: '/offers' })) },
        { title: 'Current offers', kind: 'offers', items: offers.map((offer) => ({ label: offer.title, path: offer.linkUrl || '/offers' })) },
        { title: 'Membership', kind: 'membership', items: [{ label: 'Membership plans', path: '/membership' }] },
      ],
    },
    { label: 'Eye Care', groups: [{ title: 'Care and convenience', kind: 'links', items: [{ label: 'Services', path: '/services' }, { label: 'Virtual Try-On', path: '/virtual-try-on' }, { label: 'Store Locator', path: '/stores' }] }] },
    { label: 'Services', groups: [{ title: 'Care and convenience', kind: 'links', items: [{ label: 'Virtual Try-On', path: '/virtual-try-on' }, { label: 'Eye Care', path: '/services' }, { label: 'Prescription support', path: prescriptionCategory ? `/shop?category=${encodeURIComponent(prescriptionCategory.slug)}` : '/shop' }] }] },
  ];

  useEffect(() => {
    const controller = new AbortController();
    catalogService.categories('CATALOG', controller.signal)
      .then((items) => setCatalogCategories(items.filter((item) => item.status === 'ACTIVE' && item.categoryType !== 'OFFER')))
      .catch((error: unknown) => {
        if (!controller.signal.aborted && import.meta.env.DEV) console.error('[Navigation] Could not load catalogue categories.', error);
      });
    const params = new URLSearchParams({ page: '0', pageSize: '100', sort: 'newest' });
    if (selectedLocationId) params.set('franchiseId', selectedLocationId);
    catalogService.search(params, controller.signal)
      .then((result) => setCatalogProducts(result.items))
      .catch((error: unknown) => {
        if (!controller.signal.aborted && import.meta.env.DEV) console.error('[Navigation] Could not load catalogue products.', error);
      });
    catalogService.categories('OFFER', controller.signal)
      .then((items) => setOfferCategories(items.filter((item) => item.status === 'ACTIVE')))
      .catch((error: unknown) => {
        if (!controller.signal.aborted && import.meta.env.DEV) console.error('[Navigation] Could not load offer categories.', error);
      });
    fetchOffers(controller.signal)
      .then(setOffers)
      .catch((error: unknown) => {
        if (!controller.signal.aborted && import.meta.env.DEV) console.error('[Navigation] Could not load current offers.', error);
      });
    fetchMembershipPlans(controller.signal)
      .then((plans) => setMembershipPlans(plans.filter((plan) => plan.status === 'ACTIVE')))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setMembershipError(error instanceof Error ? error.message : 'Membership plans are unavailable.');
          if (import.meta.env.DEV) console.error('[Navigation] Could not load membership plans.', error);
        }
      })
      .finally(() => { if (!controller.signal.aborted) setMembershipLoading(false); });
    return () => controller.abort();
  }, [selectedLocationId]);

  useEffect(() => {
    if (!searchOpen) return undefined;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({ page: '0', pageSize: '8', sort: 'newest' });
      if (selectedLocationId) params.set('franchiseId', selectedLocationId);
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      setSearchLoading(true);
      setSearchError('');
      catalogService.search(params, controller.signal)
        .then((result) => setSearchResults(result.items))
        .catch((error: unknown) => {
          if (!controller.signal.aborted) setSearchError(error instanceof Error ? error.message : 'Product search is unavailable.');
        })
        .finally(() => { if (!controller.signal.aborted) setSearchLoading(false); });
    }, searchQuery.trim() ? 200 : 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchOpen, searchQuery, selectedLocationId]);

  useEffect(() => {
    const onScroll = () => {
      const scrollY = window.scrollY;
      setScrolled((currentlyScrolled) => homepageOverlay
        ? currentlyScrolled ? scrollY > 24 : scrollY > 56
        : scrollY > 12);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [homepageOverlay]);

  useEffect(() => {
    const closeOnOutsideClick = (event: MouseEvent) => {
      if (!megaMenuRef.current?.contains(event.target as Node)) {
        cancelMegaMenuClose();
        setMegaMenuOpen(null);
      }
      if (!profileMenuRef.current?.contains(event.target as Node)) setProfileMenuOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen(false);
        setMobileMenuOpen(null);
        setMegaMenuOpen(null);
        setSearchOpen(true);
      }
      if (event.key === 'Escape') {
        setMegaMenuOpen(null);
        setProfileMenuOpen(false);
        setMobileMenuOpen(null);
        setOpen(false);
        setSearchOpen(false);
        setSearchQuery('');
      }
    };
    document.addEventListener('mousedown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('mousedown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
      cancelMegaMenuClose();
    };
  }, []);

  useEffect(() => {
    setProfileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (location.pathname !== '/' && !utilityNavItems.some((item) => item.label === megaMenuOpen)) {
      cancelMegaMenuClose();
      setMegaMenuOpen(null);
    }
  }, [location.pathname, megaMenuOpen]);

  const logout = () => {
    clearAuthenticated();
    setOpen(false);
    setProfileMenuOpen(false);
    setMobileMenuOpen(null);
    setMegaMenuOpen(null);
    navigate('/login', { replace: true });
  };

  const logoutFromMore = () => {
    setOpen(false);
    setMobileMenuOpen(null);
    void logoutSession().catch((reason: unknown) => {
      console.error('Unable to complete sign out.', reason);
    });
    navigate('/login', { replace: true });
  };

  const activeMegaMenu = megaMenus.find((menu) => menu.label === megaMenuOpen
    && (location.pathname === '/' || utilityNavItems.some((item) => item.label === menu.label)));
  const activeMegaMenuGroups = activeMegaMenu?.groups.filter((group) => group.items.length > 0) ?? [];
  const selectedMegaGroup = activeMegaMenuGroups.find((group) => group.title === selectedMegaGroupTitle)
    ?? activeMegaMenuGroups[0];
  const activeCategory = catalogCategories.find((category) => category.name === activeMegaMenu?.label);
  const categoryProducts = activeCategory
    ? catalogProducts.filter((product) => product.categories.some((category) => category.slug === activeCategory.slug))
    : [];
  const currentOffers = offers.filter((offer) => {
    const startsAt = Date.parse(offer.startsAt);
    return offer.active && offer.publicationStatus === 'PUBLISHED'
      && Number.isFinite(startsAt) && startsAt <= Date.now()
      && (!offer.endsAt || Date.parse(offer.endsAt) > Date.now());
  });
  const selectedOffers = currentOffers;
  const selectedCategoryCards = selectedMegaGroup?.kind === 'categories'
    ? selectedMegaGroup.items.map((item) => {
      const category = catalogCategories.find((entry) => entry.name === item.label);
      const products = category
        ? catalogProducts.filter((product) => product.categories.some((productCategory) => productCategory.slug === category.slug))
        : [];
      return {
        id: `category-${category?.id ?? item.label}`,
        label: item.label,
        path: item.path,
        imageUrl: item.imageUrl || (category ? getCategoryImage(category, products) : MEGA_MENU_FALLBACK_IMAGE),
        imageFit: item.imageFit ?? 'contain',
      };
    })
    : [];
  const selectedProductCards = categoryProducts.flatMap((product) => {
    const imageUrl = getProductImage(product);
    return imageUrl ? [{
      id: product.id,
      title: product.name,
      color: getProductCardColor(product),
      imageUrl,
      href: `/product/${encodeURIComponent(product.id)}`,
    }] : [];
  }).slice(0, 2);
  const selectedProductGalleryCards = selectedMegaGroup?.kind === 'featured'
    ? categoryProducts.filter((product) => selectedMegaGroup.items.some((item) => item.label === product.badge))
      .flatMap((product) => {
        const imageUrl = getProductImage(product);
        return imageUrl ? [{
          id: product.id,
          title: product.name,
          color: getProductCardColor(product),
          imageUrl,
          href: `/product/${encodeURIComponent(product.id)}`,
        }] : [];
      }).slice(0, 2)
    : selectedProductCards;
  const homepageOverlayClass = homepageOverlay
    ? `navbar-home-overlay${scrolled ? ' navbar-home-overlay--scrolled' : ''}`
    : '';
  const cartItemCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const homeActive = location.pathname === '/';
  const exploreActive = ['/shop', '/products', '/categories'].includes(location.pathname)
    || location.pathname.startsWith('/product/')
    || location.pathname.startsWith('/products/');
  const selectedCategorySlug = new URLSearchParams(location.search).get('category');
  const ordersActive = location.pathname === '/orders' || location.pathname === '/my-orders' || location.pathname.startsWith('/orders/');
  const virtualTryActive = location.pathname === '/virtual-try-on';
  const moreActive = open || (!homeActive && !exploreActive && !ordersActive && !virtualTryActive);
  const moreItems = isAuthenticated
    ? [
      { label: 'My Profile', path: '/profile', Icon: UserRound },
      { label: 'My Wishlist', path: '/wishlist', Icon: Heart },
      { label: 'My Orders', path: '/orders', Icon: Package },
      { label: 'My Returns & Refunds', path: '/returns', Icon: RotateCcw },
      { label: 'Loyalty / Rewards', path: '/loyalty', Icon: Star },
      { label: 'Customer Support', path: '/contact', Icon: MessageCircle },
    ]
    : [
      { label: 'Explore Products', path: '/shop', Icon: Search },
      { label: 'Collections', path: '/categories', Icon: Glasses },
      { label: 'Offers', path: '/offers', Icon: Sparkles },
      { label: 'Customer Support', path: '/contact', Icon: MessageCircle },
      { label: 'Login to Account', path: '/login', Icon: UserRound },
    ];

  return (
    <>
      <div ref={megaMenuRef} className={`relative z-[80] ${homepageOverlayClass}`}>
      {!homepageOverlay ? <div className="top-promo px-4 py-2 text-xs font-medium tracking-wide sm:text-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-center gap-4 sm:justify-between">
          <div className="top-promo__perks hidden items-center gap-6 md:flex">
            <span className="inline-flex items-center gap-2"><Truck className="h-4 w-4 text-[#b7e77a]" /> Free shipping on orders above ₹999</span>
            <span className="inline-flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-[#b7e77a]" /> 100% authentic products</span>
            <span className="inline-flex items-center gap-2"><RotateCcw className="h-4 w-4 text-[#b7e77a]" /> Easy returns & exchanges</span>
          </div>
          <Link to="/offers" className="inline-flex items-center justify-center gap-2 hover:text-[#c8ee91] focus-visible:text-[#c8ee91]">
            <Sparkles className="h-3.5 w-3.5 text-[#b7e77a]" />
            <span className="hidden sm:inline">Special offers this season</span>
            <span className="sm:hidden">Discover this season’s offers</span>
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      </div> : null}
      <header className={`z-50 border-b border-[var(--border-subtle)] bg-[var(--bg-primary)]/95 transition-all duration-300 ${homepageOverlay ? 'navbar-home-overlay__header' : 'sticky top-0'} ${scrolled ? 'navbar-header--scrolled backdrop-blur-2xl' : ''}`}>
        <div className="mx-auto max-w-7xl px-3 sm:px-4 lg:px-8">
          <div className="navbar-header__main-row flex min-w-0 items-center justify-between gap-2 py-2.5 sm:gap-3 lg:py-3">
            <BrandLogo compact />

            <div className={`hidden min-w-0 flex-1 items-center gap-2 lg:flex ${homepageOverlay ? 'navbar-home-overlay__search' : ''}`}>
              <nav aria-label="Primary navigation" className="navbar-primary-nav flex shrink-0 items-center gap-2" onMouseEnter={cancelMegaMenuClose} onMouseLeave={scheduleMegaMenuClose}>
                {navItems.filter((item) => ['Collections', 'Offers', 'Eye Care', 'Services'].includes(item.label)).map((item) => (
                  <Link key={item.label} to={item.path} onMouseEnter={() => openMegaMenu(item.label)} onFocus={() => openMegaMenu(item.label)} onKeyDown={(event) => { if (event.key === ' ' || event.key === 'Enter') openMegaMenu(item.label); }} className={`customer-nav-link customer-nav-link--primary${megaMenuOpen === item.label ? ' is-active' : ''}`}>
                    {item.label}
                  </Link>
                ))}
              </nav>
              <div className="search-border-glow h-10 min-w-0 flex-1">
                <button onClick={openSearch} className="search-border-glow__button flex h-full w-full items-center justify-between gap-3 rounded-full px-4 text-sm leading-none text-white opacity-100">
                  <span className="flex min-w-0 items-center gap-2 whitespace-nowrap text-white opacity-100"><Search className="h-4 w-4 shrink-0 text-white opacity-100" /><span className="truncate text-white opacity-100">Search frames</span></span>
                  <span className="shrink-0 rounded-full border border-white/35 bg-transparent px-2 py-1 text-[10px] uppercase tracking-[0.12em] text-white opacity-100">Ctrl / ⌘ K</span>
                </button>
              </div>
              <FranchiseLocationPicker locations={locations} selectedLocation={selectedLocation}
                selectedLocationId={selectedLocationId} selectLocation={selectLocation} error={locationError} />
            </div>

            <div className="navbar-header-actions flex shrink-0 items-center gap-1.5 sm:gap-2 lg:gap-3">
            {homepageOverlay ? <button
              type="button"
              onClick={openSearch}
              aria-label="Search frames, styles, and offers"
              title="Search"
              className="navbar-header-actions__search flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-primary)] transition hover:border-[var(--brand-green)] hover:bg-[var(--bg-secondary)] md:hidden"
            >
              <Search className="h-[18px] w-[18px]" aria-hidden="true" />
            </button> : null}
            <Link to="/wishlist" aria-label={`Wishlist, ${wishlist.length} items`} className="navbar-header-actions__wishlist relative flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-primary)] transition hover:border-cyan-400/50">
              <Heart className="h-4 w-4" />
              <span data-count={wishlist.length} className="absolute -right-1 -top-1 rounded-full bg-cyan-400 px-1.5 py-0.5 text-[10px] font-semibold text-slate-950">{wishlist.length}</span>
            </Link>
            <Link
              to="/cart"
              aria-label={`Cart, ${cartItemCount} items`}
              title="Cart"
              className="navbar-header-actions__cart relative flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-primary)] transition hover:border-[var(--brand-green)] hover:bg-[var(--bg-secondary)] md:hidden"
            >
              <ShoppingCart className="h-[18px] w-[18px]" aria-hidden="true" />
              <span className="absolute -right-1 -top-1 rounded-full bg-[#78be20] px-1.5 py-0.5 text-[10px] font-semibold text-[#172015]">{cartItemCount > 99 ? '99+' : cartItemCount}</span>
            </Link>
            {isAuthenticated ? (
              <div ref={profileMenuRef} className="navbar-header-actions__profile relative hidden md:block">
                <button
                  type="button"
                  aria-label="Profile menu"
                  aria-expanded={profileMenuOpen}
                  aria-controls="navbar-profile-menu"
                  title="Profile"
                  onClick={() => setProfileMenuOpen((current) => !current)}
                  className="relative flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-primary)] transition hover:border-cyan-400/50"
                >
                  <UserRound className="h-4 w-4" aria-hidden="true" />
                  <ChevronDown className={`absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full bg-[var(--bg-card)] transition-transform ${profileMenuOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
                </button>
                {profileMenuOpen ? (
                  <div id="navbar-profile-menu" className="absolute right-0 top-full z-[130] mt-3 w-64 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 text-[var(--text-primary)] shadow-2xl backdrop-blur-xl">
                    <p className="px-3 pb-2 pt-1 text-xs font-semibold uppercase tracking-[0.18em] text-[var(--text-secondary)]">Account shortcuts</p>
                    <nav aria-label="Account shortcuts" className="grid gap-1">
                      {[
                        { label: 'Orders', path: '/orders', Icon: Package },
                        { label: 'Account settings', path: '/account', Icon: Settings },
                        { label: 'Wishlist', path: '/wishlist', Icon: Heart },
                        { label: 'Cart', path: '/cart', Icon: ShoppingCart },
                        { label: 'Referral', path: '/referral', Icon: Gift },
                        { label: 'Loyalty & rewards', path: '/loyalty', Icon: Star },
                      ].map(({ label, path, Icon }) => (
                        <Link
                          key={path}
                          to={path}
                          onClick={() => setProfileMenuOpen(false)}
                          aria-current={location.pathname === path ? 'page' : undefined}
                          className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)]"
                        >
                          <Icon className="h-4 w-4 text-[var(--brand-green)]" aria-hidden="true" />
                          {label}
                        </Link>
                      ))}
                    </nav>
                    <button
                      type="button"
                      onClick={logout}
                      className="mt-1 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-rose-500 transition hover:bg-rose-500/10"
                    >
                      <LogOut className="h-4 w-4" aria-hidden="true" />
                      Logout
                    </button>
                  </div>
                ) : null}
              </div>
            ) : (
              <Link
                to="/login"
                aria-label="Sign in"
                title="Sign in"
                className="navbar-header-actions__profile hidden h-10 w-10 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-primary)] transition hover:border-cyan-400/50 md:flex"
              >
                <UserRound className="h-4 w-4" aria-hidden="true" />
              </Link>
            )}
            <button className="hidden rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2.5 text-[var(--text-secondary)] transition hover:bg-[var(--bg-secondary)] md:flex lg:hidden" aria-label="Open menu" onClick={() => setOpen(true)}>
              <Menu className="h-4 w-4" />
            </button>
            </div>
          </div>

          <div className={`navbar-header__mobile-search flex min-w-0 items-center gap-2 pb-2.5 lg:hidden ${homepageOverlay ? 'navbar-home-overlay__search' : ''}`}>
            <div className="search-border-glow h-10 min-w-0 flex-1">
              <button onClick={openSearch} className="search-border-glow__button flex h-full w-full items-center gap-2 rounded-full px-4 text-left text-sm text-white opacity-100" aria-label="Search frames, styles, and offers">
                <Search className="h-4 w-4 shrink-0 text-white opacity-100" />
                <span className="truncate text-white opacity-100">Search frames, styles, offers</span>
              </button>
            </div>
            <FranchiseLocationPicker locations={locations} selectedLocation={selectedLocation}
              selectedLocationId={selectedLocationId} selectLocation={selectLocation} error={locationError} />
          </div>

          {homeActive && categoryNavItems.length ? (
            <nav aria-label="Store information" className="border-t border-b border-[var(--border-subtle)]" onMouseEnter={cancelMegaMenuClose} onMouseLeave={scheduleMegaMenuClose}>
              <div className="mx-auto flex max-w-7xl items-center justify-center gap-4 overflow-x-auto px-2 py-2 text-sm font-medium text-[var(--text-secondary)] sm:gap-6 lg:gap-8">
                {categoryNavItems.map((item) => {
                  const mobileCategory = mobileCategoryPresentation(item.slug, item.label);
                  const isActive = megaMenuOpen === item.label
                    || ((location.pathname === '/shop' || location.pathname === '/products') && selectedCategorySlug === item.slug);
                  const isMobileHomeActive = homepageOverlay
                    && location.pathname === '/'
                    && mobileCategory?.key === 'eyeglasses';
                  const MobileCategoryIcon = mobileCategory?.Icon;
                  return <Link
                    key={item.label}
                    to={item.path}
                    onMouseEnter={() => openMegaMenu(item.label)}
                    onFocus={() => openMegaMenu(item.label)}
                    aria-current={isActive && selectedCategorySlug === item.slug ? 'page' : undefined}
                    className={`customer-nav-link customer-nav-link--category${isActive ? ' is-active' : ''}${mobileCategory ? ` mobile-home-category-nav__item mobile-home-category-nav__item--${mobileCategory.key}` : ' mobile-home-category-nav__item--other'}${isMobileHomeActive ? ' is-mobile-home-active' : ''}`}
                  >
                    {MobileCategoryIcon ? <MobileCategoryIcon aria-hidden="true" className="mobile-home-category-nav__icon md:hidden" /> : null}
                    {mobileCategory ? <span className="mobile-home-category-nav__label md:hidden">{mobileCategory.label}</span> : null}
                    <span className={mobileCategory ? 'hidden md:inline' : ''}>{item.label}</span>
                  </Link>;
                })}
              </div>
            </nav>
          ) : null}
        </div>
      </header>

      <AnimatePresence>
        {activeMegaMenu ? (
          <motion.div initial={{ opacity: 0, y: -5 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.16 }} className="customer-mega-menu-popover absolute left-0 right-0 top-full hidden lg:block" onMouseEnter={cancelMegaMenuClose} onMouseLeave={scheduleMegaMenuClose}>
            <div className="customer-mega-menu">
              <div className="customer-mega-menu__heading">
                <div><p>Dream Spex</p><h2>{activeMegaMenu.label}</h2></div>
                <Link to={navItems.find((item) => item.label === activeMegaMenu.label)?.path ?? '/shop'} onClick={() => setMegaMenuOpen(null)}>Shop all {activeMegaMenu.label}</Link>
              </div>
              <div className="customer-mega-menu__body">
                <aside className="customer-mega-menu__sidebar">
                  {activeMegaMenuGroups.map((group) => <button
                    key={group.title}
                    type="button"
                    className={selectedMegaGroup?.title === group.title ? 'is-active' : ''}
                    aria-expanded={selectedMegaGroup?.title === group.title}
                    onMouseEnter={() => setSelectedMegaGroupTitle(group.title)}
                    onFocus={() => setSelectedMegaGroupTitle(group.title)}
                    onClick={() => setSelectedMegaGroupTitle(group.title)}
                  >{group.title}</button>)}
                </aside>
                <div className="customer-mega-menu__content">
                  <div className={`customer-mega-menu__gallery${selectedMegaGroup?.kind === 'products' ? ' customer-mega-menu__gallery--showcase' : ''}${selectedMegaGroup && ['shapes', 'brands', 'materials', 'categories'].includes(selectedMegaGroup.kind) ? ' customer-mega-menu__gallery--browse' : ''}${selectedMegaGroup && ['shapes', 'brands'].includes(selectedMegaGroup.kind) ? ' customer-mega-menu__gallery--image-tiles' : ''}`}>
                    {selectedMegaGroup?.kind === 'products'
                      ? selectedMegaGroup.items.map((item) => <MegaMenuBrowseCard key={item.label} item={item} onClick={() => setMegaMenuOpen(null)} />)
                      : null}
                    {selectedMegaGroup?.kind === 'products' || selectedMegaGroup?.kind === 'featured'
                      ? selectedProductGalleryCards.map((card) => <Link key={card.id} to={card.href} onClick={() => setMegaMenuOpen(null)} className="customer-mega-menu__card customer-mega-menu__card--product">
                        <span className="customer-mega-menu__card-image-area">
                          <img
                            src={card.imageUrl}
                            alt={card.title}
                            loading="lazy"
                            onError={handleMegaMenuImageError}
                          />
                        </span>
                        <span className="customer-mega-menu__card-copy">
                          <span className="customer-mega-menu__card-title">{card.title}</span>
                          {card.color ? <span className="customer-mega-menu__card-color">{card.color}</span> : null}
                        </span>
                      </Link>)
                      : null}
                    {selectedMegaGroup?.kind === 'categories'
                      ? selectedCategoryCards.map((card) => <MegaMenuBrowseCard key={card.id} item={card} onClick={() => setMegaMenuOpen(null)} />)
                      : null}
                    {selectedMegaGroup && ['shapes', 'brands', 'materials'].includes(selectedMegaGroup.kind)
                      ? selectedMegaGroup.items.map((item) => <MegaMenuBrowseCard
                        key={item.label}
                        item={item}
                        variant={selectedMegaGroup.kind === 'shapes' ? 'shape' : selectedMegaGroup.kind === 'brands' ? 'brand' : 'default'}
                        onClick={() => setMegaMenuOpen(null)}
                      />)
                      : null}
                    {selectedMegaGroup?.kind === 'categories' && selectedCategoryCards.length === 0
                      ? <div className="customer-mega-menu__options">
                        {selectedMegaGroup.items.map((item) => <Link key={item.label} to={item.path} onClick={() => setMegaMenuOpen(null)}>{item.label}</Link>)}
                      </div> : null}
                    {selectedMegaGroup && ['colors', 'offer-categories', 'links'].includes(selectedMegaGroup.kind)
                      ? <div className={`customer-mega-menu__options${selectedMegaGroup.kind === 'colors' ? ' customer-mega-menu__options--colors' : ''}`}>
                        {selectedMegaGroup.items.map((item) => <Link key={item.label} to={item.path} onClick={() => setMegaMenuOpen(null)}>
                          {selectedMegaGroup.kind === 'colors' ? <ColorSwatch color={item.label} className="customer-mega-menu__swatch" /> : null}
                          {item.label}
                        </Link>)}
                      </div> : null}
                    {selectedMegaGroup?.kind === 'offers' || selectedMegaGroup?.kind === 'offer-categories' ? selectedOffers.length
                      ? selectedOffers.slice(0, 4).map((offer) => <Link key={offer.id} to={offer.linkUrl || '/offers'} onClick={() => setMegaMenuOpen(null)} className="customer-mega-menu__card customer-mega-menu__card--offer">
                        {offer.imageUrl ? <img src={offer.imageUrl} alt={offer.title} loading="lazy" /> : null}
                        <span>{offer.title}</span>
                      </Link>)
                      : <p className="customer-mega-menu__empty">No current offers are available.</p> : null}
                    {selectedMegaGroup?.kind === 'membership' ? membershipLoading
                      ? <p className="customer-mega-menu__empty">Loading membership plans...</p>
                      : membershipError
                        ? <p className="customer-mega-menu__empty" role="alert">{membershipError}</p>
                        : membershipPlans.length
                          ? membershipPlans.slice(0, 3).map((plan) => <Link key={plan.id} to={`/membership/checkout?plan=${encodeURIComponent(plan.id)}`} onClick={() => setMegaMenuOpen(null)} className="customer-mega-menu__plan">
                            <span className="customer-mega-menu__plan-name">{plan.name}</span>
                            <span className="customer-mega-menu__plan-benefits">
                              <span className="customer-mega-menu__plan-discount">{membershipDiscountLabel(plan)}</span>
                              <span className="customer-mega-menu__plan-validity">{membershipValidityLabel(plan)}</span>
                            </span>
                            <span className="customer-mega-menu__plan-description">{membershipPlanDescription(plan)}</span>
                          </Link>)
                          : <Link to="/membership" onClick={() => setMegaMenuOpen(null)} className="customer-mega-menu__empty">Explore Dream Spex membership</Link> : null}
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
      </div>

      <AnimatePresence>
        {searchOpen ? (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[90] flex items-start justify-center bg-black/40 px-4 py-16 backdrop-blur-2xl" onClick={closeSearch}>
            <motion.div role="dialog" aria-modal="true" aria-label="Product search" initial={{ y: -20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -20, opacity: 0 }} className="product-search-dialog w-full max-w-2xl rounded-[28px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-2xl" onClick={(event) => event.stopPropagation()}>
              <button type="button" onClick={closeSearch} aria-label="Go back" className="mb-4 flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-secondary)] text-[var(--text-primary)] transition hover:border-[var(--brand-green)]/60">
                <ArrowLeft className="h-5 w-5" />
              </button>
              <div className="product-search-input flex items-center gap-3 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-4 py-3">
                <Search className="h-4 w-4 text-[var(--text-secondary)]" />
                <input autoFocus value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') submitSearch(); if (event.key === 'Escape') closeSearch(); }} className="w-full bg-transparent text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-secondary)]" placeholder="Search your next frame" aria-label="Search products" />
              </div>
              <div className="mt-6 grid gap-3 sm:grid-cols-2">
                {searchResults.map((product) => (
                  <button type="button" key={product.id} onClick={() => openProduct(product.id)} className="product-search-result rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-3 text-left text-sm text-[var(--text-secondary)] transition hover:border-cyan-400/40 hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)]"><span className="product-search-result__name">{product.name}</span><span className="product-search-result__brand hidden mt-1 text-xs">{product.brand}</span><span className="product-search-result__category mt-1 block text-xs text-[var(--text-secondary)]">{product.categories[0]?.name ?? 'Eyewear'}</span><span className="mt-1 inline-flex items-center gap-1 text-xs"><Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />{(product.ratingSummary?.averageRating ?? 0).toFixed(1)} · {product.ratingSummary?.totalReviews ?? 0} verified reviews</span></button>
                ))}
                {!searchResults.length && searchLoading ? <p className="sm:col-span-2 py-5 text-center text-sm text-[var(--text-secondary)]">Searching the catalogue...</p> : null}
                {!searchResults.length && !searchLoading && searchError ? <p className="sm:col-span-2 py-5 text-center text-sm text-rose-300" role="alert">{searchError}</p> : null}
                {!searchResults.length && !searchLoading && !searchError ? <div className="sm:col-span-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-5 text-center text-sm text-[var(--text-secondary)]"><p>Sorry, we couldn't find that frame.</p><button type="button" onClick={submitSearch} className="mt-3 font-semibold text-cyan-300">Search the full collection</button></div> : null}
              </div>
              <button className="mt-6 text-sm font-semibold text-cyan-300" onClick={closeSearch}>Close search</button>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {open ? <div className="fixed inset-0 z-[110] bg-black/40 backdrop-blur-sm lg:hidden" onClick={() => setOpen(false)} /> : null}
      <motion.div role="dialog" aria-modal="true" aria-label="More navigation" aria-hidden={!open} inert={!open} initial={false} animate={{ x: open ? 0 : '100%' }} transition={{ type: 'spring', stiffness: 180, damping: 24 }} className="fixed right-0 top-0 z-[120] h-full w-80 max-w-[85vw] overflow-y-auto border-l border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-2xl lg:hidden">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-cyan-300"><Sparkles className="h-4 w-4" /> <p className="text-sm font-semibold uppercase tracking-[0.3em]">More</p></div>
          <button className="rounded-full border border-[var(--border-subtle)] p-2 text-[var(--text-secondary)]" onClick={() => setOpen(false)} aria-label="Close menu">
            <X className="h-4 w-4" />
          </button>
        </div>
        <nav aria-label="More account options" className="mt-5 grid gap-1">
          {moreItems.map(({ label, path, Icon }) => (
            <Link key={label} to={path} onClick={() => setOpen(false)} aria-current={location.pathname === path ? 'page' : undefined} className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)]">
              <Icon className="h-4 w-4 shrink-0 text-[var(--brand-green)]" aria-hidden="true" />
              <span>{label}</span>
            </Link>
          ))}
        </nav>
        {isAuthenticated ? <button
          type="button"
          onClick={logoutFromMore}
          className="mt-2 flex w-full items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-3 text-left text-sm font-medium text-rose-500 transition hover:bg-rose-500/10"
        >
          <LogOut className="h-4 w-4" /> Logout
        </button> : null}
        {isAuthenticated ? <div className="mt-8 border-t border-[var(--border-subtle)] pt-6">
          <p className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-[var(--text-secondary)]">Explore</p>
          <div className="space-y-3">
          {navItems.filter((item) => homeActive || utilityNavItems.some((utilityItem) => utilityItem.label === item.label)).map((item) => (
            <div key={item.label} className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)]">
              <button type="button" className="flex w-full items-center justify-between px-4 py-3 text-left text-[18px] leading-5 font-bold text-[var(--text-secondary)]" onClick={() => setMobileMenuOpen((current) => current === item.label ? null : item.label)} aria-expanded={mobileMenuOpen === item.label}>
                {item.label}<ChevronDown className={`h-4 w-4 transition-transform ${mobileMenuOpen === item.label ? 'rotate-180 text-cyan-300' : ''}`} />
              </button>
              {mobileMenuOpen === item.label ? <div className="border-t border-[var(--border-subtle)] px-2 py-2">
                {(megaMenus.find((menu) => menu.label === item.label)?.groups ?? []).map((group) => group.items.length ? <section key={group.title} className="py-2">
                  <h3 className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--text-secondary)]">{group.title}</h3>
                  {['products', 'shapes', 'brands', 'materials', 'categories'].includes(group.kind)
                    ? <div className="customer-mega-menu__mobile-tiles">
                      {group.items.map((menuItem) => <MegaMenuBrowseCard
                        key={`${group.title}-${menuItem.label}`}
                        item={menuItem}
                        compact
                        variant={group.kind === 'shapes' ? 'shape' : group.kind === 'brands' ? 'brand' : 'default'}
                        onClick={() => { setOpen(false); setMobileMenuOpen(null); }}
                      />)}
                    </div>
                    : <div className="space-y-0.5">
                      {group.items.map((menuItem) => <Link key={`${group.title}-${menuItem.label}`} to={menuItem.path} onClick={() => { setOpen(false); setMobileMenuOpen(null); }} className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-[var(--text-secondary)] transition hover:bg-[var(--bg-secondary)] hover:text-cyan-300">
                        {group.kind === 'colors' ? <ColorSwatch color={menuItem.label} className="customer-mega-menu__swatch" /> : null}
                        {menuItem.label}
                      </Link>)}
                    </div>}
                </section> : null)}
                {item.label === 'Offers' ? membershipLoading
                  ? <p className="px-3 py-2 text-xs text-[var(--text-secondary)]" role="status">Loading membership plans...</p>
                  : membershipError
                    ? <p className="px-3 py-2 text-xs text-rose-500" role="alert">{membershipError}</p>
                    : membershipPlans.length
                      ? <div className="mt-2 grid gap-2 px-2">
                        {membershipPlans.slice(0, 3).map((plan) => <Link key={plan.id} to={`/membership/checkout?plan=${encodeURIComponent(plan.id)}`} onClick={() => { setOpen(false); setMobileMenuOpen(null); }} className="grid min-w-0 gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-3 text-left transition hover:border-[var(--brand-green)]">
                          <span className="text-sm font-semibold text-[var(--text-primary)]">{plan.name}</span>
                          <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                            <span className="font-semibold text-[var(--brand-green-dark)]">{membershipDiscountLabel(plan)}</span>
                            <span className="text-[var(--text-secondary)]">{membershipValidityLabel(plan)}</span>
                          </span>
                          <span className="text-xs leading-5 text-[var(--text-secondary)]">{membershipPlanDescription(plan)}</span>
                        </Link>)}
                      </div>
                      : null
                  : null}
                <Link to={item.path} onClick={() => { setOpen(false); setMobileMenuOpen(null); }} className="mt-1 block rounded-xl bg-cyan-400/10 px-3 py-2 text-sm font-semibold text-cyan-300">View all {item.label}</Link>
              </div> : null}
            </div>
          ))}
          </div>
        </div> : null}
      </motion.div>
      <nav className="mobile-bottom-nav md:hidden" aria-label="Mobile primary navigation">
        <Link to="/" className={`mobile-bottom-nav__item${homeActive ? ' is-active' : ''}`} aria-current={homeActive ? 'page' : undefined}>
          <Home aria-hidden="true" />
          <span>Home</span>
          <i aria-hidden="true" />
        </Link>
        <Link to="/shop" className={`mobile-bottom-nav__item${exploreActive ? ' is-active' : ''}`} aria-current={exploreActive ? 'page' : undefined}>
          <Search aria-hidden="true" />
          <span>Explore</span>
          <i aria-hidden="true" />
        </Link>
        <Link to="/orders" className={`mobile-bottom-nav__item${ordersActive ? ' is-active' : ''}`} aria-current={ordersActive ? 'page' : undefined}>
          <Package aria-hidden="true" />
          <span>Orders</span>
          <i aria-hidden="true" />
        </Link>
        <Link to="/virtual-try-on" className={`mobile-bottom-nav__item${virtualTryActive ? ' is-active' : ''}`} aria-current={virtualTryActive ? 'page' : undefined}>
          <Glasses aria-hidden="true" />
          <span>Virtual Try</span>
          <i aria-hidden="true" />
        </Link>
        <button type="button" className={`mobile-bottom-nav__item${moreActive ? ' is-active' : ''}`} onClick={() => setOpen(true)} aria-expanded={open} aria-haspopup="dialog">
          <Grid2X2 aria-hidden="true" />
          <span>More</span>
          <i aria-hidden="true" />
        </button>
      </nav>
    </>
  );
}
