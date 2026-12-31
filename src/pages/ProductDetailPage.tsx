import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Heart,
  MapPin,
  RefreshCw,
  RotateCcw,
  Share2,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Star,
  Truck,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useStore } from '../context/StoreContext';
import { Order, Product, ProductMedia, ReviewDoc, ServiceablePincodeDoc } from '../types';
import { compressImageFile, extractErrorMessage, formatINR } from '../lib/media';
import { resolveProductPolicy } from '../lib/policy';
import { SafeImage } from '../components/SafeImage';
import { ProductCard } from '../components/ProductCard';

interface ProductDetailPageProps {
  productId: string;
}

export const ProductDetailPage: React.FC<ProductDetailPageProps> = ({ productId }) => {
  const {
    user,
    products,
    recentlyViewedIds,
    trackRecentlyViewed,
    getAvailableStock,
    addToBag,
    toggleWishlist,
    isWishlisted,
    navigate,
    showToast,
    resolveCategoryName,
  } = useStore();

  const cached = products.find((p) => p.id === productId) || null;
  const [product, setProduct] = useState<Product | null>(cached);
  const [gallery, setGallery] = useState<string[]>(cached ? [cached.thumbnail] : []);
  const [activeImage, setActiveImage] = useState(0);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [selectedSize, setSelectedSize] = useState(cached?.sizes?.[0] || '');
  const [quantity, setQuantity] = useState(1);
  const [loading, setLoading] = useState(!cached);

  // PIN Code Delivery Checker
  const [pinInput, setPinInput] = useState('');
  const [pinChecking, setPinChecking] = useState(false);
  const [pinResult, setPinResult] = useState<{ status: 'ok' | 'no' | 'invalid'; text: string } | null>(null);

  // Verified Reviews
  const [reviews, setReviews] = useState<ReviewDoc[]>([]);
  const [eligibleOrderId, setEligibleOrderId] = useState<string>('');
  const [revRating, setRevRating] = useState(5);
  const [revComment, setRevComment] = useState('');
  const [revPhotos, setRevPhotos] = useState<string[]>([]);
  const [revSubmitting, setRevSubmitting] = useState(false);

  useEffect(() => {
    trackRecentlyViewed(productId);
  }, [productId, trackRecentlyViewed]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        let p = cached;
        if (!p) {
          const snap = await getDoc(doc(db, 'products', productId));
          if (snap.exists()) {
            p = { id: snap.id, ...(snap.data() as Omit<Product, 'id'>) };
          }
        }
        if (!active) return;
        setProduct(p);
        if (p) {
          setSelectedSize((prev) => (prev && p!.sizes.includes(prev) ? prev : p!.sizes[0] || 'Free Size'));
          const imgs: string[] = p.thumbnail ? [p.thumbnail] : [];

          const [mediaSnap, revSnap] = await Promise.all([
            getDocs(query(collection(db, 'product_media'), where('productId', '==', p.id), limit(8))).catch(() => null),
            getDocs(query(collection(db, 'reviews'), where('productId', '==', p.id), where('hidden', '==', false), limit(40))).catch(() => null),
          ]);

          if (mediaSnap) {
            mediaSnap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<ProductMedia, 'id'>) }))
              .sort((a, b) => a.sortOrder - b.sortOrder)
              .forEach((m) => {
                if (!imgs.includes(m.dataUrl)) imgs.push(m.dataUrl);
              });
          }

          if (active) setGallery(imgs);
          if (revSnap && active) {
            setReviews(
              revSnap.docs
                .map((d) => ({ id: d.id, ...(d.data() as Omit<ReviewDoc, 'id'>) }))
                .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
            );
          }
        }
      } catch (err) {
        console.error('Error loading product:', err);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [productId, cached]);

  // Check if current signed-in user has a Delivered order for this product (verified purchaser review gate)
  useEffect(() => {
    if (!user || !product) {
      setEligibleOrderId('');
      return;
    }
    const checkPurchase = async () => {
      try {
        const snap = await getDocs(
          query(collection(db, 'orders'), where('userId', '==', user.uid), limit(40))
        );
        const match = snap.docs
          .map((d) => d.data() as Order)
          .find(
            (o) =>
              o.productId === product.id &&
              ['Delivered', 'Return Requested', 'Return Approved', 'Refund Processing', 'Refunded'].includes(o.status)
          );
        setEligibleOrderId(match ? match.orderId : '');
      } catch {
        setEligibleOrderId('');
      }
    };
    void checkPurchase();
  }, [user, product]);

  const handleCheckPin = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = pinInput.trim();
    if (!/^[0-9]{6}$/.test(clean)) {
      setPinResult({ status: 'invalid', text: 'Please Enter a Valid PIN Code' });
      return;
    }
    setPinChecking(true);
    setPinResult(null);
    try {
      const snap = await getDoc(doc(db, 'serviceable_pincodes', clean));
      if (snap.exists()) {
        const data = snap.data() as ServiceablePincodeDoc;
        if (data.active) {
          const feeText = data.shippingCharge >= 0 ? ` · Shipping: ${formatINR(data.shippingCharge)}` : '';
          setPinResult({
            status: 'ok',
            text: `Delivery Available to ${data.region} (${data.estimatedDays})${feeText}`,
          });
          return;
        }
      }
      setPinResult({ status: 'no', text: 'Delivery Not Available at this PIN code' });
    } catch {
      setPinResult({ status: 'no', text: 'Delivery Not Available at this PIN code' });
    } finally {
      setPinChecking(false);
    }
  };

  const handleShare = async () => {
    const shareUrl = window.location.href;
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('Product link copied to clipboard.', 'success');
    } catch {
      showToast('Copy the URL from your browser address bar to share.', 'neutral');
    }
  };

  const handleReviewPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, Math.max(0, 3 - revPhotos.length));
    if (!files.length) return;
    try {
      const compressed = await Promise.all(
        files.map((f) => compressImageFile(f, { maxWidth: 640, maxHeight: 640, quality: 0.72, maxChars: 140000 }))
      );
      setRevPhotos((prev) => [...prev, ...compressed].slice(0, 3));
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !product || !eligibleOrderId) return;
    if (revComment.trim().length < 2) return;
    setRevSubmitting(true);
    try {
      await addDoc(collection(db, 'reviews'), {
        productId: product.id,
        orderId: eligibleOrderId,
        userId: user.uid,
        customerName: (user.displayName || user.email?.split('@')[0] || 'Verified Buyer').slice(0, 100),
        rating: revRating,
        comment: revComment.trim().slice(0, 1200),
        photos: revPhotos.slice(0, 3),
        verifiedPurchase: true,
        hidden: false,
        createdAt: serverTimestamp(),
      });
      setRevComment('');
      setRevPhotos([]);
      setRevRating(5);
      showToast('Thank you! Your verified review has been published.', 'success');
      const revSnap = await getDocs(
        query(collection(db, 'reviews'), where('productId', '==', product.id), where('hidden', '==', false), limit(40))
      );
      setReviews(
        revSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ReviewDoc, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
      );
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setRevSubmitting(false);
    }
  };

  const ratingStats = useMemo(() => {
    if (reviews.length === 0) return { avg: 0, counts: [0, 0, 0, 0, 0] };
    const counts = [0, 0, 0, 0, 0];
    let sum = 0;
    reviews.forEach((r) => {
      sum += r.rating;
      const idx = Math.max(0, Math.min(4, Math.round(r.rating) - 1));
      counts[idx] += 1;
    });
    return { avg: sum / reviews.length, counts };
  }, [reviews]);

  const relatedProducts = useMemo(() => {
    if (!product) return [];
    return products.filter((p) => p.id !== product.id && p.category === product.category).slice(0, 6);
  }, [products, product]);

  const recentProducts = useMemo(() => {
    return recentlyViewedIds
      .filter((id) => id !== productId)
      .map((id) => products.find((p) => p.id === id))
      .filter((p): p is Product => Boolean(p))
      .slice(0, 6);
  }, [recentlyViewedIds, products, productId]);

  if (loading) {
    return (
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 lg:grid-cols-2 gap-10 animate-pulse">
        <div className="aspect-[3/4] bg-zinc-100" />
        <div className="space-y-4">
          <div className="h-4 bg-zinc-100 w-1/3" />
          <div className="h-8 bg-zinc-100 w-3/4" />
          <div className="h-6 bg-zinc-100 w-1/4" />
        </div>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="max-w-lg mx-auto px-4 py-24 text-center">
        <h1 className="font-display text-2xl font-semibold text-zinc-900">Product not found</h1>
        <p className="mt-2 text-sm text-zinc-600">
          This listing may have been removed or deactivated by the store administrator.
        </p>
        <button
          type="button"
          onClick={() => navigate({ page: 'catalog', category: 'ALL' })}
          className="mt-6 px-6 py-2.5 bg-zinc-900 text-white text-sm font-semibold cursor-pointer"
        >
          Back to Catalog
        </button>
      </div>
    );
  }

  const saved = isWishlisted(product.id);
  const selectedStock = getAvailableStock(product.id, selectedSize);
  const totalStock = getAvailableStock(product.id);
  const outOfStock = (selectedStock !== null && selectedStock <= 0) || (totalStock !== null && totalStock <= 0);

  const handleBuyNow = () => {
    if (outOfStock) {
      showToast('This product or selected size is currently Out of Stock.', 'error');
      return;
    }
    if (!selectedSize) {
      showToast('Please select a size first.', 'error');
      return;
    }
    navigate({
      page: 'checkout',
      productId: product.id,
      selectedSize,
      quantity,
    });
  };

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex items-center justify-between mb-6">
        <button
          type="button"
          onClick={() =>
            navigate({
              page: 'catalog',
              category: product.category,
              ...(product.categoryId ? { categoryTileId: product.categoryId } : {}),
            })
          }
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 hover:text-zinc-900 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to {resolveCategoryName(product)}
        </button>
        <button
          type="button"
          onClick={() => void handleShare()}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700 hover:text-rose-600 cursor-pointer"
        >
          <Share2 className="w-3.5 h-3.5" />
          Share Product
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
        {/* Left: Product Gallery with Zoom */}
        <div className="lg:col-span-7 space-y-4">
          <div className="relative aspect-[3/4] w-full overflow-hidden bg-zinc-100 border border-zinc-200 group">
            <button
              type="button"
              onClick={() => setZoomOpen(true)}
              className="w-full h-full block cursor-zoom-in"
              aria-label="Zoom product image"
            >
              <SafeImage
                src={gallery[activeImage] || product.thumbnail}
                alt={product.title}
                loading="eager"
                className="w-full h-full object-cover object-top"
                fallbackLabel={product.title}
              />
            </button>
            <button
              type="button"
              onClick={() => setZoomOpen(true)}
              aria-label="Zoom image"
              className="absolute bottom-3 right-3 px-3 py-1.5 bg-white/95 border border-zinc-200 text-xs font-medium text-zinc-800 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
              Zoom
            </button>
          </div>

          {gallery.length > 1 && (
            <div className="grid grid-cols-4 sm:grid-cols-5 gap-3">
              {gallery.map((img, idx) => (
                <button
                  key={`${img.slice(0, 24)}-${idx}`}
                  type="button"
                  onClick={() => setActiveImage(idx)}
                  className={`aspect-[3/4] overflow-hidden border transition-colors cursor-pointer ${
                    idx === activeImage ? 'border-zinc-900' : 'border-zinc-200 hover:border-zinc-400'
                  }`}
                >
                  <SafeImage src={img} alt={`${product.title} view ${idx + 1}`} className="w-full h-full object-cover object-top" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right: Contiguous Purchase Module */}
        <div className="lg:col-span-5 lg:sticky lg:top-24 space-y-6">
          <div className="border-b border-zinc-200 pb-5">
            <p className="text-xs font-medium text-zinc-500 tracking-wide">
              {product.category} · {resolveCategoryName(product)}
            </p>
            <h1 className="mt-2 font-display text-2xl sm:text-3xl font-semibold text-zinc-900 leading-tight">
              {product.title}
            </h1>
            {reviews.length > 0 && (
              <div className="mt-2 flex items-center gap-2 text-xs text-zinc-700">
                <span className="inline-flex items-center gap-1 font-semibold">
                  <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                  {ratingStats.avg.toFixed(1)}
                </span>
                <span aria-hidden="true">·</span>
                <span className="text-zinc-500 tabular-nums">{reviews.length} verified reviews</span>
              </div>
            )}
            <div className="mt-3 flex items-baseline gap-3">
              <span className="text-2xl font-semibold text-zinc-900 tabular-nums">
                {formatINR(product.price)}
              </span>
              <span className={`text-xs font-semibold ${outOfStock ? 'text-rose-600' : 'text-emerald-700'}`}>
                {outOfStock
                  ? 'OUT OF STOCK'
                  : selectedStock !== null
                  ? `${selectedStock} in stock`
                  : 'In Stock'}
              </span>
            </div>
          </div>

          {/* Size selector */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-900">
                Select Size
              </span>
              <span className="text-xs text-zinc-500">Selected: {selectedSize}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {product.sizes.map((size) => {
                const szStock = getAvailableStock(product.id, size);
                const szEmpty = szStock !== null && szStock <= 0;
                return (
                  <button
                    key={size}
                    type="button"
                    onClick={() => setSelectedSize(size)}
                    className={`min-w-[52px] h-11 px-4 text-sm font-semibold border transition-colors cursor-pointer ${
                      selectedSize === size
                        ? 'border-zinc-900 bg-zinc-900 text-white'
                        : szEmpty
                        ? 'border-zinc-200 text-zinc-400 line-through bg-zinc-50'
                        : 'border-zinc-300 text-zinc-900 hover:border-zinc-900'
                    }`}
                  >
                    {size}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quantity */}
          {!outOfStock && (
            <div className="flex items-center gap-4">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-900">
                Quantity
              </span>
              <div className="inline-flex items-center border border-zinc-300">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="w-10 h-10 text-zinc-700 hover:bg-zinc-100 cursor-pointer"
                  aria-label="Decrease quantity"
                >
                  −
                </button>
                <span className="w-10 text-center text-sm font-semibold tabular-nums">{quantity}</span>
                <button
                  type="button"
                  onClick={() => {
                    const max = selectedStock !== null ? Math.min(10, selectedStock) : 10;
                    setQuantity((q) => Math.min(max, q + 1));
                  }}
                  className="w-10 h-10 text-zinc-700 hover:bg-zinc-100 cursor-pointer"
                  aria-label="Increase quantity"
                >
                  +
                </button>
              </div>
            </div>
          )}

          {/* Primary Actions */}
          <div className="space-y-3 pt-1">
            <button
              type="button"
              disabled={outOfStock}
              onClick={handleBuyNow}
              className="w-full h-12 bg-rose-600 hover:bg-rose-700 disabled:bg-zinc-300 disabled:text-zinc-600 disabled:cursor-not-allowed text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {outOfStock ? 'OUT OF STOCK' : 'Buy Now'}
            </button>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={outOfStock}
                onClick={() => void addToBag(product, selectedSize, quantity)}
                className="h-11 border border-zinc-900 text-zinc-900 hover:bg-zinc-900 hover:text-white disabled:border-zinc-300 disabled:text-zinc-400 disabled:hover:bg-transparent disabled:cursor-not-allowed text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4" />
                {outOfStock ? 'Unavailable' : 'Add to Bag'}
              </button>
              <button
                type="button"
                onClick={() => void toggleWishlist(product)}
                className={`h-11 border text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                  saved
                    ? 'border-rose-600 text-rose-600 bg-rose-50'
                    : 'border-zinc-300 text-zinc-900 hover:border-zinc-900'
                }`}
              >
                <Heart className={`w-4 h-4 ${saved ? 'fill-rose-600' : ''}`} />
                {saved ? 'Wishlisted' : 'Wishlist'}
              </button>
            </div>
          </div>

          {/* PIN Code Delivery Availability Checker */}
          <form onSubmit={handleCheckPin} className="border border-zinc-200 p-4 space-y-2.5 bg-white">
            <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-900">
              <MapPin className="w-3.5 h-3.5 text-rose-600" />
              Check Delivery Availability
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                maxLength={6}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                placeholder="Enter 6-digit PIN code"
                className="flex-1 h-10 px-3 border border-zinc-300 text-sm tabular-nums focus:border-zinc-900 focus:outline-none"
              />
              <button
                type="submit"
                disabled={pinChecking}
                className="px-4 h-10 bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold cursor-pointer"
              >
                {pinChecking ? 'Checking...' : 'Check'}
              </button>
            </div>
            {pinResult && (
              <p
                className={`text-xs font-medium ${
                  pinResult.status === 'ok'
                    ? 'text-emerald-700'
                    : 'text-rose-600'
                }`}
              >
                {pinResult.text}
              </p>
            )}
          </form>

          {/* Payment Guarantee */}
          <div className="bg-zinc-50 border border-zinc-200 p-4 space-y-2 text-xs text-zinc-700">
            <div className="flex items-start gap-2.5">
              <Smartphone className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <p>
                <strong className="text-zinc-900">Direct UPI Payment:</strong> Pay securely through your mobile UPI app with the exact amount pre-filled at checkout.
              </p>
            </div>
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-zinc-800 shrink-0 mt-0.5" />
              <p>
                <strong className="text-zinc-900">Online Payment Only:</strong> Cash On Delivery is disabled.
              </p>
            </div>
            <div className="flex items-start gap-2.5">
              <Truck className="w-4 h-4 text-zinc-800 shrink-0 mt-0.5" />
              <p>Pan-India insured delivery with step-by-step live order tracking.</p>
            </div>
          </div>

          {/* Per-Product Return & Replacement Policy */}
          {(() => {
            const policy = resolveProductPolicy(product);
            return (
              <div className="border border-zinc-200 bg-white p-4 space-y-2.5 text-xs">
                <h2 className="font-semibold uppercase tracking-wider text-zinc-900">
                  Return &amp; Replacement Policy
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="flex items-start gap-2 bg-zinc-50 border border-zinc-200 p-2.5">
                    <RotateCcw className={`w-4 h-4 shrink-0 mt-0.5 ${policy.returnAvailable ? 'text-emerald-700' : 'text-zinc-400'}`} />
                    <div>
                      <p className="font-semibold text-zinc-900">Return</p>
                      <p className={policy.returnAvailable ? 'text-emerald-700 font-medium' : 'text-zinc-500'}>
                        {policy.returnAvailable ? `${policy.returnDays} Days Return Available` : 'Not Available'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2 bg-zinc-50 border border-zinc-200 p-2.5">
                    <RefreshCw className={`w-4 h-4 shrink-0 mt-0.5 ${policy.replacementAvailable ? 'text-emerald-700' : 'text-zinc-400'}`} />
                    <div>
                      <p className="font-semibold text-zinc-900">Replacement</p>
                      <p className={policy.replacementAvailable ? 'text-emerald-700 font-medium' : 'text-zinc-500'}>
                        {policy.replacementAvailable ? `${policy.replacementDays} Days Replacement Available` : 'Not Available'}
                      </p>
                    </div>
                  </div>
                </div>
                {policy.policyConditions && (
                  <p className="text-zinc-600 leading-relaxed">
                    <strong className="text-zinc-800">Conditions:</strong> {policy.policyConditions}
                  </p>
                )}
              </div>
            );
          })()}

          <div className="border-t border-zinc-200 pt-5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-900 mb-2">
              Product Details
            </h2>
            <p className="text-sm text-zinc-700 leading-relaxed whitespace-pre-line">
              {product.description}
            </p>
          </div>
        </div>
      </div>

      {/* Verified Customer Reviews & Ratings */}
      <section className="mt-16 pt-12 border-t border-zinc-200">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-4 space-y-4">
            <h2 className="font-display text-2xl font-semibold text-zinc-900">
              Customer Reviews
            </h2>
            {reviews.length === 0 ? (
              <p className="text-sm text-zinc-600">
                No verified reviews yet. Only customers whose orders have been delivered can submit a review.
              </p>
            ) : (
              <div className="space-y-3">
                <div className="flex items-baseline gap-2">
                  <span className="font-display text-4xl font-semibold text-zinc-900 tabular-nums">
                    {ratingStats.avg.toFixed(1)}
                  </span>
                  <span className="text-sm text-zinc-500">/ 5 · {reviews.length} reviews</span>
                </div>
                <div className="space-y-1.5">
                  {[5, 4, 3, 2, 1].map((star) => {
                    const count = ratingStats.counts[star - 1];
                    const pct = reviews.length ? Math.round((count / reviews.length) * 100) : 0;
                    return (
                      <div key={star} className="flex items-center gap-2 text-xs">
                        <span className="w-6 tabular-nums">{star}★</span>
                        <div className="flex-1 h-2 bg-zinc-100 overflow-hidden">
                          <div className="h-full bg-amber-400" style={{ width: `${pct}%` }} />
                        </div>
                        <span className="w-8 text-right text-zinc-500 tabular-nums">{count}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Verified Purchase Review Form */}
            {eligibleOrderId && (
              <form onSubmit={handleSubmitReview} className="border border-zinc-200 bg-zinc-50 p-4 space-y-3">
                <p className="text-xs font-semibold text-zinc-900">Write a Verified Buyer Review</p>
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setRevRating(n)}
                      aria-label={`Rate ${n} stars`}
                      className="p-0.5 cursor-pointer"
                    >
                      <Star className={`w-5 h-5 ${n <= revRating ? 'fill-amber-400 text-amber-400' : 'text-zinc-300'}`} />
                    </button>
                  ))}
                </div>
                <textarea
                  required
                  rows={3}
                  maxLength={1200}
                  value={revComment}
                  onChange={(e) => setRevComment(e.target.value)}
                  placeholder="Share fit, fabric, and delivery experience..."
                  className="w-full px-3 py-2 bg-white border border-zinc-300 text-sm focus:border-zinc-900 focus:outline-none"
                />
                <div className="flex items-center gap-2 flex-wrap">
                  <label className="inline-flex items-center gap-1.5 px-3 h-8 border border-zinc-300 bg-white text-xs font-medium cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    Add Photos ({revPhotos.length}/3)
                    <input type="file" accept="image/*" multiple onChange={handleReviewPhotoUpload} className="hidden" />
                  </label>
                  {revPhotos.map((p, idx) => (
                    <img key={idx} src={p} alt="Review upload" className="w-8 h-8 object-cover border border-zinc-200" />
                  ))}
                </div>
                <button
                  type="submit"
                  disabled={revSubmitting}
                  className="px-5 h-9 bg-zinc-900 text-white text-xs font-semibold cursor-pointer"
                >
                  {revSubmitting ? 'Posting...' : 'Submit Review'}
                </button>
              </form>
            )}
          </div>

          <div className="lg:col-span-8 space-y-4">
            {reviews.map((rev) => (
              <div key={rev.id} className="border-b border-zinc-200 pb-5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-semibold text-zinc-900">{rev.customerName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-emerald-700 font-medium">Verified Purchase</span>
                  </div>
                  <span className="text-[11px] text-zinc-500">
                    {rev.createdAt?.toDate ? rev.createdAt.toDate().toLocaleDateString('en-IN') : ''}
                  </span>
                </div>
                <div className="flex items-center gap-0.5">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Star key={n} className={`w-3.5 h-3.5 ${n <= rev.rating ? 'fill-amber-400 text-amber-400' : 'text-zinc-200'}`} />
                  ))}
                </div>
                <p className="text-sm text-zinc-700 leading-relaxed">{rev.comment}</p>
                {rev.photos && rev.photos.length > 0 && (
                  <div className="flex gap-2 pt-1">
                    {rev.photos.map((photo, idx) => (
                      <img key={idx} src={photo} alt="Customer review photo" className="w-16 h-16 object-cover border border-zinc-200" />
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Related Products */}
      {relatedProducts.length > 0 && (
        <section className="mt-16 pt-10 border-t border-zinc-200">
          <h2 className="font-display text-2xl font-semibold text-zinc-900 mb-6">
            Related Products
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 sm:gap-5">
            {relatedProducts.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}

      {/* Recently Viewed Products */}
      {recentProducts.length > 0 && (
        <section className="mt-14 pt-10 border-t border-zinc-100">
          <h2 className="font-display text-xl font-semibold text-zinc-900 mb-6">
            Recently Viewed
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 sm:gap-5">
            {recentProducts.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}

      {/* Full-Screen Zoom Lightbox */}
      {zoomOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
          onClick={() => setZoomOpen(false)}
        >
          <button
            type="button"
            onClick={() => setZoomOpen(false)}
            aria-label="Close zoom preview"
            className="absolute top-5 right-5 w-10 h-10 bg-white text-zinc-900 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={gallery[activeImage] || product.thumbnail}
            alt={product.title}
            className="max-w-full max-h-[90vh] object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
};
