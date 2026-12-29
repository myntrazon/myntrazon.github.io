import React, { useState } from 'react';
import { CheckCircle2, Circle, Download, Search, XCircle } from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useStore } from '../context/StoreContext';
import { Order, OrderStatus } from '../types';
import { downloadOrderInvoicePdf } from '../lib/invoice';
import { formatINR } from '../lib/media';

const TIMELINE_STEPS: OrderStatus[] = [
  'Payment Verification Pending',
  'Payment Verified',
  'Order Confirmed',
  'Processing',
  'Shipped',
  'Out for Delivery',
  'Delivered',
];

const RETURN_STEPS: OrderStatus[] = [
  'Return Requested',
  'Return Approved',
  'Refund Processing',
  'Refunded',
];

export const OrderTimeline: React.FC<{ order: Order }> = ({ order }) => {
  const isCancelledOrRejected = order.status === 'Cancelled' || order.status === 'Payment Rejected';
  const isReturnFlow = RETURN_STEPS.includes(order.status);
  const steps = isReturnFlow ? [...TIMELINE_STEPS, ...RETURN_STEPS] : TIMELINE_STEPS;
  const activeIdx = steps.indexOf(order.status);

  if (isCancelledOrRejected) {
    return (
      <div className="p-4 bg-rose-50 border border-rose-200 flex items-center gap-3 text-sm text-rose-800">
        <XCircle className="w-5 h-5 shrink-0" />
        <div>
          <p className="font-semibold">{order.status}</p>
          {order.adminNote && <p className="text-xs mt-0.5">{order.adminNote}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {steps.map((step, idx) => {
        const done = activeIdx >= idx;
        const current = activeIdx === idx;
        const hist = order.statusHistory?.find((h) => h.status === step);
        return (
          <div key={step} className="flex items-start gap-3">
            <div className="mt-0.5 shrink-0">
              {done ? (
                <CheckCircle2 className={`w-4.5 h-4.5 ${current ? 'text-rose-600' : 'text-emerald-600'}`} />
              ) : (
                <Circle className="w-4.5 h-4.5 text-zinc-300" />
              )}
            </div>
            <div className="flex-1 min-w-0 pb-1">
              <p className={`text-sm leading-tight ${done ? 'font-semibold text-zinc-900' : 'text-zinc-400'}`}>
                {step}
              </p>
              {hist?.date && (
                <p className="text-[11px] text-zinc-500 mt-0.5">{hist.date}</p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};

export const TrackOrderPage: React.FC = () => {
  const { user, openAuthModal, storeSettings, showToast } = useStore();
  const [orderIdInput, setOrderIdInput] = useState('');
  const [emailInput, setEmailInput] = useState(user?.email || '');
  const [loading, setLoading] = useState(false);
  const [foundOrder, setFoundOrder] = useState<Order | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setFoundOrder(null);

    if (!user) {
      openAuthModal('Sign in with the email used on your order to view protected tracking details.');
      return;
    }

    const cleanId = orderIdInput.trim().toUpperCase();
    const cleanEmail = emailInput.trim().toLowerCase();
    if (!cleanId || !cleanEmail) {
      setErrorMsg('Please enter both your Order ID and registered email address.');
      return;
    }

    setLoading(true);
    try {
      const snap = await getDoc(doc(db, 'orders', cleanId));
      if (!snap.exists()) {
        setErrorMsg('No order found with that Order ID.');
        return;
      }
      const order = snap.data() as Order;
      if (order.customerEmail.toLowerCase() !== cleanEmail) {
        setErrorMsg('The email address does not match this Order ID.');
        return;
      }
      setFoundOrder(order);
    } catch {
      setErrorMsg('Could not access this order. Make sure you are signed in with the account that placed it.');
    } finally {
      setLoading(false);
    }
  };

  const canInvoice =
    foundOrder &&
    !['Payment Verification Pending', 'Payment Rejected', 'Cancelled'].includes(foundOrder.status);

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="text-center mb-8">
        <p className="text-xs font-semibold uppercase tracking-wider text-rose-600">Order Tracking</p>
        <h1 className="mt-1 font-display text-3xl font-semibold text-zinc-900">
          Track Your Myntrazon Order
        </h1>
        <p className="mt-2 text-sm text-zinc-600">
          Enter your unique Order ID and registered email address to view live payment verification and shipping progress.
        </p>
      </div>

      <form onSubmit={handleTrack} className="border border-zinc-200 bg-zinc-50 p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-zinc-900 mb-1">Order ID</label>
            <input
              type="text"
              required
              value={orderIdInput}
              onChange={(e) => setOrderIdInput(e.target.value)}
              placeholder="e.g. MZN-2026-XXXXX"
              className="w-full h-10 px-3 bg-white border border-zinc-300 text-sm font-mono uppercase focus:border-zinc-900 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-zinc-900 mb-1">Registered Email</label>
            <input
              type="email"
              required
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              placeholder="you@example.com"
              className="w-full h-10 px-3 bg-white border border-zinc-300 text-sm focus:border-zinc-900 focus:outline-none"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 px-6 h-10 bg-zinc-900 hover:bg-zinc-800 text-white text-sm font-semibold cursor-pointer"
        >
          <Search className="w-4 h-4" />
          {loading ? 'Searching...' : 'Track Order'}
        </button>
        {!user && (
          <p className="text-xs text-zinc-500">
            For customer privacy, you will be asked to sign in with your registered account before viewing order details.
          </p>
        )}
      </form>

      {errorMsg && (
        <div className="mt-5 p-4 bg-rose-50 border border-rose-200 text-sm text-rose-800">
          {errorMsg}
        </div>
      )}

      {foundOrder && (
        <div className="mt-8 border border-zinc-200 bg-white p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-zinc-200">
            <div>
              <p className="text-xs font-mono text-zinc-500">{foundOrder.orderId}</p>
              <h2 className="text-lg font-semibold text-zinc-900 mt-0.5">{foundOrder.productTitle}</h2>
              <p className="text-xs text-zinc-600 mt-0.5 tabular-nums">
                Size: {foundOrder.selectedSize} · Qty: {foundOrder.quantity} · Paid/Submitted: {formatINR(foundOrder.totalAmount)}
              </p>
            </div>
            {canInvoice && (
              <button
                type="button"
                onClick={() => {
                  downloadOrderInvoicePdf(foundOrder, storeSettings);
                  showToast('Invoice PDF downloaded.', 'success');
                }}
                className="inline-flex items-center gap-2 px-4 h-9 border border-zinc-900 text-xs font-semibold text-zinc-900 hover:bg-zinc-900 hover:text-white transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download Invoice PDF
              </button>
            )}
          </div>

          <OrderTimeline order={foundOrder} />

          {foundOrder.adminNote && (
            <div className="bg-zinc-50 border border-zinc-200 p-4 text-xs text-zinc-700">
              <strong>Latest Store Update:</strong> {foundOrder.adminNote}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
