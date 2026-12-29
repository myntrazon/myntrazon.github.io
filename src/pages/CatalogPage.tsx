import React, { useMemo, useState } from 'react';
import { SlidersHorizontal, X, Search } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { CategorySlug } from '../types';
import { ProductCard } from '../components/ProductCard';
import { formatINR } from '../lib/media';

export const CatalogPage: React.FC = () => {
  const { products, categories, categoryTiles, route, catalogLoading, navigate, inventoryMap } = useStore();
  const initialCat = route.page === 'catalog' ? route.category || 'ALL' : 'ALL';
  const initialSub = route.page === 'catalog' ? route.subcategory || '' : '';
  const initialTileId = route.page === 'catalog' ? route.categoryTileId || '' : '';
  const initialSearch = route.page === 'catalog' ? route.search || '' : '';
  const initialSort = route.page === 'catalog' ? route.sort || 'newest' : 'newest';

  const [selectedCategory, setSelectedCategory] = useState<CategorySlug | 'ALL'>(initialCat);
  const [selectedSub, setSelectedSub] = useState(initialSub);
  const [selectedCategoryId, setSelectedCategoryId] = useState(initialTileId);
  const [searchTerm, setSearchTerm] = useState(initialSearch);
  const [maxPrice, setMaxPrice] = useState<number>(20000);
  const [selectedSize, setSelectedSize] = useState('');
  const [sortBy, setSortBy] = useState<'newest' | 'price_asc' | 'price_desc' | 'popular' | 'rating'>(initialSort);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);

  // Sync local filters when navigating from header categories or Shop By Category cards
  React.useEffect(() => {
    if (route.page === 'catalog') {
      setSelectedCategory(route.category || 'ALL');
      setSelectedSub(route.subcategory || '');
      setSelectedCategoryId(route.categoryTileId || '');
      if (route.search !== undefined) setSearchTerm(route.search);
      if (route.sort) setSortBy(route.sort);
    }
  }, [route]);

  const activeCategoryDoc = categories.find((c) => c.slug === selectedCategory);
  const activeTileDoc = categoryTiles.find((t) => t.id === selectedCategoryId);

  const availableSizes = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => p.sizes.forEach((s) => set.add(s)));
    return Array.from(set).sort();
  }, [products]);

  const filteredProducts = useMemo(() => {
    let list = products.slice();

    if (selectedCategoryId) {
      list = list.filter((p) => {
        // Explicit dynamic category assignment always wins (ensures product moves cleanly when reassigned)
        if (p.categoryId) return p.categoryId === selectedCategoryId;
        // Fallback strictly for legacy products uploaded before dynamic categoryId existed
        if (activeTileDoc) {
          const matchesNav =
            activeTileDoc.targetCategory === 'ALL' || p.category === activeTileDoc.targetCategory;
          const matchesSub =
            !activeTileDoc.targetSubcategory ||
            p.subcategory.toLowerCase() === activeTileDoc.targetSubcategory.toLowerCase() ||
            p.subcategory.toLowerCase() === activeTileDoc.name.toLowerCase();
          return matchesNav && matchesSub;
        }
        return false;
      });
    } else {
      if (selectedCategory !== 'ALL') {
        list = list.filter((p) => p.category === selectedCategory);
      }
      if (selectedSub) {
        list = list.filter((p) => p.subcategory.toLowerCase() === selectedSub.toLowerCase());
      }
    }
    if (searchTerm.trim()) {
      const q = searchTerm.trim().toLowerCase();
      list = list.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.subcategory.toLowerCase().includes(q) ||
          (p.categoryName || '').toLowerCase().includes(q)
      );
    }
    list = list.filter((p) => p.price <= maxPrice);
    if (selectedSize) {
      list = list.filter((p) => p.sizes.includes(selectedSize));
    }

    if (sortBy === 'price_asc') {
      list.sort((a, b) => a.price - b.price);
    } else if (sortBy === 'price_desc') {
      list.sort((a, b) => b.price - a.price);
    } else if (sortBy === 'popular') {
      list.sort((a, b) => {
        const soldDiff = (inventoryMap[b.id]?.soldCount || 0) - (inventoryMap[a.id]?.soldCount || 0);
        return soldDiff !== 0 ? soldDiff : Number(b.featured) - Number(a.featured);
      });
    } else if (sortBy === 'rating') {
      list.sort((a, b) => Number(b.featured) - Number(a.featured) || (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
    } else {
      list.sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
    }
    return list;
  }, [products, selectedCategory, selectedSub, selectedCategoryId, activeTileDoc, searchTerm, maxPrice, selectedSize, sortBy, inventoryMap]);

  const resetFilters = () => {
    setSelectedCategory('ALL');
    setSelectedSub('');
    setSelectedCategoryId('');
    setSearchTerm('');
    setMaxPrice(20000);
    setSelectedSize('');
    setSortBy('newest');
  };

  const FilterPanel = (
    <div className="space-y-7">
      {/* Search inside catalog */}
      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-900 mb-3">
          Search
        </h3>
        <div className="relative">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Product name..."
            className="w-full h-9 pl-9 pr-3 border border-zinc-300 text-sm focus:border-zinc-900 focus:outline-none"
          />
        </div>
      </div>

      {/* Category filter */}
      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-900 mb-3">
          Category
        </h3>
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() => {
              setSelectedCategory('ALL');
              setSelectedSub('');
              setSelectedCategoryId('');
            }}
            className={`w-full text-left py-1 text-sm cursor-pointer ${
              selectedCategory === 'ALL' && !selectedCategoryId ? 'font-semibold text-rose-600' : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            All Categories
          </button>
          {categories.map((cat) => (
            <button
              key={cat.slug}
              type="button"
              onClick={() => {
                setSelectedCategory(cat.slug);
                setSelectedSub('');
                setSelectedCategoryId('');
              }}
              className={`w-full text-left py-1 text-sm cursor-pointer ${
                selectedCategory === cat.slug && !selectedCategoryId ? 'font-semibold text-rose-600' : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>
      </div>

      {/* Dynamic Product Category Dropdown (from website categories database) */}
      {categoryTiles.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-900 mb-2">
            Shop Category
          </h3>
          <select
            value={selectedCategoryId}
            onChange={(e) => {
              const id = e.target.value;
              setSelectedCategoryId(id);
              const tile = categoryTiles.find((t) => t.id === id);
              if (tile) {
                setSelectedCategory(tile.targetCategory);
                setSelectedSub('');
              }
            }}
            aria-label="Filter by shop category"
            className="w-full h-9 px-2.5 border border-zinc-300 text-xs text-zinc-900 bg-white focus:border-zinc-900 focus:outline-none cursor-pointer"
          >
            <option value="">All Shop Categories</option>
            {categoryTiles.map((tile) => (
              <option key={tile.id} value={tile.id}>
                {tile.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Subcategory filter */}
      {!selectedCategoryId && activeCategoryDoc && activeCategoryDoc.subcategories.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-900 mb-3">
            Subcategory
          </h3>
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => setSelectedSub('')}
              className={`w-full text-left py-1 text-sm cursor-pointer ${
                !selectedSub ? 'font-semibold text-rose-600' : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              All {activeCategoryDoc.name}
            </button>
            {activeCategoryDoc.subcategories.map((sub) => (
              <button
                key={sub}
                type="button"
                onClick={() => setSelectedSub(sub)}
                className={`w-full text-left py-1 text-sm cursor-pointer ${
                  selectedSub === sub ? 'font-semibold text-rose-600' : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                {sub}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Price Range */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-900">
            Max Price
          </h3>
          <span className="text-xs font-semibold text-zinc-900 tabular-nums">
            {formatINR(maxPrice)}
          </span>
        </div>
        <input
          type="range"
          min={499}
          max={20000}
          step={250}
          value={maxPrice}
          onChange={(e) => setMaxPrice(Number(e.target.value))}
          className="w-full accent-rose-600 cursor-pointer"
        />
        <div className="flex justify-between text-[11px] text-zinc-500 mt-1 tabular-nums">
          <span>₹499</span>
          <span>₹20,000+</span>
        </div>
      </div>

      {/* Size filter */}
      {availableSizes.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-900 mb-3">
            Size
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {availableSizes.map((size) => (
              <button
                key={size}
                type="button"
                onClick={() => setSelectedSize(selectedSize === size ? '' : size)}
                className={`px-2.5 py-1.5 text-xs font-medium border transition-colors cursor-pointer ${
                  selectedSize === size
                    ? 'border-zinc-900 bg-zinc-900 text-white'
                    : 'border-zinc-300 text-zinc-700 hover:border-zinc-900'
                }`}
              >
                {size}
              </button>
            ))}
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={resetFilters}
        className="w-full py-2 text-xs font-semibold text-rose-600 border border-rose-200 hover:bg-rose-50 transition-colors cursor-pointer"
      >
        Reset All Filters
      </button>
    </div>
  );

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Breadcrumb & title bar */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-zinc-200">
        <div>
          <p className="text-xs text-zinc-500 mb-1">
            <button type="button" onClick={() => navigate({ page: 'home' })} className="hover:text-zinc-900 cursor-pointer">
              Home
            </button>{' '}
            / {activeTileDoc ? activeTileDoc.name : selectedCategory === 'ALL' ? 'All Products' : selectedCategory}
            {!activeTileDoc && selectedSub ? ` / ${selectedSub}` : ''}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-zinc-900">
            {searchTerm
              ? `Results for "${searchTerm}"`
              : activeTileDoc
              ? activeTileDoc.name
              : selectedSub || (selectedCategory === 'ALL' ? 'All Collections' : activeCategoryDoc?.name || selectedCategory)}
          </h1>
          <p className="text-xs text-zinc-500 mt-1 tabular-nums">
            {filteredProducts.length} {filteredProducts.length === 1 ? 'item' : 'items'}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMobileFilterOpen(true)}
            className="lg:hidden inline-flex items-center gap-2 px-4 h-10 border border-zinc-300 text-sm font-medium text-zinc-900 cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4" />
            Filters
          </button>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            aria-label="Sort products"
            className="h-10 px-3 border border-zinc-300 text-sm text-zinc-900 bg-white focus:border-zinc-900 focus:outline-none cursor-pointer"
          >
            <option value="newest">Sort: Newest First</option>
            <option value="popular">Sort: Popular</option>
            <option value="rating">Sort: Featured &amp; Top Rated</option>
            <option value="price_asc">Sort: Price Low to High</option>
            <option value="price_desc">Sort: Price High to Low</option>
          </select>
        </div>
      </div>

      {/* Main Layout */}
      <div className="flex gap-10 pt-8">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:block w-56 shrink-0">{FilterPanel}</aside>

        {/* Product Grid */}
        <div className="flex-1 min-w-0">
          {catalogLoading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-5">
              {Array.from({ length: 8 }).map((_, idx) => (
                <div key={idx} className="animate-pulse">
                  <div className="aspect-[3/4] bg-zinc-100" />
                  <div className="h-3 bg-zinc-100 mt-3 w-2/3" />
                  <div className="h-4 bg-zinc-100 mt-2 w-full" />
                </div>
              ))}
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="py-20 text-center border border-zinc-200 bg-zinc-50 px-6">
              <h2 className="font-display text-xl font-semibold text-zinc-900">
                No products match your filters
              </h2>
              <p className="mt-2 text-sm text-zinc-600">
                Try clearing a filter or exploring another category.
              </p>
              <button
                type="button"
                onClick={resetFilters}
                className="mt-5 px-5 py-2.5 bg-zinc-900 text-white text-sm font-semibold hover:bg-zinc-800 cursor-pointer"
              >
                Show All Products
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
              {filteredProducts.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Mobile Filter Drawer */}
      {mobileFilterOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/40" onClick={() => setMobileFilterOpen(false)} />
          <div className="relative ml-auto w-80 max-w-[85vw] bg-white h-full overflow-y-auto p-6 shadow-xl">
            <div className="flex items-center justify-between pb-4 mb-6 border-b border-zinc-200">
              <h2 className="font-semibold text-zinc-900">Filters</h2>
              <button
                type="button"
                onClick={() => setMobileFilterOpen(false)}
                aria-label="Close filters"
                className="p-1 text-zinc-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {FilterPanel}
            <button
              type="button"
              onClick={() => setMobileFilterOpen(false)}
              className="mt-6 w-full h-11 bg-zinc-900 text-white text-sm font-semibold cursor-pointer"
            >
              Apply Filters
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
