import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { CategorySlug, DEFAULT_PROMO_STRIP_MESSAGES, Product } from '../types';
import { ProductCard } from '../components/ProductCard';
import { SafeImage } from '../components/SafeImage';

interface SlideItem {
  id: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  targetCategory: string;
  imageUrl: string;
  lightSidePanel?: boolean;
}

const DEFAULT_SLIDES: SlideItem[] = [
  {
    id: 'default-sale',
    title: 'Big Fashion Edit',
    subtitle: 'UP TO 50-80% OFF · Verified Online UPI QR Payments Only',
    ctaLabel: 'SHOP NOW',
    targetCategory: 'ALL',
    imageUrl: '/src/assets/images/hero_fashion_sale_1798550616742.jpg',
    lightSidePanel: true,
  },
  {
    id: 'default-festive',
    title: 'Festive & Ethnic Wear',
    subtitle: 'Handloom sarees, silk kurtas & statement festive silhouettes',
    ctaLabel: 'EXPLORE WOMEN',
    targetCategory: 'WOMEN',
    imageUrl: '/src/assets/images/hero_festive_fashion_1798548123207.jpg',
  },
  {
    id: 'default-genz',
    title: 'GenZ Streetwear Drop',
    subtitle: 'Oversized tees, cargos, raw denim & crisp sneakers',
    ctaLabel: 'SHOP GENZ',
    targetCategory: 'GENZ',
    imageUrl: '/src/assets/images/hero_urban_genz_1798548125740.jpg',
  },
];

interface ProductShelfProps {
  title: string;
  products: Product[];
  onViewAll: () => void;
}

const ProductShelf: React.FC<ProductShelfProps> = ({ title, products, onViewAll }) => {
  if (products.length === 0) return null;
  return (
    <section className="max-w-[1440px] mx-auto px-3 sm:px-5 lg:px-8 py-7 border-t border-[#F0F0F2]">
      <div className="flex items-center justify-between gap-3 mb-4">
        <h2 className="text-[14px] sm:text-[18px] font-bold uppercase tracking-[0.14em] text-[#3E4152]">
          {title}
        </h2>
        <button
          type="button"
          onClick={onViewAll}
          className="text-[11px] sm:text-[12px] font-bold uppercase tracking-wider text-[#FF3F6C] hover:text-[#E62E5C] whitespace-nowrap cursor-pointer"
        >
          View All →
        </button>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5 sm:gap-3.5">
        {products.map((product) => (
          <ProductCard key={`${title}-${product.id}`} product={product} />
        ))}
      </div>
    </section>
  );
};

