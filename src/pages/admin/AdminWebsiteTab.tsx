import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Edit3, Plus, Trash2, Upload, X } from 'lucide-react';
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
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useStore } from '../../context/StoreContext';
import {
  Banner,
  CategoryDoc,
  CategorySlug,
  CategoryTileDoc,
  DEFAULT_CATEGORY_TILES,
  DEFAULT_PROMO_STRIP_MESSAGES,
  Product,
  UserProfile,
} from '../../types';
import { compressImageFile, extractErrorMessage } from '../../lib/media';
import { SafeImage } from '../../components/SafeImage';

export const AdminBannersTab: React.FC = () => {
  const { refreshCatalog, showToast } = useStore();
  const [banners, setBanners] = useState<Banner[]>([]);
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [ctaLabel, setCtaLabel] = useState('Shop Now');
  const [targetCategory, setTargetCategory] = useState('WOMEN');
  const [imageUrl, setImageUrl] = useState('');
  const [saving, setSaving] = useState(false);

  const load = async () => {
    const snap = await getDocs(query(collection(db, 'banners'), limit(20)));
    setBanners(
      snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Banner, 'id'>) }))
        .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
    );
  };

  useEffect(() => {
    void load();
  }, []);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, {
        maxWidth: 1400,
        maxHeight: 720,
        quality: 0.78,
        maxChars: 420000,
      });
      setImageUrl(dataUrl);
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const handleAddBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!imageUrl || !title.trim()) {
      showToast('Please provide both banner title and image.', 'error');
      return;
    }
    setSaving(true);
    const id = `banner_${Date.now().toString(36)}`;
    try {
      await setDoc(doc(db, 'banners', id), {
        title: title.trim().slice(0, 120),
        subtitle: subtitle.trim().slice(0, 240),
        ctaLabel: ctaLabel.trim().slice(0, 40) || 'Shop Now',
        targetCategory,
        imageUrl,
        displayOrder: banners.length,
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setTitle('');
      setSubtitle('');
      setImageUrl('');
      await Promise.all([load(), refreshCatalog()]);
      showToast('Homepage banner published.', 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleBanner = async (b: Banner) => {
    try {
      await updateDoc(doc(db, 'banners', b.id), { active: !b.active, updatedAt: serverTimestamp() });
      await Promise.all([load(), refreshCatalog()]);
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const removeBanner = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'banners', id));
      await Promise.all([load(), refreshCatalog()]);
      showToast('Banner deleted.', 'neutral');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  return (
    <div className="space-y-6">
      <h2 className="font-display text-xl font-semibold text-zinc-900">Homepage Banners</h2>

      <form onSubmit={handleAddBanner} className="border border-zinc-200 bg-zinc-50 p-5 space-y-4">
        <p className="text-xs font-semibold uppercase tracking-wider text-zinc-900">Upload Promotional Banner</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input required placeholder="Headline title" value={title} onChange={(e) => setTitle(e.target.value)} className="h-10 px-3 bg-white border border-zinc-300 text-sm" />
          <input placeholder="Subtitle" value={subtitle} onChange={(e) => setSubtitle(e.target.value)} className="h-10 px-3 bg-white border border-zinc-300 text-sm" />
          <input placeholder="Button label (e.g. Shop Edit)" value={ctaLabel} onChange={(e) => setCtaLabel(e.target.value)} className="h-10 px-3 bg-white border border-zinc-300 text-sm" />
          <select value={targetCategory} onChange={(e) => setTargetCategory(e.target.value)} className="h-10 px-3 bg-white border border-zinc-300 text-sm">
            {['MEN', 'WOMEN', 'KIDS', 'HOME', 'BEAUTY', 'GENZ', 'ALL'].map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <label className="inline-flex items-center gap-2 px-4 h-10 bg-zinc-900 text-white text-xs font-semibold cursor-pointer">
            <Upload className="w-4 h-4" />
            {imageUrl ? 'Replace Banner Image' : 'Upload Banner Image'}
            <input type="file" accept="image/*" onChange={handleUpload} className="hidden" />
          </label>
          {imageUrl && <img src={imageUrl} alt="Banner preview" className="h-12 w-24 object-cover border border-zinc-300" />}
          <button type="submit" disabled={saving} className="ml-auto inline-flex items-center gap-1.5 px-5 h-10 bg-rose-600 text-white text-xs font-semibold cursor-pointer">
            <Plus className="w-4 h-4" />
            {saving ? 'Uploading...' : 'Publish Banner'}
          </button>
        </div>
      </form>

      <div className="space-y-3">
        {banners.map((b) => (
          <div key={b.id} className="border border-zinc-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="w-full sm:w-40 aspect-[16/9] bg-zinc-100 shrink-0 overflow-hidden">
              <SafeImage src={b.imageUrl} alt={b.title} className="w-full h-full object-cover" />
            </div>
            <div className="flex-1 min-w-0">
              <h3 className="text-sm font-semibold text-zinc-900">{b.title}</h3>
              <p className="text-xs text-zinc-600 mt-0.5">{b.subtitle}</p>
              <p className="text-[11px] text-zinc-500 mt-1">
                {b.active ? 'Active' : 'Hidden'} · Target: {b.targetCategory}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => void toggleBanner(b)} className="px-3 h-8 border border-zinc-300 text-xs font-medium cursor-pointer">
                {b.active ? 'Hide' : 'Show'}
              </button>
              <button type="button" onClick={() => void removeBanner(b.id)} className="p-1.5 text-zinc-400 hover:text-rose-600 cursor-pointer" aria-label="Delete banner">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export const AdminCategoriesTab: React.FC = () => {
  const { categories, refreshCatalog, showToast } = useStore();
  const [newSubMap, setNewSubMap] = useState<Record<string, string>>({});
  const [tiles, setTiles] = useState<CategoryTileDoc[]>([]);
  const [productCounts, setProductCounts] = useState<Record<string, number>>({});
  const [tileName, setTileName] = useState('');
  const [tileDiscount, setTileDiscount] = useState('40-70% OFF');
  const [tileCat, setTileCat] = useState<CategorySlug | 'ALL'>('WOMEN');
  const [tileSub, setTileSub] = useState('');
  const [tileOrder, setTileOrder] = useState(0);
  const [tileImage, setTileImage] = useState('');
  const [savingTile, setSavingTile] = useState(false);
  const submittingRef = useRef(false);

  // Edit / Rename modal state
  const [editingTile, setEditingTile] = useState<CategoryTileDoc | null>(null);
  const [editName, setEditName] = useState('');
  const [editDiscount, setEditDiscount] = useState('');
  const [editCat, setEditCat] = useState<CategorySlug | 'ALL'>('MEN');
  const [editSub, setEditSub] = useState('');
  const [editOrder, setEditOrder] = useState(0);
  const [editImage, setEditImage] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Safe Delete + Product Reassignment modal state
  const [deleteTarget, setDeleteTarget] = useState<CategoryTileDoc | null>(null);
  const [deleteProducts, setDeleteProducts] = useState<Product[]>([]);
  const [checkingDelete, setCheckingDelete] = useState(false);
  const [reassignToId, setReassignToId] = useState('');
  const [deletingTile, setDeletingTile] = useState(false);

  const loadTiles = async () => {
    const [tileSnap, prodSnap] = await Promise.all([
      getDocs(query(collection(db, 'category_tiles'), limit(120))),
      getDocs(query(collection(db, 'products'), limit(200))),
    ]);
    setTiles(
      tileSnap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<CategoryTileDoc, 'id'>) }))
        .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
    );
    const counts: Record<string, number> = {};
    prodSnap.docs.forEach((d) => {
      const catId = (d.data() as Product).categoryId;
      if (catId) counts[catId] = (counts[catId] || 0) + 1;
    });
    setProductCounts(counts);
  };

  useEffect(() => {
    void loadTiles();
  }, []);

  const handleTileImage = async (e: React.ChangeEvent<HTMLInputElement>, forEdit = false) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, {
        maxWidth: 600,
        maxHeight: 800,
        quality: 0.78,
        maxChars: 340000,
      });
      if (forEdit) {
        setEditImage(dataUrl);
      } else {
        setTileImage(dataUrl);
      }
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleAddTile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    const cleanName = tileName.trim().slice(0, 60);
    if (!cleanName || !tileImage) {
      showToast('Please enter a category name and upload an image.', 'error');
      return;
    }
    const duplicate = tiles.some(
      (t) => t.name.trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (duplicate) {
      showToast(`Category "${cleanName}" already exists in the database.`, 'error');
      return;
    }
    submittingRef.current = true;
    setSavingTile(true);
    const slugPart = cleanName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32);
    const id = `tile_${slugPart || 'cat'}_${Date.now().toString(36)}`;
    try {
      await setDoc(doc(db, 'category_tiles', id), {
        name: cleanName,
        discountText: tileDiscount.trim().slice(0, 40),
        imageUrl: tileImage,
        targetCategory: tileCat,
        targetSubcategory: tileSub.trim().slice(0, 60),
        displayOrder: Number(tileOrder) || tiles.length,
        active: true,
        updatedAt: serverTimestamp(),
      });
      setTileName('');
      setTileSub('');
      setTileImage('');
      await Promise.all([loadTiles(), refreshCatalog()]);
      showToast(`Category "${cleanName}" added. It is now available in the Product Upload dropdown.`, 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSavingTile(false);
      submittingRef.current = false;
    }
  };

  const seedStarterTiles = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSavingTile(true);
    try {
      const batch = writeBatch(db);
      DEFAULT_CATEGORY_TILES.forEach((t) => {
        batch.set(doc(db, 'category_tiles', t.id), {
          name: t.name,
          discountText: t.discountText,
          imageUrl: t.imageUrl,
          targetCategory: t.targetCategory,
          targetSubcategory: t.targetSubcategory,
          displayOrder: t.displayOrder,
          active: t.active,
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
      await Promise.all([loadTiles(), refreshCatalog()]);
      showToast('Loaded 20 homepage category cards into the database.', 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSavingTile(false);
      submittingRef.current = false;
    }
  };

  const openEditTile = (t: CategoryTileDoc) => {
    setEditingTile(t);
    setEditName(t.name);
    setEditDiscount(t.discountText || '');
    setEditCat(t.targetCategory);
    setEditSub(t.targetSubcategory || '');
    setEditOrder(t.displayOrder ?? 0);
    setEditImage(t.imageUrl);
  };

  const handleSaveEditTile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTile || submittingRef.current) return;
    const cleanName = editName.trim().slice(0, 60);
    if (!cleanName || !editImage) {
      showToast('Category name and image are required.', 'error');
      return;
    }
    const duplicate = tiles.some(
      (t) => t.id !== editingTile.id && t.name.trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (duplicate) {
      showToast(`Another category named "${cleanName}" already exists.`, 'error');
      return;
    }
    submittingRef.current = true;
    setSavingEdit(true);
    const navSlug: CategorySlug = editCat === 'ALL' ? 'MEN' : editCat;
    const nameChanged = cleanName !== editingTile.name;

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'category_tiles', editingTile.id), {
        name: cleanName,
        discountText: editDiscount.trim().slice(0, 40),
        imageUrl: editImage,
        targetCategory: editCat,
        targetSubcategory: editSub.trim().slice(0, 60),
        displayOrder: Number(editOrder) || 0,
        active: editingTile.active,
        updatedAt: serverTimestamp(),
      });

      // Propagate renamed category name across all linked products in database
      if (nameChanged || editCat !== editingTile.targetCategory) {
        const linkedSnap = await getDocs(
          query(collection(db, 'products'), where('categoryId', '==', editingTile.id), limit(150))
        );
        linkedSnap.docs.forEach((pDoc) => {
          batch.update(pDoc.ref, {
            categoryName: cleanName,
            subcategory: cleanName,
            category: navSlug,
            updatedAt: serverTimestamp(),
          });
        });
      }

      await batch.commit();
      setEditingTile(null);
      await Promise.all([loadTiles(), refreshCatalog()]);
      showToast(
        nameChanged
          ? `Renamed category to "${cleanName}" and updated linked products.`
          : `Category "${cleanName}" updated.`,
        'success'
      );
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSavingEdit(false);
      submittingRef.current = false;
    }
  };

  const toggleTile = async (t: CategoryTileDoc) => {
    try {
      await updateDoc(doc(db, 'category_tiles', t.id), {
        active: !t.active,
        updatedAt: serverTimestamp(),
      });
      await Promise.all([loadTiles(), refreshCatalog()]);
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const requestDeleteTile = async (t: CategoryTileDoc) => {
    setDeleteTarget(t);
    setDeleteProducts([]);
    setReassignToId('');
    setCheckingDelete(true);
    try {
      const linkedSnap = await getDocs(
        query(collection(db, 'products'), where('categoryId', '==', t.id), limit(150))
      );
      setDeleteProducts(
        linkedSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) }))
      );
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
      setDeleteTarget(null);
    } finally {
      setCheckingDelete(false);
    }
  };

  const confirmDeleteTile = async () => {
    if (!deleteTarget || submittingRef.current) return;
    const otherCategories = tiles.filter((t) => t.id !== deleteTarget.id);

    if (deleteProducts.length > 0) {
      const targetCat = otherCategories.find((t) => t.id === reassignToId);
      if (!targetCat) {
        showToast('Please select a destination category to reassign existing products.', 'error');
        return;
      }
      submittingRef.current = true;
      setDeletingTile(true);
      const navSlug: CategorySlug =
        targetCat.targetCategory === 'ALL' ? 'MEN' : targetCat.targetCategory;
      try {
        const batch = writeBatch(db);
        deleteProducts.forEach((p) => {
          batch.update(doc(db, 'products', p.id), {
            categoryId: targetCat.id,
            categoryName: targetCat.name.trim().slice(0, 60),
            subcategory: targetCat.name.trim().slice(0, 60),
            category: navSlug,
            updatedAt: serverTimestamp(),
          });
        });
        batch.delete(doc(db, 'category_tiles', deleteTarget.id));
        await batch.commit();
        showToast(
          `Reassigned ${deleteProducts.length} ${deleteProducts.length === 1 ? 'product' : 'products'} to "${targetCat.name}" and deleted "${deleteTarget.name}".`,
          'success'
        );
        setDeleteTarget(null);
        await Promise.all([loadTiles(), refreshCatalog()]);
      } catch (err) {
        showToast(extractErrorMessage(err), 'error');
      } finally {
        setDeletingTile(false);
        submittingRef.current = false;
      }
      return;
    }

    submittingRef.current = true;
    setDeletingTile(true);
    try {
      await deleteDoc(doc(db, 'category_tiles', deleteTarget.id));
      showToast(`Category "${deleteTarget.name}" deleted.`, 'neutral');
      setDeleteTarget(null);
      await Promise.all([loadTiles(), refreshCatalog()]);
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setDeletingTile(false);
      submittingRef.current = false;
    }
  };

  const addSubcategory = async (cat: CategoryDoc) => {
    const label = (newSubMap[cat.slug] || '').trim().slice(0, 40);
    if (!label || cat.subcategories.includes(label)) return;
    try {
      await setDoc(doc(db, 'categories', cat.slug), {
        name: cat.name,
        slug: cat.slug,
        subcategories: [...cat.subcategories, label].slice(0, 30),
        displayOrder: cat.displayOrder,
        active: true,
        updatedAt: serverTimestamp(),
      });
      setNewSubMap((prev) => ({ ...prev, [cat.slug]: '' }));
      await refreshCatalog();
      showToast(`Added "${label}" under ${cat.name}.`, 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const removeSubcategory = async (cat: CategoryDoc, sub: string) => {
    try {
      await setDoc(doc(db, 'categories', cat.slug), {
        name: cat.name,
        slug: cat.slug,
        subcategories: cat.subcategories.filter((s) => s !== sub),
        displayOrder: cat.displayOrder,
        active: true,
        updatedAt: serverTimestamp(),
      });
      await refreshCatalog();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const deleteReplacementOptions = deleteTarget
    ? tiles.filter((t) => t.id !== deleteTarget.id && t.active !== false)
    : [];

  return (
    <div className="space-y-8">
      {/* Homepage Shop By Category Cards Manager */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-semibold text-zinc-900">Homepage Shop By Category Cards</h2>
            <p className="text-xs text-zinc-600 mt-0.5">
              These categories power both the homepage grid and the dynamic Product Upload dropdown.
            </p>
          </div>
          {tiles.length === 0 && (
            <button
              type="button"
              disabled={savingTile}
              onClick={() => void seedStarterTiles()}
              className="px-4 h-9 bg-[#FF3F6C] hover:bg-[#E62E5C] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              Load 20 Starter Tiles to Customize
            </button>
          )}
        </div>

        <form onSubmit={handleAddTile} className="border border-zinc-200 bg-zinc-50 p-4 space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-zinc-900">Add New Product Category</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <input required placeholder="Category Name" value={tileName} onChange={(e) => setTileName(e.target.value)} className="h-9 px-3 bg-white border border-zinc-300 text-xs" />
            <input placeholder="Discount (e.g. 50-80% OFF)" value={tileDiscount} onChange={(e) => setTileDiscount(e.target.value)} className="h-9 px-3 bg-white border border-zinc-300 text-xs" />
            <select value={tileCat} onChange={(e) => setTileCat(e.target.value as CategorySlug | 'ALL')} className="h-9 px-3 bg-white border border-zinc-300 text-xs">
              {['MEN', 'WOMEN', 'KIDS', 'HOME', 'BEAUTY', 'GENZ', 'ALL'].map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <input placeholder="Subcategory (optional)" value={tileSub} onChange={(e) => setTileSub(e.target.value)} className="h-9 px-3 bg-white border border-zinc-300 text-xs" />
            <input type="number" min={0} max={200} placeholder="Order" value={tileOrder} onChange={(e) => setTileOrder(Number(e.target.value))} className="h-9 px-3 bg-white border border-zinc-300 text-xs" />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 px-3.5 h-9 bg-zinc-900 text-white text-xs font-semibold cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              {tileImage ? 'Replace Card Photo' : 'Upload Card Photo'}
              <input type="file" accept="image/*" onChange={(e) => void handleTileImage(e, false)} className="hidden" />
            </label>
            {tileImage && <img src={tileImage} alt="Preview" className="h-10 w-8 object-cover border border-zinc-300" />}
            <button type="submit" disabled={savingTile} className="ml-auto inline-flex items-center gap-1.5 px-4 h-9 bg-[#FF3F6C] text-white text-xs font-semibold cursor-pointer disabled:opacity-50">
              <Plus className="w-3.5 h-3.5" />
              {savingTile ? 'Saving...' : 'Add Category'}
            </button>
          </div>
        </form>

        {tiles.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
            {tiles.map((t) => (
              <div key={t.id} className={`border p-1.5 bg-[#FFF4E6] ${t.active ? 'border-[#E8C89E]' : 'border-zinc-300 opacity-55'}`}>
                <div className="aspect-[3/4] bg-white overflow-hidden">
                  <SafeImage src={t.imageUrl} alt={t.name} className="w-full h-full object-cover object-top" />
                </div>
                <p className="text-[11px] font-semibold text-[#282C3F] truncate mt-1">{t.name}</p>
                <p className="text-[10px] font-bold text-[#FF3F6C] truncate">{t.discountText}</p>
                <p className="text-[9px] text-zinc-600 tabular-nums">
                  {productCounts[t.id] || 0} {(productCounts[t.id] || 0) === 1 ? 'product' : 'products'} · {t.targetCategory}
                </p>
                <div className="flex items-center justify-between gap-1 pt-1.5">
                  <button type="button" onClick={() => openEditTile(t)} className="inline-flex items-center gap-0.5 px-1.5 py-0.5 border border-zinc-300 bg-white text-[10px] font-medium cursor-pointer hover:border-zinc-900">
                    <Edit3 className="w-2.5 h-2.5" />
                    Edit
                  </button>
                  <button type="button" onClick={() => void toggleTile(t)} className="px-1.5 py-0.5 border border-zinc-300 bg-white text-[10px] font-medium cursor-pointer">
                    {t.active ? 'Hide' : 'Show'}
                  </button>
                  <button type="button" onClick={() => void requestDeleteTile(t)} className="p-0.5 text-zinc-500 hover:text-rose-600 cursor-pointer" aria-label={`Delete ${t.name}`}>
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Edit / Rename Category Modal */}
      {editingTile && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md border border-zinc-200 shadow-2xl">
            <div className="px-5 py-3.5 border-b border-zinc-200 flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-zinc-900">Edit / Rename Category</h3>
              <button type="button" onClick={() => setEditingTile(null)} className="p-1 text-zinc-500 hover:text-zinc-900 cursor-pointer" aria-label="Close modal">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEditTile} className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-zinc-900 mb-1">Category Name *</label>
                <input required maxLength={60} value={editName} onChange={(e) => setEditName(e.target.value)} className="w-full h-9 px-3 border border-zinc-300 text-xs" />
                <p className="text-[10px] text-zinc-500 mt-1">
                  Renaming updates this category across the homepage, dropdowns, and all linked products.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-zinc-900 mb-1">Discount Label</label>
                  <input maxLength={40} value={editDiscount} onChange={(e) => setEditDiscount(e.target.value)} className="w-full h-9 px-3 border border-zinc-300 text-xs" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-900 mb-1">Nav Section</label>
                  <select value={editCat} onChange={(e) => setEditCat(e.target.value as CategorySlug | 'ALL')} className="w-full h-9 px-3 border border-zinc-300 text-xs bg-white">
                    {['MEN', 'WOMEN', 'KIDS', 'HOME', 'BEAUTY', 'GENZ', 'ALL'].map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-zinc-900 mb-1">Subcategory Label</label>
                  <input maxLength={60} value={editSub} onChange={(e) => setEditSub(e.target.value)} className="w-full h-9 px-3 border border-zinc-300 text-xs" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-900 mb-1">Display Order</label>
                  <input type="number" min={0} max={200} value={editOrder} onChange={(e) => setEditOrder(Number(e.target.value))} className="w-full h-9 px-3 border border-zinc-300 text-xs" />
                </div>
              </div>
              <div className="flex items-center gap-3 pt-1">
                <SafeImage src={editImage} alt={editName} className="h-14 w-11 object-cover border border-zinc-200 bg-zinc-50" />
                <label className="inline-flex items-center gap-2 px-3 h-9 bg-zinc-900 text-white text-xs font-semibold cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Replace Photo
                  <input type="file" accept="image/*" onChange={(e) => void handleTileImage(e, true)} className="hidden" />
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-zinc-100">
                <button type="button" onClick={() => setEditingTile(null)} className="px-4 h-9 border border-zinc-300 text-xs font-semibold cursor-pointer">Cancel</button>
                <button type="submit" disabled={savingEdit} className="px-5 h-9 bg-[#FF3F6C] text-white text-xs font-semibold cursor-pointer disabled:opacity-50">
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Safe Delete + Product Reassignment Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md border border-zinc-200 shadow-2xl">
            <div className="px-5 py-3.5 border-b border-zinc-200 flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-zinc-900 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600" />
                Delete Category
              </h3>
              <button type="button" onClick={() => setDeleteTarget(null)} className="p-1 text-zinc-500 hover:text-zinc-900 cursor-pointer" aria-label="Close modal">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              {checkingDelete ? (
                <p className="text-xs text-zinc-600">Checking products assigned to &ldquo;{deleteTarget.name}&rdquo;...</p>
              ) : deleteProducts.length > 0 ? (
                <>
                  <p className="text-xs text-zinc-700 leading-relaxed">
                    <strong>{deleteProducts.length}</strong> {deleteProducts.length === 1 ? 'product is' : 'products are'} currently assigned to <strong>&ldquo;{deleteTarget.name}&rdquo;</strong>. Please reassign {deleteProducts.length === 1 ? 'it' : 'them'} to another category before deleting.
                  </p>
                  <div className="max-h-28 overflow-y-auto border border-zinc-200 bg-zinc-50 divide-y divide-zinc-200">
                    {deleteProducts.map((p) => (
                      <div key={p.id} className="px-3 py-1.5 text-[11px] text-zinc-800 truncate">
                        {p.title}
                      </div>
                    ))}
                  </div>
                  {deleteReplacementOptions.length === 0 ? (
                    <p className="text-xs text-rose-700">
                      Create another active category first so you can reassign these products safely.
                    </p>
                  ) : (
                    <div>
                      <label htmlFor="reassign-cat-select" className="block text-xs font-semibold text-zinc-900 mb-1">
                        Reassign Products To *
                      </label>
                      <select
                        id="reassign-cat-select"
                        value={reassignToId}
                        onChange={(e) => setReassignToId(e.target.value)}
                        className="w-full h-9 px-3 border border-zinc-300 text-xs bg-white"
                      >
                        <option value="">-- Select Target Category --</option>
                        {deleteReplacementOptions.map((c) => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </select>
                    </div>
                  )}
                </>
              ) : (
                <p className="text-xs text-zinc-700">
                  No products are assigned to <strong>&ldquo;{deleteTarget.name}&rdquo;</strong>. Are you sure you want to delete this category?
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-zinc-100">
                <button type="button" onClick={() => setDeleteTarget(null)} className="px-4 h-9 border border-zinc-300 text-xs font-semibold cursor-pointer">
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={
                    checkingDelete ||
                    deletingTile ||
                    (deleteProducts.length > 0 && (!reassignToId || deleteReplacementOptions.length === 0))
                  }
                  onClick={() => void confirmDeleteTile()}
                  className="px-4 h-9 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {deletingTile
                    ? 'Processing...'
                    : deleteProducts.length > 0
                    ? 'Reassign & Delete'
                    : 'Confirm Delete'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Navigation Categories & Subcategories */}
      <section className="space-y-4 pt-4 border-t border-zinc-200">
        <h2 className="font-display text-xl font-semibold text-zinc-900">Navigation Categories & Subcategories</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {categories.map((cat) => (
            <div key={cat.slug} className="border border-zinc-200 bg-white p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-zinc-900">{cat.name}</h3>
                <span className="text-[11px] font-mono text-zinc-500">{cat.slug}</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {cat.subcategories.map((sub) => (
                  <span key={sub} className="inline-flex items-center gap-1 px-2 py-1 bg-zinc-100 text-xs text-zinc-800">
                    {sub}
                    <button
                      type="button"
                      onClick={() => void removeSubcategory(cat, sub)}
                      className="text-zinc-400 hover:text-rose-600 cursor-pointer"
                      aria-label={`Remove ${sub}`}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex gap-2 pt-1">
                <input
                  type="text"
                  placeholder="Add subcategory..."
                  value={newSubMap[cat.slug] || ''}
                  onChange={(e) => setNewSubMap((prev) => ({ ...prev, [cat.slug]: e.target.value }))}
                  className="flex-1 h-9 px-3 border border-zinc-300 text-xs"
                />
                <button
                  type="button"
                  onClick={() => void addSubcategory(cat)}
                  className="px-3 h-9 bg-zinc-900 text-white text-xs font-semibold cursor-pointer"
                >
                  Add
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

export const AdminCustomersTab: React.FC = () => {
  const [customers, setCustomers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const snap = await getDocs(query(collection(db, 'users'), limit(100)));
        setCustomers(snap.docs.map((d) => d.data() as UserProfile));
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, []);

  return (
    <div className="space-y-4">
      <h2 className="font-display text-xl font-semibold text-zinc-900">Customer Accounts</h2>
      {loading ? (
        <p className="text-sm text-zinc-500">Loading customers...</p>
      ) : customers.length === 0 ? (
        <p className="text-sm text-zinc-500 border border-zinc-200 p-8 bg-zinc-50">No customer profiles yet.</p>
      ) : (
        <div className="border border-zinc-200 bg-white divide-y divide-zinc-100">
          {customers.map((c) => (
            <div key={c.uid} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-zinc-900">{c.displayName}</p>
                <p className="text-xs text-zinc-600">{c.email}</p>
              </div>
              <span className="text-[11px] font-mono text-zinc-500">{c.uid}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const AdminSettingsTab: React.FC = () => {
  const { storeSettings, showToast, user } = useStore();
  const [supportEmail, setSupportEmail] = useState(storeSettings.supportEmail);
  const [adminOnline, setAdminOnline] = useState(storeSettings.adminOnline);
  const [maintenanceMode, setMaintenanceMode] = useState(Boolean(storeSettings.maintenanceMode));
  const [maintenanceMessage, setMaintenanceMessage] = useState(storeSettings.maintenanceMessage || '');
  const [returnWindowDays, setReturnWindowDays] = useState(storeSettings.returnWindowDays ?? 7);
  const [gstNumber, setGstNumber] = useState(storeSettings.gstNumber || '');
  const [gstRate, setGstRate] = useState(storeSettings.gstRate ?? 0);
  const [promoText, setPromoText] = useState(
    (storeSettings.promoStripMessages && storeSettings.promoStripMessages.length > 0
      ? storeSettings.promoStripMessages
      : DEFAULT_PROMO_STRIP_MESSAGES
    ).join('\n')
  );
  const [registeredBusinessInfo, setRegisteredBusinessInfo] = useState(
    storeSettings.registeredBusinessInfo || ''
  );
  const [directUpiEnabled, setDirectUpiEnabled] = useState(Boolean(storeSettings.directUpiEnabled));
  const [productQrEnabled, setProductQrEnabled] = useState(storeSettings.productQrEnabled !== false);
  const [upiId, setUpiId] = useState(storeSettings.upiId || '');
  const [upiPayeeName, setUpiPayeeName] = useState(storeSettings.upiPayeeName || 'MYNTRAZON');
  const [upiTransactionNote, setUpiTransactionNote] = useState(
    storeSettings.upiTransactionNote || 'Myntrazon Order Payment'
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setSupportEmail(storeSettings.supportEmail);
    setAdminOnline(storeSettings.adminOnline);
    setMaintenanceMode(Boolean(storeSettings.maintenanceMode));
    setMaintenanceMessage(storeSettings.maintenanceMessage || '');
    setReturnWindowDays(storeSettings.returnWindowDays ?? 7);
    setGstNumber(storeSettings.gstNumber || '');
    setGstRate(storeSettings.gstRate ?? 0);
    setPromoText(
      (storeSettings.promoStripMessages && storeSettings.promoStripMessages.length > 0
        ? storeSettings.promoStripMessages
        : DEFAULT_PROMO_STRIP_MESSAGES
      ).join('\n')
    );
    setRegisteredBusinessInfo(storeSettings.registeredBusinessInfo || '');
    setDirectUpiEnabled(Boolean(storeSettings.directUpiEnabled));
    setProductQrEnabled(storeSettings.productQrEnabled !== false);
    setUpiId(storeSettings.upiId || '');
    setUpiPayeeName(storeSettings.upiPayeeName || 'MYNTRAZON');
    setUpiTransactionNote(storeSettings.upiTransactionNote || 'Myntrazon Order Payment');
  }, [storeSettings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUpiId = upiId.trim();
    const cleanPayeeName = (upiPayeeName.trim() || 'MYNTRAZON').slice(0, 80);
    const cleanUpiNote = (upiTransactionNote.trim() || 'Myntrazon Order Payment').slice(0, 80);
    const { isValidUpiId } = await import('../../lib/upi');

    if (directUpiEnabled && !isValidUpiId(cleanUpiId)) {
      showToast('Please enter a valid UPI ID (example: name@bank) before enabling Direct UPI.', 'error');
      return;
    }
    if (cleanUpiId && !isValidUpiId(cleanUpiId)) {
      showToast('Invalid UPI ID format. Use name@bank format without spaces.', 'error');
      return;
    }

    setSaving(true);
    try {
      const cleanReturnDays = Math.min(90, Math.max(0, Number(returnWindowDays) || 0));
      const cleanGstRate = Math.min(28, Math.max(0, Number(gstRate) || 0));
      const cleanPromos = promoText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .slice(0, 8);
      await setDoc(doc(db, 'store_settings', 'general'), {
        supportEmail: supportEmail.trim().slice(0, 150),
        adminOnline,
        maintenanceMode,
        maintenanceMessage: maintenanceMessage.trim().slice(0, 400),
        returnWindowDays: cleanReturnDays,
        gstNumber: gstNumber.trim().slice(0, 30),
        gstRate: cleanGstRate,
        promoStripMessages: cleanPromos,
        registeredBusinessInfo: registeredBusinessInfo.trim().slice(0, 300),
        directUpiEnabled,
        productQrEnabled,
        upiId: cleanUpiId.slice(0, 165),
        upiPayeeName: cleanPayeeName,
        upiTransactionNote: cleanUpiNote,
        updatedAt: serverTimestamp(),
      });
      if (user) {
        const { recordAdminLog } = await import('../../lib/audit');
        await recordAdminLog({
          action: 'UPDATE_STORE_SETTINGS',
          entityType: 'settings',
          entityId: 'general',
          details: `Maintenance: ${maintenanceMode ? 'ON' : 'OFF'}, Return window: ${cleanReturnDays}d, GST: ${gstNumber.trim() ? 'configured' : 'unset'}, Direct UPI: ${directUpiEnabled ? cleanUpiId : 'OFF'}, Product QR Upload: ${productQrEnabled ? 'ON' : 'OFF'}`,
          adminEmail: user.email || '',
          adminUid: user.uid,
        });
      }
      showToast('Store settings saved.', 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="max-w-xl border border-zinc-200 bg-white p-6 space-y-6">
      <div>
        <h2 className="font-display text-xl font-semibold text-zinc-900">Store & Operations Settings</h2>
        <p className="text-xs text-zinc-600 mt-1">
          Myntrazon displays ONLY an official email address for customer contact. Do not enter phone or WhatsApp numbers.
        </p>
      </div>

      <div className="space-y-4">
        <div>
          <label className="block text-xs font-semibold text-zinc-900 mb-1">
            Official Customer Support Email
          </label>
          <input
            type="email"
            required
            value={supportEmail}
            onChange={(e) => setSupportEmail(e.target.value)}
            className="w-full h-10 px-3 border border-zinc-300 text-sm focus:border-zinc-900 focus:outline-none"
          />
        </div>
        <label className="flex items-center gap-2.5 text-sm text-zinc-800 cursor-pointer">
          <input
            type="checkbox"
            checked={adminOnline}
            onChange={(e) => setAdminOnline(e.target.checked)}
            className="accent-rose-600 w-4 h-4"
          />
          Show admin as <strong>Online</strong> in Live Customer Chat
        </label>
      </div>

      <div className="border-t border-zinc-200 pt-5 space-y-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-900">
          Maintenance Mode
        </h3>
        <label className="flex items-center gap-2.5 text-sm text-zinc-800 cursor-pointer">
          <input
            type="checkbox"
            checked={maintenanceMode}
            onChange={(e) => setMaintenanceMode(e.target.checked)}
            className="accent-rose-600 w-4 h-4"
          />
          Enable Maintenance Mode (blocks storefront for customers; admin retains access)
        </label>
        <div>
          <label className="block text-xs font-semibold text-zinc-900 mb-1">
            Maintenance Message
          </label>
          <textarea
            rows={2}
            maxLength={400}
            value={maintenanceMessage}
            onChange={(e) => setMaintenanceMessage(e.target.value)}
            placeholder="We are updating our collection. Please check back shortly."
            className="w-full p-3 border border-zinc-300 text-sm focus:border-zinc-900 focus:outline-none"
          />
        </div>
      </div>

      <div className="border-t border-zinc-200 pt-5 space-y-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-900">
          Returns & Invoice Tax Details
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-zinc-900 mb-1">
              Return Window (Days)
            </label>
            <input
              type="number"
              min={0}
              max={90}
              value={returnWindowDays}
              onChange={(e) => setReturnWindowDays(Number(e.target.value))}
              className="w-full h-10 px-3 border border-zinc-300 text-sm focus:border-zinc-900 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-zinc-900 mb-1">
              Included GST Rate (%)
            </label>
            <input
              type="number"
              min={0}
              max={28}
              step="0.5"
              value={gstRate}
              onChange={(e) => setGstRate(Number(e.target.value))}
              className="w-full h-10 px-3 border border-zinc-300 text-sm focus:border-zinc-900 focus:outline-none"
            />
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold text-zinc-900 mb-1">
            GSTIN (Optional)
          </label>
          <input
            type="text"
            maxLength={30}
            value={gstNumber}
            onChange={(e) => setGstNumber(e.target.value.toUpperCase())}
            placeholder="Leave blank if not GST registered"
            className="w-full h-10 px-3 border border-zinc-300 text-sm font-mono focus:border-zinc-900 focus:outline-none"
          />
          <p className="text-[11px] text-zinc-500 mt-1">
            GSTIN and included GST breakdown are printed on PDF invoices only when a valid GSTIN is saved here.
          </p>
        </div>
      </div>

      <div className="border-t border-zinc-200 pt-5 space-y-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-900">
          Homepage Promotional Strip & Footer Info
        </h3>
        <div>
          <label className="block text-xs font-semibold text-zinc-900 mb-1">
            Promotional Strip Messages (one per line)
          </label>
          <textarea
            rows={3}
            value={promoText}
            onChange={(e) => setPromoText(e.target.value)}
            placeholder="Special Shopping Offers"
            className="w-full p-3 border border-zinc-300 text-sm focus:border-zinc-900 focus:outline-none"
          />
          <p className="text-[11px] text-zinc-500 mt-1">
            Line 1 &amp; 2 appear on the top offer strip; Line 3 appears on the mid-page pink offer bar.
          </p>
        </div>
        <div>
          <label className="block text-xs font-semibold text-zinc-900 mb-1">
            Registered Business Information (Optional)
          </label>
          <input
            type="text"
            maxLength={300}
            value={registeredBusinessInfo}
            onChange={(e) => setRegisteredBusinessInfo(e.target.value)}
            placeholder="Shown in footer only if filled in (no phone numbers)"
            className="w-full h-10 px-3 border border-zinc-300 text-sm focus:border-zinc-900 focus:outline-none"
          />
        </div>
      </div>

      <div className="border-t border-zinc-200 pt-5 space-y-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-900">
          Direct UPI Intent Payment Settings
        </h3>
        <label className="flex items-center gap-2.5 text-sm text-zinc-800 cursor-pointer">
          <input
            type="checkbox"
            checked={productQrEnabled}
            onChange={(e) => setProductQrEnabled(e.target.checked)}
            className="accent-rose-600 w-4 h-4"
          />
          Enable <strong>Optional Product QR Code Upload</strong> (shows optional per-product QR upload field in Add/Edit Product)
        </label>
        <label className="flex items-center gap-2.5 text-sm text-zinc-800 cursor-pointer">
          <input
            type="checkbox"
            checked={directUpiEnabled}
            onChange={(e) => setDirectUpiEnabled(e.target.checked)}
            className="accent-rose-600 w-4 h-4"
          />
          Enable <strong>Direct UPI Payment</strong> (opens Google Pay, PhonePe, Paytm, BHIM with pre-filled amount + desktop dynamic QR)
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-zinc-900 mb-1">
              Merchant / Store UPI ID {directUpiEnabled ? '*' : '(Optional)'}
            </label>
            <input
              type="text"
              maxLength={165}
              value={upiId}
              onChange={(e) => setUpiId(e.target.value.replace(/\s+/g, ''))}
              placeholder="merchantname@okicici"
              className="w-full h-10 px-3 border border-zinc-300 text-sm font-mono focus:border-zinc-900 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-zinc-900 mb-1">
              Payee Display Name
            </label>
            <input
              type="text"
              maxLength={80}
              value={upiPayeeName}
              onChange={(e) => setUpiPayeeName(e.target.value)}
              placeholder="MYNTRAZON"
              className="w-full h-10 px-3 border border-zinc-300 text-sm focus:border-zinc-900 focus:outline-none"
            />
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold text-zinc-900 mb-1">
            Transaction Note (Shown in UPI App)
          </label>
          <input
            type="text"
            maxLength={80}
            value={upiTransactionNote}
            onChange={(e) => setUpiTransactionNote(e.target.value)}
            placeholder="Myntrazon Order Payment"
            className="w-full h-10 px-3 border border-zinc-300 text-sm focus:border-zinc-900 focus:outline-none"
          />
        </div>
        <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 p-3 leading-relaxed">
          <strong>Verification Note:</strong> Direct UPI Intent pre-fills your UPI ID and exact payable amount in the customer&apos;s UPI app and generates a dynamic QR code for desktop users. Orders stay <strong>Payment Verification Pending</strong> until you verify the UTR / screenshot manually. Fully automatic server-side verification requires connecting a Payment Gateway (e.g., Razorpay or Cashfree) with backend webhook credentials.
        </p>
      </div>

      <button type="submit" disabled={saving} className="px-6 h-10 bg-zinc-900 text-white text-xs font-semibold cursor-pointer">
        {saving ? 'Saving...' : 'Save Settings'}
      </button>
    </form>
  );
};
