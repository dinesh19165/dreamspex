import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { FileText, Search, LayoutGrid, List, ChevronLeft, ChevronRight, ShoppingCart, ArrowRight, SlidersHorizontal, X, Home, ChevronRight as ChevronRightIcon } from 'lucide-react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import Navbar from '../components/layout/Navbar';
import Footer from '../components/layout/Footer';
import SEO from '../components/SEO';
import ProductCard from '../components/ui/ProductCard';
import { catalogService, toProduct, type CatalogCategory, type CatalogProduct } from '../services/catalogService';
import { useShop } from '../context/ShopContext';
import { getCartItemKey } from '../utils/cart';
import { formatINR } from '../utils/currency';
import { useFranchiseLocation } from '../context/FranchiseLocationContext';
import { formatColorLabel } from '../utils/colorSwatches';
import { resolveCmsMediaUrl } from '../config/api';
import { fetchHomepage } from '../services/homepageService';
import type { Product } from '../types';

const PAGE_SIZE = 6;
const normalize = (value: string) => value.trim().toLowerCase().replaceAll('-', ' ').replaceAll('_', ' ');
const wearerLandingCategorySpecs = [
  { title: 'Eyeglasses', match: /eye\s*glasses?/i },
  { title: 'Sunglasses', match: /sun\s*glasses?/i },
  { title: 'Contact Lenses', match: /contact\s*lenses?/i },
] as const;

function wearerCollectionTitle(value: string) {
  switch (normalize(value).replaceAll(' ', '')) {
    case 'men':
    case 'man':
    case 'male':
      return "Men's Collection";
    case 'women':
    case 'woman':
    case 'female':
      return "Women's Collection";
    case 'unisex':
      return 'Unisex Collection';
    case 'children':
    case 'child':
    case 'kids':
    case 'kid':
      return "Children's Collection";
    default:
      return `${value.trim()} Collection`;
  }
}

function isCustomerImageAsset(imageUrl: string, altText?: string | null, storageKey?: string | null) {
  return /(?:selfie|avatar|customer[-_\s]*(?:photo|image|picture)|profile[-_\s]*(?:photo|picture)|user[-_\s]*(?:photo|upload)|review[-_\s]*(?:photo|image))/i
    .test(`${imageUrl} ${altText ?? ''} ${storageKey ?? ''}`);
}

function getListingProductImage(product: CatalogProduct): string {
  const tryOnImageUrl = product.tryOnImageUrl
    ? resolveCmsMediaUrl(product.tryOnImageUrl) ?? product.tryOnImageUrl
    : '';
  const isNonProductImage = (imageUrl: string, altText?: string | null, storageKey?: string | null) =>
    Boolean(tryOnImageUrl && (resolveCmsMediaUrl(imageUrl) ?? imageUrl) === tryOnImageUrl)
    || isCustomerImageAsset(imageUrl, altText, storageKey);
  const catalogImages = (product.images ?? [])
    .filter((image) => Boolean(image.imageUrl) && !isNonProductImage(image.imageUrl, image.altText, image.storageKey));
  const primaryImage = [...catalogImages]
    .sort((a, b) => Number(b.primaryImage) - Number(a.primaryImage) || a.sortOrder - b.sortOrder)[0];
  const fallbackImage = product.imageUrl && !isNonProductImage(product.imageUrl) ? product.imageUrl : '';
  const imageUrl = primaryImage?.imageUrl ?? fallbackImage;
  return imageUrl ? resolveCmsMediaUrl(imageUrl) ?? imageUrl : '';
}

