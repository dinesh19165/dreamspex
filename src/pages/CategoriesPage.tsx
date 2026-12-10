import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import Navbar from '../components/layout/Navbar';
import Footer from '../components/layout/Footer';
import SEO from '../components/SEO';
import SectionTitle from '../components/ui/SectionTitle';
import { catalogService, type CatalogCategory } from '../services/catalogService';
import { fetchHomepage } from '../services/homepageService';
import { resolveCmsMediaUrl } from '../config/api';

export default function CategoriesPage() {
  const [supportedCategories, setSupportedCategories] = useState<CatalogCategory[]>([]);
  const [categoryImages, setCategoryImages] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  useEffect(() => {
    catalogService.categories()
      .then((items) => setSupportedCategories(items.filter((item) => item.status === 'ACTIVE')))
      .catch((reason) => setError(reason instanceof Error ? reason.message : 'Unable to load categories.'));
    fetchHomepage()
      .then((homepage) => setCategoryImages(Object.fromEntries(homepage.cards
        .filter((card) => card.sectionKey === 'CATEGORY_BANNER' && card.destinationType === 'CATEGORY' && card.imageUrl)
        .map((card) => [card.destinationValue, card.imageUrl as string]))))
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : 'Unable to load category banners.'));
  }, []);

  return (
    <div className="categories-page min-h-screen bg-[var(--bg-primary)] text-[var(--text-primary)]">
      <SEO
        title="Eyewear Categories | Shop Eyeglasses, Sunglasses & More | DreamSpex"
        description="Explore eyewear categories at DreamSpex, including eyeglasses, sunglasses and contact lenses. Find styles for every look and occasion."
        canonicalPath="/categories"
      />
      <Navbar />
      <main className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <SectionTitle eyebrow="Categories" title="Explore the collection" description="Browse categories represented by products in the current Dream Spex catalogue." />
        <p className="mt-4 max-w-2xl text-sm leading-6 text-[var(--text-secondary)]">Browse the categories currently available in the Dream Spex catalogue.</p>
        {error ? <p className="mt-6 text-sm text-red-600" role="alert">{error}</p> : null}
        <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2">
          {supportedCategories.map(({ slug, name, description, imageUrl }) => {
            const resolvedImage = resolveCmsMediaUrl(imageUrl) ?? categoryImages[slug];
            return <Link key={slug} to={`/shop?category=${encodeURIComponent(slug)}`} className="category-collection-card group flex h-full flex-col overflow-hidden rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-lg focus-visible:outline">
              <div className="category-collection-card__image relative aspect-[4/3] w-full overflow-hidden bg-[var(--bg-card)]">
                {resolvedImage ? <img src={resolvedImage} alt={`${name} eyewear collection`} loading="lazy" className="h-full w-full object-contain p-1 transition duration-500 group-hover:scale-[1.03]" /> : <div className="grid h-full place-items-center px-6 text-center font-serif text-2xl text-[var(--text-secondary)]">{name}</div>}
              </div>
              <div className="category-collection-card__content px-5 py-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-semibold">{name}</h2>
                    <p className="mt-2 text-sm leading-6 text-[var(--text-secondary)]">{description ?? 'Explore this category.'}</p>
                  </div>
                  <span className="shrink-0 rounded-full bg-[var(--brand-green)]/10 px-3 py-1 text-xs font-semibold text-[var(--brand-green-dark)]">Shop styles</span>
                </div>
                <span className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-[var(--brand-green-dark)]">Shop category <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" /></span>
              </div>
            </Link>;
          })}
        </div>
        {!supportedCategories.length ? <p className="mt-8 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 text-center text-sm text-[var(--text-secondary)]">No categorized products are currently available.</p> : null}
      </main>
      <Footer />
    </div>
  );
}
