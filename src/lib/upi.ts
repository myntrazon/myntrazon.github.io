import QRCode from 'qrcode';

export type UpiAppKey = 'upi' | 'gpay' | 'phonepe' | 'paytm' | 'bhim';

export const UPI_VPA_REGEX = /^[a-zA-Z0-9._-]+@[a-zA-Z0-9]{2,64}$/;

export function isValidUpiId(vpa?: string | null): boolean {
  if (!vpa) return false;
  const trimmed = vpa.trim();
  return trimmed.length > 0 && trimmed.length <= 165 && UPI_VPA_REGEX.test(trimmed);
}

export function createTransactionRef(): string {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `MZTXN${ts}${rand}`;
}

export function normalizeUtrKey(utr?: string | null): string {
  if (!utr) return '';
  return utr.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 80);
}

export interface BuildUpiUriParams {
  upiId: string;
  payeeName: string;
  amount: number;
  note: string;
  transactionRef: string;
  scheme?: UpiAppKey;
}

export function buildUpiUri({
  upiId,
  payeeName,
  amount,
  note,
  transactionRef,
  scheme = 'upi',
}: BuildUpiUriParams): string {
  const cleanVpa = upiId.trim();
  const cleanName = (payeeName.trim() || 'MYNTRAZON').slice(0, 80);
  const cleanAmount = Math.max(0, Number(amount) || 0).toFixed(2);
  const cleanNote = (note.trim() || 'Myntrazon Order').slice(0, 80);
  const cleanRef = transactionRef.trim().slice(0, 64);

  const params = new URLSearchParams({
    pa: cleanVpa,
    pn: cleanName,
    tr: cleanRef,
    tn: cleanNote,
    am: cleanAmount,
    cu: 'INR',
  });

  const queryString = params.toString();

  switch (scheme) {
    case 'gpay':
      return `tez://upi/pay?${queryString}`;
    case 'phonepe':
      return `phonepe://pay?${queryString}`;
    case 'paytm':
      return `paytmmp://pay?${queryString}`;
    case 'bhim':
    case 'upi':
    default:
      return `upi://pay?${queryString}`;
  }
}

export function getUpiAppLabel(scheme: UpiAppKey | string): string {
  switch (scheme) {
    case 'gpay':
      return 'Google Pay';
    case 'phonepe':
      return 'PhonePe';
    case 'paytm':
      return 'Paytm';
    case 'bhim':
      return 'BHIM';
    case 'upi':
      return 'UPI App';
    default:
      return scheme || 'UPI App';
  }
}

export async function generateDynamicUpiQr(uri: string): Promise<string> {
  return QRCode.toDataURL(uri, {
    width: 320,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#111827',
      light: '#FFFFFF',
    },
  });
}

export function isMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}

const ALLOWED_UPI_SCHEMES = ['upi://', 'tez://', 'phonepe://', 'paytmmp://'];

/**
 * Triggers the native OS UPI Intent handler via a real anchor click WITHOUT gating on
 * User-Agent or `isMobileDevice()`. This ensures Android Chrome opens the UPI App Chooser
 * (Google Pay, PhonePe, Paytm, BHIM) even when "Desktop Site" mode is enabled.
 */
export function launchUpiIntentLink(uri: string): boolean {
  if (typeof document === 'undefined' || !uri) return false;
  const lower = uri.trim().toLowerCase();
  if (!ALLOWED_UPI_SCHEMES.some((prefix) => lower.startsWith(prefix))) {
    return false;
  }

  try {
    const link = document.createElement('a');
    link.href = uri;
    link.rel = 'noopener noreferrer';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    window.setTimeout(() => {
      if (link.parentNode) {
        link.parentNode.removeChild(link);
      }
    }, 100);
    return true;
  } catch {
    try {
      window.location.href = uri;
      return true;
    } catch {
      return false;
    }
  }
}

