import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Copy,
  MapPin,
  RotateCcw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { collection, doc, getDoc, getDocs, limit, query, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useStore } from '../context/StoreContext';
import { Address, CouponDoc, Product, ServiceablePincodeDoc } from '../types';
import { createOrderId, extractErrorMessage, formatINR } from '../lib/media';
import { buildInvoiceNumber } from '../lib/invoice';
import { resolveProductPolicy } from '../lib/policy';
import {
  clearCheckoutAddressDraft,
  loadCheckoutAddressDraft,
  saveCheckoutAddressDraft,
} from '../lib/checkoutDraft';
import {
  buildUpiUri,
  createTransactionRef,
  isValidUpiId,
  launchUpiIntentLink,
} from '../lib/upi';
import { SafeImage } from '../components/SafeImage';

interface CheckoutAddressPageProps {
  productId: string;
  initialSize?: string;
  initialQty?: number;
  initialCoupon?: string;
}

type PaymentFeedbackState =
  | 'idle'
  | 'creating_order'
  | 'launching'
  | 'verifying'
  | 'saving_order'
  | 'returned_unverified'
  | 'cancelled_or_failed'
  | 'no_app_detected'
  | 'error';

interface GatewayStatus {
  gatewayConfigured: boolean;
  gateway: string;
  keyId?: string | null;
  automaticVerificationEnabled: boolean;
}

interface RazorpayResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill?: { name?: string; email?: string; contact?: string };
  theme?: { color?: string };
  handler: (response: RazorpayResponse) => void;
  modal?: { ondismiss?: () => void };
}

interface RazorpayInstance {
  open: () => void;
  on: (event: string, cb: () => void) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => RazorpayInstance;
  }
}

