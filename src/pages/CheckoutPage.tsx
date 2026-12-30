import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  QrCode,
  ShieldCheck,
  Smartphone,
  Tag,
  Upload,
} from 'lucide-react';
import { collection, doc, getDoc, getDocs, limit, query, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useStore } from '../context/StoreContext';
import { Address, CouponDoc, Product, ProductQR, ServiceablePincodeDoc } from '../types';
import { compressImageFile, createOrderId, extractErrorMessage, formatINR } from '../lib/media';
import { buildInvoiceNumber } from '../lib/invoice';
import {
  buildUpiUri,
  createTransactionRef,
  generateDynamicUpiQr,
  getUpiAppLabel,
  isMobileDevice,
  isValidUpiId,
  normalizeUtrKey,
  UpiAppKey,
} from '../lib/upi';
import { SafeImage } from '../components/SafeImage';

interface CheckoutPageProps {
  productId: string;
  initialSize?: string;
  initialQty?: number;
}

export const CheckoutPage: React.FC<CheckoutPageProps> = ({
  productId,
  initialSize,
  initialQty = 1,
}) => {
  const {
    user,
    products,
    storeSettings,
    getAvailableStock,
    calculateShipping,
    openAuthModal,
    navigate,
    showToast,
  } = useStore();

  const [product, setProduct] = useState<Product | null>(
    () => products.find((p) => p.id === productId) || null
  );
  const [productQr, setProductQr] = useState<ProductQR | null>(null);
  const [loading, setLoading] = useState(true);
  const [qrError, setQrError] = useState('');

  const [selectedSize, setSelectedSize] = useState(initialSize || '');
  const [quantity, setQuantity] = useState(Math.max(1, Math.min(20, initialQty)));
  const [savedAddresses, setSavedAddresses] = useState<Address[]>([]);

  // Delivery form
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [stateName, setStateName] = useState('');
  const [city, setCity] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [pinShippingOverride, setPinShippingOverride] = useState<number | undefined>(undefined);

  // Coupon state
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<CouponDoc | null>(null);
  const [couponMsg, setCouponMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [checkingCoupon, setCheckingCoupon] = useState(false);

  // Direct UPI Intent & Dynamic QR state
  const [transactionRef] = useState(() => createTransactionRef());
  const [dynamicQrDataUrl, setDynamicQrDataUrl] = useState('');
  const [selectedUpiApp, setSelectedUpiApp] = useState<UpiAppKey | ''>('');
  const [paymentMethodUsed, setPaymentMethodUsed] = useState<'UPI_INTENT' | 'UPI_QR'>('UPI_QR');
  const [returnedFromUpiApp, setReturnedFromUpiApp] = useState(false);
  const [copiedField, setCopiedField] = useState<'upi' | 'amount' | 'txn' | null>(null);
  const waitingForUpiReturnRef = useRef(false);

  // Payment proof
  const [utrNumber, setUtrNumber] = useState('');
  const [screenshotData, setScreenshotData] = useState('');
  const [uploadingProof, setUploadingProof] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [confirmedOrderId, setConfirmedOrderId] = useState('');
  const [confirmedMethod, setConfirmedMethod] = useState<'UPI_INTENT' | 'UPI_QR'>('UPI_QR');

  useEffect(() => {
    let active = true;
    const loadProductAndQr = async () => {
      setLoading(true);
      setQrError('');
      setProductQr(null);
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

        // CRITICAL: Fetch strictly this product's own QR document only when feature is enabled
        if (storeSettings.productQrEnabled !== false) {
          const qrSnap = await getDoc(doc(db, 'product_qrs', loadedProd.id));
          if (!active) return;
          if (qrSnap.exists()) {
            const qrDoc = qrSnap.data() as ProductQR;
            if (qrDoc.productId === loadedProd.id && qrDoc.qrImageData) {
              setProductQr(qrDoc);
            } else {
              setQrError('QR record mismatch detected for this product. Please contact support.');
            }
          } else {
            setQrError('No payment QR code has been uploaded for this product yet.');
          }
        }
      } catch (err) {
        if (active) setQrError(extractErrorMessage(err));
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadProductAndQr();
    return () => {
      active = false;
    };
  }, [productId, storeSettings.productQrEnabled]);

  useEffect(() => {
    if (!user) return;
    setFullName((v) => v || user.displayName || '');
    setEmail((v) => v || user.email || '');
    const loadAddresses = async () => {
      try {
        const snap = await getDocs(
          query(collection(db, 'users', user.uid, 'addresses'), limit(10))
        );
        setSavedAddresses(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Address, 'id'>) })));
      } catch {
        // Silent
      }
    };
    void loadAddresses();
  }, [user]);

  // Check pincode-specific shipping override automatically when 6 digits entered
  useEffect(() => {
    if (!/^[0-9]{6}$/.test(pinCode.trim())) {
      setPinShippingOverride(undefined);
      return;
    }
    const check = async () => {
      try {
        const snap = await getDoc(doc(db, 'serviceable_pincodes', pinCode.trim()));
        if (snap.exists()) {
          const p = snap.data() as ServiceablePincodeDoc;
          if (p.active && p.shippingCharge >= 0) {
            setPinShippingOverride(p.shippingCharge);
            return;
          }
        }
        setPinShippingOverride(undefined);
      } catch {
        setPinShippingOverride(undefined);
      }
    };
    void check();
  }, [pinCode]);

  const subtotal = product ? product.price * quantity : 0;
  const shippingCharge = product ? calculateShipping(product.id, subtotal, pinShippingOverride) : 0;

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

  const configuredUpiId = (storeSettings.upiId || '').trim();
  const productQrEnabled = storeSettings.productQrEnabled !== false;
  const directUpiReady = Boolean(storeSettings.directUpiEnabled && isValidUpiId(configuredUpiId));
  const hasValidStaticQr = Boolean(productQrEnabled && product && productQr && productQr.productId === product.id);
  const qrProductMismatch = Boolean(productQrEnabled && product && productQr && productQr.productId !== product.id);
  const canSubmitOrder = Boolean(product && !qrProductMismatch && (directUpiReady || hasValidStaticQr));
  const upiPayeeName = (storeSettings.upiPayeeName || 'MYNTRAZON').trim();
  const upiNote = (
    storeSettings.upiTransactionNote ||
    (product ? `Myntrazon ${product.title}` : 'Myntrazon Order Payment')
  ).slice(0, 80);

  // Generate dynamic exact-amount UPI QR whenever amount/UPI config changes
  useEffect(() => {
    let active = true;
    if (!directUpiReady || finalPayable <= 0) {
      setDynamicQrDataUrl('');
      return;
    }
    const uri = buildUpiUri({
      upiId: configuredUpiId,
      payeeName: upiPayeeName,
      amount: finalPayable,
      note: upiNote,
      transactionRef,
      scheme: 'upi',
    });
    generateDynamicUpiQr(uri)
      .then((url) => {
        if (active) setDynamicQrDataUrl(url);
      })
      .catch(() => {
        if (active) setDynamicQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [directUpiReady, configuredUpiId, upiPayeeName, upiNote, finalPayable, transactionRef]);

  // Default to UPI_INTENT when Direct UPI is enabled
  useEffect(() => {
    if (directUpiReady) {
      setPaymentMethodUsed('UPI_INTENT');
    } else if (hasValidStaticQr) {
      setPaymentMethodUsed('UPI_QR');
    }
  }, [directUpiReady, hasValidStaticQr]);

  // Detect return from external UPI app (never auto-marks payment as successful)
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && waitingForUpiReturnRef.current) {
        waitingForUpiReturnRef.current = false;
        setReturnedFromUpiApp(true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  const handleCopyText = async (value: string, field: 'upi' | 'amount' | 'txn', label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      showToast(`${label} copied`, 'success');
      window.setTimeout(() => setCopiedField((prev) => (prev === field ? null : prev)), 2000);
    } catch {
      showToast(`Could not copy ${label.toLowerCase()}`, 'error');
    }
  };

  const handleLaunchUpiApp = (scheme: UpiAppKey) => {
    if (!directUpiReady || finalPayable <= 0) {
      showToast('Direct UPI payment is not configured yet.', 'error');
      return;
    }
    setSelectedUpiApp(scheme);
    setPaymentMethodUsed('UPI_INTENT');
    setFormError('');

    const uri = buildUpiUri({
      upiId: configuredUpiId,
      payeeName: upiPayeeName,
      amount: finalPayable,
      note: upiNote,
      transactionRef,
      scheme,
    });

    if (isMobileDevice()) {
      waitingForUpiReturnRef.current = true;
      window.location.href = uri;
      // Fallback hint if no app handles the intent scheme
      window.setTimeout(() => {
        if (document.visibilityState === 'visible') {
          setReturnedFromUpiApp(true);
        }
      }, 2200);
    } else {
      setReturnedFromUpiApp(true);
      showToast(
        'UPI apps open directly on mobile. On desktop, scan the Dynamic UPI QR code below.',
        'neutral'
      );
    }
  };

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

  const applyAddress = (addr: Address) => {
    setFullName(addr.fullName);
    setPhone(addr.phone);
    setEmail(addr.email);
    setAddressLine(addr.addressLine);
    setCity(addr.city);
    setStateName(addr.state);
    setPinCode(addr.pinCode);
    showToast('Saved address applied', 'neutral');
  };

  const handleScreenshotChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingProof(true);
    setFormError('');
    try {
      const compressed = await compressImageFile(file, {
        maxWidth: 900,
        maxHeight: 1200,
        quality: 0.72,
        maxChars: 380000,
      });
      setScreenshotData(compressed);
    } catch (err) {
      setFormError(extractErrorMessage(err));
    } finally {
      setUploadingProof(false);
    }
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!user) {
      openAuthModal('Please sign in to submit your order securely.');
      return;
    }
    if (!product || qrProductMismatch || !canSubmitOrder) {
      setFormError('A valid payment method (Direct UPI or product-specific QR code) is required before placing an order.');
      return;
    }
    if (outOfStock) {
      setFormError('Insufficient stock available for the selected size and quantity.');
      return;
    }
    if (!/^[0-9]{6}$/.test(pinCode.trim())) {
      setFormError('Please enter a valid 6-digit Indian PIN code.');
      return;
    }
    if (phone.trim().length < 10) {
      setFormError('Please enter a valid 10-digit mobile number.');
      return;
    }
    const trimmedUtr = utrNumber.trim();
    const utrKey = normalizeUtrKey(trimmedUtr);
    if (!trimmedUtr && !screenshotData) {
      setFormError('Please enter your UPI Transaction ID / UTR number and/or upload the payment screenshot.');
      return;
    }
    if (trimmedUtr && utrKey.length < 6) {
      setFormError('Please enter a valid UTR / Transaction Reference ID (at least 6 alphanumeric characters).');
      return;
    }

    const finalMethod: 'UPI_INTENT' | 'UPI_QR' =
      directUpiReady && (paymentMethodUsed === 'UPI_INTENT' || !hasValidStaticQr)
        ? 'UPI_INTENT'
        : 'UPI_QR';
    const finalUpiApp =
      finalMethod === 'UPI_INTENT'
        ? getUpiAppLabel(selectedUpiApp || 'upi')
        : 'Product QR';

    setSubmitting(true);
    const newOrderId = createOrderId();
    const dateLabel = new Date().toLocaleString('en-IN');

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'orders', newOrderId), {
        orderId: newOrderId,
        userId: user.uid,
        productId: product.id,
        qrProductId: product.id,
        productTitle: product.title.slice(0, 120),
        productThumbnail: product.thumbnail.slice(0, 350000),
        selectedSize: (selectedSize || product.sizes[0] || 'Free Size').slice(0, 30),
        quantity,
        unitPrice: product.price,
        shippingCharge,
        discountAmount,
        couponCode: appliedCoupon ? appliedCoupon.code : '',
        totalAmount: finalPayable,
        invoiceNumber: buildInvoiceNumber(newOrderId),
        statusHistory: [
          { status: 'Payment Verification Pending', date: dateLabel },
        ],
        paymentMethod: finalMethod,
        transactionId: transactionRef,
        upiApp: finalUpiApp,
        utrNumber: trimmedUtr.slice(0, 80),
        hasScreenshot: Boolean(screenshotData),
        status: 'Payment Verification Pending',
        customerName: fullName.trim().slice(0, 120),
        customerPhone: phone.trim().slice(0, 20),
        customerEmail: email.trim().slice(0, 150),
        addressLine: addressLine.trim().slice(0, 400),
        city: city.trim().slice(0, 80),
        state: stateName.trim().slice(0, 80),
        pinCode: pinCode.trim(),
        adminNote: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (screenshotData) {
        batch.set(doc(db, 'payment_proofs', newOrderId), {
          orderId: newOrderId,
          userId: user.uid,
          screenshotData,
          createdAt: serverTimestamp(),
        });
      }

      if (utrKey.length >= 6) {
        batch.set(doc(db, 'utr_claims', utrKey), {
          utrKey,
          orderId: newOrderId,
          userId: user.uid,
          amount: finalPayable,
          createdAt: serverTimestamp(),
        });
      }

      await batch.commit();
      setConfirmedMethod(finalMethod);
      setConfirmedOrderId(newOrderId);
      showToast('Order submitted for payment verification.', 'success');
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (utrKey.length >= 6 && (code === 'permission-denied' || code === 'already-exists')) {
        setFormError(
          'This UTR number may already have been used for another order, or submission was blocked. Please double-check your UTR number (each UTR can only be used once).'
        );
      } else {
        try {
          handleFirestoreError(err, OperationType.CREATE, `orders/${newOrderId}`);
        } catch (wrapped) {
          setFormError(extractErrorMessage(wrapped));
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmedOrderId && product) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16">
        <div className="border border-zinc-200 bg-white p-8 sm:p-10 text-center space-y-5">
          <CheckCircle2 className="w-12 h-12 text-amber-600 mx-auto" />
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-amber-700">
              Payment Verification Pending
            </p>
            <h1 className="mt-2 font-display text-3xl font-semibold text-zinc-900">
              Order Submitted Successfully
            </h1>
            <p className="mt-3 text-sm text-zinc-600 leading-relaxed">
              Your order has been recorded and awaits manual verification by our team before confirmation.
            </p>
          </div>
          <div className="bg-zinc-50 border border-zinc-200 p-4 text-left space-y-2 text-sm">
            <div className="flex justify-between gap-4">
              <span className="text-zinc-500">Order ID</span>
              <span className="font-mono font-semibold text-zinc-900">{confirmedOrderId}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-zinc-500">Transaction Ref</span>
              <span className="font-mono font-medium text-zinc-900">{transactionRef}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-zinc-500">Payment Mode</span>
              <span className="font-medium text-zinc-900">
                {confirmedMethod === 'UPI_INTENT' ? 'Direct UPI Intent' : 'Product UPI QR'}
              </span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-zinc-500">Product</span>
              <span className="font-medium text-zinc-900 text-right">{product.title}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-zinc-500">Final Payable Amount</span>
              <span className="font-semibold text-zinc-900 tabular-nums">{formatINR(finalPayable)}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-zinc-500">Status</span>
              <span className="font-semibold text-amber-700">Payment Verification Pending</span>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <button
              type="button"
              onClick={() => navigate({ page: 'account', tab: 'orders' })}
              className="flex-1 h-11 bg-zinc-900 hover:bg-zinc-800 text-white text-sm font-semibold cursor-pointer"
            >
              Track My Order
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
  }

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center text-sm text-zinc-500">
        Loading product and verified payment QR code...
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
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <button
        type="button"
        onClick={() => navigate({ page: 'product', productId: product.id })}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 hover:text-zinc-900 mb-6 cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        Back to Product
      </button>

      <div className="pb-5 border-b border-zinc-200 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-zinc-900">
            Secure Online Checkout
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            {directUpiReady
              ? 'Pay directly via UPI App (Google Pay, PhonePe, Paytm, BHIM) or scan UPI QR. Cash On Delivery is disabled.'
              : 'Product-specific UPI QR payment only. Cash On Delivery is disabled.'}
          </p>
        </div>
        <span className="text-xs font-semibold text-rose-600 flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4" />
          Online Payment Only
        </span>
      </div>

      {!user && (
        <div className="mt-6 p-4 bg-zinc-50 border border-zinc-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-sm text-zinc-800">
            Sign in first so your order ID, tracking timeline, and invoice stay linked to your account.
          </p>
          <button
            type="button"
            onClick={() => openAuthModal('Sign in to complete your Myntrazon order.')}
            className="px-5 py-2 bg-rose-600 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            Sign In / Register
          </button>
        </div>
      )}

      <form onSubmit={handleSubmitOrder} className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-8 items-start">
        <div className="lg:col-span-7 space-y-6">
          {savedAddresses.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {savedAddresses.map((addr) => (
                <button
                  key={addr.id}
                  type="button"
                  onClick={() => applyAddress(addr)}
                  className="text-left p-3 border border-zinc-200 hover:border-zinc-900 bg-zinc-50 cursor-pointer"
                >
                  <p className="text-xs font-semibold text-zinc-900">{addr.fullName}</p>
                  <p className="text-xs text-zinc-600 mt-0.5 line-clamp-2">
                    {addr.addressLine}, {addr.city}, {addr.state} — {addr.pinCode}
                  </p>
                </button>
              ))}
            </div>
          )}

          {/* Delivery Details */}
          <section className="border border-zinc-200 p-5 sm:p-6 space-y-4">
            <h2 className="text-sm font-semibold text-zinc-900 pb-3 border-b border-zinc-100">
              1. Delivery Details
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <input required placeholder="Full Name *" value={fullName} onChange={(e) => setFullName(e.target.value)} className="h-10 px-3 border border-zinc-300 text-sm focus:border-zinc-900 focus:outline-none" />
              <input required type="tel" placeholder="Mobile Number (Private) *" value={phone} onChange={(e) => setPhone(e.target.value)} className="h-10 px-3 border border-zinc-300 text-sm focus:border-zinc-900 focus:outline-none" />
            </div>
            <input required type="email" placeholder="Email Address *" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full h-10 px-3 border border-zinc-300 text-sm focus:border-zinc-900 focus:outline-none" />
            <textarea required rows={3} placeholder="Complete Delivery Address *" value={addressLine} onChange={(e) => setAddressLine(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 text-sm focus:border-zinc-900 focus:outline-none" />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <input required placeholder="State *" value={stateName} onChange={(e) => setStateName(e.target.value)} className="h-10 px-3 border border-zinc-300 text-sm focus:border-zinc-900 focus:outline-none" />
              <input required placeholder="City *" value={city} onChange={(e) => setCity(e.target.value)} className="h-10 px-3 border border-zinc-300 text-sm focus:border-zinc-900 focus:outline-none" />
              <input required maxLength={6} placeholder="PIN Code *" value={pinCode} onChange={(e) => setPinCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))} className="h-10 px-3 border border-zinc-300 text-sm tabular-nums focus:border-zinc-900 focus:outline-none" />
            </div>
          </section>

          {/* Coupon Code */}
          <section className="border border-zinc-200 p-5 sm:p-6 space-y-3">
            <h2 className="text-sm font-semibold text-zinc-900 flex items-center gap-2">
              <Tag className="w-4 h-4 text-rose-600" />
              2. Apply Discount Coupon (Optional)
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

          {/* Payment Verification Proof */}
          <section className="border border-zinc-200 p-5 sm:p-6 space-y-4">
            <h2 className="text-sm font-semibold text-zinc-900 pb-3 border-b border-zinc-100">
              3. Payment Proof Submission
            </h2>
            <p className="text-xs text-zinc-600 leading-relaxed">
              Transfer the exact final amount of{' '}
              <strong className="text-zinc-900 tabular-nums">{formatINR(finalPayable)}</strong>{' '}
              {directUpiReady ? 'using Direct UPI Pay or the QR code' : "using this product's UPI QR code"}, then provide your UTR number and/or upload the screenshot.
            </p>
            {returnedFromUpiApp && (
              <div className="p-3 bg-blue-50 border border-blue-200 text-xs text-blue-900 leading-relaxed">
                Returned from UPI app. Payment is <strong>not</strong> marked successful automatically — please enter your 12-digit UTR / Transaction ID and/or upload your payment screenshot below so our team can verify it.
              </div>
            )}
            <input
              type="text"
              value={utrNumber}
              onChange={(e) => setUtrNumber(e.target.value)}
              placeholder="UPI Transaction ID / UTR Number (duplicate UTRs are blocked)"
              className="w-full h-10 px-3 border border-zinc-300 text-sm font-mono focus:border-zinc-900 focus:outline-none"
            />
            <label className="flex flex-col items-center justify-center border border-dashed border-zinc-400 hover:border-zinc-900 bg-zinc-50 p-5 cursor-pointer">
              <Upload className="w-5 h-5 text-zinc-600 mb-1" />
              <span className="text-xs font-medium text-zinc-800">
                {uploadingProof
                  ? 'Optimizing screenshot...'
                  : screenshotData
                  ? 'Screenshot attached (click to replace)'
                  : 'Upload UPI payment screenshot'}
              </span>
              <input type="file" accept="image/*" onChange={handleScreenshotChange} className="hidden" />
            </label>
            {screenshotData && (
              <div className="flex items-center gap-3">
                <img src={screenshotData} alt="Payment proof" className="w-16 h-20 object-cover border border-zinc-200" />
                <button type="button" onClick={() => setScreenshotData('')} className="text-xs text-rose-600 cursor-pointer">
                  Remove
                </button>
              </div>
            )}
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 p-3">
              Initial status is always <strong>Payment Verification Pending</strong>. Admin verifies every payment manually before confirmation.
            </p>
          </section>
        </div>

        {/* Right: Price Breakdown + Exclusive Product QR */}
        <aside className="lg:col-span-5 lg:sticky lg:top-24 space-y-5">
          <div className="border border-zinc-200 p-5 space-y-4 bg-white">
            <div className="flex gap-4">
              <div className="w-16 aspect-[3/4] bg-zinc-100 shrink-0 overflow-hidden">
                <SafeImage src={product.thumbnail} alt={product.title} className="w-full h-full object-cover object-top" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-sm font-semibold text-zinc-900 leading-snug">{product.title}</h3>
                <div className="mt-2 flex items-center gap-3 text-xs text-zinc-600">
                  <select
                    value={selectedSize}
                    onChange={(e) => setSelectedSize(e.target.value)}
                    className="border border-zinc-300 px-1.5 py-0.5 text-xs bg-white text-zinc-900"
                  >
                    {product.sizes.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={availableStock !== null ? Math.max(1, availableStock) : 20}
                    value={quantity}
                    onChange={(e) => setQuantity(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
                    className="w-14 border border-zinc-300 px-1.5 py-0.5 text-xs tabular-nums text-zinc-900"
                  />
                </div>
              </div>
            </div>

            <div className="border-t border-zinc-200 pt-3 space-y-1.5 text-sm">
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
                  <span>Coupon Discount ({appliedCoupon?.code})</span>
                  <span className="tabular-nums">− {formatINR(discountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between pt-2 border-t border-zinc-200 font-semibold text-base text-zinc-900">
                <span>Final Payable Amount</span>
                <span className="tabular-nums">{formatINR(finalPayable)}</span>
              </div>
            </div>

            {outOfStock && (
              <p className="text-xs font-semibold text-rose-600 bg-rose-50 border border-rose-200 p-2.5">
                Selected quantity exceeds available stock ({availableStock} left).
              </p>
            )}
          </div>

          {directUpiReady && (
            <div className="border-2 border-rose-600 p-5 bg-white space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-zinc-900">
                  <Smartphone className="w-4 h-4 text-rose-600" />
                  <h2 className="text-sm font-semibold uppercase tracking-wide">
                    Direct UPI Payment
                  </h2>
                </div>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-rose-600">
                  Exact Amount
                </span>
              </div>

              <div className="bg-zinc-50 border border-zinc-200 p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-500">UPI ID</span>
                  <button
                    type="button"
                    onClick={() => void handleCopyText(configuredUpiId, 'upi', 'UPI ID')}
                    className="inline-flex items-center gap-1.5 font-mono font-semibold text-zinc-900 hover:text-rose-600 cursor-pointer"
                  >
                    <span className="truncate max-w-[170px]">{configuredUpiId}</span>
                    {copiedField === 'upi' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-500">Amount</span>
                  <button
                    type="button"
                    onClick={() => void handleCopyText(finalPayable.toFixed(2), 'amount', 'Amount')}
                    className="inline-flex items-center gap-1.5 font-semibold text-zinc-900 tabular-nums hover:text-rose-600 cursor-pointer"
                  >
                    <span>{formatINR(finalPayable)}</span>
                    {copiedField === 'amount' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-500">Transaction Ref</span>
                  <button
                    type="button"
                    onClick={() => void handleCopyText(transactionRef, 'txn', 'Transaction Ref')}
                    className="inline-flex items-center gap-1.5 font-mono text-[11px] text-zinc-700 hover:text-rose-600 cursor-pointer"
                  >
                    <span>{transactionRef}</span>
                    {copiedField === 'txn' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                  </button>
                </div>
              </div>

              <button
                type="button"
                disabled={outOfStock || finalPayable <= 0}
                onClick={() => handleLaunchUpiApp('upi')}
                className="w-full h-11 bg-zinc-900 hover:bg-zinc-800 text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                <ExternalLink className="w-4 h-4" />
                Pay Now · {formatINR(finalPayable)}
              </button>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(['gpay', 'phonepe', 'paytm', 'bhim'] as UpiAppKey[]).map((app) => (
                  <button
                    key={app}
                    type="button"
                    disabled={outOfStock || finalPayable <= 0}
                    onClick={() => handleLaunchUpiApp(app)}
                    className={`h-9 border text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                      selectedUpiApp === app
                        ? 'border-rose-600 bg-rose-50 text-rose-700'
                        : 'border-zinc-300 bg-white text-zinc-800 hover:border-zinc-900'
                    }`}
                  >
                    {getUpiAppLabel(app)}
                  </button>
                ))}
              </div>

              {dynamicQrDataUrl && (
                <div className="pt-3 border-t border-zinc-200 text-center space-y-2">
                  <p className="text-[11px] font-medium text-zinc-600">
                    Desktop or no UPI app? Scan this dynamic QR (amount pre-filled)
                  </p>
                  <div className="mx-auto w-48 max-w-full p-2 bg-white border border-zinc-200">
                    <img
                      src={dynamicQrDataUrl}
                      alt={`Dynamic UPI QR for ${formatINR(finalPayable)}`}
                      className="w-full h-auto object-contain mx-auto"
                    />
                  </div>
                </div>
              )}

              <p className="text-[11px] text-zinc-500 leading-relaxed text-center">
                Opens your installed UPI app with UPI ID &amp; exact amount pre-filled. After paying, submit UTR/screenshot to complete order verification.
              </p>
            </div>
          )}

          {productQrEnabled && (productQr || !directUpiReady) && (
            <div className={`${directUpiReady ? 'border border-zinc-200' : 'border-2 border-zinc-900'} p-5 bg-white text-center space-y-3`}>
              <div className="flex items-center justify-center gap-2 text-zinc-900">
                <QrCode className="w-4 h-4 text-rose-600" />
                <h2 className="text-xs font-semibold uppercase tracking-wide">
                  {directUpiReady ? 'Product-Specific UPI QR Code' : 'Scan Product UPI QR Code'}
                </h2>
              </div>

              {productQr ? (
                <>
                  <div className={`mx-auto ${directUpiReady ? 'w-40' : 'w-56'} max-w-full p-2 bg-white border border-zinc-200`}>
                    <img
                      src={productQr.qrImageData}
                      alt={`Payment QR code for ${product.title}`}
                      className="w-full h-auto object-contain mx-auto"
                    />
                  </div>
                  <div className="space-y-1">
                    <p className={`${directUpiReady ? 'text-lg' : 'text-2xl'} font-semibold text-zinc-900 tabular-nums`}>
                      Pay {formatINR(finalPayable)}
                    </p>
                    <p className="text-[11px] text-zinc-500 font-mono">
                      Product QR ID: {product.id}
                    </p>
                    {!directUpiReady && (shippingCharge > 0 || discountAmount > 0 || quantity > 1) && (
                      <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 p-2 mt-2 leading-relaxed">
                        If using a static QR code, please manually enter the exact final payable amount <strong>{formatINR(finalPayable)}</strong> in your UPI app.
                      </p>
                    )}
                  </div>
                </>
              ) : (
                <div className="p-4 text-xs bg-rose-50 border border-rose-200 text-rose-800">
                  {qrError || 'Payment QR code unavailable.'}
                </div>
              )}
            </div>
          )}

          {!productQrEnabled && !directUpiReady && (
            <div className="p-4 bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
              No payment method is currently enabled. Please enable Direct UPI or Product QR Code Upload from Admin Panel.
            </div>
          )}

          {formError && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !canSubmitOrder || uploadingProof || outOfStock}
            className="w-full h-12 bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
          >
            {submitting ? 'Submitting Order...' : `Submit Order · ${formatINR(finalPayable)}`}
          </button>
        </aside>
      </form>
    </div>
  );
};
