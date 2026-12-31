import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Lock,
  MapPin,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useStore } from '../context/StoreContext';
import { Order, Product } from '../types';
import { formatINR } from '../lib/media';
import { resolveOrderPolicy, resolveProductPolicy } from '../lib/policy';
import { SafeImage } from '../components/SafeImage';

interface OrderConfirmPageProps {
  productId: string;
  txRef?: string;
  sessionToken?: string;
  orderId?: string;
  initialSize?: string;
  initialQty?: number;
  initialCoupon?: string;
}

interface VerifiedShippingDraft {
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

interface VerifiedSessionInfo {
  verified: boolean;
  consumed: boolean;
  consumedOrderId?: string | null;
  transactionRef: string;
  gatewayOrderId: string;
  paymentId: string;
  amount: number;
  shipping?: VerifiedShippingDraft | null;
  verifiedAt: string;
}

export const OrderConfirmPage: React.FC<OrderConfirmPageProps> = ({
  productId,
  txRef = '',
  sessionToken = '',
  orderId: routeOrderId = '',
  initialSize,
  initialQty = 1,
  initialCoupon = '',
}) => {
  const { products, navigate } = useStore();

  const [state, setState] = useState<'checking' | 'confirmed' | 'blocked'>('checking');
  const [sessionInfo, setSessionInfo] = useState<VerifiedSessionInfo | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [product, setProduct] = useState<Product | null>(
    () => products.find((p) => p.id === productId) || null
  );
  const [blockReason, setBlockReason] = useState('');

  useEffect(() => {
    let active = true;
    const loadConfirmation = async () => {
      if (!txRef || !sessionToken) {
        if (active) {
          setState('blocked');
          setBlockReason('Verified payment session not found. Please complete payment from Checkout first.');
        }
        return;
      }

      setState('checking');
      try {
        const res = await fetch(
          `/api/payments/session/${encodeURIComponent(txRef)}?token=${encodeURIComponent(sessionToken)}`
        );
        const data = (await res.json()) as Partial<VerifiedSessionInfo> & { error?: string };
        if (!active) return;

        if (!res.ok || !data.verified || !data.paymentId) {
          setState('blocked');
          setBlockReason(data.error || 'Payment could not be verified. Order is not confirmed.');
          return;
        }

        const verified = data as VerifiedSessionInfo;
        setSessionInfo(verified);

        const targetOrderId = routeOrderId || verified.consumedOrderId || '';
        if (targetOrderId) {
          const orderSnap = await getDoc(doc(db, 'orders', targetOrderId));
          if (orderSnap.exists() && active) {
            setOrder(orderSnap.data() as Order);
          }
        }

        const prodSnap = await getDoc(doc(db, 'products', productId));
        if (prodSnap.exists() && active) {
          setProduct({ id: prodSnap.id, ...(prodSnap.data() as Omit<Product, 'id'>) });
        }

        if (active) setState('confirmed');
      } catch {
        if (active) {
          setState('blocked');
          setBlockReason('Unable to reach server to verify payment confirmation.');
        }
      }
    };
    void loadConfirmation();
    return () => {
      active = false;
    };
  }, [txRef, sessionToken, routeOrderId, productId]);

  if (state === 'checking') {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center text-sm text-zinc-500">
        Verifying payment confirmation...
      </div>
    );
  }

  if (state === 'blocked' || !sessionInfo) {
    return (
      <div className="max-w-lg mx-auto px-4 py-20">
        <div className="border border-zinc-200 bg-white p-8 text-center space-y-4">
          <Lock className="w-10 h-10 text-rose-600 mx-auto" />
          <h1 className="font-display text-2xl font-semibold text-zinc-900">
            Payment Not Verified
          </h1>
          <p className="text-sm text-zinc-600 leading-relaxed">
            {blockReason || 'Order confirmation is available only after a verified successful payment.'}
          </p>
          <button
            type="button"
            onClick={() =>
              navigate({
                page: 'checkout-address',
                productId,
                selectedSize: initialSize,
                quantity: initialQty,
                ...(initialCoupon ? { couponCode: initialCoupon } : {}),
              })
            }
            className="inline-flex items-center gap-2 px-6 h-11 bg-black hover:bg-zinc-900 text-white text-sm font-semibold cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Return to Payment
          </button>
        </div>
      </div>
    );
  }

  const displayOrderId = order?.orderId || routeOrderId || sessionInfo.consumedOrderId || 'Pending Sync';
  const displayTitle = order?.productTitle || product?.title || 'Product';
  const displayThumb = order?.productThumbnail || product?.thumbnail || '';
  const displaySize = order?.selectedSize || initialSize || product?.sizes?.[0] || 'Free Size';
  const displayQty = order?.quantity || initialQty;
  const displayAmount = order?.totalAmount ?? sessionInfo.amount;
  const policy = order ? resolveOrderPolicy(order, product) : resolveProductPolicy(product);

