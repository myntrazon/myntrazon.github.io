import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, Eye, EyeOff, Trash2 } from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  updateDoc,
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { AdminLogDoc, Order, ProductCostDoc, ReviewDoc } from '../../types';
import { exportRowsToCsv } from '../../lib/audit';
import { formatINR } from '../../lib/media';

const VERIFIED_SET = new Set([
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

export const AdminAnalyticsTab: React.FC<{ orders: Order[] }> = ({ orders }) => {
  const [range, setRange] = useState<'all' | '7d' | '30d'>('30d');
  const [costs, setCosts] = useState<Record<string, ProductCostDoc>>({});

  useEffect(() => {
    const loadCosts = async () => {
      try {
        const snap = await getDocs(query(collection(db, 'product_costs'), limit(150)));
        const map: Record<string, ProductCostDoc> = {};
        snap.docs.forEach((d) => { map[d.id] = d.data() as ProductCostDoc; });
        setCosts(map);
      } catch {
        // Silent
      }
    };
    void loadCosts();
  }, []);

  const scopedOrders = useMemo(() => {
    if (range === 'all') return orders;
    const days = range === '7d' ? 7 : 30;
    const cutoff = Date.now() - days * 86400000;
    return orders.filter((o) => (o.createdAt?.toMillis?.() || Date.now()) >= cutoff);
  }, [orders, range]);

  const stats = useMemo(() => {
    let verifiedRevenue = 0;
    let totalShipping = 0;
    let totalDiscounts = 0;
    let totalProductCost = 0;
    let totalShipExpense = 0;
    let totalPaymentFees = 0;
    let refundedAmount = 0;
    let unitsSold = 0;

    const dailyMap: Record<string, number> = {};
    const statusMap: Record<string, number> = {};

    scopedOrders.forEach((o) => {
      statusMap[o.status] = (statusMap[o.status] || 0) + 1;
      if (o.status === 'Refunded') {
        refundedAmount += o.totalAmount || 0;
      }
      if (VERIFIED_SET.has(o.status)) {
        verifiedRevenue += o.totalAmount || 0;
        totalShipping += o.shippingCharge || 0;
        totalDiscounts += o.discountAmount || 0;
        unitsSold += o.quantity || 1;
        const c = costs[o.productId];
        if (c) {
          totalProductCost += c.purchaseCost * (o.quantity || 1);
          totalShipExpense += c.shippingExpense;
          totalPaymentFees += ((o.totalAmount || 0) * c.paymentFeePercent) / 100;
        }
        const day = o.createdAt?.toDate ? o.createdAt.toDate().toISOString().slice(5, 10) : 'Today';
        dailyMap[day] = (dailyMap[day] || 0) + (o.totalAmount || 0);
      }
    });

    const netProfit =
      verifiedRevenue - totalProductCost - totalShipExpense - totalPaymentFees - refundedAmount;

    return {
      verifiedRevenue,
      netProfit,
      totalShipping,
      totalDiscounts,
      refundedAmount,
      unitsSold,
      pendingCount: scopedOrders.filter((o) => o.status === 'Payment Verification Pending').length,
      cancelledCount: scopedOrders.filter((o) => o.status === 'Cancelled').length,
      dailyChart: Object.entries(dailyMap).map(([day, revenue]) => ({ day, revenue })),
      statusChart: Object.entries(statusMap).map(([status, count]) => ({ status, count })),
    };
  }, [scopedOrders, costs]);

  const exportCsv = () => {
    exportRowsToCsv(
      `myntrazon-sales-${range}.csv`,
      ['Order ID', 'Date', 'Customer', 'Product', 'Size', 'Qty', 'Total INR', 'Status'],
      scopedOrders.map((o) => [
        o.orderId,
        o.createdAt?.toDate ? o.createdAt.toDate().toISOString().slice(0, 10) : '',
        o.customerName,
        o.productTitle,
        o.selectedSize,
        o.quantity,
        o.totalAmount,
        o.status,
      ])
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-zinc-900">Sales & Profit Analytics</h2>
          <p className="text-xs text-zinc-600 mt-0.5">
            Only verified payments count toward confirmed revenue. Pending payments are tracked separately.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select value={range} onChange={(e) => setRange(e.target.value as typeof range)} className="h-9 px-3 border border-zinc-300 bg-white text-xs font-medium">
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
            <option value="all">All Time</option>
          </select>
          <button type="button" onClick={exportCsv} className="inline-flex items-center gap-1.5 px-4 h-9 bg-zinc-900 text-white text-xs font-semibold cursor-pointer">
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 border border-zinc-200 divide-y lg:divide-y-0 lg:divide-x divide-zinc-200 bg-white">
        <div className="p-5">
          <p className="text-xs text-zinc-500">Gross Verified Sales</p>
          <p className="mt-1 font-display text-2xl font-semibold text-zinc-900 tabular-nums">{formatINR(stats.verifiedRevenue)}</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-zinc-500">Estimated Net Profit</p>
          <p className="mt-1 font-display text-2xl font-semibold text-emerald-700 tabular-nums">{formatINR(Math.round(stats.netProfit))}</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-zinc-500">Units Sold / Pending</p>
          <p className="mt-1 font-display text-2xl font-semibold text-zinc-900 tabular-nums">{stats.unitsSold} / {stats.pendingCount}</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-zinc-500">Refunds / Discounts</p>
          <p className="mt-1 font-display text-xl font-semibold text-rose-600 tabular-nums">
            {formatINR(stats.refundedAmount)} / {formatINR(stats.totalDiscounts)}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="border border-zinc-200 bg-white p-5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-900 mb-4">Daily Verified Revenue</h3>
          <div className="h-64">
            {stats.dailyChart.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-zinc-500">No verified sales in this period yet.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.dailyChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E4E4E7" />
                  <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="revenue" fill="#E11D48" />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="border border-zinc-200 bg-white p-5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-900 mb-4">Order Status Distribution</h3>
          <div className="h-64">
            {stats.statusChart.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-zinc-500">No orders in this period yet.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.statusChart} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#E4E4E7" />
                  <XAxis type="number" tick={{ fontSize: 11 }} />
                  <YAxis type="category" dataKey="status" width={130} tick={{ fontSize: 10 }} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#18181B" />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export const AdminReviewsTab: React.FC = () => {
  const [reviews, setReviews] = useState<ReviewDoc[]>([]);
  const load = async () => {
    const snap = await getDocs(query(collection(db, 'reviews'), limit(100)));
    setReviews(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReviewDoc, 'id'>) })));
  };
  useEffect(() => { void load(); }, []);

  return (
    <div className="space-y-4">
      <h2 className="font-display text-xl font-semibold text-zinc-900">Review Moderation</h2>
      {reviews.length === 0 ? (
        <div className="border border-zinc-200 bg-zinc-50 p-10 text-center text-sm text-zinc-600">No verified reviews submitted yet.</div>
      ) : (
        <div className="border border-zinc-200 divide-y divide-zinc-200 bg-white">
          {reviews.map((r) => (
            <div key={r.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs space-y-1">
                <p className="font-semibold text-zinc-900">{r.customerName} · {r.rating}★ · Product {r.productId}</p>
                <p className="text-zinc-700">{r.comment}</p>
                {r.hidden && <span className="text-rose-600 font-semibold">Hidden from storefront</span>}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={async () => {
                    await updateDoc(doc(db, 'reviews', r.id), { hidden: !r.hidden });
                    await load();
                  }}
                  className="inline-flex items-center gap-1 px-3 h-8 border border-zinc-300 text-xs cursor-pointer"
                >
                  {r.hidden ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  {r.hidden ? 'Show' : 'Hide'}
                </button>
                <button type="button" onClick={async () => { await deleteDoc(doc(db, 'reviews', r.id)); await load(); }} className="p-1.5 text-zinc-400 hover:text-rose-600 cursor-pointer" aria-label="Delete review">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const AdminLogsTab: React.FC = () => {
  const [logs, setLogs] = useState<AdminLogDoc[]>([]);
  useEffect(() => {
    const load = async () => {
      const snap = await getDocs(query(collection(db, 'admin_logs'), limit(80)));
      setLogs(
        snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<AdminLogDoc, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
      );
    };
    void load();
  }, []);

  return (
    <div className="space-y-4">
      <h2 className="font-display text-xl font-semibold text-zinc-900">Admin Activity Logs</h2>
      {logs.length === 0 ? (
        <div className="border border-zinc-200 bg-zinc-50 p-10 text-center text-sm text-zinc-600">No admin activity recorded yet.</div>
      ) : (
        <div className="border border-zinc-200 divide-y divide-zinc-100 bg-white">
          {logs.map((l) => (
            <div key={l.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div>
                <span className="font-semibold text-zinc-900">{l.action}</span> · <span className="font-mono text-zinc-500">{l.entityType}:{l.entityId}</span>
                <p className="text-zinc-600 mt-0.5">{l.details}</p>
              </div>
              <span className="text-zinc-500 shrink-0">
                {l.createdAt?.toDate ? l.createdAt.toDate().toLocaleString('en-IN') : ''}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
