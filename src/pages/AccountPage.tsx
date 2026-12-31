import React, { useEffect, useMemo, useState } from 'react';
import {
  Download,
  Eye,
  LogOut,
  MapPin,
  Package,
  RefreshCw,
  RotateCcw,
  Trash2,
  Truck,
  Upload,
  User,
  X,
} from 'lucide-react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useStore } from '../context/StoreContext';
import { Address, Order, Product, RETURN_REASONS, ReturnReason, ReturnRequestDoc } from '../types';
import { compressImageFile, extractErrorMessage, formatINR } from '../lib/media';
import { downloadOrderInvoicePdf } from '../lib/invoice';
import { evaluatePolicyWindow, resolveOrderPolicy } from '../lib/policy';
import { SafeImage } from '../components/SafeImage';
import { OrderTimeline } from './TrackOrderPage';

export const AccountPage: React.FC = () => {
  const { user, authReady, products, route, storeSettings, logout, openAuthModal, navigate, showToast } = useStore();
  const initialTab = route.page === 'account' ? route.tab || 'orders' : 'orders';
  const [tab, setTab] = useState<'orders' | 'returns' | 'addresses' | 'profile'>(initialTab);

  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [expandedDetailsOrderId, setExpandedDetailsOrderId] = useState<string>('');
  const [expandedTrackOrderId, setExpandedTrackOrderId] = useState<string>('');
  const [returns, setReturns] = useState<ReturnRequestDoc[]>([]);
  const [addresses, setAddresses] = useState<Address[]>([]);

  // Return / Replacement request modal
  const [requestOrder, setRequestOrder] = useState<Order | null>(null);
  const [requestType, setRequestType] = useState<'return' | 'replacement'>('return');
  const [retReason, setRetReason] = useState<ReturnReason>('Size Issue');
  const [retDesc, setRetDesc] = useState('');
  const [retPhotos, setRetPhotos] = useState<string[]>([]);
  const [retSubmitting, setRetSubmitting] = useState(false);

  // Address form
  const [addrOpen, setAddrOpen] = useState(false);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [savingAddr, setSavingAddr] = useState(false);

  // Profile edit
  const [displayName, setDisplayName] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const productsById = useMemo(() => {
    const map: Record<string, Product> = {};
    products.forEach((p) => {
      map[p.id] = p;
    });
    return map;
  }, [products]);

  const requestsByOrderAndType = useMemo(() => {
    const map: Record<string, ReturnRequestDoc> = {};
    returns.forEach((r) => {
      const kind = r.requestType === 'replacement' ? 'replacement' : 'return';
      map[`${r.orderId}::${kind}`] = r;
    });
    return map;
  }, [returns]);

  useEffect(() => {
    if (route.page === 'account' && route.tab) setTab(route.tab);
  }, [route]);

  useEffect(() => {
    if (!user) return;
    setDisplayName(user.displayName || '');
    setFullName((v) => v || user.displayName || '');
    setEmail((v) => v || user.email || '');
  }, [user]);

  useEffect(() => {
    if (!authReady || !user) return;
    setOrdersLoading(true);
    const unsubOrders = onSnapshot(
      query(collection(db, 'orders'), where('userId', '==', user.uid), limit(50)),
      (snap) => {
        setOrders(
          snap.docs
            .map((d) => d.data() as Order)
            .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
        );
        setOrdersLoading(false);
      },
      (error) => {
        setOrdersLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'orders');
      }
    );

    const unsubReturns = onSnapshot(
      query(collection(db, 'return_requests'), where('userId', '==', user.uid), limit(40)),
      (snap) => {
        setReturns(
          snap.docs
            .map((d) => d.data() as ReturnRequestDoc)
            .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
        );
      },
      () => undefined
    );

    const unsubAddr = onSnapshot(
      query(collection(db, 'users', user.uid, 'addresses'), limit(15)),
      (snap) => {
        setAddresses(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Address, 'id'>) })));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, `users/${user.uid}/addresses`);
      }
    );

    return () => {
      unsubOrders();
      unsubReturns();
      unsubAddr();
    };
  }, [authReady, user]);

  if (!user) {
    return (
      <div className="max-w-lg mx-auto px-4 py-24 text-center">
        <User className="w-10 h-10 text-zinc-300 mx-auto mb-4" />
        <h1 className="font-display text-2xl font-semibold text-zinc-900">Your Account</h1>
        <p className="mt-2 text-sm text-zinc-600">
          Sign in to track orders, download invoices, request returns or replacements, and manage saved addresses.
        </p>
        <button
          type="button"
          onClick={() => openAuthModal('Sign in to access your account.')}
          className="mt-6 px-6 py-3 bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold cursor-pointer"
        >
          Sign In / Register
        </button>
      </div>
    );
  }

  const cancelPendingOrder = async (order: Order) => {
    if (order.status !== 'Payment Verification Pending') return;
    try {
      await updateDoc(doc(db, 'orders', order.orderId), {
        status: 'Cancelled',
        updatedAt: serverTimestamp(),
      });
      showToast(`Order ${order.orderId} cancelled.`, 'neutral');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const openPolicyRequestModal = (order: Order, type: 'return' | 'replacement') => {
    setRequestOrder(order);
    setRequestType(type);
    setRetReason(type === 'replacement' ? 'Size Issue' : 'Wrong Product Received');
    setRetDesc('');
    setRetPhotos([]);
  };

  const handleReturnPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, Math.max(0, 3 - retPhotos.length));
    if (!files.length) return;
    try {
      const compressed = await Promise.all(
        files.map((f) => compressImageFile(f, { maxWidth: 640, maxHeight: 640, quality: 0.72, maxChars: 140000 }))
      );
      setRetPhotos((prev) => [...prev, ...compressed].slice(0, 3));
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const submitPolicyRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requestOrder || !user) return;
    if (retDesc.trim().length < 5) {
      showToast('Please describe the issue briefly.', 'error');
      return;
    }

    const prefix = requestType === 'replacement' ? 'REP' : 'RET';
    const requestId = `${prefix}-${requestOrder.orderId.replace(/^MZN-/, '')}`;
    setRetSubmitting(true);
    try {
      await setDoc(doc(db, 'return_requests', requestId), {
        requestId,
        orderId: requestOrder.orderId,
        productId: requestOrder.productId,
        productTitle: requestOrder.productTitle,
        userId: user.uid,
        customerName: requestOrder.customerName,
        customerEmail: requestOrder.customerEmail,
        refundAmount: requestOrder.totalAmount,
        requestType,
        reason: retReason,
        description: retDesc.trim().slice(0, 1500),
        photos: retPhotos.slice(0, 3),
        returnStatus: 'Return Requested',
        refundStatus: 'Refund Requested',
        adminNote: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (requestOrder.status === 'Delivered') {
        await updateDoc(doc(db, 'orders', requestOrder.orderId), {
          status: 'Return Requested',
          updatedAt: serverTimestamp(),
        });
      }
      setRequestOrder(null);
      setRetDesc('');
      setRetPhotos([]);
      setTab('returns');
      showToast(
        requestType === 'replacement'
          ? 'Replacement request submitted for review.'
          : 'Return request submitted for review.',
        'success'
      );
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setRetSubmitting(false);
    }
  };

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^[0-9]{6}$/.test(pinCode.trim())) {
      showToast('Enter a valid 6-digit PIN code.', 'error');
      return;
    }
    setSavingAddr(true);
    try {
      await addDoc(collection(db, 'users', user.uid, 'addresses'), {
        fullName: fullName.trim().slice(0, 120),
        phone: phone.trim().slice(0, 20),
        email: email.trim().slice(0, 150),
        addressLine: addressLine.trim().slice(0, 400),
        city: city.trim().slice(0, 80),
        state: stateName.trim().slice(0, 80),
        pinCode: pinCode.trim(),
        createdAt: serverTimestamp(),
      });
      setAddrOpen(false);
      setAddressLine('');
      setCity('');
      setStateName('');
      setPinCode('');
      showToast('Delivery address saved.', 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSavingAddr(false);
    }
  };

  const handleDeleteAddress = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'addresses', id));
      showToast('Address removed.', 'neutral');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (displayName.trim().length < 2) return;
    setSavingProfile(true);
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        displayName: displayName.trim().slice(0, 100),
        photoURL: (user.photoURL || '').slice(0, 500),
        updatedAt: serverTimestamp(),
      });
      showToast('Profile updated.', 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const statusTone = (status: Order['status']) => {
    if (['Delivered', 'Payment Verified', 'Order Confirmed', 'Refunded'].includes(status)) {
      return 'text-emerald-700';
    }
    if (['Payment Rejected', 'Cancelled'].includes(status)) {
      return 'text-rose-700';
    }
    return 'text-amber-700';
  };

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-zinc-200">
        <div>
          <p className="text-xs text-zinc-500">Customer Account</p>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-zinc-900 mt-1">
            Hello, {user.displayName || user.email?.split('@')[0]}
          </h1>
          <p className="text-xs text-zinc-500 mt-0.5">{user.email}</p>
        </div>

        <button
          type="button"
          onClick={() => void logout()}
          className="inline-flex items-center gap-2 px-4 h-9 border border-zinc-300 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 self-start sm:self-auto cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>

      {/* Tabs */}
      <div className="flex gap-6 border-b border-zinc-200 mt-6 mb-8 overflow-x-auto">
        {[
          { id: 'orders', label: `My Orders (${orders.length})`, icon: Package },
          { id: 'returns', label: `Returns & Replacements (${returns.length})`, icon: RotateCcw },
          { id: 'addresses', label: `Addresses (${addresses.length})`, icon: MapPin },
          { id: 'profile', label: 'Profile', icon: User },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id as typeof tab)}
            className={`pb-3 text-sm font-semibold flex items-center gap-2 border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
              tab === item.id
                ? 'border-rose-600 text-zinc-900'
                : 'border-transparent text-zinc-500 hover:text-zinc-900'
            }`}
          >
            <item.icon className="w-4 h-4" />
            {item.label}
          </button>
        ))}
      </div>

      {/* Orders Tab */}
      {tab === 'orders' && (
        <div className="space-y-4">
          {ordersLoading ? (
            <p className="text-sm text-zinc-500 py-8">Loading your orders...</p>
          ) : orders.length === 0 ? (
            <div className="border border-zinc-200 bg-zinc-50 p-10 text-center">
              <p className="text-sm font-medium text-zinc-900">No orders yet</p>
              <button
                type="button"
                onClick={() => navigate({ page: 'catalog', category: 'ALL' })}
                className="mt-4 px-5 py-2.5 bg-zinc-900 text-white text-xs font-semibold cursor-pointer"
              >
                Start Shopping
              </button>
            </div>
          ) : (
            orders.map((order) => {
              const showDetails = expandedDetailsOrderId === order.orderId;
              const showTrack = expandedTrackOrderId === order.orderId;
              const invoiceReady = !['Payment Verification Pending', 'Payment Rejected', 'Cancelled'].includes(order.status);

              const policy = resolveOrderPolicy(order, productsById[order.productId]);
              const existingReturn = requestsByOrderAndType[`${order.orderId}::return`];
              const existingReplacement = requestsByOrderAndType[`${order.orderId}::replacement`];

              const returnWindow = evaluatePolicyWindow(order, policy.returnAvailable, policy.returnDays, 'return');
              const replaceWindow = evaluatePolicyWindow(order, policy.replacementAvailable, policy.replacementDays, 'replacement');

              const canReturn = returnWindow.eligible && !existingReturn;
              const canReplace = replaceWindow.eligible && !existingReplacement;

              const returnHint = existingReturn
                ? `Return: ${existingReturn.returnStatus}`
                : returnWindow.reason;
              const replaceHint = existingReplacement
                ? `Replacement: ${existingReplacement.returnStatus}`
                : replaceWindow.reason;

              return (
                <div key={order.orderId} className="border border-zinc-200 bg-white p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-zinc-100">
                    <div className="text-xs text-zinc-500 flex flex-wrap items-center gap-x-2">
                      <span className="font-mono font-semibold text-zinc-900">{order.orderId}</span>
                      <span>·</span>
                      <span>{order.createdAt?.toDate ? order.createdAt.toDate().toLocaleDateString('en-IN') : 'Recent'}</span>
                      <span>·</span>
                      <span>{order.paymentMethod === 'UPI_INTENT' ? 'Direct UPI' : 'Online UPI'}</span>
                    </div>
                    <span className={`text-xs font-semibold ${statusTone(order.status)}`}>
                      {order.status}
                    </span>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-4">
                    <div className="w-20 aspect-[3/4] bg-zinc-100 shrink-0 overflow-hidden">
                      <SafeImage src={order.productThumbnail} alt={order.productTitle} className="w-full h-full object-cover object-top" />
                    </div>
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <h3 className="text-sm font-semibold text-zinc-900">{order.productTitle}</h3>
                      <p className="text-xs text-zinc-600 tabular-nums">
                        Size: {order.selectedSize} · Qty: {order.quantity} · Total:{' '}
                        <strong className="text-zinc-900">{formatINR(order.totalAmount)}</strong>
                      </p>
                      {order.verifiedPaymentId && (
                        <p className="text-xs text-emerald-700 font-mono">
                          Payment ID: {order.verifiedPaymentId}
                        </p>
                      )}
                      {order.adminNote && (
                        <p className="text-xs bg-zinc-50 border border-zinc-200 p-2 text-zinc-700 mt-1">
                          <strong>Store Note:</strong> {order.adminNote}
                        </p>
                      )}

                      {/* 4 Required Order Actions under EVERY order */}
                      <div className="pt-2.5 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setExpandedDetailsOrderId(showDetails ? '' : order.orderId);
                            if (!showDetails) setExpandedTrackOrderId('');
                          }}
                          className={`inline-flex items-center gap-1.5 px-3 h-8 border text-xs font-semibold transition-colors cursor-pointer ${
                            showDetails
                              ? 'border-zinc-900 bg-zinc-900 text-white'
                              : 'border-zinc-300 text-zinc-800 hover:bg-zinc-50'
                          }`}
                        >
                          <Eye className="w-3.5 h-3.5" />
                          View Order Details
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setExpandedTrackOrderId(showTrack ? '' : order.orderId);
                            if (!showTrack) setExpandedDetailsOrderId('');
                          }}
                          className={`inline-flex items-center gap-1.5 px-3 h-8 border text-xs font-semibold transition-colors cursor-pointer ${
                            showTrack
                              ? 'border-zinc-900 bg-zinc-900 text-white'
                              : 'border-zinc-300 text-zinc-800 hover:bg-zinc-50'
                          }`}
                        >
                          <Truck className="w-3.5 h-3.5" />
                          Track Order
                        </button>

                        <button
                          type="button"
                          disabled={!canReturn}
                          title={returnHint}
                          onClick={() => openPolicyRequestModal(order, 'return')}
                          className="inline-flex items-center gap-1.5 px-3 h-8 border border-rose-300 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:border-zinc-200 disabled:bg-zinc-50 disabled:text-zinc-400 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Return Product
                        </button>

                        <button
                          type="button"
                          disabled={!canReplace}
                          title={replaceHint}
                          onClick={() => openPolicyRequestModal(order, 'replacement')}
                          className="inline-flex items-center gap-1.5 px-3 h-8 border border-zinc-900 text-xs font-semibold text-zinc-900 hover:bg-zinc-900 hover:text-white disabled:border-zinc-200 disabled:bg-zinc-50 disabled:text-zinc-400 disabled:hover:bg-zinc-50 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          Replace Product
                        </button>

                        {invoiceReady && (
                          <button
                            type="button"
                            onClick={() => {
                              downloadOrderInvoicePdf(order, storeSettings);
                              showToast('Invoice PDF downloaded.', 'success');
                            }}
                            className="inline-flex items-center gap-1.5 px-3 h-8 border border-zinc-300 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Invoice PDF
                          </button>
                        )}

                        {order.status === 'Payment Verification Pending' && (
                          <button
                            type="button"
                            onClick={() => void cancelPendingOrder(order)}
                            className="px-2.5 h-8 text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
                          >
                            Cancel Order
                          </button>
                        )}
                      </div>

                      {/* Policy / Window Status Hints */}
                      <p className="text-[11px] text-zinc-500 pt-1">
                        {returnHint} · {replaceHint}
                      </p>
                    </div>
                  </div>

                  {/* Expanded View Order Details Panel */}
                  {showDetails && (
                    <div className="pt-4 border-t border-zinc-100 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                      <div className="bg-zinc-50 border border-zinc-200 p-4 space-y-1 text-zinc-700">
                        <p className="font-semibold text-zinc-900 uppercase tracking-wider text-[11px] mb-1.5">
                          Shipping &amp; Payment Details
                        </p>
                        <p>
                          {order.customerName} · {order.customerPhone}
                          {order.alternatePhone ? ` / ${order.alternatePhone}` : ''}
                        </p>
                        <p>{order.customerEmail}</p>
                        <p>
                          {order.addressLine}
                          {order.areaLocality && !order.addressLine.toLowerCase().includes(order.areaLocality.toLowerCase())
                            ? `, ${order.areaLocality}`
                            : ''}
                          , {order.city}, {order.state} — {order.pinCode}
                        </p>
                        {order.landmark && (
                          <p className="text-zinc-600">Landmark: {order.landmark}</p>
                        )}
                        <div className="pt-2 border-t border-zinc-200 mt-2 space-y-1">
                          <p className="tabular-nums">Item Price: {formatINR(order.unitPrice * order.quantity)}</p>
                          {(order.shippingCharge ?? 0) > 0 && (
                            <p className="tabular-nums">Shipping: {formatINR(order.shippingCharge || 0)}</p>
                          )}
                          {(order.discountAmount ?? 0) > 0 && (
                            <p className="text-emerald-700 tabular-nums">
                              Discount{order.couponCode ? ` (${order.couponCode})` : ''}: −{formatINR(order.discountAmount || 0)}
                            </p>
                          )}
                          <p className="font-semibold text-zinc-900 tabular-nums">
                            Total Paid: {formatINR(order.totalAmount)}
                          </p>
                          {order.transactionId && (
                            <p className="font-mono text-[11px] text-zinc-600">TXN Ref: {order.transactionId}</p>
                          )}
                          {order.verifiedPaymentId && (
                            <p className="text-[11px] text-emerald-700 font-semibold font-mono">
                              Gateway Paid · ID: {order.verifiedPaymentId}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="bg-zinc-50 border border-zinc-200 p-4 space-y-2 text-zinc-700">
                        <p className="font-semibold text-zinc-900 uppercase tracking-wider text-[11px]">
                          Product Return &amp; Replacement Policy
                        </p>
                        <p className="flex items-center gap-1.5">
                          <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            <strong>Return:</strong>{' '}
                            {policy.returnAvailable ? `${policy.returnDays} Days Return Available` : 'Not Available'}
                          </span>
                        </p>
                        <p className="flex items-center gap-1.5">
                          <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            <strong>Replacement:</strong>{' '}
                            {policy.replacementAvailable ? `${policy.replacementDays} Days Replacement Available` : 'Not Available'}
                          </span>
                        </p>
                        {policy.policyConditions && (
                          <p className="text-zinc-600 leading-relaxed pt-1 border-t border-zinc-200">
                            <strong>Conditions:</strong> {policy.policyConditions}
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Expanded Track Order Panel */}
                  {showTrack && (
                    <div className="pt-4 border-t border-zinc-100">
                      <OrderTimeline order={order} />
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Returns & Replacements Tab */}
      {tab === 'returns' && (
        <div className="space-y-4">
          {returns.length === 0 ? (
            <div className="border border-zinc-200 bg-zinc-50 p-10 text-center text-sm text-zinc-600">
              No return or replacement requests yet. Return and replacement eligibility depends on each product&apos;s individual policy after delivery.
            </div>
          ) : (
            returns.map((r) => {
              const isReplacement = r.requestType === 'replacement';
              return (
                <div key={r.requestId} className="border border-zinc-200 bg-white p-5 space-y-2 text-sm">
                  <div className="flex flex-wrap justify-between gap-2 pb-2 border-b border-zinc-100">
                    <span className="font-mono text-xs font-semibold text-zinc-900">
                      {r.requestId} · Order {r.orderId} · {isReplacement ? 'REPLACEMENT' : 'RETURN'}
                    </span>
                    <span className="text-xs font-semibold text-rose-600">
                      {r.returnStatus} · {r.refundStatus}
                    </span>
                  </div>
                  <p className="font-semibold text-zinc-900">{r.productTitle}</p>
                  <p className="text-xs text-zinc-600">
                    Reason: {r.reason}
                    {!isReplacement && (
                      <> · Refund Amount: <strong className="tabular-nums">{formatINR(r.refundAmount)}</strong></>
                    )}
                  </p>
                  <p className="text-xs text-zinc-700">{r.description}</p>
                  {r.adminNote && (
                    <p className="text-xs bg-zinc-50 border border-zinc-200 p-2 text-zinc-700">
                      <strong>Admin Note:</strong> {r.adminNote}
                    </p>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Addresses Tab */}
      {tab === 'addresses' && (
        <div className="space-y-5">
          <div className="flex justify-between items-center">
            <p className="text-sm text-zinc-600">Manage saved delivery addresses.</p>
            <button
              type="button"
              onClick={() => setAddrOpen((o) => !o)}
              className="px-4 h-9 bg-zinc-900 text-white text-xs font-semibold cursor-pointer"
            >
              {addrOpen ? 'Close' : 'Add New Address'}
            </button>
          </div>
          {addrOpen && (
            <form onSubmit={handleSaveAddress} className="border border-zinc-200 p-5 space-y-4 bg-zinc-50">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <input required placeholder="Full Name" value={fullName} onChange={(e) => setFullName(e.target.value)} className="h-10 px-3 bg-white border border-zinc-300 text-sm" />
                <input required placeholder="Mobile Number" value={phone} onChange={(e) => setPhone(e.target.value)} className="h-10 px-3 bg-white border border-zinc-300 text-sm" />
              </div>
              <input required type="email" placeholder="Email Address" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full h-10 px-3 bg-white border border-zinc-300 text-sm" />
              <textarea required rows={2} placeholder="Complete Delivery Address" value={addressLine} onChange={(e) => setAddressLine(e.target.value)} className="w-full px-3 py-2 bg-white border border-zinc-300 text-sm" />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <input required placeholder="City" value={city} onChange={(e) => setCity(e.target.value)} className="h-10 px-3 bg-white border border-zinc-300 text-sm" />
                <input required placeholder="State" value={stateName} onChange={(e) => setStateName(e.target.value)} className="h-10 px-3 bg-white border border-zinc-300 text-sm" />
                <input required maxLength={6} placeholder="PIN Code" value={pinCode} onChange={(e) => setPinCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))} className="h-10 px-3 bg-white border border-zinc-300 text-sm tabular-nums" />
              </div>
              <button type="submit" disabled={savingAddr} className="px-6 h-10 bg-rose-600 text-white text-xs font-semibold cursor-pointer">
                {savingAddr ? 'Saving...' : 'Save Address'}
              </button>
            </form>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {addresses.map((addr) => (
              <div key={addr.id} className="border border-zinc-200 p-5 bg-white flex justify-between gap-3">
                <div className="text-sm">
                  <p className="font-semibold text-zinc-900">{addr.fullName}</p>
                  <p className="text-xs text-zinc-600 mt-1">{addr.addressLine}, {addr.city}, {addr.state} — {addr.pinCode}</p>
                  <p className="text-xs text-zinc-500 mt-1">{addr.phone} · {addr.email}</p>
                </div>
                <button type="button" onClick={() => void handleDeleteAddress(addr.id)} className="text-zinc-400 hover:text-rose-600 self-start p-1 cursor-pointer" aria-label="Delete address">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Profile Tab */}
      {tab === 'profile' && (
        <form onSubmit={handleUpdateProfile} className="max-w-md border border-zinc-200 p-6 space-y-4">
          <input type="text" required value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="w-full h-10 px-3 border border-zinc-300 text-sm" />
          <input type="email" disabled value={user.email || ''} className="w-full h-10 px-3 border border-zinc-200 bg-zinc-50 text-sm text-zinc-500" />
          <button type="submit" disabled={savingProfile} className="px-6 h-10 bg-zinc-900 text-white text-xs font-semibold cursor-pointer">
            {savingProfile ? 'Saving...' : 'Save Changes'}
          </button>
        </form>
      )}

      {/* Return / Replacement Request Modal */}
      {requestOrder && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={submitPolicyRequest} className="bg-white w-full max-w-md border border-zinc-200 shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-semibold text-zinc-900">
                {requestType === 'replacement' ? 'Replace Product' : 'Return Product'}
              </h2>
              <button type="button" onClick={() => setRequestOrder(null)} className="p-1 text-zinc-500 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-zinc-600">
              {requestOrder.productTitle} · Order {requestOrder.orderId} ({formatINR(requestOrder.totalAmount)})
            </p>
            <div>
              <label className="block text-xs font-semibold text-zinc-900 mb-1">
                {requestType === 'replacement' ? 'Replacement Reason' : 'Return Reason'}
              </label>
              <select
                value={retReason}
                onChange={(e) => setRetReason(e.target.value as ReturnReason)}
                className="w-full h-10 px-3 border border-zinc-300 text-sm bg-white"
              >
                {RETURN_REASONS.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </div>
            <textarea
              required
              rows={3}
              placeholder={
                requestType === 'replacement'
                  ? 'Describe the issue or replacement size/item needed...'
                  : 'Describe the issue for return...'
              }
              value={retDesc}
              onChange={(e) => setRetDesc(e.target.value)}
              className="w-full px-3 py-2 border border-zinc-300 text-sm"
            />
            <div className="flex items-center gap-2 flex-wrap">
              <label className="inline-flex items-center gap-1.5 px-3 h-9 border border-zinc-300 text-xs font-medium cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                Upload Photos ({retPhotos.length}/3)
                <input type="file" accept="image/*" multiple onChange={handleReturnPhotos} className="hidden" />
              </label>
              {retPhotos.map((p, i) => (
                <img key={i} src={p} alt="Request proof" className="w-9 h-9 object-cover border" />
              ))}
            </div>
            <button
              type="submit"
              disabled={retSubmitting}
              className="w-full h-10 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
            >
              {retSubmitting
                ? 'Submitting...'
                : requestType === 'replacement'
                ? 'Submit Replacement Request'
                : 'Submit Return Request'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
