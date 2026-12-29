import React, { useState } from 'react';
import { Heart, Menu, Search, ShoppingBag, User, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { BrandLogo } from './BrandLogo';
import { CategorySlug } from '../types';

type NavEntry = {
  key: string;
  label: string;
  slug?: CategorySlug;
  isStudio?: boolean;
};

const NAV_ITEMS: NavEntry[] = [
  { key: 'MEN', label: 'MEN', slug: 'MEN' },
  { key: 'WOMEN', label: 'WOMEN', slug: 'WOMEN' },
  { key: 'KIDS', label: 'KIDS', slug: 'KIDS' },
  { key: 'HOME', label: 'HOME', slug: 'HOME' },
  { key: 'BEAUTY', label: 'BEAUTY', slug: 'BEAUTY' },
  { key: 'GENZ', label: 'GENZ', slug: 'GENZ' },
  { key: 'STUDIO', label: 'STUDIO', isStudio: true },
];

export const Header: React.FC = () => {
  const { user, cart, wishlist, route, navigate, openAuthModal, categories } = useStore();
  const [searchInput, setSearchInput] = useState(route.page === 'catalog' ? route.search || '' : '');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [hoveredCat, setHoveredCat] = useState<CategorySlug | null>(null);

  const bagCount = cart.reduce((sum, i) => sum + i.quantity, 0);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setMobileMenuOpen(false);
    navigate({ page: 'catalog', category: 'ALL', search: searchInput.trim() });
  };

  const handleNavClick = (item: NavEntry) => {
    setHoveredCat(null);
    if (item.isStudio) {
      navigate({ page: 'catalog', category: 'ALL', sort: 'popular' });
    } else if (item.slug) {
      navigate({ page: 'catalog', category: item.slug });
    }
  };

  return (
    <header className="sticky top-0 z-40 bg-white border-b border-[#EAEAEC] shadow-[0_2px_10px_rgba(40,44,63,0.05)]">
      {/* Main compact row */}
      <div className="max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 h-14 lg:h-[68px] flex items-center justify-between gap-2.5 lg:gap-5">
        {/* Left: Brand & mobile menu trigger */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation menu"
            className="lg:hidden p-1.5 -ml-1 text-[#282C3F] hover:text-[#FF3F6C] cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => navigate({ page: 'home' })}
            className="cursor-pointer focus-visible:outline-offset-4"
            aria-label="Myntrazon Home"
          >
            <BrandLogo />
          </button>
        </div>

        {/* Center-Left: Slim uppercase category navigation (desktop) */}
        <nav
          className="hidden lg:flex items-center gap-4 xl:gap-6 h-full shrink-0"
          aria-label="Primary categories"
        >
          {NAV_ITEMS.map((item) => {
            const active = item.isStudio
              ? route.page === 'catalog' && route.category === 'ALL' && route.sort === 'popular'
              : route.page === 'catalog' && route.category === item.slug;
            const catMeta = item.slug ? categories.find((c) => c.slug === item.slug) : undefined;

            return (
              <div
                key={item.key}
                className="relative h-full flex items-center"
                onMouseEnter={() => setHoveredCat(item.slug || null)}
                onMouseLeave={() => setHoveredCat(null)}
              >
                <button
                  type="button"
                  onClick={() => handleNavClick(item)}
                  className={`h-full px-1 text-[12px] xl:text-[13px] font-bold tracking-[0.03em] uppercase whitespace-nowrap shrink-0 border-b-[3px] transition-colors cursor-pointer flex items-center ${
                    active
                      ? 'border-[#FF3F6C] text-[#282C3F]'
                      : 'border-transparent text-[#282C3F] hover:border-[#FF3F6C]'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.isStudio && (
                    <sup className="ml-0.5 text-[9px] font-extrabold text-[#FF3F6C] leading-none">
                      NEW
                    </sup>
                  )}
                </button>

                {/* Mega dropdown for subcategories */}
                {hoveredCat && hoveredCat === item.slug && catMeta && catMeta.subcategories.length > 0 && (
                  <div className="absolute top-full left-0 w-52 z-50">
                    <div className="bg-white border border-[#EAEAEC] shadow-[0_8px_20px_rgba(40,44,63,0.1)] py-2.5 px-1.5">
                      <p className="px-3 pb-1.5 text-[11px] font-bold uppercase tracking-wider text-[#FF3F6C] border-b border-[#F5F5F6] mb-1">
                        {catMeta.name}
                      </p>
                      {catMeta.subcategories.map((sub) => (
                        <button
                          key={sub}
                          type="button"
                          onClick={() => {
                            setHoveredCat(null);
                            navigate({ page: 'catalog', category: item.slug, subcategory: sub });
                          }}
                          className="w-full text-left px-3 py-1.5 text-[12px] text-[#282C3F] hover:bg-[#FFF0F3] hover:text-[#FF3F6C] transition-colors cursor-pointer"
                        >
                          {sub}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* Search Bar (desktop & tablet) */}
        <form
          onSubmit={handleSearch}
          className="hidden md:flex items-center flex-1 max-w-md xl:max-w-lg relative ml-auto"
        >
          <Search className="w-4 h-4 text-[#696B79] absolute left-3 pointer-events-none" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search for products, brands and more"
            aria-label="Search products"
            className="w-full h-9 pl-9 pr-3 bg-[#F5F5F6] rounded-[3px] text-[13px] text-[#282C3F] placeholder:text-[#696B79] border border-transparent focus:bg-white focus:border-[#D4D5D9] focus:outline-none transition-colors"
          />
        </form>

        {/* Right: Actions */}
        <div className="flex items-center gap-0.5 sm:gap-2 lg:gap-4 shrink-0">
          <button
            type="button"
            onClick={() => (user ? navigate({ page: 'account', tab: 'orders' }) : openAuthModal())}
            className="flex flex-col items-center justify-center min-w-[38px] lg:min-w-[46px] h-11 px-1 text-[#282C3F] hover:text-[#FF3F6C] transition-colors cursor-pointer"
            aria-label={user ? 'Account profile' : 'Sign in'}
          >
            <User className="w-[18px] h-[18px] stroke-[1.8]" />
            <span className="text-[11px] font-bold leading-tight mt-0.5 hidden lg:block whitespace-nowrap">
              {user ? 'Profile' : 'Profile'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => navigate({ page: 'wishlist' })}
            className="relative flex flex-col items-center justify-center min-w-[38px] lg:min-w-[46px] h-11 px-1 text-[#282C3F] hover:text-[#FF3F6C] transition-colors cursor-pointer"
            aria-label="Wishlist"
          >
            <Heart className="w-[18px] h-[18px] stroke-[1.8]" />
            <span className="text-[11px] font-bold leading-tight mt-0.5 hidden lg:block whitespace-nowrap">
              Wishlist
            </span>
            {wishlist.length > 0 && (
              <span className="absolute top-1 right-0.5 min-w-[15px] h-[15px] px-1 bg-[#FF3F6C] text-white text-[9px] font-bold flex items-center justify-center tabular-nums rounded-full">
                {wishlist.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => navigate({ page: 'bag' })}
            className="relative flex flex-col items-center justify-center min-w-[38px] lg:min-w-[46px] h-11 px-1 text-[#282C3F] hover:text-[#FF3F6C] transition-colors cursor-pointer"
            aria-label="Shopping Bag"
          >
            <ShoppingBag className="w-[18px] h-[18px] stroke-[1.8]" />
            <span className="text-[11px] font-bold leading-tight mt-0.5 hidden lg:block whitespace-nowrap">
              Bag
            </span>
            {bagCount > 0 && (
              <span className="absolute top-1 right-0.5 min-w-[15px] h-[15px] px-1 bg-[#FF3F6C] text-white text-[9px] font-bold flex items-center justify-center tabular-nums rounded-full">
                {bagCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Compact mobile horizontal nav bar */}
      <nav
        className="lg:hidden border-t border-[#F0F0F2] bg-white overflow-x-auto no-scrollbar"
        aria-label="Mobile categories"
      >
        <div className="flex items-center px-3 gap-4 h-9 min-w-max">
          {NAV_ITEMS.map((item) => {
            const active = item.isStudio
              ? route.page === 'catalog' && route.category === 'ALL' && route.sort === 'popular'
              : route.page === 'catalog' && route.category === item.slug;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => handleNavClick(item)}
                className={`text-[11px] font-bold tracking-[0.03em] uppercase whitespace-nowrap h-full border-b-2 cursor-pointer flex items-center ${
                  active ? 'border-[#FF3F6C] text-[#FF3F6C]' : 'border-transparent text-[#282C3F]'
                }`}
              >
                {item.label}
                {item.isStudio && (
                  <sup className="ml-0.5 text-[8px] font-extrabold text-[#FF3F6C]">NEW</sup>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Mobile slide-over drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-80 max-w-[85vw] bg-white h-full overflow-y-auto shadow-xl flex flex-col">
            <div className="flex items-center justify-between px-4 h-14 border-b border-[#EAEAEC]">
              <BrandLogo compact />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close menu"
                className="p-2 -mr-2 text-[#696B79] hover:text-[#282C3F] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSearch} className="p-3.5 border-b border-[#F0F0F2]">
              <div className="relative">
                <Search className="w-4 h-4 text-[#696B79] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search products, brands and more"
                  className="w-full h-9 pl-9 pr-3 bg-[#F5F5F6] text-[13px] text-[#282C3F] focus:outline-none focus:bg-white focus:border focus:border-[#D4D5D9]"
                />
              </div>
            </form>

            <div className="flex-1 py-1">
              {categories.map((cat) => (
                <div key={cat.slug} className="border-b border-[#F5F5F6] last:border-b-0">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      navigate({ page: 'catalog', category: cat.slug });
                    }}
                    className="w-full text-left px-4 py-2.5 text-[12px] font-bold uppercase tracking-wide text-[#282C3F] hover:bg-[#FFF0F3] cursor-pointer"
                  >
                    {cat.name}
                  </button>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 px-4 pb-2.5">
                    {cat.subcategories.slice(0, 6).map((sub) => (
                      <button
                        key={sub}
                        type="button"
                        onClick={() => {
                          setMobileMenuOpen(false);
                          navigate({ page: 'catalog', category: cat.slug, subcategory: sub });
                        }}
                        className="text-[11px] text-[#696B79] hover:text-[#FF3F6C] cursor-pointer"
                      >
                        {sub}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="p-4 border-t border-[#EAEAEC] space-y-2 bg-[#FAFBFC]">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  if (user) navigate({ page: 'account', tab: 'orders' });
                  else openAuthModal();
                }}
                className="w-full py-2.5 text-[12px] font-bold uppercase tracking-wide text-[#282C3F] border border-[#D4D5D9] bg-white cursor-pointer"
              >
                {user ? 'My Account & Orders' : 'Login / Register'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  navigate({ page: 'track' });
                }}
                className="w-full py-1.5 text-[11px] font-semibold text-[#696B79] hover:text-[#282C3F] cursor-pointer"
              >
                Track Order
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  navigate({ page: 'policy', slug: 'contact' });
                }}
                className="w-full py-1.5 text-[11px] font-semibold text-[#696B79] hover:text-[#282C3F] cursor-pointer"
              >
                Contact Support
              </button>
            </div>
          </aside>
        </div>
      )}
    </header>
  );
};