function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);

  return new Promise((resolve) => {
    const existing = document.querySelector('script[data-razorpay-checkout="true"]') as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.Razorpay)));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.dataset.razorpayCheckout = 'true';
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export const CheckoutAddressPage: React.FC<CheckoutAddressPageProps> = ({
  productId,
  initialSize,
  initialQty = 1,
  initialCoupon = '',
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
  const [appliedCoupon, setAppliedCoupon] = useState<CouponDoc | null>(null);
  const [savedAddresses, setSavedAddresses] = useState<Address[]>([]);
  const [loading, setLoading] = useState(true);

  // Customer Address Fields (Page 2) — hydrated from sessionStorage draft so payment switches never wipe data
  const initialDraft = loadCheckoutAddressDraft(productId);
  const [fullName, setFullName] = useState(initialDraft?.fullName || '');
  const [phone, setPhone] = useState(initialDraft?.phone || '');
  const [alternatePhone, setAlternatePhone] = useState(initialDraft?.alternatePhone || '');
  const [houseStreet, setHouseStreet] = useState(initialDraft?.houseStreet || '');
  const [areaLocality, setAreaLocality] = useState(initialDraft?.areaLocality || '');
  const [city, setCity] = useState(initialDraft?.city || '');
  const [stateName, setStateName] = useState(initialDraft?.state || '');
  const [pinCode, setPinCode] = useState(initialDraft?.pinCode || '');
  const [landmark, setLandmark] = useState(initialDraft?.landmark || '');
  const [pinShippingOverride, setPinShippingOverride] = useState<number | undefined>(undefined);

  // Payment & validation state
  const [transactionRef, setTransactionRef] = useState(() => createTransactionRef());
  const [paymentFeedback, setPaymentFeedback] = useState<PaymentFeedbackState>('idle');
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [copiedField, setCopiedField] = useState<'upi' | 'amount' | 'txn' | null>(null);
  const [gatewayStatus, setGatewayStatus] = useState<GatewayStatus>({
    gatewayConfigured: false,
    gateway: 'none',
    keyId: null,
    automaticVerificationEnabled: false,
  });

  const waitingForUpiReturnRef = useRef(false);
  const appLeftPageRef = useRef(false);
  const quantity = Math.max(1, Math.min(20, initialQty));

  // Persist customer address draft in sessionStorage on every update
  useEffect(() => {
    saveCheckoutAddressDraft(productId, {
      fullName,
      phone,
      alternatePhone,
      houseStreet,
      areaLocality,
      city,
      state: stateName,
      pinCode,
      landmark,
    });
  }, [productId, fullName, phone, alternatePhone, houseStreet, areaLocality, city, stateName, pinCode, landmark]);

  // Check real server-side gateway availability
  useEffect(() => {
    let active = true;
    fetch('/api/payments/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: GatewayStatus | null) => {
        if (active && data && typeof data.gatewayConfigured === 'boolean') {
          setGatewayStatus(data);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  // Load product + optional coupon
  useEffect(() => {
    let active = true;
    const loadData = async () => {
      setLoading(true);
      try {
        const snap = await getDoc(doc(db, 'products', productId));
        if (snap.exists() && active) {
          setProduct({ id: snap.id, ...(snap.data() as Omit<Product, 'id'>) });
        }
        if (initialCoupon && active) {
          const cSnap = await getDoc(doc(db, 'coupons', initialCoupon.trim().toUpperCase()));
          if (cSnap.exists() && active) {
            const c = cSnap.data() as CouponDoc;
            const today = new Date().toISOString().slice(0, 10);
            if (
              c.active &&
              (!c.startDate || today >= c.startDate) &&
              (!c.expiryDate || today <= c.expiryDate) &&
              (c.usageLimit === 0 || c.usedCount < c.usageLimit)
            ) {
              setAppliedCoupon(c);
            }
          }
        }
      } catch (err) {
        if (active) setFormError(extractErrorMessage(err));
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadData();
    return () => {
      active = false;
    };
  }, [productId, initialCoupon]);

  // Pre-fill name/load saved addresses
  useEffect(() => {
    if (!user) return;
    setFullName((v) => v || user.displayName || '');
    const loadAddresses = async () => {
      try {
        const snap = await getDocs(query(collection(db, 'users', user.uid, 'addresses'), limit(10)));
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

  // Detect return from external UPI app (never marks order Paid or Confirmed automatically)
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden' && waitingForUpiReturnRef.current) {
        appLeftPageRef.current = true;
      }
      if (document.visibilityState === 'visible' && waitingForUpiReturnRef.current) {
        waitingForUpiReturnRef.current = false;
        appLeftPageRef.current = false;
        setPaymentFeedback('returned_unverified');
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  const selectedSize = (initialSize || product?.sizes?.[0] || 'Free Size').slice(0, 30);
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
  const policy = resolveProductPolicy(product);

  const configuredUpiId = (storeSettings.upiId || '').trim();
  const directUpiReady = Boolean(storeSettings.directUpiEnabled && isValidUpiId(configuredUpiId));
  const upiPayeeName = (storeSettings.upiPayeeName || 'MYNTRAZON').trim();
  const upiNote = (
    storeSettings.upiTransactionNote ||
    (product ? `Myntrazon ${product.title}` : 'Myntrazon Order Payment')
  ).slice(0, 80);

  const applySavedAddress = (addr: Address) => {
    setFullName(addr.fullName);
    setPhone(addr.phone.replace(/[^0-9]/g, '').slice(-10));
    setHouseStreet(addr.addressLine);
    setCity(addr.city);
    setStateName(addr.state);
    setPinCode(addr.pinCode);
    setFieldErrors({});
    showToast('Saved address applied.', 'neutral');
  };

  const validateAddress = (): boolean => {
    const errs: Record<string, string> = {};
    const cleanPhone = phone.replace(/[^0-9]/g, '');
    const cleanAlt = alternatePhone.replace(/[^0-9]/g, '');

    if (fullName.trim().length < 2) errs.fullName = 'Enter customer full name.';
    if (cleanPhone.length < 10 || cleanPhone.length > 12) errs.phone = 'Enter a valid 10-digit mobile number.';
    if (alternatePhone.trim() && (cleanAlt.length < 10 || cleanAlt.length > 12)) {
      errs.alternatePhone = 'Enter a valid 10-digit alternate number or leave blank.';
    }
    if (houseStreet.trim().length < 5) errs.houseStreet = 'Enter house number / street address.';
    if (areaLocality.trim().length < 2) errs.areaLocality = 'Enter area / locality.';
    if (city.trim().length < 2) errs.city = 'Enter city name.';
    if (stateName.trim().length < 2) errs.state = 'Enter state name.';
    if (!/^[0-9]{6}$/.test(pinCode.trim())) errs.pinCode = 'Enter a valid 6-digit PIN code.';

    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) {
      setFormError('Please fill all required delivery address fields correctly before clicking Pay Now.');
      return false;
    }
    setFormError('');
    return true;
  };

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

  const launchAndroidUpi = (refToUse: string) => {
    const uri = buildUpiUri({
      upiId: configuredUpiId,
      payeeName: upiPayeeName,
      amount: finalPayable,
      note: upiNote,
      transactionRef: refToUse,
      scheme: 'upi',
    });

    waitingForUpiReturnRef.current = true;
    appLeftPageRef.current = false;
    setPaymentFeedback('launching');

    // Never gate on isMobileDevice() / User-Agent — ensures Android Desktop Mode ON & OFF both trigger UPI App Chooser!
    const triggered = launchUpiIntentLink(uri);
    if (!triggered) {
      waitingForUpiReturnRef.current = false;
      setPaymentFeedback('no_app_detected');
      setFormError('Could not launch a UPI payment app from this browser.');
      return;
    }

    window.setTimeout(() => {
      if (!appLeftPageRef.current && document.visibilityState === 'visible') {
        waitingForUpiReturnRef.current = false;
        setPaymentFeedback('no_app_detected');
      }
    }, 2600);
  };

  const handlePayNow = async (e?: React.FormEvent, isRetry = false) => {
    if (e) e.preventDefault();
    if (!product) return;

    if (!user) {
      openAuthModal('Please sign in first to save your order and proceed with payment.');
      return;
    }
    if (!validateAddress()) {
      return;
    }
    if (outOfStock || finalPayable <= 0) {
      setFormError('Selected quantity is unavailable or payable amount is invalid.');
      return;
    }

    const activeTxRef = isRetry ? createTransactionRef() : transactionRef;
    if (isRetry) {
      setTransactionRef(activeTxRef);
    }

    const shippingPayload = {
      fullName: fullName.trim().slice(0, 120),
      phone: phone.replace(/[^0-9]/g, '').slice(0, 15),
      alternatePhone: alternatePhone.replace(/[^0-9]/g, '').slice(0, 15),
      houseStreet: houseStreet.trim().slice(0, 260),
      areaLocality: areaLocality.trim().slice(0, 140),
      city: city.trim().slice(0, 80),
      state: stateName.trim().slice(0, 80),
      pinCode: pinCode.trim().slice(0, 6),
      landmark: landmark.trim().slice(0, 140),
    };

    // Save address safely before payment launch
    saveCheckoutAddressDraft(productId, shippingPayload);

    // Path 1: Real server-side verified payment gateway (Razorpay — supports UPI apps on Android + Card/Netbanking/UPI QR on Desktop)
    if (gatewayStatus.automaticVerificationEnabled) {
      setPaymentFeedback('creating_order');
      try {
        const orderRes = await fetch('/api/payments/razorpay/create-order', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            amount: finalPayable,
            transactionRef: activeTxRef,
            shipping: shippingPayload,
          }),
        });
        const orderData = (await orderRes.json()) as {
          gatewayOrderId?: string;
          amount?: number;
          currency?: string;
          keyId?: string;
          error?: string;
        };

        if (!orderRes.ok || !orderData.gatewayOrderId || !orderData.keyId || !orderData.amount) {
          setPaymentFeedback('error');
          setFormError(orderData.error || 'Could not initiate payment gateway session.');
          return;
        }

        const loaded = await loadRazorpayScript();
        if (!loaded || !window.Razorpay) {
          setPaymentFeedback('error');
          setFormError('Unable to load payment gateway checkout. Please check your internet and retry.');
          return;
        }

        setPaymentFeedback('launching');
        const rzp = new window.Razorpay({
          key: orderData.keyId,
          amount: orderData.amount,
          currency: orderData.currency || 'INR',
          name: upiPayeeName,
          description: upiNote,
          order_id: orderData.gatewayOrderId,
          prefill: {
            name: shippingPayload.fullName,
            email: user.email || undefined,
            contact: shippingPayload.phone,
          },
          theme: { color: '#111827' },
          handler: (response) => {
            void (async () => {
              setPaymentFeedback('verifying');
              try {
                const verifyRes = await fetch('/api/payments/razorpay/verify', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    transactionRef: activeTxRef,
                    razorpay_order_id: response.razorpay_order_id,
                    razorpay_payment_id: response.razorpay_payment_id,
                    razorpay_signature: response.razorpay_signature,
                  }),
                });
                const verifyData = (await verifyRes.json()) as {
                  verified?: boolean;
                  sessionToken?: string;
                  paymentId?: string;
                  gatewayOrderId?: string;
                  error?: string;
                };

                if (!verifyRes.ok || !verifyData.verified || !verifyData.sessionToken || !verifyData.paymentId) {
                  setPaymentFeedback('error');
                  setFormError(
                    verifyData.error || 'Payment signature verification failed. Order was not marked Paid.'
                  );
                  return;
                }

                // Atomically consume verified session to prevent duplicate orders & duplicate payments
                setPaymentFeedback('saving_order');
                const newOrderId = createOrderId();
                const consumeRes = await fetch('/api/payments/session/consume', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    transactionRef: activeTxRef,
                    sessionToken: verifyData.sessionToken,
                    orderId: newOrderId,
                  }),
                });
                const consumeData = (await consumeRes.json()) as { ok?: boolean; error?: string };
                if (!consumeRes.ok || !consumeData.ok) {
                  setPaymentFeedback('error');
                  setFormError(consumeData.error || 'Duplicate order prevented.');
                  return;
                }

                const combinedAddressLine = [
                  shippingPayload.houseStreet,
                  shippingPayload.areaLocality,
                ]
                  .filter(Boolean)
                  .join(', ')
                  .slice(0, 400);

                try {
                  await setDoc(doc(db, 'orders', newOrderId), {
                    orderId: newOrderId,
                    userId: user.uid,
                    productId: product.id,
                    qrProductId: product.id,
                    productTitle: product.title.slice(0, 120),
                    productThumbnail: product.thumbnail.slice(0, 350000),
                    selectedSize,
                    quantity,
                    unitPrice: product.price,
                    shippingCharge,
                    discountAmount,
                    couponCode: appliedCoupon ? appliedCoupon.code : '',
                    totalAmount: finalPayable,
                    invoiceNumber: buildInvoiceNumber(newOrderId),
                    statusHistory: [
                      {
                        status: 'Payment Verification Pending',
                        date: new Date().toLocaleString('en-IN'),
                        note: `Gateway Payment Verified & Confirmed (${verifyData.paymentId})`,
                      },
                    ],
                    paymentMethod: 'UPI_INTENT',
                    transactionId: activeTxRef,
                    verifiedPaymentId: verifyData.paymentId,
                    gatewayOrderId: verifyData.gatewayOrderId || orderData.gatewayOrderId,
                    upiApp: 'UPI App',
                    utrNumber: '',
                    hasScreenshot: false,
                    returnAvailable: policy.returnAvailable,
                    returnDays: policy.returnDays,
                    replacementAvailable: policy.replacementAvailable,
                    replacementDays: policy.replacementDays,
                    policyConditions: policy.policyConditions,
                    status: 'Payment Verification Pending',
                    customerName: shippingPayload.fullName,
                    customerPhone: shippingPayload.phone,
                    alternatePhone: shippingPayload.alternatePhone,
                    customerEmail: (user.email || 'customer@myntrazon.in').slice(0, 150),
                    addressLine: combinedAddressLine,
                    areaLocality: shippingPayload.areaLocality,
                    city: shippingPayload.city,
                    state: shippingPayload.state,
                    pinCode: shippingPayload.pinCode,
                    landmark: shippingPayload.landmark,
                    adminNote: '',
                    createdAt: serverTimestamp(),
                    updatedAt: serverTimestamp(),
                  });

                  clearCheckoutAddressDraft(productId);
                  showToast('Payment verified! Order confirmed.', 'success');
                  navigate({
                    page: 'order-confirm',
                    productId: product.id,
                    txRef: activeTxRef,
                    sessionToken: verifyData.sessionToken,
                    orderId: newOrderId,
                    selectedSize,
                    quantity,
                    ...(appliedCoupon ? { couponCode: appliedCoupon.code } : {}),
                  });
                } catch (err) {
                  void fetch('/api/payments/session/release', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      transactionRef: activeTxRef,
                      sessionToken: verifyData.sessionToken,
                      orderId: newOrderId,
                    }),
                  }).catch(() => undefined);

                  setPaymentFeedback('error');
                  try {
                    handleFirestoreError(err, OperationType.CREATE, `orders/${newOrderId}`);
                  } catch (wrapped) {
                    setFormError(extractErrorMessage(wrapped));
                  }
                }
              } catch {
                setPaymentFeedback('error');
                setFormError('Network error during verification. Please do not pay again if amount was debited.');
              }
            })();
          },
          modal: {
            ondismiss: () => {
              setPaymentFeedback('cancelled_or_failed');
            },
          },
        });
        rzp.on('payment.failed', () => {
          setPaymentFeedback('cancelled_or_failed');
        });
        rzp.open();
      } catch (err) {
        setPaymentFeedback('error');
        setFormError(extractErrorMessage(err));
      }
      return;
    }

    // Path 2: Direct UPI Intent Deep Link (works on Android Desktop Mode ON & OFF)
    if (!directUpiReady) {
      setFormError('Merchant UPI ID is not configured yet. Please configure it in Admin Panel → Settings.');
      return;
    }
    launchAndroidUpi(activeTxRef);
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center text-sm text-zinc-500">
        Loading delivery address form...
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

  const isBusy =
    paymentFeedback === 'creating_order' ||
    paymentFeedback === 'verifying' ||
    paymentFeedback === 'saving_order';

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <button
        type="button"
        onClick={() =>
          navigate({
            page: 'checkout',
            productId: product.id,
            selectedSize,
            quantity,
            ...(appliedCoupon ? { couponCode: appliedCoupon.code } : {}),
          })
        }
        className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 hover:text-zinc-900 mb-6 cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        Back to Order Summary
      </button>

      {/* Step progress header */}
      <div className="pb-5 border-b border-zinc-200 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-600">
            Step 2 of 3 · Delivery &amp; Payment
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-zinc-900 mt-1">
            Customer Address
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Enter your delivery details below, review your Order Summary, and tap Pay Now to pay via UPI.
          </p>
        </div>
        <span className="text-xs font-semibold text-zinc-700 flex items-center gap-1.5 shrink-0">
          <ShieldCheck className="w-4 h-4 text-rose-600" />
          Address Saved Safely
        </span>
      </div>

      {!user && (
        <div className="mt-6 p-4 bg-zinc-50 border border-zinc-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-sm text-zinc-800">
            Please sign in so your verified payment, address, and order confirmation stay linked to your account.
          </p>
          <button
            type="button"
            onClick={() => openAuthModal('Sign in to continue to payment.')}
            className="px-5 py-2 bg-rose-600 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            Sign In / Register
          </button>
        </div>
      )}

      <form onSubmit={(e) => void handlePayNow(e, false)} className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-8 items-start">
        {/* Left: Customer Address Form */}
        <div className="lg:col-span-7 space-y-5">
          {savedAddresses.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-zinc-600">
                Saved Addresses
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {savedAddresses.map((addr) => (
                  <button
                    key={addr.id}
                    type="button"
                    onClick={() => applySavedAddress(addr)}
                    className="text-left p-3 border border-zinc-200 hover:border-zinc-900 bg-zinc-50 cursor-pointer"
                  >
                    <p className="text-xs font-semibold text-zinc-900">{addr.fullName}</p>
                    <p className="text-xs text-zinc-600 mt-0.5 line-clamp-2">
                      {addr.addressLine}, {addr.city}, {addr.state} — {addr.pinCode}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}

          <section className="border border-zinc-200 bg-white p-5 sm:p-6 space-y-4">
            <h2 className="text-sm font-semibold text-zinc-900 pb-3 border-b border-zinc-100 flex items-center gap-2">
              <MapPin className="w-4 h-4 text-rose-600" />
              Delivery Address Details
            </h2>

            <div>
              <label className="block text-xs font-semibold text-zinc-800 mb-1">
                Customer Full Name *
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Enter full name"
                className="w-full h-10 px-3 border border-zinc-300 text-sm focus:border-zinc-900 focus:outline-none"
              />
              {fieldErrors.fullName && <p className="text-[11px] text-rose-600 mt-1">{fieldErrors.fullName}</p>}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-800 mb-1">
                  Mobile Number *
                </label>
                <input
                  type="tel"
                  required
                  maxLength={12}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/[^0-9]/g, '').slice(0, 12))}
                  placeholder="10-digit mobile number"
                  className="w-full h-10 px-3 border border-zinc-300 text-sm tabular-nums focus:border-zinc-900 focus:outline-none"
                />
                {fieldErrors.phone && <p className="text-[11px] text-rose-600 mt-1">{fieldErrors.phone}</p>}
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-800 mb-1">
                  Alternate Mobile Number <span className="font-normal text-zinc-500">(Optional)</span>
                </label>
                <input
                  type="tel"
                  maxLength={12}
                  value={alternatePhone}
                  onChange={(e) => setAlternatePhone(e.target.value.replace(/[^0-9]/g, '').slice(0, 12))}
                  placeholder="Optional backup number"
                  className="w-full h-10 px-3 border border-zinc-300 text-sm tabular-nums focus:border-zinc-900 focus:outline-none"
                />
                {fieldErrors.alternatePhone && <p className="text-[11px] text-rose-600 mt-1">{fieldErrors.alternatePhone}</p>}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-800 mb-1">
                House Number / Street Address *
              </label>
              <textarea
                required
                rows={2}
                value={houseStreet}
                onChange={(e) => setHouseStreet(e.target.value)}
                placeholder="House/Flat No., Building, Street Name"
                className="w-full px-3 py-2 border border-zinc-300 text-sm focus:border-zinc-900 focus:outline-none"
              />
              {fieldErrors.houseStreet && <p className="text-[11px] text-rose-600 mt-1">{fieldErrors.houseStreet}</p>}
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-800 mb-1">
                Area / Locality *
              </label>
              <input
                type="text"
                required
                value={areaLocality}
                onChange={(e) => setAreaLocality(e.target.value)}
                placeholder="Colony, Sector, Village, or Locality"
                className="w-full h-10 px-3 border border-zinc-300 text-sm focus:border-zinc-900 focus:outline-none"
              />
              {fieldErrors.areaLocality && <p className="text-[11px] text-rose-600 mt-1">{fieldErrors.areaLocality}</p>}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-800 mb-1">
                  City *
                </label>
                <input
                  type="text"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="City"
                  className="w-full h-10 px-3 border border-zinc-300 text-sm focus:border-zinc-900 focus:outline-none"
                />
                {fieldErrors.city && <p className="text-[11px] text-rose-600 mt-1">{fieldErrors.city}</p>}
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-800 mb-1">
                  State *
                </label>
                <input
                  type="text"
                  required
                  value={stateName}
                  onChange={(e) => setStateName(e.target.value)}
                  placeholder="State"
                  className="w-full h-10 px-3 border border-zinc-300 text-sm focus:border-zinc-900 focus:outline-none"
                />
                {fieldErrors.state && <p className="text-[11px] text-rose-600 mt-1">{fieldErrors.state}</p>}
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-800 mb-1">
                  PIN Code *
                </label>
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={pinCode}
                  onChange={(e) => setPinCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                  placeholder="6-digit PIN"
                  className="w-full h-10 px-3 border border-zinc-300 text-sm tabular-nums focus:border-zinc-900 focus:outline-none"
                />
                {fieldErrors.pinCode && <p className="text-[11px] text-rose-600 mt-1">{fieldErrors.pinCode}</p>}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-800 mb-1">
                Landmark <span className="font-normal text-zinc-500">(Optional)</span>
              </label>
              <input
                type="text"
                value={landmark}
                onChange={(e) => setLandmark(e.target.value)}
                placeholder="Nearby temple, school, market, etc."
                className="w-full h-10 px-3 border border-zinc-300 text-sm focus:border-zinc-900 focus:outline-none"
              />
            </div>
          </section>
        </div>

        {/* Right / Below on mobile: Order Summary + UPI Payment Details + ONLY ONE Black Pay Now Button */}
        <aside className="lg:col-span-5 lg:sticky lg:top-24 space-y-5">
          <div className="border border-zinc-200 p-5 bg-white space-y-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-900 pb-2 border-b border-zinc-100">
              Order Summary
            </h2>
            <div className="flex gap-3">
              <div className="w-14 aspect-[3/4] bg-zinc-100 shrink-0 overflow-hidden">
                <SafeImage src={product.thumbnail} alt={product.title} className="w-full h-full object-cover object-top" />
              </div>
              <div className="min-w-0 text-xs space-y-0.5">
                <h3 className="text-sm font-semibold text-zinc-900 line-clamp-2">{product.title}</h3>
                <p className="text-zinc-600 tabular-nums">Size: {selectedSize} · Qty: {quantity}</p>
              </div>
            </div>
            <div className="border-t border-zinc-100 pt-3 space-y-1.5 text-sm">
              <div className="flex justify-between text-zinc-600">
                <span>Product Price</span>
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
                  <span>Discount{appliedCoupon ? ` (${appliedCoupon.code})` : ''}</span>
                  <span className="tabular-nums">− {formatINR(discountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between pt-2.5 border-t border-zinc-200 font-semibold text-base text-zinc-900">
                <span>Final Payable Amount</span>
                <span className="tabular-nums">{formatINR(finalPayable)}</span>
              </div>
            </div>
          </div>

          <div className="border border-zinc-200 p-5 bg-white space-y-4">
            <div className="flex items-center gap-2 text-zinc-900">
              <Smartphone className="w-4 h-4 text-zinc-900" />
              <h2 className="text-sm font-semibold uppercase tracking-wide">
                UPI Payment
              </h2>
            </div>

            {directUpiReady || gatewayStatus.automaticVerificationEnabled ? (
              <>
                <div className="bg-zinc-50 border border-zinc-200 p-3 space-y-2 text-xs">
                  {directUpiReady && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-zinc-500">Merchant UPI ID</span>
                      <button
                        type="button"
                        onClick={() => void handleCopyText(configuredUpiId, 'upi', 'UPI ID')}
                        className="inline-flex items-center gap-1.5 font-mono font-semibold text-zinc-900 hover:text-rose-600 cursor-pointer"
                      >
                        <span className="truncate max-w-[170px]">{configuredUpiId}</span>
                        {copiedField === 'upi' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-500">Exact Payable</span>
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

                {formError && (
                  <div className="p-3 bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{formError}</span>
                  </div>
                )}

                {/* ONLY ONE Black Pay Now Button on Page 2 */}
                <button
                  type="submit"
                  disabled={outOfStock || finalPayable <= 0 || isBusy}
                  className="w-full h-12 bg-black hover:bg-zinc-900 text-white text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {paymentFeedback === 'creating_order'
                    ? 'Starting Secure Payment...'
                    : paymentFeedback === 'verifying'
                    ? 'Verifying Payment...'
                    : paymentFeedback === 'saving_order'
                    ? 'Confirming Order...'
                    : 'Pay Now'}
                </button>

                {paymentFeedback === 'launching' && (
                  <div className="p-3 bg-zinc-50 border border-zinc-200 text-xs text-zinc-700 leading-relaxed">
                    Opening your UPI app chooser (Google Pay, PhonePe, Paytm, BHIM) with Merchant UPI ID, exact amount ({formatINR(finalPayable)}), and reference pre-filled...
                  </div>
                )}

                {paymentFeedback === 'returned_unverified' && (
                  <div className="p-3 bg-blue-50 border border-blue-200 text-xs text-blue-900 space-y-2 leading-relaxed">
                    <p>
                      Returned from UPI app. <strong>Your order has not been marked Paid or Confirmed</strong> because server-side payment verification is pending.
                    </p>
                    {!gatewayStatus.automaticVerificationEnabled && (
                      <p className="text-blue-800">
                        Automatic server-side verification requires configuring Razorpay gateway keys on this server. Your address is safely preserved here.
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={() => void handlePayNow(undefined, true)}
                      className="inline-flex items-center gap-1.5 font-semibold underline underline-offset-2 text-blue-950 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Retry Payment
                    </button>
                  </div>
                )}

                {paymentFeedback === 'cancelled_or_failed' && (
                  <div className="p-3 bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-2 leading-relaxed">
                    <p>
                      Payment was cancelled or failed. Your order was <strong>not</strong> marked Paid or Confirmed, and your address is safely preserved.
                    </p>
                    <button
                      type="button"
                      onClick={() => void handlePayNow(undefined, true)}
                      className="inline-flex items-center gap-1.5 font-semibold text-rose-900 underline underline-offset-2 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Retry Payment
                    </button>
                  </div>
                )}

                {paymentFeedback === 'no_app_detected' && (
                  <div className="p-3 bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2 leading-relaxed">
                    <p>
                      No UPI app opened on this device/browser. On Android, install Google Pay, PhonePe, Paytm, or BHIM and allow external apps. On Desktop/Laptop, pay <strong>{formatINR(finalPayable)}</strong> to <strong>{configuredUpiId}</strong> with reference <strong>{transactionRef}</strong> (full gateway checkout activates automatically once Razorpay keys are set).
                    </p>
                    <button
                      type="button"
                      onClick={() => void handlePayNow(undefined, true)}
                      className="inline-flex items-center gap-1.5 font-semibold text-amber-950 underline underline-offset-2 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Retry Payment
                    </button>
                  </div>
                )}
              </>
            ) : (
              <div className="p-4 bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
                Direct UPI Payment is not configured yet. Please enable Direct UPI and save a valid Merchant UPI ID in <strong>Admin Panel → Settings</strong>.
              </div>
            )}
          </div>
        </aside>
      </form>
    </div>
  );
};
