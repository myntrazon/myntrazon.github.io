import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Boxes,
  Clock,
  FileText,
  Image,
  LayoutDashboard,
  MessageCircle,
  Package,
  RotateCcw,
  Settings,
  ShieldAlert,
  ShoppingBag,
  Star,
  Tags,
  TicketPercent,
  Truck,
  Users,
} from 'lucide-react';
import { collection, limit, onSnapshot, query } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useStore } from '../context/StoreContext';
import { AdminTab, Order } from '../types';
import { formatINR } from '../lib/media';
import { AdminProductsTab } from './admin/AdminProductsTab';
import { AdminOrdersTab } from './admin/AdminOrdersTab';
import { AdminChatTab } from './admin/AdminChatTab';
import {
  AdminBannersTab,
  AdminCategoriesTab,
  AdminCustomersTab,
  AdminSettingsTab,
} from './admin/AdminWebsiteTab';
import {
  AdminCouponsTab,
  AdminInventoryTab,
  AdminReturnsTab,
  AdminShippingTab,
} from './admin/AdminOperationsTab';
import {
  AdminAnalyticsTab,
  AdminLogsTab,
  AdminReviewsTab,
} from './admin/AdminInsightsTab';

const VERIFIED_STATUSES = [
  'Payment Verified',
  'Order Confirmed',
  'Processing',
  'Shipped',
  'Out for Delivery',
  'Delivered',
  'Return Requested',
  'Return Approved',
  'Refund Processing',
];

