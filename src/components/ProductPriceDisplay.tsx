import React from 'react';
import { calculateProductPricing, formatINRDigits } from '../lib/pricing';

interface ProductPriceDisplayProps {
  sellingPrice: number;
  mrp?: number | null;
  size?: 'detail' | 'card' | 'admin';
  className?: string;
}

/**
 * Renders product pricing matching the reference screenshot format:
 *   -25%  ₹5,999
 *   M.R.P.: ₹7,999   (horizontal strikethrough on MRP value only when MRP > Selling Price)
 *
 * - If MRP is empty/missing: shows only the selling price.
 * - If MRP === Selling Price: shows 0% discount and MRP without strikethrough.
 * - If Selling Price > MRP: hides discount/strikethrough gracefully on storefront.
 */
export const ProductPriceDisplay: React.FC<ProductPriceDisplayProps> = ({
  sellingPrice,
  mrp,
  size = 'card',
  className = '',
}) => {
  const pricing = calculateProductPricing(sellingPrice, mrp);
  const showCompare = pricing.hasMrp && !pricing.isInvalid && pricing.mrp !== null;
  const discountLabel =
    pricing.discountPercent !== null
      ? pricing.discountPercent > 0
        ? `-${pricing.discountPercent}%`
        : '0%'
      : '';

  if (size === 'detail') {
    return (
      <div className={`flex flex-col items-start ${className}`}>
        <div className="flex items-baseline gap-2.5 flex-wrap leading-none">
          {showCompare && discountLabel && (
            <span className="text-[28px] sm:text-[34px] font-normal text-[#B11234] tabular-nums tracking-tight leading-none">
              {discountLabel}
            </span>
          )}
          <span className="inline-flex items-start text-[#0F1111] tabular-nums leading-none">
            <span className="text-[15px] sm:text-[17px] font-semibold mt-[3px] mr-[1px]">₹</span>
            <span className="text-[28px] sm:text-[34px] font-bold tracking-tight leading-none">
              {formatINRDigits(pricing.sellingPrice)}
            </span>
          </span>
        </div>
        {showCompare && pricing.mrp !== null && (
          <p className="mt-2 text-xs sm:text-sm text-[#565959] tabular-nums leading-snug">
            <span>M.R.P.: </span>
            <span className={pricing.showStrikethrough ? 'line-through decoration-[#565959]' : ''}>
              ₹{formatINRDigits(pricing.mrp)}
            </span>
          </p>
        )}
      </div>
    );
  }

  if (size === 'admin') {
    return (
      <div className={`flex flex-col items-start ${className}`}>
        <div className="flex items-baseline gap-1.5 flex-wrap leading-tight">
          {showCompare && discountLabel && (
            <span className="text-sm sm:text-base font-medium text-[#B11234] tabular-nums">
              {discountLabel}
            </span>
          )}
          <span className="inline-flex items-start text-[#0F1111] tabular-nums leading-none">
            <span className="text-[11px] font-semibold mt-[1px] mr-[1px]">₹</span>
            <span className="text-base sm:text-lg font-bold tracking-tight leading-none">
              {formatINRDigits(pricing.sellingPrice)}
            </span>
          </span>
        </div>
        {showCompare && pricing.mrp !== null && (
          <p className="mt-0.5 text-[11px] text-[#565959] tabular-nums">
            <span>M.R.P.: </span>
            <span className={pricing.showStrikethrough ? 'line-through decoration-[#565959]' : ''}>
              ₹{formatINRDigits(pricing.mrp)}
            </span>
          </p>
        )}
      </div>
    );
  }

  // Default: 'card' (Product Cards & Wishlist — responsive compact version of the reference layout)
  return (
    <div className={`flex flex-col items-start ${className}`}>
      <div className="flex items-baseline gap-1.5 flex-wrap leading-none">
        {showCompare && discountLabel && (
          <span className="text-[14px] sm:text-[15px] font-medium text-[#B11234] tabular-nums leading-none">
            {discountLabel}
          </span>
        )}
        <span className="inline-flex items-start text-[#0F1111] tabular-nums leading-none">
          <span className="text-[10px] sm:text-[11px] font-semibold mt-[1px] mr-[1px]">₹</span>
          <span className="text-[15px] sm:text-[17px] font-bold tracking-tight leading-none">
            {formatINRDigits(pricing.sellingPrice)}
          </span>
        </span>
      </div>
      {showCompare && pricing.mrp !== null && (
        <p className="mt-1 text-[10px] sm:text-[11px] text-[#565959] tabular-nums leading-tight">
          <span>M.R.P.: </span>
          <span className={pricing.showStrikethrough ? 'line-through decoration-[#565959]' : ''}>
            ₹{formatINRDigits(pricing.mrp)}
          </span>
        </p>
      )}
    </div>
  );
};
