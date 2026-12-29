import QRCode from 'qrcode';

/**
 * Compresses an uploaded image File into a crisp data URL strictly under maxChars
 * so it stores reliably inside Firestore documents without CORS or bucket setup blockers.
 */
export async function compressImageFile(
  file: File,
  options: {
    maxWidth?: number;
    maxHeight?: number;
    quality?: number;
    maxChars?: number;
    preserveSharpness?: boolean;
  } = {}
): Promise<string> {
  const {
    maxWidth = 900,
    maxHeight = 1100,
    quality = 0.78,
    maxChars = 320000,
    preserveSharpness = false,
  } = options;

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });

  // Load image into canvas for scaling
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid image file format.'));
    el.src = rawDataUrl;
  });

  const mimeType = preserveSharpness && file.type === 'image/png' ? 'image/png' : 'image/jpeg';

  let targetW = img.width;
  let targetH = img.height;
  const ratio = Math.min(maxWidth / targetW, maxHeight / targetH, 1);
  targetW = Math.max(1, Math.round(targetW * ratio));
  targetH = Math.max(1, Math.round(targetH * ratio));

  let currentQuality = quality;
  let result = '';

  for (let attempt = 0; attempt < 5; attempt++) {
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas context unavailable for image optimization.');

    if (mimeType === 'image/jpeg') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, targetW, targetH);
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);

    result = mimeType === 'image/png'
      ? canvas.toDataURL('image/png')
      : canvas.toDataURL('image/jpeg', currentQuality);

    if (result.length <= maxChars) {
      return result;
    }

    // Fallback to JPEG if PNG exceeded cap, then shrink gradually
    targetW = Math.max(240, Math.round(targetW * 0.78));
    targetH = Math.max(240, Math.round(targetH * 0.78));
    currentQuality = Math.max(0.45, currentQuality - 0.1);
  }

  // Final guaranteed JPEG pass
  const canvas = document.createElement('canvas');
  canvas.width = Math.min(targetW, 560);
  canvas.height = Math.min(targetH, 560);
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    result = canvas.toDataURL('image/jpeg', 0.55);
  }

  if (result.length > maxChars) {
    throw new Error('Image is still too large after compression. Please choose a smaller image.');
  }
  return result;
}

/**
 * Generates a unique, scannable UPI QR code data URL for a specific product.
 * Used when seeding starter catalog items; admins always upload or replace their own real QR.
 */
export async function generateUpiQrDataUrl(params: {
  productId: string;
  productTitle: string;
  amount: number;
  upiId?: string;
}): Promise<string> {
  const { productId, productTitle, amount, upiId = 'myntrazon.store@upi' } = params;
  const cleanNote = encodeURIComponent(`Myntrazon ${productId} ${productTitle}`.slice(0, 48));
  const payload = `upi://pay?pa=${upiId}&pn=Myntrazon&am=${amount.toFixed(2)}&cu=INR&tn=${cleanNote}`;
  return QRCode.toDataURL(payload, {
    width: 420,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#18181B',
      light: '#FFFFFF',
    },
  });
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
}

export function createOrderId(): string {
  const stamp = Date.now().toString(36).toUpperCase().slice(-5);
  const rand = Math.random().toString(36).toUpperCase().slice(2, 6);
  return `MZN-2026-${stamp}${rand}`;
}

export function createProductId(): string {
  const stamp = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 7);
  return `prod_${stamp}_${rand}`;
}

export function extractErrorMessage(err: unknown): string {
  if (!err) return 'Something went wrong. Please try again.';
  if (err instanceof Error) {
    try {
      const parsed = JSON.parse(err.message);
      if (parsed && typeof parsed.error === 'string') {
        if (parsed.error.includes('Missing or insufficient permissions')) {
          return 'You do not have permission for this action. Please sign in with the authorized account.';
        }
        return parsed.error;
      }
    } catch {
      // Not JSON, return plain message
    }
    return err.message;
  }
  return String(err);
}
