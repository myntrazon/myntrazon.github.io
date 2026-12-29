import React from 'react';
import { Lock, Mail, RotateCcw, ShieldCheck } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { CategorySlug } from '../types';

const POPULAR_SEARCHES: { label: string; category: CategorySlug | 'ALL'; subcategory?: string; search?: string }[] = [
  { label: 'Sarees', category: 'WOMEN', subcategory: 'Sarees' },
  { label: 'Kurtis', category: 'WOMEN', subcategory: 'Kurtis' },
  { label: 'Suits', category: 'WOMEN', subcategory: 'Suits' },
  { label: 'Dresses', category: 'WOMEN', subcategory: 'Dresses' },
  { label: 'Handbags', category: 'WOMEN', subcategory: 'Handbags' },
  { label: 'Jewellery', category: 'WOMEN', subcategory: 'Jewellery' },
  { label: 'Men T-Shirts', category: 'MEN', subcategory: 'T-Shirts' },
  { label: 'Shirts', category: 'MEN', subcategory: 'Shirts' },
  { label: 'Jeans', category: 'MEN', subcategory: 'Jeans' },
  { label: 'Trousers', category: 'MEN', subcategory: 'Trousers' },
  { label: 'Jackets', category: 'MEN', subcategory: 'Jackets' },
  { label: 'Ethnic Wear', category: 'MEN', subcategory: 'Ethnic Wear' },
  { label: 'Men Footwear', category: 'MEN', subcategory: 'Footwear' },
  { label: 'Women Footwear', category: 'WOMEN', subcategory: 'Footwear' },
  { label: 'Watches', category: 'MEN', subcategory: 'Accessories', search: 'Watch' },
  { label: 'Eyewear', category: 'MEN', subcategory: 'Accessories', search: 'Sunglasses' },
  { label: 'Boys Clothing', category: 'KIDS', subcategory: 'Boys Clothing' },
  { label: 'Girls Clothing', category: 'KIDS', subcategory: 'Girls Clothing' },
  { label: 'Baby Clothing', category: 'KIDS', subcategory: 'Baby Clothing' },
  { label: 'Home Decor', category: 'HOME', subcategory: 'Home Decor' },
  { label: 'Bedsheets', category: 'HOME', subcategory: 'Bedsheets' },
  { label: 'Kitchen Accessories', category: 'HOME', subcategory: 'Kitchen Accessories' },
  { label: 'Makeup', category: 'BEAUTY', subcategory: 'Makeup' },
  { label: 'Skincare', category: 'BEAUTY', subcategory: 'Skincare' },
  { label: 'Haircare', category: 'BEAUTY', subcategory: 'Haircare' },
  { label: 'Perfumes', category: 'BEAUTY', subcategory: 'Perfumes' },
  { label: 'Streetwear', category: 'GENZ', subcategory: 'Streetwear' },
  { label: 'Oversized Tees', category: 'GENZ', subcategory: 'Oversized Tees' },
  { label: 'Sneakers', category: 'GENZ', subcategory: 'Sneakers' },
];

