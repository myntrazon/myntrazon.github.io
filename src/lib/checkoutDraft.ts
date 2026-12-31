export interface CheckoutAddressDraft {
  fullName: string;
  phone: string;
  alternatePhone: string;
  houseStreet: string;
  areaLocality: string;
  city: string;
  state: string;
  pinCode: string;
  landmark: string;
}

const DRAFT_KEY_PREFIX = 'myntrazon_checkout_addr_';

export function saveCheckoutAddressDraft(productId: string, draft: CheckoutAddressDraft): void {
  try {
    sessionStorage.setItem(`${DRAFT_KEY_PREFIX}${productId}`, JSON.stringify(draft));
  } catch {
    // Ignore storage quota/privacy restrictions
  }
}

export function loadCheckoutAddressDraft(productId: string): CheckoutAddressDraft | null {
  try {
    const raw = sessionStorage.getItem(`${DRAFT_KEY_PREFIX}${productId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CheckoutAddressDraft>;
    return {
      fullName: typeof parsed.fullName === 'string' ? parsed.fullName : '',
      phone: typeof parsed.phone === 'string' ? parsed.phone : '',
      alternatePhone: typeof parsed.alternatePhone === 'string' ? parsed.alternatePhone : '',
      houseStreet: typeof parsed.houseStreet === 'string' ? parsed.houseStreet : '',
      areaLocality: typeof parsed.areaLocality === 'string' ? parsed.areaLocality : '',
      city: typeof parsed.city === 'string' ? parsed.city : '',
      state: typeof parsed.state === 'string' ? parsed.state : '',
      pinCode: typeof parsed.pinCode === 'string' ? parsed.pinCode : '',
      landmark: typeof parsed.landmark === 'string' ? parsed.landmark : '',
    };
  } catch {
    return null;
  }
}

export function clearCheckoutAddressDraft(productId: string): void {
  try {
    sessionStorage.removeItem(`${DRAFT_KEY_PREFIX}${productId}`);
  } catch {
    // Ignore storage errors
  }
}