export const HomePage: React.FC = () => {
  const {
    products,
    catalogLoading,
    banners,
    categoryTiles,
    inventoryMap,
    recentlyViewedIds,
    navigate,
    storeSettings,
  } = useStore();
  const [slideIdx, setSlideIdx] = useState(0);

  const slides: SlideItem[] = banners.length > 0 ? banners : DEFAULT_SLIDES;
  const promoMessages =
    storeSettings.promoStripMessages && storeSettings.promoStripMessages.length > 0
      ? storeSettings.promoStripMessages
      : DEFAULT_PROMO_STRIP_MESSAGES;

  useEffect(() => {
    if (slides.length <= 1) return;
    const timer = window.setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % slides.length);
    }, 5500);
    return () => window.clearInterval(timer);
  }, [slides.length]);

  const currentSlide = slides[slideIdx % slides.length];

  const goCategory = (slug: string, subcategory?: string, categoryTileId?: string) => {
    const valid = ['MEN', 'WOMEN', 'KIDS', 'HOME', 'BEAUTY', 'GENZ'];
    const upper = slug.toUpperCase();
    if (valid.includes(upper)) {
      navigate({
        page: 'catalog',
        category: upper as CategorySlug,
        subcategory: subcategory || undefined,
        categoryTileId: categoryTileId || undefined,
      });
    } else {
      navigate({
        page: 'catalog',
        category: 'ALL',
        subcategory: subcategory || undefined,
        categoryTileId: categoryTileId || undefined,
      });
    }
  };

  const bestSellers = useMemo(() => {
    return [...products]
      .sort((a, b) => {
        const diff = (inventoryMap[b.id]?.soldCount || 0) - (inventoryMap[a.id]?.soldCount || 0);
        return diff !== 0 ? diff : Number(b.featured) - Number(a.featured);
      })
      .slice(0, 6);
  }, [products, inventoryMap]);

  const trendingNow = useMemo(() => {
    const featured = products.filter((p) => p.featured);
    return (featured.length > 0 ? featured : products).slice(0, 6);
  }, [products]);

  const newArrivals = useMemo(() => {
    return [...products]
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
      .slice(0, 6);
  }, [products]);

  const topPicks = useMemo(() => {
    if (products.length <= 6) return products;
    return products.slice(2, 8);
  }, [products]);

  const recommended = useMemo(() => {
    if (recentlyViewedIds.length > 0) {
      const viewedCats = new Set(
        products.filter((p) => recentlyViewedIds.includes(p.id)).map((p) => p.category)
      );
      const matched = products.filter((p) => viewedCats.has(p.category) && !recentlyViewedIds.includes(p.id));
      if (matched.length >= 3) return matched.slice(0, 6);
    }
    return products.length > 6 ? products.slice(-6).reverse() : products;
  }, [products, recentlyViewedIds]);

  const REMOVED_CATEGORY_NAMES = new Set([
    'innerwear',
    'lingerie',
    'sleepwear',
    'workwear',
    'eyewear',
    'casual styles',
    'travel bags',
    'flip-flops',
    'perfumes & fragrances',
    "men's activewear",
    'mens activewear',
    'handbags',
  ]);

  const activeTiles = useMemo(() => {
    const filtered = categoryTiles.filter(
      (t) =>
        t.active !== false &&
        !REMOVED_CATEGORY_NAMES.has(t.name.trim().toLowerCase())
    );
    const hasMensWear = filtered.some(
      (t) => t.id === 'tile_mens_wear' || t.name.trim().toLowerCase() === "men's wear"
    );
    const merged = hasMensWear
      ? filtered
      : [
          ...filtered,
          {
            id: 'tile_mens_wear',
            name: "Men's Wear",
            discountText: '40–80% OFF',
            imageUrl: '/src/assets/images/cat_mens_wear_1798553136064.jpg',
            targetCategory: 'MEN' as CategorySlug,
            targetSubcategory: '',
            displayOrder: 2,
            active: true,
          },
        ];
    return merged.sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
  }, [categoryTiles]);

  return (
    <div className="bg-white text-[#282C3F]">
      {/* 1. Wide Promotional Image Carousel (immediately below header) */}
      <section className="max-w-[1440px] mx-auto pt-3 sm:pt-5 px-0 sm:px-4 lg:px-6">
        <div className="relative w-full h-[210px] sm:h-[310px] md:h-[360px] lg:h-[420px] overflow-hidden bg-[#FDF5EC]">
          <SafeImage
            key={currentSlide.id}
            src={currentSlide.imageUrl}
            alt={currentSlide.title}
            loading="eager"
            className="w-full h-full object-cover object-center transition-opacity duration-500"
            fallbackLabel={currentSlide.title}
          />

          {/* Right-side offer panel matching Myntra promotional banner layout */}
          {currentSlide.lightSidePanel ? (
            <div className="absolute inset-y-0 right-0 w-[56%] sm:w-[48%] flex items-center justify-center px-4 sm:px-10 text-center sm:text-left">
              <div className="space-y-1.5 sm:space-y-2.5 max-w-md">
                <p className="text-[10px] sm:text-[12px] font-bold uppercase tracking-[0.2em] text-[#FF3F6C]">
                  Myntrazon Exclusive
                </p>
                <h1 className="text-xl sm:text-4xl lg:text-[42px] font-extrabold tracking-tight text-[#282C3F] leading-[1.08]">
                  {currentSlide.title}
                </h1>
                <p className="text-[11px] sm:text-[15px] font-semibold text-[#535766] leading-snug">
                  {currentSlide.subtitle}
                </p>
                <div className="pt-1 sm:pt-2">
                  <button
                    type="button"
                    onClick={() => goCategory(currentSlide.targetCategory)}
                    className="px-4 sm:px-7 py-1.5 sm:py-2.5 bg-[#FF3F6C] hover:bg-[#E62E5C] text-white text-[10px] sm:text-[12px] font-bold uppercase tracking-wider transition-colors cursor-pointer"
                  >
                    {currentSlide.ctaLabel}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <>
              <div
                className="absolute inset-0 bg-gradient-to-l from-black/75 via-black/35 to-transparent"
                aria-hidden="true"
              />
              <div className="absolute inset-y-0 right-0 w-[68%] sm:w-[48%] flex items-center justify-end px-5 sm:px-12 text-right">
                <div className="space-y-1.5 sm:space-y-2.5 max-w-md text-white">
                  <p className="text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.2em] text-[#FFD7E1]">
                    Myntrazon Season Edit
                  </p>
                  <h1 className="text-xl sm:text-4xl lg:text-[40px] font-extrabold tracking-tight leading-[1.1]">
                    {currentSlide.title}
                  </h1>
                  <p className="text-[11px] sm:text-[14px] text-white/90 leading-snug">
                    {currentSlide.subtitle}
                  </p>
                  <div className="pt-1 sm:pt-2">
                    <button
                      type="button"
                      onClick={() => goCategory(currentSlide.targetCategory)}
                      className="px-4 sm:px-7 py-1.5 sm:py-2.5 bg-[#FF3F6C] hover:bg-[#E62E5C] text-white text-[10px] sm:text-[12px] font-bold uppercase tracking-wider transition-colors cursor-pointer"
                    >
                      {currentSlide.ctaLabel}
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* Manual slider arrows */}
          {slides.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => setSlideIdx((prev) => (prev - 1 + slides.length) % slides.length)}
                aria-label="Previous banner"
                className="absolute left-2 sm:left-3 top-1/2 -translate-y-1/2 w-7 h-7 sm:w-9 sm:h-9 bg-white/85 hover:bg-white text-[#282C3F] flex items-center justify-center transition-colors cursor-pointer border border-[#EAEAEC]"
              >
                <ChevronLeft className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>
              <button
                type="button"
                onClick={() => setSlideIdx((prev) => (prev + 1) % slides.length)}
                aria-label="Next banner"
                className="absolute right-2 sm:right-3 top-1/2 -translate-y-1/2 w-7 h-7 sm:w-9 sm:h-9 bg-white/85 hover:bg-white text-[#282C3F] flex items-center justify-center transition-colors cursor-pointer border border-[#EAEAEC]"
              >
                <ChevronRight className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>
            </>
          )}
        </div>

        {/* Small carousel dots directly BELOW the banner */}
        {slides.length > 1 && (
          <div className="flex items-center justify-center gap-2 py-2.5">
            {slides.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSlideIdx(idx)}
                aria-label={`Show banner ${idx + 1}`}
                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                  idx === slideIdx % slides.length
                    ? 'w-5 bg-[#696B79]'
                    : 'w-1.5 bg-[#D4D5D9] hover:bg-[#94969F]'
                }`}
              />
            ))}
          </div>
        )}
      </section>

      {/* 2. Slim Promotional Offer Strip (Admin editable) */}
      <div className="border-y border-[#F3D8BE] bg-[#FFF8F1] py-2 px-3">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[#282C3F] text-center">
          <Sparkles className="w-3.5 h-3.5 text-[#FF3F6C] shrink-0 hidden sm:inline" />
          <span>{promoMessages[0]}</span>
          {promoMessages[1] && (
            <>
              <span className="text-[#E8C89E] hidden md:inline">|</span>
              <span className="text-[#FF3F6C] hidden md:inline">{promoMessages[1]}</span>
            </>
          )}
        </div>
      </div>

      {/* 3. SHOP BY CATEGORY — Dense rectangular cream/peach grid (6 per row desktop, 3/4/6 mobile) */}
      <section className="max-w-[1440px] mx-auto px-2 sm:px-5 lg:px-8 pt-6 pb-8 sm:pt-8 sm:pb-10">
        <h2 className="text-[16px] sm:text-[22px] lg:text-[26px] font-bold uppercase tracking-[0.16em] text-[#3E4152] text-center sm:text-left mb-5 sm:mb-7 px-1">
          SHOP BY CATEGORY
        </h2>

        <div className="grid grid-cols-3 min-[430px]:grid-cols-4 sm:grid-cols-6 gap-1.5 sm:gap-2.5 lg:gap-3.5">
          {activeTiles.map((tile) => (
            <button
              key={tile.id}
              type="button"
              onClick={() => goCategory(tile.targetCategory, tile.targetSubcategory, tile.id)}
              className="group flex flex-col bg-[#FFF4E6] border border-[#E8C89E] hover:border-[#FF3F6C] transition-colors text-center cursor-pointer overflow-hidden"
            >
              {/* Rectangular top photograph */}
              <div className="p-1 sm:p-1.5 pb-0 w-full">
                <div className="aspect-[3/4] w-full overflow-hidden bg-[#FDF0DF]">
                  <SafeImage
                    src={tile.imageUrl}
                    alt={tile.name}
                    className="w-full h-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.03]"
                    fallbackLabel={tile.name}
                  />
                </div>
              </div>

              {/* Tight Myntra-style centered caption block */}
              <div className="px-1 sm:px-2 py-1.5 sm:py-2.5 flex flex-col items-center justify-center flex-1">
                <span className="text-[9.5px] sm:text-[11px] lg:text-[12px] font-medium text-[#282C3F] leading-tight line-clamp-1 w-full">
                  {tile.name}
                </span>
                {tile.discountText && (
                  <span className="mt-0.5 text-[10px] sm:text-[12px] lg:text-[13px] font-extrabold text-[#282C3F] leading-tight tracking-tight uppercase">
                    {tile.discountText}
                  </span>
                )}
                <span className="mt-0.5 text-[8.5px] sm:text-[10px] font-semibold uppercase tracking-wide text-[#696B79] group-hover:text-[#FF3F6C] transition-colors">
                  Shop Now
                </span>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* 4. Mid-Page Promotional Strip */}
      <div className="bg-[#FF3F6C] text-white py-2.5 px-3 text-center">
        <p className="text-[10px] sm:text-[12px] font-bold uppercase tracking-[0.12em]">
          {promoMessages[2] || promoMessages[0]} · No Cash On Delivery · Verified Online UPI QR Only
        </p>
      </div>

      {/* 5. Live Product Shelves (from Firestore) */}
      {catalogLoading ? (
        <section className="max-w-[1440px] mx-auto px-3 sm:px-5 lg:px-8 py-8">
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="animate-pulse border border-[#F0F0F2]">
                <div className="aspect-[3/4] bg-[#F5F5F6]" />
                <div className="p-2.5 space-y-2">
                  <div className="h-3 bg-[#F5F5F6] w-2/3" />
                  <div className="h-3.5 bg-[#F5F5F6] w-full" />
                  <div className="h-3 bg-[#F5F5F6] w-1/3" />
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : products.length === 0 ? (
        <section className="max-w-[1440px] mx-auto px-3 sm:px-5 lg:px-8 py-10">
          <div className="border border-[#E8C89E] bg-[#FFF8F1] p-8 text-center">
            <h3 className="text-[16px] font-bold uppercase tracking-wider text-[#282C3F]">
              Product Catalog Ready To Publish
            </h3>
            <p className="mt-1.5 text-[13px] text-[#696B79] max-w-md mx-auto">
              New products will appear automatically in Best Sellers, Trending Now, New Arrivals, Top Picks, and Recommended sections as soon as they are published.
            </p>
          </div>
        </section>
      ) : (
        <>
          <ProductShelf
            title="BEST SELLERS"
            products={bestSellers}
            onViewAll={() => navigate({ page: 'catalog', category: 'ALL', sort: 'popular' })}
          />
          <ProductShelf
            title="TRENDING NOW"
            products={trendingNow}
            onViewAll={() => navigate({ page: 'catalog', category: 'ALL', sort: 'rating' })}
          />
          <ProductShelf
            title="NEW ARRIVALS"
            products={newArrivals}
            onViewAll={() => navigate({ page: 'catalog', category: 'ALL', sort: 'newest' })}
          />
          <ProductShelf
            title="TOP PICKS FOR YOU"
            products={topPicks}
            onViewAll={() => navigate({ page: 'catalog', category: 'ALL', sort: 'popular' })}
          />
          <ProductShelf
            title="RECOMMENDED FOR YOU"
            products={recommended}
            onViewAll={() => navigate({ page: 'catalog', category: 'ALL' })}
          />
        </>
      )}
    </div>
  );
};
