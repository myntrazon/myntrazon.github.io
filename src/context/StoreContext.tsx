import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, isPrimaryAdmin, OperationType } from '../lib/firebase';
import {
  AdminTab,
  AppRoute,
  Banner,
  CartItem,
  CategoryDoc,
  CategorySlug,
  CategoryTileDoc,
  DEFAULT_CATEGORIES,
  DEFAULT_CATEGORY_TILES,
  DEFAULT_PROMO_STRIP_MESSAGES,
  DEFAULT_SUPPORT_EMAIL,
  InventoryDoc,
  Product,
  ShippingRulesDoc,
  StoreSettings,
  WishlistItem,
} from '../types';

interface ToastState {
  id: number;
  message: string;
  tone: 'neutral' | 'success' | 'error';
}

interface StoreContextValue {
  user: User | null;
  authReady: boolean;
  isAdmin: boolean;
  products: Product[];
  catalogLoading: boolean;
  inventoryMap: Record<string, InventoryDoc>;
  shippingRules: ShippingRulesDoc;
  banners: Banner[];
  categories: CategoryDoc[];
  categoryTiles: CategoryTileDoc[];
  productRatings: Record<string, { avg: number; count: number }>;
  storeSettings: StoreSettings;
  cart: CartItem[];
  wishlist: WishlistItem[];
  recentlyViewedIds: string[];
  route: AppRoute;
  toast: ToastState | null;
  authModalOpen: boolean;
  authModalReason: string;
  openAuthModal: (reason?: string) => void;
  closeAuthModal: () => void;
  navigate: (next: AppRoute) => void;
  showToast: (message: string, tone?: 'neutral' | 'success' | 'error') => void;
  refreshCatalog: () => Promise<void>;
  resolveCategoryName: (product: Product) => string;
  trackRecentlyViewed: (productId: string) => void;
  getAvailableStock: (productId: string, size?: string) => number | null;
  calculateShipping: (productId: string, subtotal: number, pinOverride?: number) => number;
  signInWithGoogle: () => Promise<User>;
  loginWithEmail: (email: string, password: string) => Promise<User>;
  registerWithEmail: (name: string, email: string, password: string) => Promise<User>;
  logout: () => Promise<void>;
  addToBag: (product: Product, size: string, quantity?: number) => Promise<boolean>;
  updateBagQuantity: (itemId: string, quantity: number) => Promise<void>;
  removeFromBag: (itemId: string) => Promise<void>;
  toggleWishlist: (product: Product) => Promise<boolean>;
  isWishlisted: (productId: string) => boolean;
}

const DEFAULT_SHIPPING: ShippingRulesDoc = {
  defaultShippingCharge: 79,
  freeShippingEnabled: true,
  freeShippingAbove: 499,
  productOverrides: {},
};

const RECENTLY_VIEWED_KEY = 'myntrazon_recently_viewed';

const StoreContext = createContext<StoreContextValue | null>(null);

const VALID_ADMIN_TABS: AdminTab[] = [
  'overview',
  'analytics',
  'products',
  'inventory',
  'orders',
  'pending',
  'returns',
  'coupons',
  'shipping',
  'reviews',
  'chats',
  'banners',
  'categories',
  'customers',
  'logs',
  'settings',
];

