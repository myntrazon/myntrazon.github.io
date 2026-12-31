import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Tag,
} from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useStore } from '../context/StoreContext';
import { CouponDoc, Product } from '../types';
import { extractErrorMessage, formatINR } from '../lib/media';
import { resolveProductPolicy } from '../lib/policy';
import { SafeImage } from '../components/SafeImage';
import { ProductPriceDisplay } from '../components/ProductPriceDisplay';

interface CheckoutPageProps {
  productId: string;
  initialSize?: string;
  initialQty?: number;
  initialCoupon?: string;
}

export const CheckoutPage: React.FC<CheckoutPageProps> = ({
  productId,
  initialSize,
  initialQty = 1,
  initialCoupon = '',
}) => {
  const {
    user,
    products,
    getAvailableStock,
    calculateShipping,
    openAuthModal,
    navigate,
  } = useStore();

  const [product, setProduct] = useState<Product | null>(
    () => products.find((p) => p.id === productId) || null
  );
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const [selectedSize, setSelectedSize] = useState(initialSize || '');
  const [quantity, setQuantity] = useState(Math.max(1, Math.min(20, initialQty)));

  // Coupon state
  const [couponInput, setCouponInput] = useState(initialCoupon);
  const [appliedCoupon, setAppliedCoupon] = useState<CouponDoc | null>(null);
  const [couponMsg, setCouponMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [checkingCoupon, setCheckingCoupon] = useState(false);

  useEffect(() => {
    let active = true;
    const loadProduct = async () => {
      setLoading(true);
      try {
        const prodSnap = await getDoc(doc(db, 'products', productId));
        if (!prodSnap.exists()) {
          if (active) {
            setProduct(null);
            setLoading(false);
          }
          return;
        }
        const loadedProd: Product = {
          id: prodSnap.id,
          ...(prodSnap.data() as Omit<Product, 'id'>),
        };
        if (active) {
          setProduct(loadedProd);
          setSelectedSize((prev) =>
            prev && loadedProd.sizes.includes(prev) ? prev : loadedProd.sizes[0] || 'Free Size'
          );
        }
      } catch (err) {
        if (active) setErrorMsg(extractErrorMessage(err));
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadProduct();
    return () => {
      active = false;
    };
  }, [productId]);

  const subtotal = product ? product.price * quantity : 0;
  const shippingCharge = product ? calculateShipping(product.id, subtotal) : 0;

  let discountAmount = 0;
  if (appliedCoupon && subtotal >= appliedCoupon.minOrderValue) {
    discountAmount =
      appliedCoupon.type === 'percentage'
        ? Math.round((subtotal * appliedCoupon.value) / 100)
        : Math.round(appliedCoupon.value);
    if (appliedCoupon.maxDiscount > 0) {
      discountAmount = Math.min(discountAmount, appliedCoupon.maxDiscount);
    }
    discountAmount = Math.min(discountAmount, subtotal);
  }

  const finalPayable = Math.max(0, subtotal + shippingCharge - discountAmount);
  const availableStock = product ? getAvailableStock(product.id, selectedSize) : null;
  const outOfStock = availableStock !== null && availableStock < quantity;
  const policy = resolveProductPolicy(product);

  const handleApplyCoupon = async () => {
    const code = couponInput.trim().toUpperCase();
    if (!code) return;
    setCheckingCoupon(true);
    setCouponMsg(null);
    try {
      const snap = await getDoc(doc(db, 'coupons', code));
      if (!snap.exists()) {
        setAppliedCoupon(null);
        setCouponMsg({ ok: false, text: 'Invalid Coupon' });
        return;
      }
      const c = snap.data() as CouponDoc;
      if (!c.active) {
        setAppliedCoupon(null);
        setCouponMsg({ ok: false, text: 'Invalid Coupon' });
        return;
      }
      const today = new Date().toISOString().slice(0, 10);
      if (c.startDate && today < c.startDate) {
        setAppliedCoupon(null);
        setCouponMsg({ ok: false, text: 'Coupon not yet active' });
        return;
      }
      if (c.expiryDate && today > c.expiryDate) {
        setAppliedCoupon(null);
        setCouponMsg({ ok: false, text: 'Coupon Expired' });
        return;
      }
      if (c.usageLimit > 0 && c.usedCount >= c.usageLimit) {
        setAppliedCoupon(null);
        setCouponMsg({ ok: false, text: 'Coupon Usage Limit Reached' });
        return;
      }
      if (subtotal < c.minOrderValue) {
        setAppliedCoupon(null);
        setCouponMsg({ ok: false, text: `Minimum Order Value Not Met (${formatINR(c.minOrderValue)})` });
        return;
      }
      setAppliedCoupon(c);
      setCouponMsg({ ok: true, text: 'Coupon Applied Successfully' });
    } catch {
      setAppliedCoupon(null);
      setCouponMsg({ ok: false, text: 'Invalid Coupon' });
    } finally {
      setCheckingCoupon(false);
    }
  };

  useEffect(() => {
    if (product && initialCoupon && !appliedCoupon && !checkingCoupon && !couponMsg) {
      void handleApplyCoupon();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product, initialCoupon]);

  const handleProceedToAddress = () => {
    setErrorMsg('');
    if (!product) return;
    if (!user) {
      openAuthModal('Please sign in first to proceed to Customer Address.');
      return;
    }
    if (outOfStock || finalPayable <= 0) {
      setErrorMsg('Please check selected size, quantity, and stock availability.');
      return;
    }

    navigate({
      page: 'checkout-address',
      productId: product.id,
      selectedSize: selectedSize || product.sizes[0] || 'Free Size',
      quantity,
      ...(appliedCoupon ? { couponCode: appliedCoupon.code } : {}),
    });
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center text-sm text-zinc-500">
        Loading order summary...
      </div>
    );
  }

  if (!product) {
    return (
      <div className="max-w-lg mx-auto px-4 py-20 text-center">
        <h1 className="font-display text-2xl font-semibold text-zinc-900">Product unavailable</h1>
        <button
          type="button"
          onClick={() => navigate({ page: 'catalog', category: 'ALL' })}
          className="mt-5 px-6 py-2.5 bg-zinc-900 text-white text-sm font-semibold cursor-pointer"
        >
          Back to Store
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <button
        type="button"
        onClick={() => navigate({ page: 'product', productId: product.id })}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 hover:text-zinc-900 mb-6 cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        Back to Product
      </button>

      {/* Step progress header */}
      <div className="pb-5 border-b border-zinc-200 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-600">
            Step 1 of 3 · Review Order
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-zinc-900 mt-1">
            Place Your Order
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Review your product, size, quantity, shipping, and coupon discount before entering your delivery address.
          </p>
        </div>
        <span className="text-xs font-semibold text-zinc-700 flex items-center gap-1.5 shrink-0">
          <ShieldCheck className="w-4 h-4 text-rose-600" />
          Online Payment Only
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-8 items-start">
        {/* Left: Product Details + Size/Qty + Coupon */}
        <div className="lg:col-span-7 space-y-6">
          <section className="border border-zinc-200 bg-white p-5 sm:p-6 space-y-5">
            <h2 className="text-sm font-semibold text-zinc-900 pb-3 border-b border-zinc-100">
              Product Details
            </h2>
            <div className="flex gap-4 sm:gap-5">
              <div className="w-24 sm:w-28 aspect-[3/4] bg-zinc-100 shrink-0 overflow-hidden">
                <SafeImage
                  src={product.thumbnail}
                  alt={product.title}
                  className="w-full h-full object-cover object-top"
                />
              </div>
              <div className="flex-1 min-w-0 space-y-3">
                <div>
                  <h3 className="text-base font-semibold text-zinc-900 leading-snug">
                    {product.title}
                  </h3>
                  <div className="mt-1.5 flex items-baseline gap-2 flex-wrap">
                    <ProductPriceDisplay
                      sellingPrice={product.price}
                      mrp={product.mrp}
                      size="admin"
                    />
                    <span className="text-xs font-normal text-zinc-500">per item</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-700">
                  <label className="flex items-center gap-2">
                    <span className="font-semibold text-zinc-900">Size</span>
                    <select
                      value={selectedSize}
                      onChange={(e) => setSelectedSize(e.target.value)}
                      className="h-9 border border-zinc-300 px-2.5 text-xs bg-white text-zinc-900 focus:border-zinc-900 focus:outline-none"
                    >
                      {product.sizes.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </label>
                  <label className="flex items-center gap-2">
                    <span className="font-semibold text-zinc-900">Quantity</span>
                    <input
                      type="number"
                      min={1}
                      max={availableStock !== null ? Math.max(1, availableStock) : 20}
                      value={quantity}
                      onChange={(e) =>
                        setQuantity(Math.max(1, Math.min(20, Number(e.target.value) || 1)))
                      }
                      className="w-16 h-9 border border-zinc-300 px-2 text-xs tabular-nums text-zinc-900 focus:border-zinc-900 focus:outline-none"
                    />
                  </label>
                </div>

                {outOfStock && (
                  <p className="text-xs font-semibold text-rose-600 bg-rose-50 border border-rose-200 p-2">
                    Selected quantity exceeds available stock ({availableStock} left).
                  </p>
                )}
              </div>
            </div>

            {/* Per-product Return & Replacement Policy note */}
            <div className="bg-zinc-50 border border-zinc-200 p-3.5 text-xs text-zinc-700 space-y-1">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-medium text-zinc-900">
                <span className="inline-flex items-center gap-1.5">
                  <RotateCcw className="w-3.5 h-3.5 text-zinc-700" />
                  {policy.returnAvailable
                    ? `${policy.returnDays} Days Return Available`
                    : 'Return Not Available'}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <RefreshCw className="w-3.5 h-3.5 text-zinc-700" />
                  {policy.replacementAvailable
                    ? `${policy.replacementDays} Days Replacement Available`
                    : 'Replacement Not Available'}
                </span>
              </div>
              {policy.policyConditions && (
                <p className="text-zinc-600 leading-relaxed">{policy.policyConditions}</p>
              )}
            </div>
          </section>

          {/* Discount Coupon */}
          <section className="border border-zinc-200 bg-white p-5 sm:p-6 space-y-3">
            <h2 className="text-sm font-semibold text-zinc-900 flex items-center gap-2">
              <Tag className="w-4 h-4 text-rose-600" />
              Discount Coupon (Optional)
            </h2>
            <div className="flex gap-2">
              <input
                type="text"
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                placeholder="Enter coupon code"
                className="flex-1 h-10 px-3 border border-zinc-300 text-sm font-mono uppercase focus:border-zinc-900 focus:outline-none"
              />
              {appliedCoupon ? (
                <button
                  type="button"
                  onClick={() => {
                    setAppliedCoupon(null);
                    setCouponInput('');
                    setCouponMsg(null);
                  }}
                  className="px-4 h-10 border border-zinc-300 text-xs font-semibold text-zinc-700 cursor-pointer"
                >
                  Remove
                </button>
              ) : (
                <button
                  type="button"
                  disabled={checkingCoupon}
                  onClick={() => void handleApplyCoupon()}
                  className="px-5 h-10 bg-zinc-900 text-white text-xs font-semibold cursor-pointer"
                >
                  {checkingCoupon ? 'Checking...' : 'Apply'}
                </button>
              )}
            </div>
            {couponMsg && (
              <p className={`text-xs font-medium ${couponMsg.ok ? 'text-emerald-700' : 'text-rose-600'}`}>
                {couponMsg.text}
                {couponMsg.ok && appliedCoupon ? ` (${appliedCoupon.code}: −${formatINR(discountAmount)})` : ''}
              </p>
            )}
          </section>
        </div>

        {/* Right: Price Breakdown + ONLY ONE Pink Place Your Order Button (NO Pay Now button) */}
        <aside className="lg:col-span-5 lg:sticky lg:top-24 space-y-5">
          <div className="border border-zinc-200 p-5 sm:p-6 bg-white space-y-3.5 text-sm">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-900 pb-2 border-b border-zinc-100">
              Price Details
            </h2>
            <div className="flex justify-between text-zinc-600">
              <span>Product Price × {quantity}</span>
              <span className="tabular-nums text-zinc-900">{formatINR(subtotal)}</span>
            </div>
            <div className="flex justify-between text-zinc-600">
              <span>Shipping Charges</span>
              <span className="tabular-nums text-zinc-900">
                {shippingCharge === 0 ? 'Free' : formatINR(shippingCharge)}
              </span>
            </div>
            {discountAmount > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Discount ({appliedCoupon?.code})</span>
                <span className="tabular-nums">− {formatINR(discountAmount)}</span>
              </div>
            )}
            <div className="flex justify-between pt-3 border-t border-zinc-200 font-semibold text-base text-zinc-900">
              <span>Final Payable Amount</span>
              <span className="tabular-nums">{formatINR(finalPayable)}</span>
            </div>

            {errorMsg && (
              <div className="p-3 bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* ONLY ONE Pink Button on Page 1 — NO Pay Now button */}
            <button
              type="button"
              disabled={outOfStock || finalPayable <= 0}
              onClick={handleProceedToAddress}
              className="w-full h-12 bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
            >
              Place Your Order
            </button>

            <p className="text-[11px] text-zinc-500 text-center">
              Next step: Enter your delivery address and proceed to payment.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
};