export const Footer: React.FC = () => {
  const { navigate, storeSettings } = useStore();
  const returnDays = storeSettings.returnWindowDays ?? 7;

  const shoppingLinks: { label: string; category: CategorySlug | 'ALL'; subcategory?: string }[] = [
    { label: 'Men', category: 'MEN' },
    { label: 'Women', category: 'WOMEN' },
    { label: 'Kids', category: 'KIDS' },
    { label: 'Home', category: 'HOME' },
    { label: 'Beauty', category: 'BEAUTY' },
    { label: 'Accessories', category: 'MEN', subcategory: 'Accessories' },
  ];

  const policyLinks: {
    label: string;
    action: () => void;
  }[] = [
    { label: 'Contact Us', action: () => navigate({ page: 'policy', slug: 'contact' }) },
    { label: 'FAQ', action: () => navigate({ page: 'policy', slug: 'faq' }) },
    { label: 'Terms & Conditions', action: () => navigate({ page: 'policy', slug: 'terms' }) },
    { label: 'Track Orders', action: () => navigate({ page: 'track' }) },
    { label: 'Shipping', action: () => navigate({ page: 'policy', slug: 'shipping' }) },
    { label: 'Cancellation', action: () => navigate({ page: 'policy', slug: 'cancellation' }) },
    { label: 'Returns', action: () => navigate({ page: 'policy', slug: 'returns' }) },
    { label: 'Privacy Policy', action: () => navigate({ page: 'policy', slug: 'privacy' }) },
    { label: 'About Us', action: () => navigate({ page: 'policy', slug: 'about' }) },
  ];

  return (
    <footer className="bg-[#FAFBFC] border-t border-[#EAEAEC] mt-10 text-[#696B79]">
      <div className="max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-8">
        {/* Top Multi-Column Section (following Myntra reference footer) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
          {/* Column 1: ONLINE SHOPPING */}
          <div>
            <h3 className="text-[12px] font-bold uppercase tracking-wide text-[#282C3F] mb-4">
              Online Shopping
            </h3>
            <ul className="space-y-1.5 text-[13px] text-[#696B79]">
              {shoppingLinks.map((item) => (
                <li key={item.label}>
                  <button
                    type="button"
                    onClick={() =>
                      navigate({
                        page: 'catalog',
                        category: item.category,
                        subcategory: item.subcategory,
                      })
                    }
                    className="hover:text-[#282C3F] transition-colors cursor-pointer"
                  >
                    {item.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 2: CUSTOMER POLICIES */}
          <div>
            <h3 className="text-[12px] font-bold uppercase tracking-wide text-[#282C3F] mb-4">
              Customer Policies
            </h3>
            <ul className="space-y-1.5 text-[13px] text-[#696B79]">
              {policyLinks.map((item) => (
                <li key={item.label}>
                  <button
                    type="button"
                    onClick={item.action}
                    className="hover:text-[#282C3F] transition-colors cursor-pointer"
                  >
                    {item.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 3: EXPERIENCE MYNTRAZON (Official email only — zero phone numbers) */}
          <div className="space-y-4">
            <h3 className="text-[12px] font-bold uppercase tracking-wide text-[#282C3F]">
              Experience Myntrazon
            </h3>
            <p className="text-[12px] leading-relaxed text-[#696B79]">
              Shop curated Indian fashion, ethnic craft, footwear, beauty, and home essentials directly in your browser with verified online UPI QR checkout.
            </p>
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wide text-[#282C3F]">
                Official Email Support
              </p>
              <a
                href={`mailto:${storeSettings.supportEmail}`}
                className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#FF3F6C] hover:underline break-all"
              >
                <Mail className="w-3.5 h-3.5 shrink-0" />
                {storeSettings.supportEmail}
              </a>
            </div>
            <div className="pt-1">
              <p className="text-[11px] font-bold uppercase tracking-wide text-[#282C3F] mb-1.5">
                Keep In Touch
              </p>
              <div className="flex items-center gap-3 text-[12px] text-[#696B79]">
                <button
                  type="button"
                  onClick={() => navigate({ page: 'policy', slug: 'contact' })}
                  className="hover:text-[#282C3F] underline underline-offset-2 cursor-pointer"
                >
                  Contact Us
                </button>
                <span>·</span>
                <button
                  type="button"
                  onClick={() => navigate({ page: 'track' })}
                  className="hover:text-[#282C3F] underline underline-offset-2 cursor-pointer"
                >
                  Track Order
                </button>
              </div>
            </div>
          </div>

          {/* Column 4: ORIGINAL Guarantee & Actual Return Policy */}
          <div className="space-y-5">
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-9 h-9 text-[#535766] shrink-0 stroke-[1.5]" />
              <p className="text-[13px] text-[#696B79] leading-snug">
                <strong className="text-[#282C3F] font-bold">100% VERIFIED</strong> online UPI QR payments only. Every order is manually reviewed before dispatch.
              </p>
            </div>
            {returnDays > 0 && (
              <div className="flex items-start gap-3">
                <RotateCcw className="w-9 h-9 text-[#535766] shrink-0 stroke-[1.5]" />
                <p className="text-[13px] text-[#696B79] leading-snug">
                  <strong className="text-[#282C3F] font-bold">Return within {returnDays} days</strong> of receiving your delivered order for eligible issues.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Popular Searches Section */}
        <div className="mt-9 pt-6 border-t border-[#EAEAEC]">
          <div className="flex items-center gap-3 mb-3">
            <h3 className="text-[11px] font-bold uppercase tracking-wide text-[#282C3F] shrink-0">
              Popular Searches
            </h3>
            <div className="h-px bg-[#EAEAEC] flex-1" />
          </div>
          <p className="text-[12px] leading-[1.9] text-[#696B79]">
            {POPULAR_SEARCHES.map((item, idx) => (
              <React.Fragment key={item.label}>
                <button
                  type="button"
                  onClick={() =>
                    navigate({
                      page: 'catalog',
                      category: item.category,
                      subcategory: item.subcategory,
                      search: item.search,
                    })
                  }
                  className="hover:text-[#282C3F] transition-colors cursor-pointer"
                >
                  {item.label}
                </button>
                {idx < POPULAR_SEARCHES.length - 1 && (
                  <span className="mx-1.5 text-[#D4D5D9]">|</span>
                )}
              </React.Fragment>
            ))}
          </p>
        </div>

        {/* Bottom Copyright & Optional Registered Business Info */}
        <div className="mt-8 pt-5 border-t border-[#EAEAEC] flex flex-col sm:flex-row items-center justify-between gap-2 text-[12px] text-[#696B79]">
          <p>
            In case of any concern,{' '}
            <button
              type="button"
              onClick={() => navigate({ page: 'policy', slug: 'contact' })}
              className="font-bold text-[#FF3F6C] hover:underline cursor-pointer"
            >
              Contact Us
            </button>
          </p>
          <p>© 2026 Myntrazon. All rights reserved.</p>
          <p className="text-[11px] text-[#94969F]">Online UPI QR Payment Only</p>
        </div>

        {storeSettings.registeredBusinessInfo && storeSettings.registeredBusinessInfo.trim().length > 0 && (
          <div className="mt-4 pt-4 border-t border-[#EAEAEC] text-[11px] text-[#696B79] leading-relaxed">
            <span className="font-bold text-[#282C3F] uppercase tracking-wide mr-2">
              Registered Business Information:
            </span>
            {storeSettings.registeredBusinessInfo.trim()}
          </div>
        )}
      </div>

      {/* Discreet Premium Administrator Access — Absolute Bottom of Footer */}
      <div className="w-full bg-white">
        <div className="max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="h-px w-full bg-gradient-to-r from-transparent via-[#C5A059]/75 to-transparent" />
        </div>
        <div className="max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8 py-7 flex flex-col items-center justify-center text-center gap-1.5">
          <div className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.24em] text-[#A6833E]">
            <Lock className="w-3 h-3 stroke-[1.9]" />
            <span>Administrator Access</span>
          </div>
          <button
            type="button"
            onClick={() => navigate({ page: 'admin-login' })}
            className="group relative text-[13px] font-semibold tracking-[0.06em] text-[#282C3F] hover:text-[#A6833E] transition-colors duration-200 py-0.5 cursor-pointer"
          >
            <span>Admin Login</span>
            <span
              className="block mx-auto mt-0.5 h-px w-0 bg-[#C5A059] transition-all duration-300 group-hover:w-full"
              aria-hidden="true"
            />
          </button>
          <p className="text-[10px] tracking-[0.12em] uppercase text-[#8C8F9D]">
            Authorized Personnel Only
          </p>
        </div>
      </div>
    </footer>
  );
};