function parseRouteFromHash(): AppRoute {
  const raw = window.location.hash.replace(/^#\/?/, '').trim();
  if (!raw) return { page: 'home' };
  const [pathPart, queryPart] = raw.split('?');
  const params = new URLSearchParams(queryPart || '');
  const [segment, param] = pathPart.split('/');
  if (segment === 'catalog') {
    const cat = param?.toUpperCase() as CategorySlug | 'ALL' | undefined;
    const valid = ['MEN', 'WOMEN', 'KIDS', 'HOME', 'BEAUTY', 'GENZ', 'ALL'];
    const catId = params.get('catId') || undefined;
    const sub = params.get('sub') || undefined;
    return {
      page: 'catalog',
      category: cat && valid.includes(cat) ? cat : 'ALL',
      ...(catId ? { categoryTileId: catId } : {}),
      ...(sub ? { subcategory: sub } : {}),
    };
  }
  if (segment === 'product' && param) return { page: 'product', productId: decodeURIComponent(param) };
  if (segment === 'checkout' && param) {
    const qtyRaw = Number(params.get('qty') || '');
    return {
      page: 'checkout',
      productId: decodeURIComponent(param),
      ...(params.get('size') ? { selectedSize: params.get('size') || undefined } : {}),
      ...(Number.isFinite(qtyRaw) && qtyRaw >= 1 ? { quantity: Math.min(20, Math.floor(qtyRaw)) } : {}),
      ...(params.get('coupon') ? { couponCode: params.get('coupon') || undefined } : {}),
    };
  }
  if (segment === 'checkout-address' && param) {
    const qtyRaw = Number(params.get('qty') || '');
    return {
      page: 'checkout-address',
      productId: decodeURIComponent(param),
      ...(params.get('size') ? { selectedSize: params.get('size') || undefined } : {}),
      ...(Number.isFinite(qtyRaw) && qtyRaw >= 1 ? { quantity: Math.min(20, Math.floor(qtyRaw)) } : {}),
      ...(params.get('coupon') ? { couponCode: params.get('coupon') || undefined } : {}),
    };
  }
  if (segment === 'order-confirm' && param) {
    const qtyRaw = Number(params.get('qty') || '');
    return {
      page: 'order-confirm',
      productId: decodeURIComponent(param),
      ...(params.get('txRef') ? { txRef: params.get('txRef') || undefined } : {}),
      ...(params.get('st') ? { sessionToken: params.get('st') || undefined } : {}),
      ...(params.get('orderId') ? { orderId: params.get('orderId') || undefined } : {}),
      ...(params.get('size') ? { selectedSize: params.get('size') || undefined } : {}),
      ...(Number.isFinite(qtyRaw) && qtyRaw >= 1 ? { quantity: Math.min(20, Math.floor(qtyRaw)) } : {}),
      ...(params.get('coupon') ? { couponCode: params.get('coupon') || undefined } : {}),
    };
  }
  if (segment === 'bag') return { page: 'bag' };
  if (segment === 'wishlist') return { page: 'wishlist' };
  if (segment === 'track') return { page: 'track' };
  if (segment === 'account') {
    const validAcc = ['orders', 'returns', 'addresses', 'profile'];
    return {
      page: 'account',
      tab: (validAcc.includes(param) ? param : 'orders') as 'orders' | 'returns' | 'addresses' | 'profile',
    };
  }
  if (segment === 'admin-login') return { page: 'admin-login' };
  if (segment === 'admin') {
    const tab = VALID_ADMIN_TABS.includes(param as AdminTab) ? (param as AdminTab) : 'overview';
    return { page: 'admin', tab };
  }
  if (segment === 'policy' && param) {
    const validPolicies = ['about', 'contact', 'faq', 'terms', 'privacy', 'shipping', 'cancellation', 'returns'];
    if (validPolicies.includes(param)) {
      return { page: 'policy', slug: param as Extract<AppRoute, { page: 'policy' }>['slug'] };
    }
  }
  return { page: 'notfound' };
}

function routeToHash(route: AppRoute): string {
  switch (route.page) {
    case 'home':
      return '#/';
    case 'catalog': {
      const base = route.category && route.category !== 'ALL' ? `#/catalog/${route.category}` : '#/catalog';
      const qs = new URLSearchParams();
      if (route.categoryTileId) qs.set('catId', route.categoryTileId);
      if (route.subcategory) qs.set('sub', route.subcategory);
      const queryStr = qs.toString();
      return queryStr ? `${base}?${queryStr}` : base;
    }
    case 'product':
      return `#/product/${encodeURIComponent(route.productId)}`;
    case 'checkout': {
      const base = `#/checkout/${encodeURIComponent(route.productId)}`;
      const qs = new URLSearchParams();
      if (route.selectedSize) qs.set('size', route.selectedSize);
      if (route.quantity && route.quantity > 1) qs.set('qty', String(route.quantity));
      if (route.couponCode) qs.set('coupon', route.couponCode);
      const queryStr = qs.toString();
      return queryStr ? `${base}?${queryStr}` : base;
    }
    case 'checkout-address': {
      const base = `#/checkout-address/${encodeURIComponent(route.productId)}`;
      const qs = new URLSearchParams();
      if (route.selectedSize) qs.set('size', route.selectedSize);
      if (route.quantity && route.quantity > 1) qs.set('qty', String(route.quantity));
      if (route.couponCode) qs.set('coupon', route.couponCode);
      const queryStr = qs.toString();
      return queryStr ? `${base}?${queryStr}` : base;
    }
    case 'order-confirm': {
      const base = `#/order-confirm/${encodeURIComponent(route.productId)}`;
      const qs = new URLSearchParams();
      if (route.txRef) qs.set('txRef', route.txRef);
      if (route.sessionToken) qs.set('st', route.sessionToken);
      if (route.orderId) qs.set('orderId', route.orderId);
      if (route.selectedSize) qs.set('size', route.selectedSize);
      if (route.quantity && route.quantity > 0) qs.set('qty', String(route.quantity));
      if (route.couponCode) qs.set('coupon', route.couponCode);
      const queryStr = qs.toString();
      return queryStr ? `${base}?${queryStr}` : base;
    }
    case 'bag':
      return '#/bag';
    case 'wishlist':
      return '#/wishlist';
    case 'track':
      return '#/track';
    case 'account':
      return `#/account/${route.tab || 'orders'}`;
    case 'admin':
      return `#/admin/${route.tab || 'overview'}`;
    case 'admin-login':
      return '#/admin-login';
    case 'policy':
      return `#/policy/${route.slug}`;
    case 'notfound':
      return '#/404';
  }
}

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [inventoryMap, setInventoryMap] = useState<Record<string, InventoryDoc>>({});
  const [shippingRules, setShippingRules] = useState<ShippingRulesDoc>(DEFAULT_SHIPPING);
  const [banners, setBanners] = useState<Banner[]>([]);
  const [categories, setCategories] = useState<CategoryDoc[]>([]);
  const [categoryTiles, setCategoryTiles] = useState<CategoryTileDoc[]>([]);
  const [productRatings, setProductRatings] = useState<Record<string, { avg: number; count: number }>>({});
  const [storeSettings, setStoreSettings] = useState<StoreSettings>({
    supportEmail: DEFAULT_SUPPORT_EMAIL,
    adminOnline: true,
    maintenanceMode: false,
    maintenanceMessage: '',
    returnWindowDays: 7,
    gstNumber: '',
    gstRate: 0,
    promoStripMessages: DEFAULT_PROMO_STRIP_MESSAGES,
    registeredBusinessInfo: '',
    upiId: '',
    upiPayeeName: 'MYNTRAZON',
    upiTransactionNote: 'Myntrazon Order Payment',
    directUpiEnabled: false,
    productQrEnabled: true,
  });
  const [cart, setCart] = useState<CartItem[]>([]);
  const [wishlist, setWishlist] = useState<WishlistItem[]>([]);
  const [recentlyViewedIds, setRecentlyViewedIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(RECENTLY_VIEWED_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [route, setRoute] = useState<AppRoute>(() => parseRouteFromHash());
  const [toast, setToast] = useState<ToastState | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalReason, setAuthModalReason] = useState('');

  const showToast = useCallback((message: string, tone: 'neutral' | 'success' | 'error' = 'neutral') => {
    const id = Date.now();
    setToast({ id, message, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev && prev.id === id ? null : prev));
    }, 3600);
  }, []);

  const openAuthModal = useCallback((reason = '') => {
    setAuthModalReason(reason);
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
    setAuthModalReason('');
  }, []);

  const navigate = useCallback((next: AppRoute) => {
    setRoute(next);
    const nextHash = routeToHash(next);
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const trackRecentlyViewed = useCallback((productId: string) => {
    setRecentlyViewedIds((prev) => {
      const next = [productId, ...prev.filter((id) => id !== productId)].slice(0, 8);
      try {
        localStorage.setItem(RECENTLY_VIEWED_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  useEffect(() => {
    const onHash = () => setRoute(parseRouteFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const ensureUserProfile = useCallback(async (u: User, explicitName?: string) => {
    const ref = doc(db, 'users', u.uid);
    try {
      const snap = await getDoc(ref);
      const displayName = (explicitName || u.displayName || u.email?.split('@')[0] || 'Customer').slice(0, 100);
      if (!snap.exists()) {
        await setDoc(ref, {
          uid: u.uid,
          displayName,
          email: (u.email || '').slice(0, 150),
          photoURL: (u.photoURL || '').slice(0, 500),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${u.uid}`);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (!currentUser) {
        setIsAdmin(false);
        setCart([]);
        setWishlist([]);
        setAuthReady(true);
        return;
      }

      let adminFlag = isPrimaryAdmin(currentUser.email, currentUser.emailVerified);
      if (!adminFlag) {
        try {
          const adminSnap = await getDoc(doc(db, 'admins', currentUser.uid));
          adminFlag = adminSnap.exists();
        } catch {
          adminFlag = false;
        }
      }
      setIsAdmin(adminFlag);
      setAuthReady(true);
      void ensureUserProfile(currentUser).catch(() => undefined);
    });
    return unsub;
  }, [ensureUserProfile]);

  const refreshCatalog = useCallback(async () => {
    setCatalogLoading(true);
    try {
      const [prodSnap, bannerSnap, catSnap, tileSnap, invSnap, shipSnap, reviewSnap] = await Promise.all([
        getDocs(query(collection(db, 'products'), where('active', '==', true), limit(80))),
        getDocs(query(collection(db, 'banners'), where('active', '==', true), limit(12))),
        getDocs(query(collection(db, 'categories'), where('active', '==', true), limit(20))),
        getDocs(query(collection(db, 'category_tiles'), where('active', '==', true), limit(60))).catch(() => null),
        getDocs(query(collection(db, 'inventory'), limit(120))).catch(() => null),
        getDoc(doc(db, 'shipping_rules', 'default')).catch(() => null),
        getDocs(query(collection(db, 'reviews'), where('hidden', '==', false), limit(200))).catch(() => null),
      ]);

      const loadedProducts: Product[] = prodSnap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) }))
        .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));

      setProducts(loadedProducts);
      setBanners(
        bannerSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Banner, 'id'>) }))
          .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
      );
      setCategories(
        catSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<CategoryDoc, 'id'>) }))
          .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
      );

      if (tileSnap && !tileSnap.empty) {
        setCategoryTiles(
          tileSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<CategoryTileDoc, 'id'>) }))
            .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
        );
      } else {
        setCategoryTiles([]);
      }

      if (invSnap) {
        const map: Record<string, InventoryDoc> = {};
        invSnap.docs.forEach((d) => {
          map[d.id] = d.data() as InventoryDoc;
        });
        setInventoryMap(map);
      }
      if (shipSnap && shipSnap.exists()) {
        setShippingRules(shipSnap.data() as ShippingRulesDoc);
      }
      if (reviewSnap) {
        const totals: Record<string, { sum: number; count: number }> = {};
        reviewSnap.docs.forEach((d) => {
          const data = d.data() as { productId?: string; rating?: number };
          if (data.productId && typeof data.rating === 'number' && data.rating >= 1 && data.rating <= 5) {
            if (!totals[data.productId]) totals[data.productId] = { sum: 0, count: 0 };
            totals[data.productId].sum += data.rating;
            totals[data.productId].count += 1;
          }
        });
        const agg: Record<string, { avg: number; count: number }> = {};
        Object.entries(totals).forEach(([pid, t]) => {
          agg[pid] = { avg: Number((t.sum / t.count).toFixed(1)), count: t.count };
        });
        setProductRatings(agg);
      }
    } catch (error) {
      console.error('Catalog fetch error:', error);
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshCatalog();
  }, [refreshCatalog]);

  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'store_settings', 'general'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as StoreSettings;
          setStoreSettings({
            supportEmail: data.supportEmail || DEFAULT_SUPPORT_EMAIL,
            adminOnline: Boolean(data.adminOnline),
            maintenanceMode: Boolean(data.maintenanceMode),
            maintenanceMessage: data.maintenanceMessage || '',
            returnWindowDays: typeof data.returnWindowDays === 'number' ? data.returnWindowDays : 7,
            gstNumber: data.gstNumber || '',
            gstRate: typeof data.gstRate === 'number' ? data.gstRate : 0,
            promoStripMessages:
              Array.isArray(data.promoStripMessages) && data.promoStripMessages.length > 0
                ? data.promoStripMessages.filter((m) => typeof m === 'string' && m.trim().length > 0)
                : DEFAULT_PROMO_STRIP_MESSAGES,
            registeredBusinessInfo: data.registeredBusinessInfo || '',
            upiId: data.upiId || '',
            upiPayeeName: data.upiPayeeName || 'MYNTRAZON',
            upiTransactionNote: data.upiTransactionNote || 'Myntrazon Order Payment',
            directUpiEnabled: Boolean(data.directUpiEnabled),
            productQrEnabled: data.productQrEnabled !== false,
            updatedAt: data.updatedAt,
          });
        }
      },
      () => undefined
    );
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;
    const uid = user.uid;

    const cartUnsub = onSnapshot(
      query(collection(db, 'users', uid, 'cart'), limit(40)),
      (snap) => {
        setCart(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CartItem, 'id'>) })));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, `users/${uid}/cart`);
      }
    );

    const wishUnsub = onSnapshot(
      query(collection(db, 'users', uid, 'wishlist'), limit(60)),
      (snap) => {
        setWishlist(snap.docs.map((d) => ({ ...(d.data() as WishlistItem) })));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, `users/${uid}/wishlist`);
      }
    );

    return () => {
      cartUnsub();
      wishUnsub();
    };
  }, [authReady, user]);

  // Stock helper: returns null if no inventory doc configured yet (treated as available), or exact number if tracked
  const getAvailableStock = useCallback(
    (productId: string, size?: string): number | null => {
      const inv = inventoryMap[productId];
      if (!inv) return null;
      if (size && inv.sizeStock && size in inv.sizeStock) {
        return Math.max(0, Number(inv.sizeStock[size]) || 0);
      }
      return Math.max(0, Number(inv.totalStock) || 0);
    },
    [inventoryMap]
  );

  // Dynamic shipping charge calculation
  const calculateShipping = useCallback(
    (productId: string, subtotal: number, pinOverride?: number): number => {
      if (typeof pinOverride === 'number' && pinOverride >= 0) {
        return pinOverride;
      }
      if (shippingRules.productOverrides && productId in shippingRules.productOverrides) {
        return Math.max(0, Number(shippingRules.productOverrides[productId]) || 0);
      }
      if (shippingRules.freeShippingEnabled && subtotal >= shippingRules.freeShippingAbove) {
        return 0;
      }
      return Math.max(0, Number(shippingRules.defaultShippingCharge) || 0);
    },
    [shippingRules]
  );

  const signInWithGoogle = useCallback(async () => {
    const cred = await signInWithPopup(auth, googleProvider);
    await ensureUserProfile(cred.user);
    closeAuthModal();
    showToast(`Welcome, ${cred.user.displayName || 'Customer'}`, 'success');
    return cred.user;
  }, [closeAuthModal, ensureUserProfile, showToast]);

  const loginWithEmail = useCallback(
    async (email: string, password: string) => {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      await ensureUserProfile(cred.user);
      closeAuthModal();
      showToast(`Signed in as ${cred.user.displayName || cred.user.email}`, 'success');
      return cred.user;
    },
    [closeAuthModal, ensureUserProfile, showToast]
  );

  const registerWithEmail = useCallback(
    async (name: string, email: string, password: string) => {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      const cleanName = name.trim().slice(0, 100);
      await updateProfile(cred.user, { displayName: cleanName });
      await ensureUserProfile(cred.user, cleanName);
      void sendEmailVerification(cred.user).catch(() => undefined);
      closeAuthModal();
      showToast('Account created. Welcome to Myntrazon.', 'success');
      return cred.user;
    },
    [closeAuthModal, ensureUserProfile, showToast]
  );

  const logout = useCallback(async () => {
    await signOut(auth);
    showToast('Signed out successfully.', 'neutral');
    if (route.page === 'admin' || route.page === 'account') {
      navigate({ page: 'home' });
    }
  }, [navigate, route.page, showToast]);

  const addToBag = useCallback(
    async (product: Product, size: string, quantity = 1): Promise<boolean> => {
      const safeSize = size || product.sizes[0] || 'Free Size';
      const stock = getAvailableStock(product.id, safeSize);
      if (stock !== null && stock <= 0) {
        showToast('This size is currently Out of Stock.', 'error');
        return false;
      }
      if (!user) {
        openAuthModal('Please sign in to add items to your Shopping Bag.');
        return false;
      }
      const itemId = `${product.id}__${safeSize.replace(/[^a-zA-Z0-9_-]/g, '')}`.slice(0, 120);
      const existing = cart.find((c) => c.id === itemId);
      const maxQty = stock !== null ? Math.min(20, stock) : 20;
      const nextQty = Math.min(maxQty, (existing?.quantity || 0) + quantity);

      try {
        await setDoc(doc(db, 'users', user.uid, 'cart', itemId), {
          productId: product.id,
          title: product.title.slice(0, 120),
          price: product.price,
          thumbnail: product.thumbnail.slice(0, 350000),
          selectedSize: safeSize.slice(0, 30),
          quantity: nextQty,
          updatedAt: serverTimestamp(),
        });
        showToast('Added to Shopping Bag', 'success');
        return true;
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}/cart/${itemId}`);
      }
    },
    [cart, getAvailableStock, openAuthModal, showToast, user]
  );

  const updateBagQuantity = useCallback(
    async (itemId: string, quantity: number) => {
      if (!user) return;
      const item = cart.find((c) => c.id === itemId);
      if (!item) return;
      if (quantity <= 0) {
        await deleteDoc(doc(db, 'users', user.uid, 'cart', itemId));
        return;
      }
      const stock = getAvailableStock(item.productId, item.selectedSize);
      const maxQty = stock !== null ? Math.min(20, Math.max(1, stock)) : 20;
      try {
        await setDoc(doc(db, 'users', user.uid, 'cart', itemId), {
          productId: item.productId,
          title: item.title,
          price: item.price,
          thumbnail: item.thumbnail,
          selectedSize: item.selectedSize,
          quantity: Math.min(maxQty, quantity),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}/cart/${itemId}`);
      }
    },
    [cart, getAvailableStock, user]
  );

  const removeFromBag = useCallback(
    async (itemId: string) => {
      if (!user) return;
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'cart', itemId));
        showToast('Removed from bag', 'neutral');
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `users/${user.uid}/cart/${itemId}`);
      }
    },
    [showToast, user]
  );

  const isWishlisted = useCallback(
    (productId: string) => wishlist.some((w) => w.productId === productId),
    [wishlist]
  );

  const toggleWishlist = useCallback(
    async (product: Product): Promise<boolean> => {
      if (!user) {
        openAuthModal('Please sign in to save items to your Wishlist.');
        return false;
      }
      const ref = doc(db, 'users', user.uid, 'wishlist', product.id);
      try {
        if (isWishlisted(product.id)) {
          await deleteDoc(ref);
          showToast('Removed from Wishlist', 'neutral');
          return false;
        }
        await setDoc(ref, {
          productId: product.id,
          title: product.title.slice(0, 120),
          price: product.price,
          thumbnail: product.thumbnail.slice(0, 350000),
          category: product.category,
          createdAt: serverTimestamp(),
        });
        showToast('Saved to Wishlist', 'success');
        return true;
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}/wishlist/${product.id}`);
      }
    },
    [isWishlisted, openAuthModal, showToast, user]
  );

  const effectiveCategories = useMemo<CategoryDoc[]>(() => {
    if (categories.length > 0) return categories;
    return DEFAULT_CATEGORIES.map((c, idx) => ({
      id: c.slug,
      name: c.name,
      slug: c.slug,
      subcategories: c.subcategories,
      displayOrder: idx,
      active: true,
    }));
  }, [categories]);

  const effectiveCategoryTiles = useMemo<CategoryTileDoc[]>(() => {
    if (categoryTiles.length > 0) return categoryTiles;
    return DEFAULT_CATEGORY_TILES;
  }, [categoryTiles]);

  const resolveCategoryName = useCallback(
    (product: Product): string => {
      if (product.categoryId) {
        const liveTile = effectiveCategoryTiles.find((t) => t.id === product.categoryId);
        if (liveTile) return liveTile.name;
      }
      return product.categoryName || product.subcategory || product.category;
    },
    [effectiveCategoryTiles]
  );

  const value = useMemo<StoreContextValue>(
    () => ({
      user,
      authReady,
      isAdmin,
      products,
      catalogLoading,
      inventoryMap,
      shippingRules,
      banners,
      categories: effectiveCategories,
      categoryTiles: effectiveCategoryTiles,
      productRatings,
      storeSettings,
      cart,
      wishlist,
      recentlyViewedIds,
      route,
      toast,
      authModalOpen,
      authModalReason,
      openAuthModal,
      closeAuthModal,
      navigate,
      showToast,
      refreshCatalog,
      resolveCategoryName,
      trackRecentlyViewed,
      getAvailableStock,
      calculateShipping,
      signInWithGoogle,
      loginWithEmail,
      registerWithEmail,
      logout,
      addToBag,
      updateBagQuantity,
      removeFromBag,
      toggleWishlist,
      isWishlisted,
    }),
    [
      user,
      authReady,
      isAdmin,
      products,
      catalogLoading,
      inventoryMap,
      shippingRules,
      banners,
      effectiveCategories,
      effectiveCategoryTiles,
      productRatings,
      storeSettings,
      cart,
      wishlist,
      recentlyViewedIds,
      route,
      toast,
      authModalOpen,
      authModalReason,
      openAuthModal,
      closeAuthModal,
      navigate,
      showToast,
      refreshCatalog,
      resolveCategoryName,
      trackRecentlyViewed,
      getAvailableStock,
      calculateShipping,
      signInWithGoogle,
      loginWithEmail,
      registerWithEmail,
      logout,
      addToBag,
      updateBagQuantity,
      removeFromBag,
      toggleWishlist,
      isWishlisted,
    ]
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
};

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
