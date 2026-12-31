export interface ProductPricingResult {
  sellingPrice: number;
  mrp: number | null;
  hasMrp: boolean;
  discountPercent: number | null;
  showStrikethrough: boolean;
  isInvalid: boolean;
  error: string;
}

/**
 * Formats a numeric INR value with Indian comma grouping, without the ₹ symbol,
 * so UI components can style the ₹ symbol distinctly (reference screenshot layout).
 */
export function formatINRDigits(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  return new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 0,
  }).format(Math.round(safe));
}

/**
 * Parses an optional numeric input string or number into a finite positive number, or null if empty/zero.
 */
export function parseOptionalPrice(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num);
}

/**
 * Single source of truth for Automatic Discount Pricing across Admin & Storefront.
 * Formula: Discount Percentage = ((MRP - Selling Price) / MRP) * 100 (rounded to integer).
 */
export function calculateProductPricing(
  sellingPriceInput: number | string | null | undefined,
  mrpInput: number | string | null | undefined
): ProductPricingResult {
  const sellingRaw = Number(sellingPriceInput);
  const sellingPrice = Number.isFinite(sellingRaw) && sellingRaw > 0 ? Math.round(sellingRaw) : 0;
  const mrp = parseOptionalPrice(mrpInput);

  if (mrp === null) {
    return {
      sellingPrice,
      mrp: null,
      hasMrp: false,
      discountPercent: null,
      showStrikethrough: false,
      isInvalid: false,
      error: '',
    };
  }

  if (sellingPrice > 0 && sellingPrice > mrp) {
    return {
      sellingPrice,
      mrp,
      hasMrp: true,
      discountPercent: null,
      showStrikethrough: false,
      isInvalid: true,
      error: 'Selling Price cannot be greater than MRP / Compare at Price.',
    };
  }

  if (sellingPrice === 0) {
    return {
      sellingPrice: 0,
      mrp,
      hasMrp: true,
      discountPercent: null,
      showStrikethrough: false,
      isInvalid: false,
      error: '',
    };
  }

  if (sellingPrice === mrp) {
    return {
      sellingPrice,
      mrp,
      hasMrp: true,
      discountPercent: 0,
      showStrikethrough: false,
      isInvalid: false,
      error: '',
    };
  }

  const rawPercent = ((mrp - sellingPrice) / mrp) * 100;
  const discountPercent = Math.max(0, Math.min(100, Math.round(rawPercent)));

  return {
    sellingPrice,
    mrp,
    hasMrp: true,
    discountPercent,
    showStrikethrough: true,
    isInvalid: false,
    error: '',
  };
}
