import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Plus,
  QrCode,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { useStore } from '../../context/StoreContext';
import { CategorySlug, CategoryTileDoc, DEFAULT_CATEGORY_TILES, Product } from '../../types';
import {
  compressImageFile,
  createProductId,
  extractErrorMessage,
} from '../../lib/media';
import { calculateProductPricing } from '../../lib/pricing';
import { seedStarterCatalog } from '../../lib/seedData';
import { SafeImage } from '../../components/SafeImage';
import { ProductPriceDisplay } from '../../components/ProductPriceDisplay';

const QUICK_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'Free Size', '38', '40', '42', 'UK 7', 'UK 8', 'UK 9', 'UK 10'];

export const AdminProductsTab: React.FC = () => {
  const { user, storeSettings, refreshCatalog, showToast, resolveCategoryName } = useStore();
  const productQrEnabled = storeSettings.productQrEnabled !== false;
  const [togglingQrFeature, setTogglingQrFeature] = useState(false);
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [dbCategories, setDbCategories] = useState<CategoryTileDoc[]>([]);
  const [catsLoading, setCatsLoading] = useState(true);
  const [initializingCats, setInitializingCats] = useState(false);
  const [filterCategoryId, setFilterCategoryId] = useState('');
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);

  // Modal state for Add / Edit
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);

  // STRICTLY the 6 required product fields + Mandatory Dynamic Product Category
  const [photos, setPhotos] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [sizes, setSizes] = useState<string[]>([]);
  const [customSize, setCustomSize] = useState('');
  const [price, setPrice] = useState('');
  const [mrp, setMrp] = useState('');
  const [qrImageData, setQrImageData] = useState('');
  const [initialQrImageData, setInitialQrImageData] = useState('');
  const [hadExistingQr, setHadExistingQr] = useState(false);
  const [selectedCategoryId, setSelectedCategoryId] = useState('');

  // Per-product Return & Replacement Policy
  const [returnAvailable, setReturnAvailable] = useState(false);
  const [returnDays, setReturnDays] = useState('7');
  const [replacementAvailable, setReplacementAvailable] = useState(false);
  const [replacementDays, setReplacementDays] = useState('7');
  const [policyConditions, setPolicyConditions] = useState('');

  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadingQr, setUploadingQr] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const submittingRef = useRef(false);

  const loadDbCategories = useCallback(async () => {
    setCatsLoading(true);
    try {
      const snap = await getDocs(query(collection(db, 'category_tiles'), limit(120)));
      const seenIds = new Set<string>();
      const seenNames = new Set<string>();
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<CategoryTileDoc, 'id'>) }))
        .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
        .filter((item) => {
          const norm = item.name.trim().toLowerCase();
          if (seenIds.has(item.id) || (norm && seenNames.has(norm))) return false;
          seenIds.add(item.id);
          if (norm) seenNames.add(norm);
          return true;
        });
      setDbCategories(list);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'category_tiles');
    } finally {
      setCatsLoading(false);
    }
  }, []);

  const loadAllProducts = useCallback(async () => {
    setLoading(true);
    try {
      const snap = await getDocs(query(collection(db, 'products'), limit(150)));
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) }))
        .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
      setAllProducts(list);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'products');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.all([loadAllProducts(), loadDbCategories()]);
  }, [loadAllProducts, loadDbCategories]);

  // Active categories fetched directly from Firestore database
  const activeDbCategories = useMemo(
    () => dbCategories.filter((c) => c.active !== false),
    [dbCategories]
  );

  const displayedProducts = useMemo(() => {
    if (!filterCategoryId) return allProducts;
    if (filterCategoryId === '__unassigned__') {
      return allProducts.filter((p) => !p.categoryId);
    }
    return allProducts.filter((p) => p.categoryId === filterCategoryId);
  }, [allProducts, filterCategoryId]);

  const initializeDatabaseCategories = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setInitializingCats(true);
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
          active: true,
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
      await Promise.all([loadDbCategories(), refreshCatalog()]);
      showToast('Website categories synced to the database.', 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setInitializingCats(false);
      submittingRef.current = false;
    }
  };

  const handleToggleProductQrFeature = async () => {
    if (togglingQrFeature) return;
    const nextValue = !productQrEnabled;
    setTogglingQrFeature(true);
    try {
      await setDoc(doc(db, 'store_settings', 'general'), {
        supportEmail: (storeSettings.supportEmail || 'support@myntrazon.com').slice(0, 150),
        adminOnline: Boolean(storeSettings.adminOnline),
        maintenanceMode: Boolean(storeSettings.maintenanceMode),
        maintenanceMessage: (storeSettings.maintenanceMessage || '').slice(0, 400),
        returnWindowDays: typeof storeSettings.returnWindowDays === 'number' ? storeSettings.returnWindowDays : 7,
        gstNumber: (storeSettings.gstNumber || '').slice(0, 30),
        gstRate: typeof storeSettings.gstRate === 'number' ? storeSettings.gstRate : 0,
        promoStripMessages: Array.isArray(storeSettings.promoStripMessages)
          ? storeSettings.promoStripMessages.slice(0, 8)
          : [],
        registeredBusinessInfo: (storeSettings.registeredBusinessInfo || '').slice(0, 300),
        upiId: (storeSettings.upiId || '').slice(0, 165),
        upiPayeeName: (storeSettings.upiPayeeName || 'MYNTRAZON').slice(0, 80),
        upiTransactionNote: (storeSettings.upiTransactionNote || 'Myntrazon Order Payment').slice(0, 80),
        directUpiEnabled: Boolean(storeSettings.directUpiEnabled),
        productQrEnabled: nextValue,
        updatedAt: serverTimestamp(),
      });
      if (user) {
        const { recordAdminLog } = await import('../../lib/audit');
        await recordAdminLog({
          action: 'TOGGLE_PRODUCT_QR_FEATURE',
          entityType: 'settings',
          entityId: 'general',
          details: `Optional Product QR Upload ${nextValue ? 'ENABLED' : 'DISABLED'}`,
          adminEmail: user.email || '',
          adminUid: user.uid,
        });
      }
      showToast(
        nextValue
          ? 'Optional Product QR Code Upload enabled.'
          : 'Product QR Code Upload hidden (existing saved QR codes are kept safe).',
        'success'
      );
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setTogglingQrFeature(false);
    }
  };

  const openCreateForm = () => {
    setEditing(null);
    setPhotos([]);
    setTitle('');
    setDescription('');
    setSizes(['S', 'M', 'L', 'XL']);
    setCustomSize('');
    setPrice('');
    setMrp('');
    setQrImageData('');
    setInitialQrImageData('');
    setHadExistingQr(false);
    setSelectedCategoryId('');
    setReturnAvailable(false);
    setReturnDays('7');
    setReplacementAvailable(false);
    setReplacementDays('7');
    setPolicyConditions('');
    setFormError('');
    setFormOpen(true);
    // Refresh database categories every time modal opens so newly added/renamed categories appear immediately
    void loadDbCategories();
  };

  const openEditForm = async (prod: Product) => {
    setEditing(prod);
    setTitle(prod.title);
    setDescription(prod.description);
    setSizes(prod.sizes);
    setCustomSize('');
    setPrice(String(prod.price));
    setMrp(typeof prod.mrp === 'number' && prod.mrp > 0 ? String(prod.mrp) : '');
    setSelectedCategoryId(prod.categoryId || '');
    setReturnAvailable(Boolean(prod.returnAvailable));
    setReturnDays(String(typeof prod.returnDays === 'number' && prod.returnDays > 0 ? prod.returnDays : 7));
    setReplacementAvailable(Boolean(prod.replacementAvailable));
    setReplacementDays(String(typeof prod.replacementDays === 'number' && prod.replacementDays > 0 ? prod.replacementDays : 7));
    setPolicyConditions(prod.policyConditions || '');
    setFormError('');
    setFormOpen(true);
    void loadDbCategories();

    // Load current gallery photos
    const imgs: string[] = prod.thumbnail ? [prod.thumbnail] : [];
    try {
      const mediaSnap = await getDocs(
        query(collection(db, 'product_media'), where('productId', '==', prod.id), limit(20))
      );
      mediaSnap.docs
        .sort((a, b) => (a.data().sortOrder ?? 0) - (b.data().sortOrder ?? 0))
        .forEach((d) => {
          const url = String(d.data().dataUrl || '');
          if (url && !imgs.includes(url)) imgs.push(url);
        });
    } catch {
      // Ignore extra gallery failure
    }
    setPhotos(imgs);

    // Load current product-specific QR code (if any)
    try {
      const qrSnap = await getDoc(doc(db, 'product_qrs', prod.id));
      const existingData = qrSnap.exists() ? String(qrSnap.data().qrImageData || '') : '';
      setQrImageData(existingData);
      setInitialQrImageData(existingData);
      setHadExistingQr(Boolean(existingData));
    } catch {
      setQrImageData('');
      setInitialQrImageData('');
      setHadExistingQr(false);
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setUploadingPhoto(true);
    setFormError('');
    try {
      const remaining = Math.max(0, 6 - photos.length);
      const selected = files.slice(0, remaining);
      const compressed = await Promise.all(
        selected.map((file) =>
          compressImageFile(file, { maxWidth: 850, maxHeight: 1100, quality: 0.78, maxChars: 280000 })
        )
      );
      setPhotos((prev) => [...prev, ...compressed].slice(0, 6));
    } catch (err) {
      setFormError(extractErrorMessage(err));
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const handleQrUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingQr(true);
    setFormError('');
    try {
      const compressed = await compressImageFile(file, {
        maxWidth: 640,
        maxHeight: 640,
        quality: 0.9,
        maxChars: 380000,
        preserveSharpness: true,
      });
      setQrImageData(compressed);
    } catch (err) {
      setFormError(extractErrorMessage(err));
    } finally {
      setUploadingQr(false);
      e.target.value = '';
    }
  };

  const toggleSize = (sz: string) => {
    setSizes((prev) => (prev.includes(sz) ? prev.filter((s) => s !== sz) : [...prev, sz]));
  };

  const addCustomSize = () => {
    const clean = customSize.trim().slice(0, 20);
    if (!clean) return;
    if (!sizes.includes(clean) && sizes.length < 12) {
      setSizes((prev) => [...prev, clean]);
    }
    setCustomSize('');
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || submittingRef.current) return;
    setFormError('');

    const chosenCat = activeDbCategories.find((c) => c.id === selectedCategoryId);
    if (!chosenCat) {
      setFormError('Please select a product category from the dropdown.');
      return;
    }

    const numPrice = Number(price);
    const pricingCheck = calculateProductPricing(numPrice, mrp);
    if (photos.length === 0) {
      setFormError('Please upload at least 1 product photo.');
      return;
    }
    if (title.trim().length < 2) {
      setFormError('Please enter a valid product title.');
      return;
    }
    if (description.trim().length < 2) {
      setFormError('Please enter a complete product description.');
      return;
    }
    if (sizes.length === 0) {
      setFormError('Please select or enter at least 1 available size.');
      return;
    }
    if (!Number.isFinite(numPrice) || numPrice <= 0) {
      setFormError('Please enter a valid selling price.');
      return;
    }
    if (pricingCheck.isInvalid) {
      setFormError('Selling Price cannot be greater than MRP / Compare at Price. Please adjust the prices.');
      return;
    }
    if (pricingCheck.mrp !== null && pricingCheck.mrp > 1000000) {
      setFormError('MRP must be ₹10,00,000 or less.');
      return;
    }

    submittingRef.current = true;
    setSaving(true);
    const productId = editing ? editing.id : createProductId();
    const primaryThumb = photos[0];
    const extraPhotos = photos.slice(1, 6);
    const navSlug: CategorySlug =
      chosenCat.targetCategory === 'ALL' ? 'MEN' : chosenCat.targetCategory;
    const derivedSubcategory = (chosenCat.name || chosenCat.targetSubcategory || 'General').slice(0, 60);

    if (primaryThumb.length > 350000) {
      setFormError('Primary product photo is too large. Please replace it with a smaller image.');
      return;
    }
    const oversizedExtra = extraPhotos.findIndex((url) => url.length > 450000);
    if (oversizedExtra !== -1) {
      setFormError(`Gallery photo #${oversizedExtra + 2} is too large. Please upload a smaller image.`);
      return;
    }
    if (productQrEnabled && qrImageData && qrImageData.length > 450000) {
      setFormError('Uploaded QR image is too large. Please upload a smaller QR image.');
      return;
    }

    try {
      const batch = writeBatch(db);
      const prodRef = doc(db, 'products', productId);

      // Fetch authoritative existing product timestamp on edit so createdAt immutability rule always matches
      let preservedCreatedAt: unknown = editing?.createdAt || serverTimestamp();
      let preservedActive = editing ? editing.active : true;
      let preservedFeatured = editing ? editing.featured : true;
      if (editing) {
        const freshSnap = await getDoc(prodRef);
        if (freshSnap.exists()) {
          const freshData = freshSnap.data();
          if (freshData.createdAt) {
            preservedCreatedAt = freshData.createdAt;
          }
          if (typeof freshData.active === 'boolean') preservedActive = freshData.active;
          if (typeof freshData.featured === 'boolean') preservedFeatured = freshData.featured;
        }
      }

      // Diff extra gallery photos against existing /product_media docs.
      // CRITICAL: Never delete and set the same document ID inside a single Firestore writeBatch.
      const imageRefs: string[] = [primaryThumb.startsWith('data:') ? 'media_primary' : primaryThumb];
      const existingMediaDocs = editing
        ? (
            await getDocs(
              query(collection(db, 'product_media'), where('productId', '==', productId), limit(20))
            )
          ).docs
        : [];
      const consumedMediaIds = new Set<string>();
      const writeStamp = Date.now().toString(36);

      extraPhotos.forEach((dataUrl, idx) => {
        const desiredSort = idx + 1;
        const matchedDoc = existingMediaDocs.find(
          (d) =>
            !consumedMediaIds.has(d.id) &&
            Boolean(d.data().createdAt) &&
            String(d.data().dataUrl || '') === dataUrl
        );

        if (matchedDoc) {
          consumedMediaIds.add(matchedDoc.id);
          imageRefs.push(`media:${matchedDoc.id}`);
          const docData = matchedDoc.data();
          // Only update if sortOrder changed — preserves createdAt and avoids redundant writes
          if (docData.sortOrder !== desiredSort && docData.createdAt) {
            batch.update(matchedDoc.ref, {
              productId,
              dataUrl,
              sortOrder: desiredSort,
              uploadedBy: user.uid,
              createdAt: docData.createdAt,
            });
          }
        } else {
          const newMediaId = `${productId}_m_${writeStamp}_${desiredSort}`;
          imageRefs.push(`media:${newMediaId}`);
          batch.set(doc(db, 'product_media', newMediaId), {
            productId,
            dataUrl,
            sortOrder: desiredSort,
            uploadedBy: user.uid,
            createdAt: serverTimestamp(),
          });
        }
      });

      // Delete only obsolete/removed media docs (all IDs are guaranteed disjoint from newly created IDs)
      existingMediaDocs.forEach((d) => {
        if (!consumedMediaIds.has(d.id)) {
          batch.delete(d.ref);
        }
      });

      const normalizedReturnDays = returnAvailable
        ? Math.max(1, Math.min(90, Math.floor(Number(returnDays) || 7)))
        : 0;
      const normalizedReplacementDays = replacementAvailable
        ? Math.max(1, Math.min(90, Math.floor(Number(replacementDays) || 7)))
        : 0;

      const productPayload: Record<string, unknown> = {
        title: title.trim().slice(0, 120),
        description: description.trim().slice(0, 2000),
        price: Math.round(numPrice),
        sizes: sizes.slice(0, 12),
        category: navSlug,
        subcategory: derivedSubcategory,
        categoryId: chosenCat.id,
        categoryName: chosenCat.name.trim().slice(0, 60),
        thumbnail: primaryThumb,
        imageRefs: imageRefs.slice(0, 8),
        qrProductId: productId,
        active: preservedActive,
        featured: preservedFeatured,
        returnAvailable: Boolean(returnAvailable),
        returnDays: normalizedReturnDays,
        replacementAvailable: Boolean(replacementAvailable),
        replacementDays: normalizedReplacementDays,
        policyConditions: policyConditions.trim().slice(0, 400),
        createdAt: preservedCreatedAt,
        updatedAt: serverTimestamp(),
      };

      if (pricingCheck.mrp !== null && pricingCheck.mrp > 0) {
        productPayload.mrp = pricingCheck.mrp;
        productPayload.discountPercent = pricingCheck.discountPercent ?? 0;
      }

      batch.set(prodRef, productPayload);

      // Save, replace, or remove strictly isolated product QR document (optional & only when changed)
      if (productQrEnabled) {
        if (qrImageData && qrImageData !== initialQrImageData) {
          batch.set(doc(db, 'product_qrs', productId), {
            productId,
            qrImageData,
            updatedBy: user.uid,
            updatedAt: serverTimestamp(),
          });
        } else if (!qrImageData && editing && hadExistingQr) {
          batch.delete(doc(db, 'product_qrs', productId));
        }
      }

      await batch.commit();
      setFormOpen(false);
      await Promise.all([loadAllProducts(), refreshCatalog()]);
      showToast(
        editing
          ? 'Product Updated Successfully'
          : `Product published live in "${chosenCat.name}"!`,
        'success'
      );
    } catch (err) {
      const msg = extractErrorMessage(err);
      console.error('Product save failed:', {
        productId,
        isEditing: Boolean(editing),
        uid: user.uid,
        email: user.email,
        emailVerified: user.emailVerified,
        error: err,
      });
      setFormError(msg);
    } finally {
      setSaving(false);
      submittingRef.current = false;
    }
  };

  const toggleActive = async (prod: Product) => {
    try {
      await updateDoc(doc(db, 'products', prod.id), {
        active: !prod.active,
        updatedAt: serverTimestamp(),
      });
      await Promise.all([loadAllProducts(), refreshCatalog()]);
      showToast(prod.active ? 'Product deactivated.' : 'Product activated.', 'neutral');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const toggleFeatured = async (prod: Product) => {
    try {
      await updateDoc(doc(db, 'products', prod.id), {
        featured: !prod.featured,
        updatedAt: serverTimestamp(),
      });
      await Promise.all([loadAllProducts(), refreshCatalog()]);
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const handleDelete = async (prod: Product) => {
    try {
      await Promise.all([
        deleteDoc(doc(db, 'products', prod.id)),
        deleteDoc(doc(db, 'product_qrs', prod.id)).catch(() => undefined),
      ]);
      await Promise.all([loadAllProducts(), refreshCatalog()]);
      showToast('Product deleted.', 'neutral');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const handleSeedCatalog = async () => {
    if (!user) return;
    setSeeding(true);
    try {
      const count = await seedStarterCatalog(user.uid);
      await Promise.all([loadAllProducts(), refreshCatalog()]);
      showToast(`Loaded ${count} starter products with unique UPI QR codes.`, 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-zinc-900">
            {productQrEnabled ? 'Products & Optional QR Codes' : 'Products'}
          </h2>
          <p className="text-xs text-zinc-600 mt-0.5">
            {productQrEnabled
              ? 'QR code upload is optional per product. Each uploaded QR stays isolated to its own product.'
              : 'Product QR code upload is currently disabled. Enable the toggle below whenever you want to attach QR codes.'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {allProducts.length === 0 && (
            <button
              type="button"
              disabled={seeding}
              onClick={() => void handleSeedCatalog()}
              className="inline-flex items-center gap-1.5 px-4 h-10 border border-zinc-300 bg-white hover:bg-zinc-50 text-xs font-semibold text-zinc-900 cursor-pointer disabled:opacity-60"
            >
              <Sparkles className="w-3.5 h-3.5 text-rose-600" />
              {seeding ? 'Loading Catalog...' : 'Load Starter Catalog'}
            </button>
          )}
          <button
            type="button"
            onClick={openCreateForm}
            className="inline-flex items-center gap-1.5 px-4 h-10 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add New Product
          </button>
        </div>
      </div>

      {/* Master Toggle for Optional Product QR Code Upload */}
      <div className="border border-zinc-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <QrCode className={`w-5 h-5 mt-0.5 shrink-0 ${productQrEnabled ? 'text-rose-600' : 'text-zinc-400'}`} />
          <div>
            <p className="text-sm font-semibold text-zinc-900">
              Product QR Code Upload (Optional Feature)
            </p>
            <p className="text-xs text-zinc-600 mt-0.5">
              {productQrEnabled
                ? 'Enabled — Add/Edit Product form shows an optional QR code upload field. Products can still be published without a QR code.'
                : 'Disabled — QR code upload field is hidden from Add/Edit Product forms. Previously uploaded QR codes remain saved safely.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={productQrEnabled}
          disabled={togglingQrFeature}
          onClick={() => void handleToggleProductQrFeature()}
          className={`shrink-0 inline-flex items-center gap-2 px-4 h-9 text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-60 ${
            productQrEnabled
              ? 'bg-emerald-700 border-emerald-700 text-white hover:bg-emerald-800'
              : 'bg-zinc-100 border-zinc-300 text-zinc-800 hover:bg-zinc-200'
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full ${
              productQrEnabled ? 'bg-white' : 'bg-zinc-400'
            }`}
          />
          {togglingQrFeature
            ? 'Updating...'
            : productQrEnabled
            ? 'Enabled (Tap to Disable)'
            : 'Disabled (Tap to Enable)'}
        </button>
      </div>

      {/* Dynamic Category Filter */}
      {allProducts.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 pb-1">
          <label className="text-xs font-semibold text-zinc-700" htmlFor="admin-prod-cat-filter">
            Filter by Category:
          </label>
          <select
            id="admin-prod-cat-filter"
            value={filterCategoryId}
            onChange={(e) => setFilterCategoryId(e.target.value)}
            className="h-9 px-3 border border-zinc-300 text-xs bg-white text-zinc-900 focus:border-zinc-900 focus:outline-none cursor-pointer"
          >
            <option value="">All Categories ({allProducts.length})</option>
            {dbCategories.map((cat) => {
              const count = allProducts.filter((p) => p.categoryId === cat.id).length;
              return (
                <option key={cat.id} value={cat.id}>
                  {cat.name} ({count}){cat.active === false ? ' — Hidden' : ''}
                </option>
              );
            })}
            {allProducts.some((p) => !p.categoryId) && (
              <option value="__unassigned__">
                Legacy / Unassigned ({allProducts.filter((p) => !p.categoryId).length})
              </option>
            )}
          </select>
        </div>
      )}

      {/* Products list */}
      {loading ? (
        <p className="text-sm text-zinc-500 py-8">Loading catalog...</p>
      ) : allProducts.length === 0 ? (
        <div className="border border-zinc-200 bg-zinc-50 p-10 text-center space-y-3">
          <p className="text-sm font-semibold text-zinc-900">No products published yet</p>
          <p className="text-xs text-zinc-600 max-w-md mx-auto">
            Add your first product (with or without a QR code), or load the starter collection of curated products.
          </p>
        </div>
      ) : displayedProducts.length === 0 ? (
        <div className="border border-zinc-200 bg-zinc-50 p-8 text-center">
          <p className="text-sm text-zinc-700">No products assigned to this category yet.</p>
          <button
            type="button"
            onClick={() => setFilterCategoryId('')}
            className="mt-3 px-4 h-9 border border-zinc-300 bg-white text-xs font-semibold text-zinc-800 cursor-pointer"
          >
            Show All Products
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {displayedProducts.map((prod) => (
            <div key={prod.id} className="border border-zinc-200 bg-white p-4 flex flex-col gap-3">
              <div className="flex gap-3.5">
                <div className="w-20 aspect-[3/4] bg-zinc-100 shrink-0 overflow-hidden">
                  <SafeImage src={prod.thumbnail} alt={prod.title} className="w-full h-full object-cover object-top" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[11px] text-zinc-500 truncate">
                    <span className="font-semibold text-zinc-800">{resolveCategoryName(prod)}</span>
                    <span aria-hidden="true"> · </span>
                    <span>{prod.category}</span>
                  </p>
                  <h3 className="text-sm font-semibold text-zinc-900 line-clamp-2 mt-0.5">
                    {prod.title}
                  </h3>
                  <ProductPriceDisplay
                    sellingPrice={prod.price}
                    mrp={prod.mrp}
                    size="admin"
                    className="mt-1.5"
                  />
                  <p className="text-[11px] text-zinc-500 mt-1 truncate">
                    Sizes: {prod.sizes.join(', ')}
                  </p>
                  <p className="text-[11px] mt-1 font-medium">
                    <span className={prod.active ? 'text-emerald-700' : 'text-zinc-500'}>
                      {prod.active ? 'Active' : 'Hidden'}
                    </span>
                    <span aria-hidden="true"> · </span>
                    <span className="text-zinc-500 font-mono">{prod.id}</span>
                  </p>
                  <p className="text-[11px] mt-0.5 text-zinc-600 truncate">
                    Return: {prod.returnAvailable && (prod.returnDays || 0) > 0 ? `${prod.returnDays}d` : 'No'} · Replace: {prod.replacementAvailable && (prod.replacementDays || 0) > 0 ? `${prod.replacementDays}d` : 'No'}
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-zinc-100 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void openEditForm(prod)}
                  className="inline-flex items-center gap-1 px-3 h-8 border border-zinc-300 text-xs font-medium text-zinc-800 hover:bg-zinc-50 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  {productQrEnabled ? 'Edit / Category / QR' : 'Edit / Category'}
                </button>
                <button
                  type="button"
                  onClick={() => void toggleActive(prod)}
                  className="px-3 h-8 border border-zinc-300 text-xs font-medium text-zinc-800 hover:bg-zinc-50 cursor-pointer"
                >
                  {prod.active ? 'Deactivate' : 'Activate'}
                </button>
                <button
                  type="button"
                  onClick={() => void toggleFeatured(prod)}
                  className={`px-3 h-8 border text-xs font-medium cursor-pointer ${
                    prod.featured
                      ? 'border-zinc-900 bg-zinc-900 text-white'
                      : 'border-zinc-300 text-zinc-700 hover:bg-zinc-50'
                  }`}
                >
                  {prod.featured ? 'Featured' : 'Feature'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(prod)}
                  aria-label={`Delete ${prod.title}`}
                  className="ml-auto p-1.5 text-zinc-400 hover:text-rose-600 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* STRICT 6-FIELD PRODUCT UPLOAD MODAL */}
      {formOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white w-full max-w-2xl border border-zinc-200 shadow-2xl my-auto max-h-[92vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-zinc-200 flex items-center justify-between sticky top-0 bg-white z-10">
              <h3 className="font-display text-xl font-semibold text-zinc-900">
                {editing
                  ? productQrEnabled
                    ? 'Edit Product & Payment QR'
                    : 'Edit Product'
                  : 'Upload New Product'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                aria-label="Close form"
                className="p-1 text-zinc-500 hover:text-zinc-900 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="p-6 space-y-5">
              {formError && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  {formError}
                </div>
              )}

              {/* Dynamic Database-Backed Product Category Selection */}
              <div className="pb-4 border-b border-zinc-100 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="select-product-category"
                    className="block text-xs font-semibold text-zinc-900"
                  >
                    Select Product Category *
                  </label>
                  {selectedCategoryId && (() => {
                    const matched = activeDbCategories.find((c) => c.id === selectedCategoryId);
                    return matched ? (
                      <span className="text-[11px] text-zinc-500">
                        Nav section: <strong className="text-zinc-800">{matched.targetCategory === 'ALL' ? 'MEN' : matched.targetCategory}</strong>
                      </span>
                    ) : null;
                  })()}
                </div>

                {catsLoading ? (
                  <div className="h-10 px-3 border border-zinc-200 bg-zinc-50 flex items-center text-xs text-zinc-500">
                    Loading categories from database...
                  </div>
                ) : activeDbCategories.length === 0 ? (
                  <div className="border border-amber-200 bg-amber-50 p-3 space-y-2">
                    <p className="text-xs text-amber-900">
                      No active categories found in the category database yet. Sync your website categories or create one in Categories &amp; Subcategories.
                    </p>
                    <button
                      type="button"
                      disabled={initializingCats}
                      onClick={() => void initializeDatabaseCategories()}
                      className="px-3.5 h-8 bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {initializingCats ? 'Syncing Categories...' : 'Sync Website Categories to Database'}
                    </button>
                  </div>
                ) : (
                  <select
                    id="select-product-category"
                    required
                    value={selectedCategoryId}
                    onChange={(e) => setSelectedCategoryId(e.target.value)}
                    className="w-full h-10 px-3 border border-zinc-300 text-sm bg-white text-zinc-900 focus:border-zinc-900 focus:outline-none cursor-pointer"
                  >
                    <option value="">-- Select Product Category --</option>
                    {activeDbCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                )}

                {editing && editing.categoryId && !activeDbCategories.some((c) => c.id === editing.categoryId) && (
                  <p className="text-[11px] text-amber-700">
                    Previous category ({editing.categoryName || editing.subcategory}) is no longer active. Please assign an active category before saving.
                  </p>
                )}
              </div>

              {/* 1. Product Photos (multiple) */}
              <div>
                <label className="block text-xs font-semibold text-zinc-900 mb-1.5">
                  1. Product Photos * <span className="font-normal text-zinc-500">(up to 6 images)</span>
                </label>
                <div className="flex flex-wrap gap-3">
                  {photos.map((url, idx) => (
                    <div key={idx} className="relative w-20 aspect-[3/4] border border-zinc-200 overflow-hidden bg-zinc-50">
                      <img src={url} alt={`Product ${idx + 1}`} className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setPhotos((prev) => prev.filter((_, i) => i !== idx))}
                        className="absolute top-1 right-1 w-5 h-5 bg-zinc-900/80 text-white flex items-center justify-center text-xs cursor-pointer"
                        aria-label="Remove image"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                  {photos.length < 6 && (
                    <label className="w-20 aspect-[3/4] border border-dashed border-zinc-400 hover:border-zinc-900 bg-zinc-50 flex flex-col items-center justify-center text-[10px] text-zinc-600 cursor-pointer text-center px-1">
                      <Upload className="w-4 h-4 mb-1" />
                      {uploadingPhoto ? 'Adding...' : 'Add Photos'}
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        onChange={handlePhotoUpload}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>
              </div>

              {/* 2. Product Title */}
              <div>
                <label className="block text-xs font-semibold text-zinc-900 mb-1">
                  2. Product Title *
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Enter product name"
                  className="w-full h-10 px-3 border border-zinc-300 text-sm focus:border-zinc-900 focus:outline-none"
                />
              </div>

              {/* 3. Product Description */}
              <div>
                <label className="block text-xs font-semibold text-zinc-900 mb-1">
                  3. Product Description *
                </label>
                <textarea
                  required
                  rows={4}
                  maxLength={2000}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Enter complete product details"
                  className="w-full px-3 py-2 border border-zinc-300 text-sm focus:border-zinc-900 focus:outline-none"
                />
              </div>

              {/* 4. Product Size */}
              <div>
                <label className="block text-xs font-semibold text-zinc-900 mb-1.5">
                  4. Product Size *
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {QUICK_SIZES.map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => toggleSize(sz)}
                      className={`px-2.5 py-1 text-xs font-medium border cursor-pointer ${
                        sizes.includes(sz)
                          ? 'border-zinc-900 bg-zinc-900 text-white'
                          : 'border-zinc-300 text-zinc-700 hover:border-zinc-900'
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={customSize}
                    onChange={(e) => setCustomSize(e.target.value)}
                    placeholder="Or type custom size (e.g. King, 100ml)"
                    className="flex-1 h-9 px-3 border border-zinc-300 text-xs focus:border-zinc-900 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={addCustomSize}
                    className="px-4 h-9 border border-zinc-900 text-xs font-semibold text-zinc-900 cursor-pointer"
                  >
                    Add
                  </button>
                </div>
                {sizes.length > 0 && (
                  <p className="text-[11px] text-zinc-500 mt-1.5">
                    Selected: {sizes.join(', ')}
                  </p>
                )}
              </div>

              {/* 5. Product Pricing (Selling Price + MRP with Automatic Discount Calculation) */}
              <div className="border border-zinc-200 bg-zinc-50 p-4 space-y-3.5">
                <div>
                  <h4 className="text-xs font-semibold text-zinc-900">
                    5. Product Pricing &amp; Automatic Discount
                  </h4>
                  <p className="text-[11px] text-zinc-500 mt-0.5">
                    Enter Selling Price and optional MRP. Discount percentage is calculated automatically using ((MRP − Selling Price) / MRP) × 100.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label htmlFor="admin-selling-price" className="block text-xs font-semibold text-zinc-900 mb-1">
                      Selling Price (₹) *
                    </label>
                    <input
                      id="admin-selling-price"
                      type="number"
                      required
                      min={1}
                      max={1000000}
                      value={price}
                      onChange={(e) => setPrice(e.target.value)}
                      placeholder="e.g. 5999"
                      className="w-full h-10 px-3 bg-white border border-zinc-300 text-sm tabular-nums focus:border-zinc-900 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="admin-mrp-price" className="block text-xs font-semibold text-zinc-900 mb-1">
                      MRP / Compare at Price (₹) <span className="font-normal text-zinc-500">(Optional)</span>
                    </label>
                    <input
                      id="admin-mrp-price"
                      type="number"
                      min={1}
                      max={1000000}
                      value={mrp}
                      onChange={(e) => setMrp(e.target.value)}
                      placeholder="e.g. 7999"
                      className="w-full h-10 px-3 bg-white border border-zinc-300 text-sm tabular-nums focus:border-zinc-900 focus:outline-none"
                    />
                  </div>
                </div>

                {(() => {
                  const preview = calculateProductPricing(price, mrp);
                  if (preview.isInvalid) {
                    return (
                      <div className="p-2.5 bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
                        {preview.error}
                      </div>
                    );
                  }
                  if (preview.sellingPrice > 0) {
                    return (
                      <div className="bg-white border border-zinc-200 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 mb-1">
                            Customer Price Preview
                          </p>
                          <ProductPriceDisplay
                            sellingPrice={preview.sellingPrice}
                            mrp={preview.mrp}
                            size="admin"
                          />
                        </div>
                        <div className="text-xs text-zinc-600 sm:text-right">
                          {preview.hasMrp ? (
                            preview.discountPercent !== null && preview.discountPercent > 0 ? (
                              <span className="font-semibold text-[#B11234] tabular-nums">
                                Automatic Discount: {preview.discountPercent}% OFF
                              </span>
                            ) : (
                              <span className="font-medium text-zinc-600 tabular-nums">
                                Discount: 0% (MRP equals Selling Price)
                              </span>
                            )
                          ) : (
                            <span className="text-zinc-500">
                              MRP blank — discount &amp; compare price hidden
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  }
                  return null;
                })()}
              </div>

              {/* Per-Product Return & Replacement Policy */}
              <div className="border border-zinc-200 bg-zinc-50 p-4 space-y-4">
                <div>
                  <h4 className="text-xs font-semibold text-zinc-900">
                    Return &amp; Replacement Policy (This Product Only)
                  </h4>
                  <p className="text-[11px] text-zinc-500 mt-0.5">
                    Configure return and replacement windows individually for this product. Customers see these exact rules on Product Details and My Orders.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="bg-white border border-zinc-200 p-3 space-y-2.5">
                    <label className="flex items-center gap-2 text-xs font-semibold text-zinc-900 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={returnAvailable}
                        onChange={(e) => setReturnAvailable(e.target.checked)}
                        className="accent-rose-600 w-4 h-4"
                      />
                      Return Available
                    </label>
                    {returnAvailable ? (
                      <label className="block text-[11px] text-zinc-700">
                        <span className="block font-medium mb-1">Return Window (Days after delivery)</span>
                        <input
                          type="number"
                          min={1}
                          max={90}
                          value={returnDays}
                          onChange={(e) => setReturnDays(e.target.value)}
                          className="w-full h-9 px-2.5 border border-zinc-300 text-xs tabular-nums focus:border-zinc-900 focus:outline-none"
                        />
                      </label>
                    ) : (
                      <p className="text-[11px] text-zinc-500">Shown as: Return Not Available</p>
                    )}
                  </div>

                  <div className="bg-white border border-zinc-200 p-3 space-y-2.5">
                    <label className="flex items-center gap-2 text-xs font-semibold text-zinc-900 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={replacementAvailable}
                        onChange={(e) => setReplacementAvailable(e.target.checked)}
                        className="accent-rose-600 w-4 h-4"
                      />
                      Replacement Available
                    </label>
                    {replacementAvailable ? (
                      <label className="block text-[11px] text-zinc-700">
                        <span className="block font-medium mb-1">Replacement Window (Days after delivery)</span>
                        <input
                          type="number"
                          min={1}
                          max={90}
                          value={replacementDays}
                          onChange={(e) => setReplacementDays(e.target.value)}
                          className="w-full h-9 px-2.5 border border-zinc-300 text-xs tabular-nums focus:border-zinc-900 focus:outline-none"
                        />
                      </label>
                    ) : (
                      <p className="text-[11px] text-zinc-500">Shown as: Replacement Not Available</p>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-zinc-800 mb-1">
                    Policy Conditions (Optional)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={400}
                    value={policyConditions}
                    onChange={(e) => setPolicyConditions(e.target.value)}
                    placeholder="e.g. Product must be unused with original tags and packaging intact."
                    className="w-full px-3 py-2 bg-white border border-zinc-300 text-xs focus:border-zinc-900 focus:outline-none"
                  />
                </div>
              </div>

              {/* 6. Product Payment QR Code (Optional — shown only when Master Toggle is enabled) */}
              {productQrEnabled && (
                <div className="border border-zinc-200 bg-zinc-50 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-xs font-semibold text-zinc-900">
                      <QrCode className="w-4 h-4 text-rose-600" />
                      6. Product Payment QR Code <span className="font-normal text-zinc-500">(Optional)</span>
                    </label>
                    <span className="text-[11px] font-medium text-zinc-500">
                      Not mandatory
                    </span>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                    {qrImageData ? (
                      <div className="relative w-28 h-28 bg-white border border-zinc-300 p-1.5 shrink-0">
                        <img src={qrImageData} alt="Product UPI QR" className="w-full h-full object-contain" />
                      </div>
                    ) : (
                      <div className="w-28 h-28 border border-dashed border-zinc-400 bg-white flex items-center justify-center text-[11px] text-zinc-500 shrink-0 text-center px-2">
                        No QR attached
                      </div>
                    )}

                    <div className="space-y-2">
                      <div className="flex flex-wrap gap-2">
                        <label className="inline-flex items-center gap-2 px-4 h-9 bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold cursor-pointer">
                          <Upload className="w-3.5 h-3.5" />
                          {uploadingQr ? 'Optimizing QR...' : qrImageData ? 'Replace QR Code' : 'Upload QR Code'}
                          <input type="file" accept="image/*" onChange={handleQrUpload} className="hidden" />
                        </label>
                        {qrImageData && (
                          <button
                            type="button"
                            onClick={() => setQrImageData('')}
                            className="inline-flex items-center gap-1.5 px-3 h-9 border border-rose-300 bg-white hover:bg-rose-50 text-rose-700 text-xs font-semibold cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Remove QR
                          </button>
                        )}
                      </div>
                      {qrImageData ? (
                        <p className="text-[11px] text-emerald-700 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Unique QR saved strictly for this product only
                        </p>
                      ) : editing && hadExistingQr ? (
                        <p className="text-[11px] text-amber-700">
                          QR removed — click &quot;Save Changes&quot; to delete it from this product.
                        </p>
                      ) : null}
                      <p className="text-[11px] text-zinc-500">
                        Optional: leave blank to publish without a product QR code. If uploaded, customers viewing this item will see ONLY this product&apos;s QR code.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2 border-t border-zinc-100">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-5 h-10 border border-zinc-300 text-xs font-semibold text-zinc-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || uploadingPhoto || uploadingQr}
                  className="px-6 h-10 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'Saving...' : editing ? 'Save Changes' : 'Publish Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
