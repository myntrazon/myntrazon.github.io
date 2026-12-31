import React, { useMemo, useState } from 'react';
import { CheckCircle2, Download, Eye, Search, X, XCircle } from 'lucide-react';
import { deleteDoc, doc, getDoc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { ALL_ORDER_STATUSES, InventoryDoc, Order, OrderStatus, StatusHistoryEntry } from '../../types';
import { extractErrorMessage, formatINR } from '../../lib/media';
import { normalizeUtrKey } from '../../lib/upi';
import { useStore } from '../../context/StoreContext';
import { SafeImage } from '../../components/SafeImage';
import { downloadOrderInvoicePdf } from '../../lib/invoice';
import { recordAdminLog } from '../../lib/audit';

const STOCK_DEDUCTED_STATUSES = new Set<OrderStatus>([
  'Payment Verified',
  'Order Confirmed',
  'Processing',
  'Shipped',
  'Out for Delivery',
  'Delivered',
  'Return Requested',
  'Return Approved',
  'Refund Processing',
]);

interface AdminOrdersTabProps {
  orders: Order[];
  pendingOnly?: boolean;
}

export const AdminOrdersTab: React.FC<AdminOrdersTabProps> = ({
  orders,
  pendingOnly = false,
}) => {
  const { showToast, storeSettings, user, refreshCatalog } = useStore();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>(
    pendingOnly ? 'Payment Verification Pending' : 'ALL'
  );
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [proofData, setProofData] = useState('');
  const [proofLoading, setProofLoading] = useState(false);
  const [adminNote, setAdminNote] = useState('');
  const [nextStatus, setNextStatus] = useState<OrderStatus>('Payment Verified');
  const [releaseUtrLock, setReleaseUtrLock] = useState(false);
  const [updating, setUpdating] = useState(false);

  const filtered = useMemo(() => {
    const targetStatus = pendingOnly ? 'Payment Verification Pending' : statusFilter;
    return orders.filter((o) => {
      if (targetStatus !== 'ALL' && o.status !== targetStatus) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          o.orderId.toLowerCase().includes(q) ||
          (o.transactionId || '').toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          o.customerPhone.toLowerCase().includes(q) ||
          o.utrNumber.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [orders, pendingOnly, statusFilter, search]);

  const inspectOrder = async (order: Order) => {
    setSelectedOrder(order);
    setAdminNote(order.adminNote || '');
    setNextStatus(order.status);
    setReleaseUtrLock(false);
    setProofData('');
    if (order.hasScreenshot) {
      setProofLoading(true);
      try {
        const snap = await getDoc(doc(db, 'payment_proofs', order.orderId));
        if (snap.exists()) {
          setProofData(String(snap.data().screenshotData || ''));
        }
      } catch {
        setProofData('');
      } finally {
        setProofLoading(false);
      }
    }
  };

  const adjustInventoryForOrder = async (order: Order, deltaSign: -1 | 1) => {
    try {
      const invRef = doc(db, 'inventory', order.productId);
      const snap = await getDoc(invRef);
      if (!snap.exists()) return;
      const inv = snap.data() as InventoryDoc;
      const nextSizeStock: Record<string, number> = { ...(inv.sizeStock || {}) };
      const sizeKey = order.selectedSize;
      if (sizeKey && sizeKey in nextSizeStock) {
        nextSizeStock[sizeKey] = Math.max(0, (Number(nextSizeStock[sizeKey]) || 0) + deltaSign * order.quantity);
      }
      const nextTotalStock =
        Object.keys(nextSizeStock).length > 0
          ? Object.values(nextSizeStock).reduce((sum, n) => sum + Math.max(0, Number(n) || 0), 0)
          : Math.max(0, (Number(inv.totalStock) || 0) + deltaSign * order.quantity);
      const nextSoldCount = Math.max(0, (Number(inv.soldCount) || 0) - deltaSign * order.quantity);
      await updateDoc(invRef, {
        sizeStock: nextSizeStock,
        totalStock: nextTotalStock,
        soldCount: nextSoldCount,
        updatedAt: serverTimestamp(),
      });
      await refreshCatalog();
    } catch (err) {
      console.warn('Inventory adjustment skipped:', err);
    }
  };

  const applyOrderUpdate = async (order: Order, status: OrderStatus, note?: string) => {
    setUpdating(true);
    try {
      const finalNote = (note !== undefined ? note : order.adminNote || '').trim().slice(0, 500);
      const historyEntry: StatusHistoryEntry = {
        status,
        date: new Date().toLocaleString('en-IN'),
        ...(finalNote ? { note: finalNote } : {}),
      };
      const existingHistory = Array.isArray(order.statusHistory) ? order.statusHistory : [];
      const nextHistory = [...existingHistory, historyEntry].slice(-25);

      const updatePayload: Record<string, unknown> = {
        status,
        adminNote: finalNote,
        statusHistory: nextHistory,
        updatedAt: serverTimestamp(),
      };
      if (status === 'Delivered' && !order.deliveredAt) {
        updatePayload.deliveredAt = serverTimestamp();
      }

      await updateDoc(doc(db, 'orders', order.orderId), updatePayload);

      const wasDeducted = STOCK_DEDUCTED_STATUSES.has(order.status);
      const isNowDeducted = STOCK_DEDUCTED_STATUSES.has(status);
      if (!wasDeducted && isNowDeducted) {
        await adjustInventoryForOrder(order, -1);
      } else if (wasDeducted && (status === 'Cancelled' || status === 'Payment Rejected')) {
        await adjustInventoryForOrder(order, 1);
      }

      const utrKey = normalizeUtrKey(order.utrNumber);
      let utrReleased = false;
      if (status === 'Payment Rejected' && releaseUtrLock && utrKey.length >= 6) {
        try {
          await deleteDoc(doc(db, 'utr_claims', utrKey));
          utrReleased = true;
        } catch (err) {
          console.warn('Could not release UTR lock:', err);
        }
      }

      if (user) {
        await recordAdminLog({
          action: status === 'Payment Verified' ? 'VERIFY_PAYMENT' : status === 'Payment Rejected' ? 'REJECT_PAYMENT' : 'UPDATE_ORDER_STATUS',
          entityType: 'order',
          entityId: order.orderId,
          details: `${order.status} -> ${status}${utrReleased ? ' [UTR lock released]' : ''}${finalNote ? ` (${finalNote})` : ''}`,
          adminEmail: user.email || '',
          adminUid: user.uid,
        });
      }

      showToast(
        `Order ${order.orderId} updated to ${status}${utrReleased ? ' and UTR lock released.' : '.'}`,
        'success'
      );
      setSelectedOrder(null);
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setUpdating(false);
    }
  };

  const handleManualReleaseUtr = async (order: Order) => {
    const utrKey = normalizeUtrKey(order.utrNumber);
    if (utrKey.length < 6) return;
    setUpdating(true);
    try {
      await deleteDoc(doc(db, 'utr_claims', utrKey));
      if (user) {
        await recordAdminLog({
          action: 'RELEASE_UTR_LOCK',
          entityType: 'order',
          entityId: order.orderId,
          details: `Released UTR lock ${utrKey}`,
          adminEmail: user.email || '',
          adminUid: user.uid,
        });
      }
      showToast(`Released UTR lock for ${order.utrNumber}.`, 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setUpdating(false);
    }
  };

  const formatOrderDate = (order: Order) => {
    try {
      return order.createdAt?.toDate?.()?.toLocaleString('en-IN') || '—';
    } catch {
      return '—';
    }
  };

  const formatPaymentMode = (order: Order) =>
    order.paymentMethod === 'UPI_INTENT' ? 'Direct UPI Intent' : 'Product UPI QR';

  const badgeClass = (status: OrderStatus) => {
    if (status === 'Delivered' || status === 'Payment Verified' || status === 'Order Confirmed') {
      return 'text-emerald-700';
    }
    if (status === 'Payment Rejected' || status === 'Cancelled') {
      return 'text-rose-700';
    }
    return 'text-amber-700';
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-zinc-900">
            {pendingOnly ? 'Pending Payment Verification' : 'Order Management'}
          </h2>
          <p className="text-xs text-zinc-600 mt-0.5">
            {pendingOnly
              ? 'Review customer UPI screenshots and UTR numbers before approving payments.'
              : 'Search orders by Order ID, customer name, mobile number, or UTR.'}
          </p>
        </div>
        <span className="text-xs font-semibold text-zinc-700 tabular-nums">
          {filtered.length} {filtered.length === 1 ? 'order' : 'orders'}
        </span>
      </div>

      {/* Search & Status Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Order ID, Transaction ID, name, mobile, or UTR..."
            className="w-full h-10 pl-9 pr-3 border border-zinc-300 text-sm bg-white focus:border-zinc-900 focus:outline-none"
          />
        </div>
        {!pendingOnly && (
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-10 px-3 border border-zinc-300 text-sm bg-white focus:border-zinc-900 focus:outline-none"
          >
            <option value="ALL">All Statuses</option>
            {ALL_ORDER_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Orders Table / Responsive Cards */}
      {filtered.length === 0 ? (
        <div className="border border-zinc-200 bg-zinc-50 p-10 text-center text-sm text-zinc-600">
          {pendingOnly ? 'All customer payments are verified right now.' : 'No orders match your search.'}
        </div>
      ) : (
        <div className="border border-zinc-200 divide-y divide-zinc-200 bg-white">
          {filtered.map((order) => (
            <div key={order.orderId} className="p-4 flex flex-col lg:flex-row lg:items-center gap-4">
              <div className="flex items-start gap-3 flex-1 min-w-0">
                <div className="w-14 aspect-[3/4] bg-zinc-100 shrink-0 overflow-hidden">
                  <SafeImage src={order.productThumbnail} alt={order.productTitle} className="w-full h-full object-cover object-top" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-mono font-semibold text-zinc-900">
                    {order.orderId}
                    {order.transactionId ? <span className="text-zinc-500 font-normal"> · TXN: {order.transactionId}</span> : null}
                  </p>
                  <h3 className="text-sm font-semibold text-zinc-900 truncate mt-0.5">{order.productTitle}</h3>
                  <p className="text-xs text-zinc-600 mt-0.5">
                    {order.customerName} · {order.customerPhone} · {order.city}
                  </p>
                  <p className="text-xs text-zinc-500 mt-0.5 tabular-nums">
                    {formatPaymentMode(order)}{order.upiApp ? ` (${order.upiApp})` : ''} · UTR: {order.utrNumber || 'Screenshot attached'} · {formatOrderDate(order)}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between lg:justify-end gap-4 shrink-0">
                <div className="text-left lg:text-right">
                  <p className="text-sm font-semibold text-zinc-900 tabular-nums">
                    {formatINR(order.totalAmount)}
                  </p>
                  <p className={`text-xs font-semibold ${badgeClass(order.status)}`}>
                    {order.status}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {order.status === 'Payment Verification Pending' && (
                    <button
                      type="button"
                      disabled={updating}
                      onClick={() => void applyOrderUpdate(order, 'Payment Verified')}
                      className="inline-flex items-center gap-1 px-3 h-9 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Verify
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void inspectOrder(order)}
                    className="inline-flex items-center gap-1 px-3 h-9 border border-zinc-300 hover:bg-zinc-50 text-xs font-semibold text-zinc-900 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Inspect
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Order Verification & Details Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white w-full max-w-2xl border border-zinc-200 shadow-2xl my-auto max-h-[92vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-zinc-200 flex items-center justify-between sticky top-0 bg-white">
              <div>
                <p className="text-xs font-mono text-zinc-500">{selectedOrder.orderId}</p>
                <h3 className="font-display text-xl font-semibold text-zinc-900">
                  Order & Payment Proof
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                aria-label="Close modal"
                className="p-1 text-zinc-500 hover:text-zinc-900 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-zinc-50 border border-zinc-200 p-4 text-xs">
                <div className="space-y-1">
                  <p className="font-semibold text-zinc-900">Customer & Shipping</p>
                  <p>{selectedOrder.customerName}</p>
                  <p>
                    {selectedOrder.customerPhone}
                    {selectedOrder.alternatePhone ? ` / Alt: ${selectedOrder.alternatePhone}` : ''} · {selectedOrder.customerEmail}
                  </p>
                  <p>
                    {selectedOrder.addressLine}
                    {selectedOrder.areaLocality && !selectedOrder.addressLine.toLowerCase().includes(selectedOrder.areaLocality.toLowerCase())
                      ? `, ${selectedOrder.areaLocality}`
                      : ''}
                  </p>
                  <p>{selectedOrder.city}, {selectedOrder.state} — {selectedOrder.pinCode}</p>
                  {selectedOrder.landmark && (
                    <p className="text-zinc-600">Landmark: {selectedOrder.landmark}</p>
                  )}
                </div>
                <div className="space-y-1">
                  <p className="font-semibold text-zinc-900">Product & Payment</p>
                  <p>{selectedOrder.productTitle}</p>
                  <p className="tabular-nums">Size: {selectedOrder.selectedSize} · Qty: {selectedOrder.quantity}</p>
                  <p className="font-semibold text-zinc-900 tabular-nums">Amount: {formatINR(selectedOrder.totalAmount)}</p>
                  {(selectedOrder.shippingCharge ?? 0) > 0 && (
                    <p className="text-zinc-600 tabular-nums">Shipping: {formatINR(selectedOrder.shippingCharge || 0)}</p>
                  )}
                  {(selectedOrder.discountAmount ?? 0) > 0 && (
                    <p className="text-emerald-700 tabular-nums">
                      Discount{selectedOrder.couponCode ? ` (${selectedOrder.couponCode})` : ''}: -{formatINR(selectedOrder.discountAmount || 0)}
                    </p>
                  )}
                  <p className="text-zinc-700">Mode: <strong>{formatPaymentMode(selectedOrder)}</strong>{selectedOrder.upiApp ? ` (${selectedOrder.upiApp})` : ''}</p>
                  {selectedOrder.transactionId && (
                    <p className="font-mono text-zinc-700">Transaction ID: {selectedOrder.transactionId}</p>
                  )}
                  {selectedOrder.verifiedPaymentId && (
                    <p className="font-mono text-emerald-700 font-semibold">
                      Gateway Payment ID: {selectedOrder.verifiedPaymentId}
                    </p>
                  )}
                  <p className="font-mono">UTR: {selectedOrder.utrNumber || 'Not entered'}</p>
                  <p className="text-zinc-700">
                    Policy: Return {selectedOrder.returnAvailable && (selectedOrder.returnDays || 0) > 0 ? `${selectedOrder.returnDays}d` : 'No'} · Replace {selectedOrder.replacementAvailable && (selectedOrder.replacementDays || 0) > 0 ? `${selectedOrder.replacementDays}d` : 'No'}
                  </p>
                  <p className="text-zinc-500 tabular-nums">Date: {formatOrderDate(selectedOrder)}</p>
                  <p className="font-mono text-zinc-500">QR Product: {selectedOrder.qrProductId}</p>
                  <button
                    type="button"
                    onClick={() => downloadOrderInvoicePdf(selectedOrder, storeSettings)}
                    className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 border border-zinc-300 bg-white hover:bg-zinc-100 text-xs font-semibold text-zinc-900 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download Invoice PDF
                  </button>
                </div>
              </div>

              {selectedOrder.statusHistory && selectedOrder.statusHistory.length > 0 && (
                <div className="border border-zinc-200 bg-white p-4 space-y-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-900">
                    Status History
                  </h4>
                  <ul className="space-y-1.5 text-xs text-zinc-600">
                    {selectedOrder.statusHistory.map((h, i) => (
                      <li key={`${h.status}-${i}`} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5">
                        <span className="font-medium text-zinc-900">
                          {h.status}
                          {h.note ? <span className="font-normal text-zinc-500"> — {h.note}</span> : null}
                        </span>
                        <span className="text-[11px] text-zinc-400 tabular-nums">{h.date}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Payment Screenshot */}
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-900 mb-2">
                  Payment Screenshot
                </h4>
                {proofLoading ? (
                  <p className="text-xs text-zinc-500">Loading payment proof...</p>
                ) : proofData ? (
                  <div className="border border-zinc-200 p-2 bg-zinc-50">
                    <img
                      src={proofData}
                      alt="Customer UPI payment screenshot"
                      className="max-h-80 mx-auto object-contain"
                    />
                  </div>
                ) : (
                  <p className="text-xs text-zinc-500 border border-zinc-200 p-4 bg-zinc-50">
                    No screenshot uploaded (check UTR transaction ID above).
                  </p>
                )}
              </div>

              {/* Status Update Controls */}
              <div className="space-y-3 border-t border-zinc-200 pt-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-zinc-900 mb-1">
                      Order Status
                    </label>
                    <select
                      value={nextStatus}
                      onChange={(e) => setNextStatus(e.target.value as OrderStatus)}
                      className="w-full h-10 px-3 border border-zinc-300 text-sm bg-white"
                    >
                      {ALL_ORDER_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-zinc-900 mb-1">
                      Admin Note (visible to customer)
                    </label>
                    <input
                      type="text"
                      maxLength={500}
                      value={adminNote}
                      onChange={(e) => setAdminNote(e.target.value)}
                      placeholder="Tracking info or verification note"
                      className="w-full h-10 px-3 border border-zinc-300 text-sm"
                    />
                  </div>
                </div>

                {normalizeUtrKey(selectedOrder.utrNumber).length >= 6 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-zinc-50 border border-zinc-200 px-3 py-2 text-xs">
                    <label className="flex items-center gap-2 text-zinc-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={releaseUtrLock}
                        onChange={(e) => setReleaseUtrLock(e.target.checked)}
                        className="accent-rose-600"
                      />
                      Release duplicate-UTR lock when rejecting this payment
                    </label>
                    {selectedOrder.status === 'Payment Rejected' && (
                      <button
                        type="button"
                        disabled={updating}
                        onClick={() => void handleManualReleaseUtr(selectedOrder)}
                        className="px-2.5 py-1 border border-zinc-300 bg-white hover:bg-zinc-100 font-semibold text-zinc-800 cursor-pointer"
                      >
                        Release UTR Now
                      </button>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap gap-2 pt-2">
                  <button
                    type="button"
                    disabled={updating}
                    onClick={() => void applyOrderUpdate(selectedOrder, 'Payment Verified', adminNote)}
                    className="inline-flex items-center gap-1.5 px-4 h-10 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Approve Payment
                  </button>
                  <button
                    type="button"
                    disabled={updating}
                    onClick={() => void applyOrderUpdate(selectedOrder, 'Payment Rejected', adminNote)}
                    className="inline-flex items-center gap-1.5 px-4 h-10 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Reject Payment
                  </button>
                  <button
                    type="button"
                    disabled={updating}
                    onClick={() => void applyOrderUpdate(selectedOrder, nextStatus, adminNote)}
                    className="ml-auto px-5 h-10 bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold cursor-pointer"
                  >
                    Save Status Update
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