export const AdminDashboardPage: React.FC = () => {
  const { user, authReady, isAdmin, navigate, route } = useStore();
  const initialTab: AdminTab = route.page === 'admin' && route.tab ? route.tab : 'overview';
  const [tab, setTab] = useState<AdminTab>(initialTab);
  const [orders, setOrders] = useState<Order[]>([]);

  useEffect(() => {
    if (route.page === 'admin' && route.tab) setTab(route.tab);
  }, [route]);

  // Real-time admin orders listener
  useEffect(() => {
    if (!authReady || !isAdmin) return;
    const unsub = onSnapshot(
      query(collection(db, 'orders'), limit(120)),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as Order)
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
        setOrders(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'orders');
      }
    );
    return unsub;
  }, [authReady, isAdmin]);

  const metrics = useMemo(() => {
    const pendingCount = orders.filter((o) => o.status === 'Payment Verification Pending').length;
    const verifiedSales = orders
      .filter((o) => VERIFIED_STATUSES.includes(o.status))
      .reduce((sum, o) => sum + (o.totalAmount || 0), 0);
    return {
      totalOrders: orders.length,
      pendingCount,
      verifiedSales,
    };
  }, [orders]);

  if (!authReady) {
    return <div className="py-24 text-center text-sm text-zinc-500">Verifying admin session...</div>;
  }

  if (!user || !isAdmin) {
    return (
      <div className="max-w-md mx-auto px-4 py-24 text-center space-y-4">
        <ShieldAlert className="w-10 h-10 text-[#A6833E] mx-auto" />
        <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#A6833E]">
          Administrator Access
        </p>
        <h1 className="text-2xl font-bold text-[#282C3F]">
          {user ? 'Access Denied' : 'Authorized Admin Access Only'}
        </h1>
        <p className="text-sm text-[#696B79] leading-relaxed">
          {user
            ? 'Your current account does not have administrator permissions for the Myntrazon Admin Dashboard.'
            : 'Please sign in through the secure Admin Login portal to manage products, orders, and store settings.'}
        </p>
        <div className="flex justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => navigate({ page: 'admin-login' })}
            className="px-6 py-2.5 bg-[#282C3F] hover:bg-[#1A1D2B] text-white text-xs font-bold uppercase tracking-wider cursor-pointer"
          >
            Admin Login
          </button>
          <button
            type="button"
            onClick={() => navigate({ page: 'home' })}
            className="px-5 py-2.5 border border-[#D4D5D9] text-[#282C3F] text-xs font-bold uppercase tracking-wider cursor-pointer"
          >
            Return Home
          </button>
        </div>
      </div>
    );
  }

  const navItems: { id: AdminTab; label: string; icon: React.ElementType; badge?: number }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'pending', label: 'Pending Verification', icon: Clock, badge: metrics.pendingCount },
    { id: 'orders', label: 'All Orders', icon: Package },
    { id: 'returns', label: 'Returns & Refunds', icon: RotateCcw },
    { id: 'products', label: 'Products & QR', icon: ShoppingBag },
    { id: 'inventory', label: 'Stock & Costs', icon: Boxes },
    { id: 'coupons', label: 'Coupons', icon: TicketPercent },
    { id: 'shipping', label: 'Shipping & PINs', icon: Truck },
    { id: 'reviews', label: 'Reviews', icon: Star },
    { id: 'chats', label: 'Live Chat', icon: MessageCircle },
    { id: 'banners', label: 'Banners', icon: Image },
    { id: 'categories', label: 'Categories', icon: Tags },
    { id: 'customers', label: 'Customers', icon: Users },
    { id: 'logs', label: 'Audit Logs', icon: FileText },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-5 border-b border-zinc-200">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-rose-600">
            Myntrazon Administration
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-zinc-900 mt-1">
            Store Control Dashboard
          </h1>
        </div>
        <button
          type="button"
          onClick={() => navigate({ page: 'home' })}
          className="text-xs font-semibold text-zinc-700 hover:text-zinc-900 underline underline-offset-4 self-start sm:self-auto cursor-pointer"
        >
          View Live Storefront →
        </button>
      </div>

      {/* Horizontal mobile nav + desktop sidebar */}
      <div className="flex flex-col lg:flex-row gap-8 pt-6">
        <aside className="lg:w-56 shrink-0">
          <nav className="flex lg:flex-col gap-1 overflow-x-auto pb-2 lg:pb-0">
            {navItems.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id);
                    navigate({ page: 'admin', tab: item.id });
                  }}
                  className={`flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'bg-zinc-900 text-white'
                      : 'text-zinc-700 hover:bg-zinc-100'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <item.icon className="w-4 h-4 shrink-0" />
                    {item.label}
                  </span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span
                      className={`min-w-[20px] h-5 px-1.5 text-[11px] font-bold flex items-center justify-center tabular-nums ${
                        active ? 'bg-rose-600 text-white' : 'bg-rose-100 text-rose-700'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        <main className="flex-1 min-w-0">
          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-3 border border-zinc-200 divide-y sm:divide-y-0 sm:divide-x divide-zinc-200 bg-white">
                <div className="p-6">
                  <p className="text-xs font-medium text-zinc-500">Total Orders</p>
                  <p className="mt-2 font-display text-3xl font-semibold text-zinc-900 tabular-nums">
                    {metrics.totalOrders}
                  </p>
                </div>
                <div className="p-6">
                  <p className="text-xs font-medium text-zinc-500">Pending Payment Verification</p>
                  <p className="mt-2 font-display text-3xl font-semibold text-rose-600 tabular-nums">
                    {metrics.pendingCount}
                  </p>
                </div>
                <div className="p-6">
                  <p className="text-xs font-medium text-zinc-500">Total Verified Sales</p>
                  <p className="mt-2 font-display text-3xl font-semibold text-emerald-700 tabular-nums">
                    {formatINR(metrics.verifiedSales)}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <button
                  type="button"
                  onClick={() => setTab('pending')}
                  className="text-left p-6 border border-zinc-200 hover:border-zinc-900 bg-zinc-50 transition-colors cursor-pointer"
                >
                  <h3 className="text-sm font-semibold text-zinc-900">Review Pending Payments →</h3>
                  <p className="text-xs text-zinc-600 mt-1">
                    Inspect uploaded UPI payment screenshots and approve or reject orders manually.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('products')}
                  className="text-left p-6 border border-zinc-200 hover:border-zinc-900 bg-zinc-50 transition-colors cursor-pointer"
                >
                  <h3 className="text-sm font-semibold text-zinc-900">Upload Products & QR Codes →</h3>
                  <p className="text-xs text-zinc-600 mt-1">
                    Add new products with multiple photos, price, sizes, and dedicated payment QR codes.
                  </p>
                </button>
              </div>
            </div>
          )}

          {tab === 'analytics' && <AdminAnalyticsTab orders={orders} />}
          {tab === 'products' && <AdminProductsTab />}
          {tab === 'inventory' && <AdminInventoryTab />}
          {tab === 'orders' && <AdminOrdersTab orders={orders} />}
          {tab === 'pending' && <AdminOrdersTab orders={orders} pendingOnly />}
          {tab === 'returns' && <AdminReturnsTab />}
          {tab === 'coupons' && <AdminCouponsTab />}
          {tab === 'shipping' && <AdminShippingTab />}
          {tab === 'reviews' && <AdminReviewsTab />}
          {tab === 'chats' && <AdminChatTab />}
          {tab === 'banners' && <AdminBannersTab />}
          {tab === 'categories' && <AdminCategoriesTab />}
          {tab === 'customers' && <AdminCustomersTab />}
          {tab === 'logs' && <AdminLogsTab />}
          {tab === 'settings' && <AdminSettingsTab />}
        </main>
      </div>
    </div>
  );
};