  const addrName = order?.customerName || sessionInfo.shipping?.fullName || '';
  const addrPhone = order?.customerPhone || sessionInfo.shipping?.phone || '';
  const addrAltPhone = order?.alternatePhone || sessionInfo.shipping?.alternatePhone || '';
  const addrLine = order?.addressLine || sessionInfo.shipping?.houseStreet || '';
  const addrArea = order?.areaLocality || sessionInfo.shipping?.areaLocality || '';
  const addrCity = order?.city || sessionInfo.shipping?.city || '';
  const addrState = order?.state || sessionInfo.shipping?.state || '';
  const addrPin = order?.pinCode || sessionInfo.shipping?.pinCode || '';
  const addrLandmark = order?.landmark || sessionInfo.shipping?.landmark || '';

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="border border-zinc-200 bg-white p-6 sm:p-10 space-y-8">
        {/* Confirmation Banner */}
        <div className="text-center space-y-3 pb-6 border-b border-zinc-200">
          <CheckCircle2 className="w-14 h-14 text-emerald-600 mx-auto" />
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
            Step 3 of 3 · Paid &amp; Confirmed
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-zinc-900">
            Order Confirmed!
          </h1>
          <p className="text-sm text-zinc-600 max-w-lg mx-auto">
            Thank you for shopping with MYNTRAZON. Your payment has been verified and your order is confirmed.
          </p>
          <div className="inline-flex flex-wrap items-center justify-center gap-3 pt-1 text-xs font-semibold">
            <span className="px-3 py-1 bg-emerald-50 border border-emerald-200 text-emerald-800 inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" />
              Payment Status: Paid
            </span>
            <span className="px-3 py-1 bg-zinc-100 border border-zinc-300 text-zinc-900 font-mono">
              Order ID: {displayOrderId}
            </span>
          </div>
        </div>

        {/* Product & Payment Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
          <div className="border border-zinc-200 p-4 space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-900">
              Product Details
            </h2>
            <div className="flex gap-3">
              {displayThumb && (
                <div className="w-16 aspect-[3/4] bg-zinc-100 shrink-0 overflow-hidden">
                  <SafeImage src={displayThumb} alt={displayTitle} className="w-full h-full object-cover object-top" />
                </div>
              )}
              <div className="space-y-1 text-xs text-zinc-700">
                <p className="text-sm font-semibold text-zinc-900">{displayTitle}</p>
                <p>Size: {displaySize} · Quantity: {displayQty}</p>
                <p className="font-semibold text-zinc-900 tabular-nums">
                  Amount Paid: {formatINR(displayAmount)}
                </p>
              </div>
            </div>
            <div className="pt-2 border-t border-zinc-100 text-xs text-zinc-600 space-y-1">
              <p className="flex items-center gap-1.5">
                <RotateCcw className="w-3.5 h-3.5" />
                {policy.returnAvailable ? `${policy.returnDays} Days Return Available` : 'Return Not Available'}
              </p>
              <p className="flex items-center gap-1.5">
                <RefreshCw className="w-3.5 h-3.5" />
                {policy.replacementAvailable ? `${policy.replacementDays} Days Replacement Available` : 'Replacement Not Available'}
              </p>
            </div>
          </div>

          <div className="border border-zinc-200 p-4 space-y-2.5 text-xs text-zinc-700">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-900">
              Payment Details
            </h2>
            <div className="flex justify-between gap-2">
              <span className="text-zinc-500">Order Status</span>
              <span className="font-semibold text-emerald-700">Paid &amp; Confirmed</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-zinc-500">Payment ID</span>
              <span className="font-mono text-zinc-900">{sessionInfo.paymentId}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-zinc-500">Transaction Ref</span>
              <span className="font-mono text-zinc-900">{sessionInfo.transactionRef}</span>
            </div>
            <div className="flex justify-between gap-2 pt-2 border-t border-zinc-100 text-sm font-semibold text-zinc-900">
              <span>Total Paid</span>
              <span className="tabular-nums">{formatINR(displayAmount)}</span>
            </div>
          </div>
        </div>

        {/* Customer Address */}
        {addrName && (
          <div className="bg-zinc-50 border border-zinc-200 p-4 text-xs text-zinc-700 space-y-1">
            <h2 className="font-semibold uppercase tracking-wider text-zinc-900 flex items-center gap-1.5 mb-1.5">
              <MapPin className="w-3.5 h-3.5 text-rose-600" />
              Delivery Address
            </h2>
            <p className="font-semibold text-zinc-900">{addrName}</p>
            <p>
              Mobile: {addrPhone}
              {addrAltPhone ? ` · Alternate: ${addrAltPhone}` : ''}
            </p>
            <p>
              {addrLine}
              {addrArea && !addrLine.toLowerCase().includes(addrArea.toLowerCase()) ? `, ${addrArea}` : ''}
            </p>
            <p>
              {addrCity}, {addrState} — {addrPin}
            </p>
            {addrLandmark && <p className="text-zinc-600">Landmark: {addrLandmark}</p>}
          </div>
        )}

        {/* Actions */}
        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <button
            type="button"
            onClick={() => navigate({ page: 'account', tab: 'orders' })}
            className="flex-1 h-11 bg-zinc-900 hover:bg-zinc-800 text-white text-sm font-semibold cursor-pointer"
          >
            View My Orders
          </button>
          <button
            type="button"
            onClick={() => navigate({ page: 'home' })}
            className="flex-1 h-11 border border-zinc-300 text-zinc-900 hover:bg-zinc-50 text-sm font-semibold cursor-pointer"
          >
            Continue Shopping
          </button>
        </div>
      </div>
    </div>
  );
};