export default function ShopPage() {
  const { selectedLocationId } = useFranchiseLocation();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const prescriptionNotice = (location.state as { prescriptionNotice?: boolean } | null)?.prescriptionNotice;
  const categoryFilter = searchParams.get('category') ?? '';
  const searchFilter = searchParams.get('search') ?? '';
  const brandFilter = searchParams.get('brand') ?? '';
  const materialFilter = searchParams.get('material') ?? '';
  const colorFilter = searchParams.get('color') ?? '';
  const badgeFilter = searchParams.get('badge') ?? '';
  const genderFilter = searchParams.get('gender') ?? '';
  const frameShapeFilter = searchParams.get('shape') ?? '';
  const frameTypeFilter = searchParams.get('frameType') ?? '';
  const sortFilter = searchParams.get('sort') ?? 'relevance';
  const pageFilter = Number(searchParams.get('page') ?? '1');
  const [query, setQuery] = useState(searchFilter);
  const [selectedBrand, setSelectedBrand] = useState(brandFilter);
  const [selectedMaterial, setSelectedMaterial] = useState(materialFilter);
  const [selectedColor, setSelectedColor] = useState(colorFilter);
  const [selectedBadge, setSelectedBadge] = useState(badgeFilter);
  const [selectedGender, setSelectedGender] = useState(genderFilter);
  const [selectedFrameShape, setSelectedFrameShape] = useState(frameShapeFilter);
  const [selectedFrameType, setSelectedFrameType] = useState(frameTypeFilter);
  const [availableOnly, setAvailableOnly] = useState(searchParams.get('available') === 'true');
  const [minimumPrice, setMinimumPrice] = useState(searchParams.get('minPrice') ?? '');
  const [maximumPrice, setMaximumPrice] = useState(searchParams.get('maxPrice') ?? '');
  const [sortBy, setSortBy] = useState(sortFilter);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [page, setPage] = useState(Number.isInteger(pageFilter) && pageFilter > 0 ? pageFilter : 1);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<CatalogCategory[]>([]);
  const [homepageCategoryImages, setHomepageCategoryImages] = useState<Record<string, string>>({});
  const [homepageCategoryImageError, setHomepageCategoryImageError] = useState('');
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [categoriesError, setCategoriesError] = useState('');
  const [filterOptions, setFilterOptions] = useState({
    brands: [] as string[],
    materials: [] as string[],
    genders: [] as string[],
    frameShapes: [] as string[],
    frameTypes: [] as string[],
    colors: [] as string[],
    badges: [] as string[],
  });
  const [catalogTotal, setCatalogTotal] = useState(0);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState('');
  const [catalogRetry, setCatalogRetry] = useState(0);
  const [catalogCategoryKey, setCatalogCategoryKey] = useState('');
  const catalogRequestRef = useRef(0);
  const selectedCategory = categoryFilter;

  const updateCategory = (value: string) => {
    const nextParams = new URLSearchParams(searchParams);
    if (value) nextParams.set('category', value);
    else nextParams.delete('category');
    nextParams.delete('page');
    setSearchParams(nextParams, { replace: false });
  };

  useEffect(() => {
    setQuery(searchFilter);
    setSelectedBrand(brandFilter);
    setSelectedMaterial(materialFilter);
    setSelectedColor(colorFilter);
    setSelectedBadge(badgeFilter);
    setSelectedGender(genderFilter);
    setSelectedFrameShape(frameShapeFilter);
    setSelectedFrameType(frameTypeFilter);
    setSortBy(sortFilter);
    setAvailableOnly(searchParams.get('available') === 'true');
    setMinimumPrice(searchParams.get('minPrice') ?? '');
    setMaximumPrice(searchParams.get('maxPrice') ?? '');
    setPage(Number.isInteger(pageFilter) && pageFilter > 0 ? pageFilter : 1);
  }, [searchParams, categoryFilter, searchFilter, brandFilter, materialFilter, colorFilter, badgeFilter, genderFilter, frameShapeFilter, frameTypeFilter, sortFilter, pageFilter]);

  useEffect(() => {
    const params = new URLSearchParams(searchParams);
    if (query.trim()) params.set('search', query.trim());
    else params.delete('search');
    if (selectedBrand) params.set('brand', selectedBrand); else params.delete('brand');
    if (selectedMaterial) params.set('material', selectedMaterial); else params.delete('material');
    if (selectedColor) params.set('color', selectedColor); else params.delete('color');
    if (selectedBadge) params.set('badge', selectedBadge); else params.delete('badge');
    if (selectedGender) params.set('gender', selectedGender); else params.delete('gender');
    if (selectedFrameShape) params.set('shape', selectedFrameShape); else params.delete('shape');
    if (selectedFrameType) params.set('frameType', selectedFrameType); else params.delete('frameType');
    if (availableOnly) params.set('available', 'true'); else params.delete('available');
    if (minimumPrice) params.set('minPrice', minimumPrice); else params.delete('minPrice');
    if (maximumPrice) params.set('maxPrice', maximumPrice); else params.delete('maxPrice');
    if (sortBy !== 'relevance') params.set('sort', sortBy); else params.delete('sort');
    if (page > 1) params.set('page', String(page)); else params.delete('page');
    if (params.toString() !== searchParams.toString()) setSearchParams(params, { replace: true });
  }, [query, selectedBrand, selectedMaterial, selectedColor, selectedBadge, selectedGender,
      selectedFrameShape, selectedFrameType, availableOnly, minimumPrice, maximumPrice,
      sortBy, page, searchParams, setSearchParams]);

  useEffect(() => {
    const controller = new AbortController();
    setCategoriesError('');
    setCategoriesLoading(true);
    Promise.all([catalogService.categories('CATALOG', controller.signal), catalogService.filterOptions(controller.signal)])
      .then(([nextCategories, nextFilterOptions]) => {
        setCategories(nextCategories.filter((category) => category.status === 'ACTIVE'));
        setFilterOptions(nextFilterOptions);
      })
      .catch((reason) => {
        if (!controller.signal.aborted) {
          const message = reason instanceof Error ? reason.message : 'Unable to load catalogue filters.';
          setCategoriesError(message);
          setCatalogError(message);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setCategoriesLoading(false);
      });
    return () => controller.abort();
  }, [catalogRetry]);

  useEffect(() => {
    const params = new URLSearchParams({
      page: String(page - 1),
      pageSize: String(PAGE_SIZE),
      sort: sortBy === 'price-asc' ? 'price_asc' : sortBy === 'price-desc' ? 'price_desc' : sortBy === 'name' ? 'name' : 'newest',
    });
    if (query.trim()) params.set('q', query.trim());
    if (selectedCategory) params.set('category', selectedCategory);
    if (selectedBrand) params.set('brand', selectedBrand);
    if (selectedMaterial) params.set('material', selectedMaterial);
    if (selectedColor) params.set('color', selectedColor);
    if (selectedBadge) params.set('badge', selectedBadge);
    if (selectedGender) params.set('gender', selectedGender);
    if (selectedFrameShape) params.set('frameShape', selectedFrameShape);
    if (selectedFrameType) params.set('frameType', selectedFrameType);
    if (availableOnly) params.set('availableOnly', 'true');
    if (minimumPrice) params.set('minPrice', minimumPrice);
    if (maximumPrice) params.set('maxPrice', maximumPrice);
    if (selectedLocationId) params.set('franchiseId', selectedLocationId);
    const controller = new AbortController();
    const requestId = ++catalogRequestRef.current;
    setCatalogLoading(true);
    setCatalogError('');
    catalogService.search(params, controller.signal)
      .then((result) => {
        if (requestId !== catalogRequestRef.current) return;
        setProducts(result.items.map((catalogProduct) => ({
          ...toProduct(catalogProduct),
          image: getListingProductImage(catalogProduct),
        })));
        setCatalogTotal(result.total);
        setCatalogCategoryKey(selectedCategory);
      })
      .catch((reason) => {
        if (!controller.signal.aborted && requestId === catalogRequestRef.current) {
          setCatalogError(reason instanceof Error ? reason.message : 'Unable to load the catalogue.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted && requestId === catalogRequestRef.current) setCatalogLoading(false);
      });
    return () => {
      controller.abort();
    };
  }, [page, query, selectedCategory, selectedBrand, selectedMaterial, selectedColor, selectedBadge, selectedGender, selectedFrameShape, selectedFrameType, availableOnly, minimumPrice, maximumPrice, sortBy, selectedLocationId, catalogRetry]);

  const resetFilters = () => {
    setQuery('');
    setSelectedBrand('');
    setSelectedMaterial('');
    setSelectedColor('');
    setSelectedBadge('');
    setSelectedGender('');
    setSelectedFrameShape('');
    setSelectedFrameType('');
    setAvailableOnly(false);
    setMinimumPrice('');
    setMaximumPrice('');
    setSortBy('relevance');
    setPage(1);
    const params = new URLSearchParams(searchParams);
    params.delete('search');
    params.delete('brand');
    params.delete('material');
    params.delete('color');
    params.delete('badge');
    params.delete('gender');
    params.delete('shape');
    params.delete('frameType');
    params.delete('available');
    params.delete('minPrice');
    params.delete('maxPrice');
    params.delete('sort');
    params.delete('page');
    setSearchParams(params, { replace: true });
  };

  const totalPages = Math.max(1, Math.ceil(catalogTotal / PAGE_SIZE));
  const pagedProducts = products;
  const currentCategory = categories.find((category) =>
    category.slug.toLowerCase() === selectedCategory.toLowerCase()
    || category.id.toLowerCase() === selectedCategory.toLowerCase()
    || normalize(category.name) === normalize(selectedCategory));
  const indexableCategory = Boolean(currentCategory && !brandFilter
    && [...searchParams.keys()].every((key) => key === 'category'));
  const indexableBrand = Boolean(brandFilter && !selectedCategory
    && [...searchParams.keys()].every((key) => key === 'brand'));
  const categoryName = currentCategory?.name ?? '';
  const categoryToken = normalize(`${categoryName} ${currentCategory?.slug ?? ''}`);
  const isEyeglasses = /eye\s*glasses?/.test(categoryToken);
  const isSunglasses = /sun\s*glasses?/.test(categoryToken);
  const isContactLenses = /contact\s*lenses?/.test(categoryToken);
  const collectionTitle = isEyeglasses ? 'Eyeglasses'
    : isSunglasses ? 'Sunglasses'
      : isContactLenses ? 'Contact Lenses'
        : categoryName || brandFilter;
  const collectionSeoTitle = indexableCategory
    ? `${collectionTitle} Online in India | DreamSpex`
    : `${brandFilter} Eyewear | Glasses & Sunglasses | DreamSpex`;
  const collectionSeoDescription = indexableCategory
    ? currentCategory?.description?.trim()
      || `Explore ${collectionTitle.toLowerCase()} at DreamSpex. Shop premium styles for every look and occasion.`
    : `Explore ${brandFilter} eyewear at DreamSpex. Shop ${brandFilter} eyeglasses and sunglasses in a range of styles.`;
  const isIndexableCollection = indexableCategory || indexableBrand;
  const collectionCanonicalPath = indexableCategory
    ? `/shop?category=${encodeURIComponent(currentCategory?.slug ?? '')}`
    : indexableBrand
      ? `/shop?brand=${encodeURIComponent(brandFilter)}`
      : '/shop';
  const categoryTitle = currentCategory?.name
    ?? (selectedCategory ? selectedCategory.replace(/[-_]+/g, ' ').replace(/\b\w/g, (character) => character.toUpperCase()) : 'Eyeglasses');
  const isWearerLanding = Boolean(genderFilter.trim()
    && !categoryFilter
    && [...searchParams.keys()].every((key) => key === 'gender'));
  const wearerLandingTitle = wearerCollectionTitle(genderFilter);
  useEffect(() => {
    if (!isWearerLanding) return undefined;
    const controller = new AbortController();
    setHomepageCategoryImageError('');
    fetchHomepage(controller.signal)
      .then((homepage) => {
        const imageSources = [
          ...homepage.sections.flatMap((section) => section.categories.map((category) => ({
            label: `${category.name} ${category.slug}`,
            imageUrl: category.imageUrl,
          }))),
          ...homepage.cards.filter((card) => card.sectionKey === 'CATEGORY_BANNER').map((card) => ({
            label: `${card.title} ${card.destinationValue} ${card.category?.name ?? ''} ${card.category?.slug ?? ''}`,
            imageUrl: card.imageUrl ?? card.category?.imageUrl ?? null,
          })),
        ];
        const nextImages: Record<string, string> = {};
        for (const { title, match } of wearerLandingCategorySpecs) {
          const source = imageSources.find((item) => item.imageUrl && match.test(normalize(item.label)));
          if (source?.imageUrl) nextImages[title] = resolveCmsMediaUrl(source.imageUrl) ?? source.imageUrl;
        }
        setHomepageCategoryImages(nextImages);
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) {
          setHomepageCategoryImageError(reason instanceof Error
            ? reason.message
            : 'Category images could not be loaded.');
        }
      });
    return () => controller.abort();
  }, [isWearerLanding]);
  const wearerLandingCategories = wearerLandingCategorySpecs.flatMap(({ title, match }) => {
    const category = categories.find((item) => match.test(normalize(`${item.name} ${item.slug}`)));
    if (!category) return [];
    const categoryImageUrl = category.imageUrl
      ? resolveCmsMediaUrl(category.imageUrl) ?? category.imageUrl
      : null;
    return [{
      title,
      category,
      imageUrl: categoryImageUrl ?? homepageCategoryImages[title] ?? null,
      fallbackImageUrl: categoryImageUrl ? homepageCategoryImages[title] ?? null : null,
    }];
  });
  const displayedCatalogTotal = catalogCategoryKey === selectedCategory ? catalogTotal : 0;
  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);
  useEffect(() => {
    if (!selectedCategory) return undefined;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById('shop-products')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [selectedCategory]);
  // const suggestions = ['Aurelia', 'Nocturne', 'Lumen', 'Solstice'];
  const { cart, updateQuantity } = useShop();
  const cartQuantity = cart.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const activeFilterCount = [
    selectedCategory,
    selectedBrand,
    selectedGender,
    selectedFrameShape,
    selectedFrameType,
    selectedMaterial,
    selectedColor,
    selectedBadge,
  ].filter(Boolean).length + (minimumPrice || maximumPrice ? 1 : 0) + Number(availableOnly);

  useEffect(() => {
    if (!filtersOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFiltersOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [filtersOpen]);

  const filterFields = (
    <div className="space-y-4">
      <label className="block text-xs font-semibold uppercase tracking-[0.14em] text-[#536353]">Shop Category
        <select value={selectedCategory} onChange={(event) => { updateCategory(event.target.value); setPage(1); }} className="mt-2 w-full rounded-xl border border-[#dfe7d7] bg-[#f8f7f2] px-3 py-2.5 text-sm font-normal normal-case tracking-normal text-[#182116] outline-none transition focus:border-[#7CBF00] focus:ring-2 focus:ring-[#7CBF00]/15">
          <option value="">All categories</option>
          {categories.map((category) => <option key={category.id} value={category.slug}>{category.name}</option>)}
        </select>
      </label>
      <label className="block text-xs font-semibold uppercase tracking-[0.14em] text-[#536353]">By Brand
        <select value={selectedBrand} onChange={(event) => { setSelectedBrand(event.target.value); setPage(1); }} className="mt-2 w-full rounded-xl border border-[#dfe7d7] bg-[#f8f7f2] px-3 py-2.5 text-sm font-normal normal-case tracking-normal text-[#182116] outline-none transition focus:border-[#7CBF00] focus:ring-2 focus:ring-[#7CBF00]/15">
          <option value="">All brands</option>{filterOptions.brands.map((brand) => <option key={brand}>{brand}</option>)}
        </select>
      </label>
      <label className="block text-xs font-semibold uppercase tracking-[0.14em] text-[#536353]">Gender
        <select value={selectedGender} onChange={(event) => { setSelectedGender(event.target.value); setPage(1); }} className="mt-2 w-full rounded-xl border border-[#dfe7d7] bg-[#f8f7f2] px-3 py-2.5 text-sm font-normal normal-case tracking-normal text-[#182116] outline-none transition focus:border-[#7CBF00] focus:ring-2 focus:ring-[#7CBF00]/15">
          <option value="">All genders</option>{filterOptions.genders.map((gender) => <option key={gender}>{gender}</option>)}
        </select>
      </label>
      <label className="block text-xs font-semibold uppercase tracking-[0.14em] text-[#536353]">By Shape
        <select value={selectedFrameShape} onChange={(event) => { setSelectedFrameShape(event.target.value); setPage(1); }} className="mt-2 w-full rounded-xl border border-[#dfe7d7] bg-[#f8f7f2] px-3 py-2.5 text-sm font-normal normal-case tracking-normal text-[#182116] outline-none transition focus:border-[#7CBF00] focus:ring-2 focus:ring-[#7CBF00]/15">
          <option value="">All shapes</option>{filterOptions.frameShapes.map((shape) => <option key={shape}>{shape}</option>)}
        </select>
      </label>
      <label className="block text-xs font-semibold uppercase tracking-[0.14em] text-[#536353]">Frame type
        <select value={selectedFrameType} onChange={(event) => { setSelectedFrameType(event.target.value); setPage(1); }} className="mt-2 w-full rounded-xl border border-[#dfe7d7] bg-[#f8f7f2] px-3 py-2.5 text-sm font-normal normal-case tracking-normal text-[#182116] outline-none transition focus:border-[#7CBF00] focus:ring-2 focus:ring-[#7CBF00]/15">
          <option value="">All frame types</option>{filterOptions.frameTypes.map((type) => <option key={type}>{type}</option>)}
        </select>
      </label>
      <label className="block text-xs font-semibold uppercase tracking-[0.14em] text-[#536353]">Shop by Material
        <select value={selectedMaterial} onChange={(event) => { setSelectedMaterial(event.target.value); setPage(1); }} className="mt-2 w-full rounded-xl border border-[#dfe7d7] bg-[#f8f7f2] px-3 py-2.5 text-sm font-normal normal-case tracking-normal text-[#182116] outline-none transition focus:border-[#7CBF00] focus:ring-2 focus:ring-[#7CBF00]/15">
          <option value="">All materials</option>{filterOptions.materials.map((material) => <option key={material}>{material}</option>)}
        </select>
      </label>
      <label className="block text-xs font-semibold uppercase tracking-[0.14em] text-[#536353]">Shop by Colour
        <select value={selectedColor} onChange={(event) => { setSelectedColor(event.target.value); setPage(1); }} className="mt-2 w-full rounded-xl border border-[#dfe7d7] bg-[#f8f7f2] px-3 py-2.5 text-sm font-normal normal-case tracking-normal text-[#182116] outline-none transition focus:border-[#7CBF00] focus:ring-2 focus:ring-[#7CBF00]/15">
          <option value="">All colours</option>{filterOptions.colors.map((color) => <option key={color} value={color}>{formatColorLabel(color)}</option>)}
        </select>
      </label>
      <label className="block text-xs font-semibold uppercase tracking-[0.14em] text-[#536353]">Featured
        <select value={selectedBadge} onChange={(event) => { setSelectedBadge(event.target.value); setPage(1); }} className="mt-2 w-full rounded-xl border border-[#dfe7d7] bg-[#f8f7f2] px-3 py-2.5 text-sm font-normal normal-case tracking-normal text-[#182116] outline-none transition focus:border-[#7CBF00] focus:ring-2 focus:ring-[#7CBF00]/15">
          <option value="">All labels</option>{filterOptions.badges.map((badge) => <option key={badge} value={badge}>{badge}</option>)}
        </select>
      </label>
      <fieldset>
        <legend className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--text-secondary)]">Price range</legend>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <label className="text-xs text-[var(--text-secondary)]">Min
            <input type="number" min="0" value={minimumPrice} onChange={(event) => { setMinimumPrice(event.target.value); setPage(1); }} placeholder="₹0" className="mt-1 w-full rounded-xl border border-[#dfe7d7] bg-[#f8f7f2] px-3 py-2.5 text-sm text-[#182116] outline-none transition focus:border-[#7CBF00] focus:ring-2 focus:ring-[#7CBF00]/15" />
          </label>
          <label className="text-xs text-[var(--text-secondary)]">Max
            <input type="number" min="0" value={maximumPrice} onChange={(event) => { setMaximumPrice(event.target.value); setPage(1); }} placeholder="No limit" className="mt-1 w-full rounded-xl border border-[#dfe7d7] bg-[#f8f7f2] px-3 py-2.5 text-sm text-[#182116] outline-none transition focus:border-[#7CBF00] focus:ring-2 focus:ring-[#7CBF00]/15" />
          </label>
        </div>
      </fieldset>
      <label className="flex items-center gap-2 text-sm text-[#536353]">
        <input type="checkbox" checked={availableOnly} onChange={(event) => { setAvailableOnly(event.target.checked); setPage(1); }} className="h-4 w-4 accent-[#7CBF00]" />
        In-stock items only
      </label>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#f3f6f8] text-slate-800">
      <SEO
        title={isWearerLanding ? `${wearerLandingTitle} | DreamSpex` : isIndexableCollection ? collectionSeoTitle : 'Shop Eyewear Online | DreamSpex'}
        description={isIndexableCollection
          ? collectionSeoDescription
          : isWearerLanding
            ? `Explore eyewear categories for ${genderFilter} at DreamSpex.`
            : 'Browse the DreamSpex eyewear catalogue and use filters to find products for your style.'}
        canonicalPath={collectionCanonicalPath}
        robots={isIndexableCollection ? 'index,follow' : 'noindex,follow'}
      />
      <Navbar />
      <main className="mx-auto max-w-[1440px] px-4 py-6 pb-24 sm:px-6 sm:py-8 lg:px-8 lg:pb-16">
        <nav aria-label="Breadcrumb" className="mb-4 overflow-x-auto py-1">
          <ol className="flex min-w-max items-center gap-2 text-sm text-[#5e6b5e]">
            <li className="shrink-0">
              <Link to="/" className="inline-flex items-center gap-1.5 font-medium text-[#17300d] transition hover:text-[#4b781a]">
                <Home aria-hidden="true" className="h-3.5 w-3.5" /> Home
              </Link>
            </li>
            <li aria-hidden="true" className="shrink-0"><ChevronRightIcon className="h-3.5 w-3.5 text-[#9aa397]" /></li>
            {isWearerLanding ? <>
              <li className="shrink-0">
                <Link to="/#shop-by-wearer" className="font-medium text-[#17300d] transition hover:text-[#4b781a]">Shop by wearer</Link>
              </li>
              <li aria-hidden="true" className="shrink-0"><ChevronRightIcon className="h-3.5 w-3.5 text-[#9aa397]" /></li>
              <li aria-current="page" className="shrink-0 font-semibold text-[#4b781a]">{wearerLandingTitle}</li>
            </> : <>
              <li className="max-w-[45vw] truncate sm:max-w-none">{categoryTitle}</li>
              <li aria-hidden="true" className="shrink-0"><ChevronRightIcon className="h-3.5 w-3.5 text-[#9aa397]" /></li>
              <li aria-current="page" className="shrink-0 font-semibold text-[#4b781a]">Frames</li>
            </>}
          </ol>
        </nav>

        {isWearerLanding ? <section aria-labelledby="wearer-landing-title" className="mx-auto max-w-5xl py-3 sm:py-6">
          <h1 id="wearer-landing-title" className="font-serif text-3xl font-semibold tracking-tight text-[#17283e] sm:text-4xl">{wearerLandingTitle}</h1>
          {categoriesError ? <p className="mt-5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{categoriesError}</p> : null}
          {homepageCategoryImageError && wearerLandingCategories.every((item) => !item.imageUrl)
            ? <p className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800" role="status">Category images are temporarily unavailable.</p>
            : null}
          {categoriesLoading ? <p className="mt-5 text-sm text-[#5f6c5b]" role="status">Loading eyewear categories...</p> : null}
          {!categoriesLoading && !categoriesError && !wearerLandingCategories.length ? <p className="mt-5 rounded-2xl border border-[#dfe7d7] bg-white p-5 text-sm text-[#5f6c5b]" role="status">No eyewear categories are currently available.</p> : null}
          {wearerLandingCategories.length ? <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5">
            {wearerLandingCategories.map(({ title, category, imageUrl, fallbackImageUrl }) => {
              return <Link
                key={category.id}
                to={`/shop?category=${encodeURIComponent(category.slug)}&gender=${encodeURIComponent(genderFilter)}`}
                aria-label={`Shop ${title} for ${genderFilter}`}
                className="group overflow-hidden rounded-2xl border border-[#e4e8e1] bg-white shadow-[0_10px_28px_-22px_rgba(23,40,62,0.3)] transition duration-300 hover:-translate-y-0.5 hover:shadow-[0_16px_34px_-22px_rgba(23,40,62,0.35)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d77842]"
              >
                <div className="relative aspect-[4/3] overflow-hidden bg-[#f5f5f0]">
                  {imageUrl ? <img src={imageUrl} alt={`${title} collection`} loading="lazy" onError={(event) => {
                    if (fallbackImageUrl && event.currentTarget.src !== fallbackImageUrl) event.currentTarget.src = fallbackImageUrl;
                    else event.currentTarget.hidden = true;
                  }} className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]" /> : <div className="grid h-full place-items-center px-3 text-center font-serif text-lg text-[#17283e]">{title}</div>}
                </div>
                <div className="flex min-h-12 items-center justify-between gap-2 px-3 py-2.5 sm:px-4">
                  <h2 className="text-sm font-semibold text-[#17283e] sm:text-base">{title}</h2>
                  <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#fff1e8] text-[#d77842] transition group-hover:bg-[#d77842] group-hover:text-white">
                    <ArrowRight className="h-4 w-4" />
                  </span>
                </div>
              </Link>;
            })}
          </div> : null}
        </section> : null}

        {!isWearerLanding ? <>
        {prescriptionNotice ? <div className="mt-6 flex items-center gap-3 rounded-[20px] border border-[#7CBF00]/30 bg-[#7CBF00]/10 px-4 py-3 text-sm text-[#17300d]">Select a frame first to add your prescription.</div> : null}
        {catalogError ? <div className="mt-6 flex flex-col gap-3 rounded-2xl border border-red-200 bg-white px-4 py-4 text-sm text-red-800 shadow-sm sm:flex-row sm:items-center sm:justify-between" role="alert">
          <p><span className="font-semibold">We couldn’t load the catalogue.</span> {catalogError} Please try again.</p>
          <button type="button" onClick={() => setCatalogRetry((attempt) => attempt + 1)} className="shrink-0 rounded-full bg-[#0B2B50] px-4 py-2 font-semibold text-white transition hover:bg-[#16436c] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7CBF00]">Try again</button>
        </div> : null}

        <motion.section initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} aria-labelledby="shop-search-title" className="relative mt-5 overflow-hidden rounded-[28px] bg-gradient-to-br from-[#0B2B50] via-[#123b62] to-[#0c2139] p-5 text-white shadow-[0_22px_55px_-30px_rgba(11,43,80,0.65)] sm:mt-7 sm:rounded-[32px] sm:p-8 lg:p-10">
          <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full bg-[#7CBF00]/10 blur-3xl" />
          <div className="relative">
            <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-[#c5e28e] sm:text-xs">DreamSpex eyewear</p>
            <h1 id="shop-search-title" className="mt-2 font-serif text-3xl font-semibold tracking-tight sm:text-4xl lg:text-5xl">Find your perfect frame</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-white/75 sm:text-base">Explore considered styles for every face, moment and point of view.</p>
            <div className="mt-5 grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
              <label className="flex min-h-14 min-w-0 items-center gap-3 rounded-2xl border border-white/80 bg-white px-4 py-3 text-[#17283e] shadow-[0_12px_30px_-18px_rgba(0,0,0,0.55)] transition focus-within:ring-4 focus-within:ring-[#c5e28e]/30 sm:px-5">
                <Search aria-hidden="true" className="h-5 w-5 shrink-0 text-[#45627c]" />
                <input value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} className="min-w-0 flex-1 bg-transparent text-base text-[#17283e] outline-none placeholder:text-[#778797] sm:text-[17px]" placeholder="Search frames, brands or styles" aria-label="Search products" />
                {query ? <button type="button" onClick={() => { setQuery(''); setPage(1); }} aria-label="Clear search" className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-[#53677b] transition hover:bg-[#edf2f5] hover:text-[#0B2B50] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#7CBF00]"><X className="h-4 w-4" /></button> : null}
              </label>
              <label className="flex min-h-12 items-center justify-between gap-3 rounded-2xl border border-white/20 bg-white/10 px-4 text-sm text-white sm:justify-start">
                <span className="text-white/75">Sort by</span>
                <select value={sortBy} onChange={(event) => { setSortBy(event.target.value); setPage(1); }} className="min-w-0 flex-1 bg-transparent py-3 text-sm font-semibold text-white outline-none sm:flex-none">
                  <option className="text-[#17283e]" value="relevance">Recommended</option>
                  <option className="text-[#17283e]" value="newest">New Arrivals</option>
                  <option className="text-[#17283e]" value="price-asc">Price: Low to High</option>
                  <option className="text-[#17283e]" value="price-desc">Price: High to Low</option>
                  <option className="text-[#17283e]" value="popularity">Best Rated</option>
                </select>
              </label>
            </div>
            <div className="mt-4 inline-flex items-center gap-2 text-xs font-medium text-white/80 sm:text-sm"><FileText className="h-4 w-4 text-[#c5e28e]" /> Prescription available on selected eyewear</div>
          </div>
        </motion.section>

        <div className={`mt-6 grid items-start gap-5 lg:gap-6 ${cartQuantity > 0 ? 'xl:grid-cols-[minmax(0,1fr)_320px]' : ''}`}>
          <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[250px_minmax(0,1fr)] xl:grid-cols-[260px_minmax(0,1fr)]">
            <aside aria-label="Product filters" className="hidden lg:block">
              <div className="sticky top-24 max-h-[calc(100vh-7rem)] overflow-y-auto rounded-[24px] border border-[#e4e8e0] bg-white shadow-[0_8px_24px_-22px_rgba(18,35,18,0.35)]">
                <div className="flex items-center justify-between gap-3 border-b border-[#e4e8e0] px-5 py-4">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#4b781a]">Refine your fit</p>
                    <p className="mt-1 text-xs text-[#687468]">{activeFilterCount} active filters</p>
                  </div>
                  {activeFilterCount > 0 ? <button type="button" onClick={resetFilters} className="shrink-0 rounded-full border border-[#dfe7d7] px-3 py-1.5 text-xs font-semibold text-[#355e17] transition hover:border-[#78be20] hover:bg-[#f4f8ef]">Clear</button> : null}
                </div>
                <div className="p-5">{filterFields}</div>
              </div>
            </aside>
            <div className="min-w-0">
            <div className="mb-3 flex items-center justify-between gap-3 rounded-[20px] border border-[#dfe7d7] bg-white px-4 py-3 shadow-[0_12px_35px_-30px_rgba(18,35,18,0.45)]">
              <div className="flex min-w-0 items-center gap-3">
                <button type="button" onClick={() => setFiltersOpen(true)} aria-label={`Open filters, ${activeFilterCount} active`} className="inline-flex shrink-0 items-center gap-2 rounded-full border border-[#dfe7d7] bg-[#f7f5f0] px-3 py-2 text-sm font-medium text-[#17300d] transition hover:border-[#7CBF00]/50 lg:hidden">
                  <SlidersHorizontal className="h-4 w-4" /> Filter
                  <span className="rounded-full bg-[#edf7d9] px-2 py-0.5 text-xs font-semibold text-[#17300d]">{activeFilterCount}</span>
                </button>
                <p className="truncate text-sm text-[#536353]">Showing <span className="font-semibold text-[#182116]">{catalogCategoryKey === selectedCategory ? pagedProducts.length : 0}</span> of <span className="font-semibold text-[#182116]">{displayedCatalogTotal}</span> frames</p>
              </div>
              <div className="hidden items-center gap-2 sm:flex">
                <button onClick={() => setViewMode('grid')} aria-label="Grid view" aria-pressed={viewMode === 'grid'} className={`rounded-full border p-2 ${viewMode === 'grid' ? 'border-[#7CBF00]/40 bg-[#7CBF00]/10 text-[#17300d]' : 'border-[#dfe7d7] bg-[#f7f5f0] text-slate-600'}`}><LayoutGrid className="h-4 w-4" /></button>
                <button onClick={() => setViewMode('list')} aria-label="List view" aria-pressed={viewMode === 'list'} className={`rounded-full border p-2 ${viewMode === 'list' ? 'border-[#7CBF00]/40 bg-[#7CBF00]/10 text-[#17300d]' : 'border-[#dfe7d7] bg-[#f7f5f0] text-slate-600'}`}><List className="h-4 w-4" /></button>
              </div>
            </div>

            <div id="shop-products" aria-busy={catalogLoading} className={`scroll-mt-28 grid auto-rows-fr gap-3 sm:gap-4 lg:gap-5 ${viewMode === 'grid' ? (cartQuantity > 0 ? 'grid-cols-2 2xl:grid-cols-3' : 'grid-cols-2 xl:grid-cols-3') : 'grid-cols-1'}`}>
              {pagedProducts.map((product, index) => (
                <motion.div key={product.id} initial={{ opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: index * 0.04 }} className="h-full">
                  <ProductCard product={product} layout={viewMode} />
                </motion.div>
              ))}
              {catalogLoading ? <><span role="status" className="sr-only">Loading products...</span>{Array.from({ length: 6 }, (_, index) => (
                <div key={index} aria-hidden="true" className="overflow-hidden rounded-2xl border border-[#e2e8ec] bg-white shadow-[0_12px_30px_-24px_rgba(11,43,80,0.4)]">
                  <div className="aspect-[4/3] animate-pulse bg-[#e8edf1]" />
                  <div className="space-y-3 p-3 sm:p-4">
                    <div className="h-2.5 w-1/3 animate-pulse rounded-full bg-[#e8edf1]" />
                    <div className="h-4 w-4/5 animate-pulse rounded-full bg-[#e8edf1]" />
                    <div className="h-3 w-1/2 animate-pulse rounded-full bg-[#e8edf1]" />
                    <div className="mt-4 h-8 w-full animate-pulse rounded-full bg-[#e8edf1]" />
                  </div>
                </div>
              ))}</> : null}
              {!catalogLoading && !catalogError && !pagedProducts.length ? <div className="col-span-full rounded-[24px] border border-[#e0e7eb] bg-white p-7 text-center shadow-[0_16px_40px_-32px_rgba(11,43,80,0.4)] sm:p-10">
                <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-[#edf3f6] text-[#45627c]"><Search aria-hidden="true" className="h-6 w-6" /></span>
                <p className="mt-4 font-serif text-2xl text-[#17283e]">{query.trim() ? `No frames found for “${query.trim()}”` : 'No frames match your selection.'}</p>
                <p className="mt-2 text-sm text-[#667789]">Try another search or broaden your filters to explore more of the collection.</p>
                <button type="button" onClick={resetFilters} className="mt-5 rounded-full bg-[#0B2B50] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#16436c]">Reset filters</button>
              </div> : null}
            </div>

            <div className="mt-10 flex flex-wrap items-center justify-between gap-4 rounded-[24px] border border-[#dfe7d7] bg-white px-4 py-4 shadow-[0_12px_35px_-30px_rgba(18,35,18,0.45)]">
              <p className="text-sm text-[#536353]">Page {page} of {totalPages}</p>
              <div className="flex items-center gap-2">
                <button onClick={() => setPage((value) => Math.max(1, value - 1))} className="rounded-full border border-[#dfe7d7] bg-[#f7f5f0] p-2.5 text-[#17300d]"><ChevronLeft className="h-4 w-4" /></button>
                {Array.from({ length: totalPages }, (_, index) => index + 1).map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-current={page === value ? 'page' : undefined}
                    onClick={() => setPage(value)}
                    className={`h-10 w-10 rounded-full border text-sm transition-colors ${page === value
                      ? 'border-[#0B2B50] bg-[#0B2B50] text-white shadow-[0_3px_8px_rgba(11,43,80,0.22)]'
                      : 'border-[#dfe7d7] bg-white text-[#182116] hover:border-[#b8c6b0]'}`}
                  >{value}</button>
                ))}
                <button onClick={() => setPage((value) => Math.min(totalPages, value + 1))} className="rounded-full border border-[#dfe7d7] bg-[#f7f5f0] p-2.5 text-[#17300d]"><ChevronRight className="h-4 w-4" /></button>
              </div>
            </div>
          </div>
          </div>

          {cartQuantity > 0 && (
            <aside className="hidden xl:block">
              <div className="sticky top-24 rounded-[28px] border border-[#e4e8e0] bg-white p-6 shadow-[0_8px_24px_-22px_rgba(18,35,18,0.35)]">
                <div className="flex items-center justify-between gap-3 rounded-[20px] border border-[#e4e8e0] bg-white p-4">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.26em] text-[var(--brand-green-dark)]">Order preview</p>
                    <p className="mt-2 text-lg font-semibold text-[#182116]">{cartQuantity} item{cartQuantity === 1 ? '' : 's'}</p>
                  </div>
                  <ShoppingCart className="h-6 w-6 text-[#17300d]" />
                </div>
                <div className="mt-6 space-y-4">
                  {cart.map((item) => (
                    <div key={getCartItemKey(item)} className="rounded-[20px] border border-[#e4e8e0] bg-white p-4">
                      <div className="flex items-center gap-3">
                        <img src={item.image} alt={item.name} className="h-14 w-14 rounded-[16px] bg-white p-1 object-contain" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-[#182116]">{item.name}</p>
                          <p className="mt-1 text-xs text-[#5f6c5b]">{formatINR(item.price)} each</p>
                        </div>
                        <div className="flex items-center gap-2 rounded-full border border-[#dfe7d7] bg-white p-1">
                          <button onClick={() => updateQuantity(getCartItemKey(item), item.quantity - 1)} aria-label={`Decrease ${item.name} quantity`} className="h-8 w-8 rounded-full bg-[#f7f5f0] text-[#17300d] transition hover:bg-[#edf7d9]">-</button>
                          <span className="min-w-[2rem] text-center text-sm font-semibold text-[#182116]">{item.quantity}</span>
                          <button onClick={() => updateQuantity(getCartItemKey(item), item.quantity + 1)} aria-label={`Increase ${item.name} quantity`} className="h-8 w-8 rounded-full bg-[#f7f5f0] text-[#17300d] transition hover:bg-[#edf7d9]">+</button>
                        </div>
                      </div>
                      <div className="mt-3 flex items-center justify-between text-sm text-[#5f6c5b]">
                        <span>Total</span>
                        <span className="font-semibold text-[#182116]">{formatINR(item.price * item.quantity)}</span>
                      </div>
                    </div>
                  ))}
                  <div className="rounded-[20px] border border-[#e4e8e0] bg-white p-4 text-sm text-[#5f6c5b]">
                    <div className="flex items-center justify-between"><span>Subtotal</span><span className="font-semibold text-[#182116]">{formatINR(subtotal)}</span></div>
                    <div className="mt-3 rounded-full border border-[#dfe7d7] bg-white px-4 py-3 text-sm text-[#5f6c5b]">Free delivery on orders over ₹1,500</div>
                  </div>
                  <Link to="/checkout" className="inline-flex w-full items-center justify-center rounded-full bg-[var(--bg-secondary)] px-4 py-3 text-sm font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-primary)]">Checkout <ArrowRight className="ml-2 h-4 w-4" /></Link>
                </div>
              </div>
            </aside>
          )}
        </div>
        </> : null}
      </main>

      <AnimatePresence>
        {filtersOpen ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-[140] bg-black/40 backdrop-blur-sm"
            onClick={() => setFiltersOpen(false)}
          >
            <motion.aside
              role="dialog"
              aria-modal="true"
              aria-labelledby="shop-filter-title"
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 260, damping: 30 }}
              className="fixed inset-y-0 left-0 flex h-dvh w-[min(100vw,28rem)] flex-col border-r border-[#dfe7d7] bg-white shadow-2xl"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-3 border-b border-[#e7ecdf] px-5 py-5 sm:px-6">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.26em] text-[var(--brand-green-dark)]">Filters</p>
                  <h2 id="shop-filter-title" className="mt-1 text-xl font-semibold text-[#182116]">Refine your search</h2>
                </div>
                <button type="button" onClick={() => setFiltersOpen(false)} aria-label="Close filters" className="rounded-full border border-[#dfe7d7] bg-[#f7f5f0] p-2 text-[#17300d]">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">{filterFields}</div>
              <div className="flex gap-3 border-t border-[#e7ecdf] bg-white px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6">
                <button type="button" onClick={resetFilters} className="flex-1 rounded-full border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 transition hover:border-[#7CBF00] hover:text-[#17300d]">Clear All</button>
                <button type="button" onClick={() => setFiltersOpen(false)} className="flex-1 rounded-full bg-[var(--bg-secondary)] px-4 py-3 text-sm font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-primary)]">Apply Filters</button>
              </div>
            </motion.aside>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <Footer />
    </div>
  );
}
