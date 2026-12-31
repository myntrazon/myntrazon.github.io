import React, { useEffect, useState } from 'react';
import { AlertTriangle, Plus, Trash2 } from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useStore } from '../../context/StoreContext';
import { recordAdminLog } from '../../lib/audit';
import { extractErrorMessage, formatINR } from '../../lib/media';
import {
  CouponDoc,
  InventoryDoc,
  Product,
  ProductCostDoc,
  RefundStatus,
  ReturnRequestDoc,
  ReturnStatus,
  ServiceablePincodeDoc,
} from '../../types';

// ------------------------------------------------------------------
// 1. Inventory & Internal Cost Management
// ------------------------------------------------------------------
export const AdminInventoryTab: React.FC = () => {
  const { user, refreshCatalog, showToast } = useStore();
  const [products, setProducts] = useState<Product[]>([]);
  const [inventory, setInventory] = useState<Record<string, InventoryDoc>>({});
  const [costs, setCosts] = useState<Record<string, ProductCostDoc>>({});
  const [editingId, setEditingId] = useState<string>('');
  const [draftStock, setDraftStock] = useState<Record<string, number>>({});
  const [draftThreshold, setDraftThreshold] = useState(5);
  const [draftCost, setDraftCost] = useState(0);
  const [draftShipExp, setDraftShipExp] = useState(0);
  const [draftFeePct, setDraftFeePct] = useState(0);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    const [pSnap, iSnap, cSnap] = await Promise.all([
      getDocs(query(collection(db, 'products'), limit(120))),
      getDocs(query(collection(db, 'inventory'), limit(120))),
      getDocs(query(collection(db, 'product_costs'), limit(120))),
    ]);
    setProducts(pSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) })));
    const iMap: Record<string, InventoryDoc> = {};
    iSnap.docs.forEach((d) => { iMap[d.id] = d.data() as InventoryDoc; });
    setInventory(iMap);
    const cMap: Record<string, ProductCostDoc> = {};
    cSnap.docs.forEach((d) => { cMap[d.id] = d.data() as ProductCostDoc; });
    setCosts(cMap);
  };

  useEffect(() => { void load(); }, []);

  const openEdit = (p: Product) => {
    const inv = inventory[p.id];
    const cost = costs[p.id];
    const initial: Record<string, number> = {};
    p.sizes.forEach((s) => { initial[s] = inv?.sizeStock?.[s] ?? 10; });
    setDraftStock(initial);
    setDraftThreshold(inv?.lowStockThreshold ?? 5);
    setDraftCost(cost?.purchaseCost ?? 0);
    setDraftShipExp(cost?.shippingExpense ?? 0);
    setDraftFeePct(cost?.paymentFeePercent ?? 0);
    setEditingId(p.id);
  };

  const saveInventory = async (p: Product) => {
    if (!user) return;
    setSaving(true);
    const totalStock = Object.values(draftStock).reduce((sum, n) => sum + Math.max(0, Number(n) || 0), 0);
    try {
      await Promise.all([
        setDoc(doc(db, 'inventory', p.id), {
          productId: p.id,
          sizeStock: draftStock,
          totalStock,
          soldCount: inventory[p.id]?.soldCount ?? 0,
          lowStockThreshold: Math.max(0, draftThreshold),
          updatedAt: serverTimestamp(),
        }),
        setDoc(doc(db, 'product_costs', p.id), {
          productId: p.id,
          purchaseCost: Math.max(0, Number(draftCost) || 0),
          shippingExpense: Math.max(0, Number(draftShipExp) || 0),
          paymentFeePercent: Math.max(0, Math.min(25, Number(draftFeePct) || 0)),
          updatedAt: serverTimestamp(),
        }),
      ]);
      void recordAdminLog({
        action: 'Stock & Cost Updated',
        entityType: 'inventory',
        entityId: p.id,
        details: `Set total stock to ${totalStock} and internal unit cost to INR ${draftCost}`,
        adminEmail: user.email || '',
        adminUid: user.uid,
      });
      setEditingId('');
      await Promise.all([load(), refreshCatalog()]);
      showToast('Inventory and internal cost saved.', 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-xl font-semibold text-zinc-900">Stock & Internal Product Costs</h2>
        <p className="text-xs text-zinc-600 mt-0.5">
          Manage size-wise inventory, low-stock alerts, and private purchase costs used in Profit Analytics. Zero stock automatically marks items Out of Stock.
        </p>
      </div>

      <div className="border border-zinc-200 divide-y divide-zinc-200 bg-white">
        {products.map((p) => {
          const inv = inventory[p.id];
          const cost = costs[p.id];
          const isLow = inv && inv.totalStock <= (inv.lowStockThreshold ?? 5);
          const isEditing = editingId === p.id;
          return (
            <div key={p.id} className="p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-zinc-900">{p.title}</h3>
                  <p className="text-xs text-zinc-500 tabular-nums">
                    Price: {formatINR(p.price)} · Total Stock: {inv ? inv.totalStock : 'Untracked'} · Sold: {inv?.soldCount ?? 0}
                    {cost ? ` · Internal Cost: ${formatINR(cost.purchaseCost)}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {inv && inv.totalStock === 0 && (
                    <span className="text-xs font-semibold text-rose-600">OUT OF STOCK</span>
                  )}
                  {isLow && inv.totalStock > 0 && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Low Stock
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => (isEditing ? setEditingId('') : openEdit(p))}
                    className="px-3 h-8 border border-zinc-300 text-xs font-semibold cursor-pointer"
                  >
                    {isEditing ? 'Cancel' : 'Manage'}
                  </button>
                </div>
              </div>

              {isEditing && (
                <div className="bg-zinc-50 border border-zinc-200 p-4 space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {p.sizes.map((s) => (
                      <label key={s} className="text-xs text-zinc-700">
                        <span className="block font-semibold mb-1">Size {s} Stock</span>
                        <input
                          type="number"
                          min={0}
                          value={draftStock[s] ?? 0}
                          onChange={(e) => setDraftStock((prev) => ({ ...prev, [s]: Number(e.target.value) || 0 }))}
                          className="w-full h-9 px-2 bg-white border border-zinc-300 tabular-nums"
                        />
                      </label>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-zinc-200">
                    <label className="text-xs text-zinc-700">
                      <span className="block font-semibold mb-1">Low Stock Alert ≤</span>
                      <input type="number" min={0} value={draftThreshold} onChange={(e) => setDraftThreshold(Number(e.target.value) || 0)} className="w-full h-9 px-2 bg-white border border-zinc-300 tabular-nums" />
                    </label>
                    <label className="text-xs text-zinc-700">
                      <span className="block font-semibold mb-1">Unit Cost (Private ₹)</span>
                      <input type="number" min={0} value={draftCost} onChange={(e) => setDraftCost(Number(e.target.value) || 0)} className="w-full h-9 px-2 bg-white border border-zinc-300 tabular-nums" />
                    </label>
                    <label className="text-xs text-zinc-700">
                      <span className="block font-semibold mb-1">Shipping Expense ₹</span>
                      <input type="number" min={0} value={draftShipExp} onChange={(e) => setDraftShipExp(Number(e.target.value) || 0)} className="w-full h-9 px-2 bg-white border border-zinc-300 tabular-nums" />
                    </label>
                    <label className="text-xs text-zinc-700">
                      <span className="block font-semibold mb-1">Payment Fee %</span>
                      <input type="number" min={0} max={25} step="0.1" value={draftFeePct} onChange={(e) => setDraftFeePct(Number(e.target.value) || 0)} className="w-full h-9 px-2 bg-white border border-zinc-300 tabular-nums" />
                    </label>
                  </div>
                  <button type="button" disabled={saving} onClick={() => void saveInventory(p)} className="px-5 h-9 bg-zinc-900 text-white text-xs font-semibold cursor-pointer">
                    {saving ? 'Saving...' : 'Save Stock & Cost'}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

// ------------------------------------------------------------------
// 2. Coupons Management
// ------------------------------------------------------------------
export const AdminCouponsTab: React.FC = () => {
  const { user, showToast } = useStore();
  const [coupons, setCoupons] = useState<CouponDoc[]>([]);
  const [code, setCode] = useState('');
  const [type, setType] = useState<'percentage' | 'fixed'>('percentage');
  const [value, setValue] = useState('10');
  const [minOrderValue, setMinOrderValue] = useState('499');
  const [maxDiscount, setMaxDiscount] = useState('500');
  const [startDate, setStartDate] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [usageLimit, setUsageLimit] = useState('100');

  const load = async () => {
    const snap = await getDocs(query(collection(db, 'coupons'), limit(60)));
    setCoupons(snap.docs.map((d) => d.data() as CouponDoc));
  };
  useEffect(() => { void load(); }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (!clean || !user) return;
    try {
      await setDoc(doc(db, 'coupons', clean), {
        code: clean,
        type,
        value: Math.max(1, Number(value) || 0),
        minOrderValue: Math.max(0, Number(minOrderValue) || 0),
        maxDiscount: Math.max(0, Number(maxDiscount) || 0),
        startDate,
        expiryDate,
        usageLimit: Math.max(0, Number(usageLimit) || 0),
        usedCount: 0,
        perCustomerLimit: 1,
        active: true,
        updatedAt: serverTimestamp(),
      });
      void recordAdminLog({
        action: 'Coupon Created',
        entityType: 'coupon',
        entityId: clean,
        details: `${type} ${value}`,
        adminEmail: user.email || '',
        adminUid: user.uid,
      });
      setCode('');
      await load();
      showToast(`Coupon ${clean} created.`, 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  return (
    <div className="space-y-6">
      <h2 className="font-display text-xl font-semibold text-zinc-900">Discount Coupons</h2>
      <form onSubmit={handleCreate} className="border border-zinc-200 bg-zinc-50 p-5 space-y-3">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <input required placeholder="Code (e.g. SAVE10)" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} className="h-10 px-3 bg-white border border-zinc-300 text-sm font-mono uppercase" />
          <select value={type} onChange={(e) => setType(e.target.value as 'percentage' | 'fixed')} className="h-10 px-3 bg-white border border-zinc-300 text-sm">
            <option value="percentage">Percentage (%)</option>
            <option value="fixed">Fixed Amount (₹)</option>
          </select>
          <input type="number" required placeholder="Discount Value" value={value} onChange={(e) => setValue(e.target.value)} className="h-10 px-3 bg-white border border-zinc-300 text-sm tabular-nums" />
          <input type="number" placeholder="Min Order ₹" value={minOrderValue} onChange={(e) => setMinOrderValue(e.target.value)} className="h-10 px-3 bg-white border border-zinc-300 text-sm tabular-nums" />
          <input type="number" placeholder="Max Discount ₹" value={maxDiscount} onChange={(e) => setMaxDiscount(e.target.value)} className="h-10 px-3 bg-white border border-zinc-300 text-sm tabular-nums" />
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="h-10 px-3 bg-white border border-zinc-300 text-xs" />
          <input type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} className="h-10 px-3 bg-white border border-zinc-300 text-xs" />
          <input type="number" placeholder="Total Usage Limit" value={usageLimit} onChange={(e) => setUsageLimit(e.target.value)} className="h-10 px-3 bg-white border border-zinc-300 text-sm tabular-nums" />
        </div>
        <button type="submit" className="inline-flex items-center gap-1.5 px-5 h-9 bg-rose-600 text-white text-xs font-semibold cursor-pointer">
          <Plus className="w-4 h-4" />
          Create Coupon
        </button>
      </form>

      <div className="border border-zinc-200 divide-y divide-zinc-200 bg-white">
        {coupons.map((c) => (
          <div key={c.code} className="p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-mono font-semibold text-zinc-900">{c.code}</p>
              <p className="text-xs text-zinc-600 tabular-nums">
                {c.type === 'percentage' ? `${c.value}% off` : `${formatINR(c.value)} off`} · Min: {formatINR(c.minOrderValue)} · Used: {c.usedCount}/{c.usageLimit || '∞'}
                {c.expiryDate ? ` · Expires ${c.expiryDate}` : ''}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  await updateDoc(doc(db, 'coupons', c.code), { active: !c.active, updatedAt: serverTimestamp() });
                  await load();
                }}
                className="px-3 h-8 border border-zinc-300 text-xs font-medium cursor-pointer"
              >
                {c.active ? 'Disable' : 'Enable'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  await deleteDoc(doc(db, 'coupons', c.code));
                  await load();
                }}
                className="p-1.5 text-zinc-400 hover:text-rose-600 cursor-pointer"
                aria-label="Delete coupon"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

// ------------------------------------------------------------------
// 3. Shipping Rules & Serviceable PIN Codes
// ------------------------------------------------------------------
export const AdminShippingTab: React.FC = () => {
  const { shippingRules, refreshCatalog, showToast } = useStore();
  const [defaultCharge, setDefaultCharge] = useState(shippingRules.defaultShippingCharge);
  const [freeEnabled, setFreeEnabled] = useState(shippingRules.freeShippingEnabled);
  const [freeAbove, setFreeAbove] = useState(shippingRules.freeShippingAbove);

  const [pincodes, setPincodes] = useState<ServiceablePincodeDoc[]>([]);
  const [newPin, setNewPin] = useState('');
  const [newRegion, setNewRegion] = useState('');
  const [newPinCharge, setNewPinCharge] = useState('-1');
  const [newDays, setNewDays] = useState('3-5 business days');
  const [bulkPins, setBulkPins] = useState('');

  const loadPins = async () => {
    const snap = await getDocs(query(collection(db, 'serviceable_pincodes'), limit(200)));
    setPincodes(snap.docs.map((d) => d.data() as ServiceablePincodeDoc));
  };
  useEffect(() => { void loadPins(); }, []);

  const saveRules = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await setDoc(doc(db, 'shipping_rules', 'default'), {
        defaultShippingCharge: Math.max(0, Number(defaultCharge) || 0),
        freeShippingEnabled: freeEnabled,
        freeShippingAbove: Math.max(0, Number(freeAbove) || 0),
        productOverrides: shippingRules.productOverrides || {},
        updatedAt: serverTimestamp(),
      });
      await refreshCatalog();
      showToast('Shipping rules updated.', 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const addPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^[0-9]{6}$/.test(newPin.trim())) {
      showToast('Enter a valid 6-digit PIN code.', 'error');
      return;
    }
    try {
      await setDoc(doc(db, 'serviceable_pincodes', newPin.trim()), {
        pinCode: newPin.trim(),
        region: newRegion.trim() || 'India',
        shippingCharge: Number(newPinCharge),
        estimatedDays: newDays.trim() || '4-6 business days',
        active: true,
        updatedAt: serverTimestamp(),
      });
      setNewPin('');
      setNewRegion('');
      await loadPins();
      showToast('PIN code added.', 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const importBulkPins = async () => {
    const list = Array.from(new Set(bulkPins.match(/\b[0-9]{6}\b/g) || [])).slice(0, 40);
    if (!list.length) {
      showToast('No valid 6-digit PIN codes found.', 'error');
      return;
    }
    try {
      await Promise.all(
        list.map((pin) =>
          setDoc(doc(db, 'serviceable_pincodes', pin), {
            pinCode: pin,
            region: newRegion.trim() || 'India',
            shippingCharge: -1,
            estimatedDays: '4-6 business days',
            active: true,
            updatedAt: serverTimestamp(),
          })
        )
      );
      setBulkPins('');
      await loadPins();
      showToast(`Imported ${list.length} PIN codes.`, 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  return (
    <div className="space-y-6">
      <h2 className="font-display text-xl font-semibold text-zinc-900">Shipping Charges & PIN Codes</h2>

      <form onSubmit={saveRules} className="border border-zinc-200 bg-white p-5 space-y-4">
        <p className="text-xs font-semibold uppercase tracking-wider text-zinc-900">Default Shipping Policy</p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
          <label className="text-xs text-zinc-700">
            <span className="block font-semibold mb-1">Default Shipping Fee (₹)</span>
            <input type="number" min={0} value={defaultCharge} onChange={(e) => setDefaultCharge(Number(e.target.value) || 0)} className="w-full h-10 px-3 border border-zinc-300 tabular-nums" />
          </label>
          <label className="text-xs text-zinc-700">
            <span className="block font-semibold mb-1">Free Shipping Above (₹)</span>
            <input type="number" min={0} value={freeAbove} onChange={(e) => setFreeAbove(Number(e.target.value) || 0)} className="w-full h-10 px-3 border border-zinc-300 tabular-nums" />
          </label>
          <label className="flex items-center gap-2 text-sm text-zinc-800 h-10 cursor-pointer">
            <input type="checkbox" checked={freeEnabled} onChange={(e) => setFreeEnabled(e.target.checked)} className="accent-rose-600 w-4 h-4" />
            Enable Free Shipping
          </label>
        </div>
        <button type="submit" className="px-5 h-9 bg-zinc-900 text-white text-xs font-semibold cursor-pointer">Save Shipping Rules</button>
      </form>

      <div className="border border-zinc-200 bg-zinc-50 p-5 space-y-4">
        <p className="text-xs font-semibold uppercase tracking-wider text-zinc-900">Add / Import Serviceable PIN Codes</p>
        <form onSubmit={addPin} className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          <input maxLength={6} placeholder="6-digit PIN" value={newPin} onChange={(e) => setNewPin(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))} className="h-9 px-3 bg-white border border-zinc-300 text-xs tabular-nums" />
          <input placeholder="City / Region" value={newRegion} onChange={(e) => setNewRegion(e.target.value)} className="h-9 px-3 bg-white border border-zinc-300 text-xs" />
          <input type="number" placeholder="Fee (-1 = default)" value={newPinCharge} onChange={(e) => setNewPinCharge(e.target.value)} className="h-9 px-3 bg-white border border-zinc-300 text-xs tabular-nums" />
          <input placeholder="ETA (e.g. 3-5 days)" value={newDays} onChange={(e) => setNewDays(e.target.value)} className="h-9 px-3 bg-white border border-zinc-300 text-xs" />
          <button type="submit" className="h-9 bg-rose-600 text-white text-xs font-semibold cursor-pointer">Add PIN</button>
        </form>
        <div className="flex gap-2">
          <input placeholder="Bulk import PINs separated by comma or space (e.g. 110001, 400001, 560001)" value={bulkPins} onChange={(e) => setBulkPins(e.target.value)} className="flex-1 h-9 px-3 bg-white border border-zinc-300 text-xs" />
          <button type="button" onClick={() => void importBulkPins()} className="px-4 h-9 border border-zinc-900 bg-white text-xs font-semibold cursor-pointer">Bulk Import</button>
        </div>
      </div>

      <div className="border border-zinc-200 divide-y divide-zinc-100 bg-white">
        {pincodes.map((p) => (
          <div key={p.pinCode} className="p-3.5 flex items-center justify-between gap-3 text-xs">
            <div>
              <span className="font-mono font-semibold text-zinc-900">{p.pinCode}</span> · {p.region} · {p.estimatedDays} ·{' '}
              {p.shippingCharge >= 0 ? `Custom fee ${formatINR(p.shippingCharge)}` : 'Default rule'}
            </div>
            <button type="button" onClick={async () => { await deleteDoc(doc(db, 'serviceable_pincodes', p.pinCode)); await loadPins(); }} className="text-zinc-400 hover:text-rose-600 cursor-pointer" aria-label="Remove PIN">
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

// ------------------------------------------------------------------
// 4. Returns & Refunds Management
// ------------------------------------------------------------------
export const AdminReturnsTab: React.FC = () => {
  const { user, showToast } = useStore();
  const [requests, setRequests] = useState<ReturnRequestDoc[]>([]);

  const load = async () => {
    const snap = await getDocs(query(collection(db, 'return_requests'), limit(80)));
    setRequests(
      snap.docs
        .map((d) => d.data() as ReturnRequestDoc)
        .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
    );
  };
  useEffect(() => { void load(); }, []);

  const updateReq = async (
    req: ReturnRequestDoc,
    returnStatus: ReturnStatus,
    refundStatus: RefundStatus
  ) => {
    if (!user) return;
    try {
      await updateDoc(doc(db, 'return_requests', req.requestId), {
        returnStatus,
        refundStatus,
        updatedAt: serverTimestamp(),
      });
      const orderStatus =
        refundStatus === 'Refund Completed'
          ? 'Refunded'
          : refundStatus === 'Refund Processing'
          ? 'Refund Processing'
          : returnStatus === 'Return Approved'
          ? 'Return Approved'
          : undefined;
      if (orderStatus) {
        await updateDoc(doc(db, 'orders', req.orderId), {
          status: orderStatus,
          updatedAt: serverTimestamp(),
        }).catch(() => undefined);
      }
      void recordAdminLog({
        action: 'Return Updated',
        entityType: 'return_request',
        entityId: req.requestId,
        details: `${returnStatus} / ${refundStatus}`,
        adminEmail: user.email || '',
        adminUid: user.uid,
      });
      await load();
      showToast('Return & refund status updated.', 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  return (
    <div className="space-y-4">
      <h2 className="font-display text-xl font-semibold text-zinc-900">Return &amp; Replacement Requests</h2>
      {requests.length === 0 ? (
        <div className="border border-zinc-200 bg-zinc-50 p-10 text-center text-sm text-zinc-600">
          No return or replacement requests yet.
        </div>
      ) : (
        <div className="space-y-4">
          {requests.map((r) => {
            const isReplacement = r.requestType === 'replacement';
            return (
            <div key={r.requestId} className="border border-zinc-200 bg-white p-5 space-y-3 text-sm">
              <div className="flex flex-wrap justify-between gap-2 pb-2 border-b border-zinc-100">
                <span className="font-mono text-xs font-semibold text-zinc-900">
                  {r.requestId} · Order {r.orderId} · {isReplacement ? 'REPLACEMENT' : 'RETURN'}
                </span>
                <span className="text-xs font-semibold text-rose-600">{r.returnStatus} · {r.refundStatus}</span>
              </div>
              <p className="font-semibold text-zinc-900">{r.productTitle} — {formatINR(r.refundAmount)}</p>
              <p className="text-xs text-zinc-600">{r.customerName} ({r.customerEmail}) · Reason: {r.reason}</p>
              <p className="text-xs text-zinc-700">{r.description}</p>
              {r.photos?.length > 0 && (
                <div className="flex gap-2">
                  {r.photos.map((img, i) => <img key={i} src={img} alt="Return photo" className="w-16 h-16 object-cover border" />)}
                </div>
              )}
              <div className="flex flex-wrap gap-2 pt-2">
                <button type="button" onClick={() => void updateReq(r, 'Return Approved', 'Refund Approved')} className="px-3 h-8 bg-emerald-700 text-white text-xs font-semibold cursor-pointer">
                  {isReplacement ? 'Approve Replacement' : 'Approve Return'}
                </button>
                <button type="button" onClick={() => void updateReq(r, 'Return Rejected', 'Refund Rejected')} className="px-3 h-8 border border-rose-300 text-rose-700 text-xs font-semibold cursor-pointer">Reject</button>
                <button type="button" onClick={() => void updateReq(r, 'Product Received', 'Refund Processing')} className="px-3 h-8 border border-zinc-900 text-xs font-semibold cursor-pointer">
                  {isReplacement ? 'Mark Received & Process' : 'Mark Received & Process Refund'}
                </button>
                <button type="button" onClick={() => void updateReq(r, 'Product Received', 'Refund Completed')} className="px-3 h-8 bg-zinc-900 text-white text-xs font-semibold cursor-pointer">
                  {isReplacement ? 'Mark Replacement Completed' : 'Mark Refund Completed'}
                </button>
              </div>
            </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
