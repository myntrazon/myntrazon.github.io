import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Heart,
  MoreVertical,
  Send,
  Share2,
  Star,
} from 'lucide-react';
import { Product } from '../types';
import { formatINR } from '../lib/media';
import { useStore } from '../context/StoreContext';
import { SafeImage } from './SafeImage';
import { ProductPriceDisplay } from './ProductPriceDisplay';

interface ProductCardProps {
  product: Product;
}

export const ProductCard: React.FC<ProductCardProps> = ({ product }) => {
  const {
    navigate,
    toggleWishlist,
    isWishlisted,
    getAvailableStock,
    productRatings,
    resolveCategoryName,
    showToast,
  } = useStore();
  const saved = isWishlisted(product.id);
  const totalStock = getAvailableStock(product.id);
  const isOutOfStock = totalStock !== null && totalStock <= 0;
  const ratingInfo = productRatings[product.id];
  const categoryLabel = resolveCategoryName(product);

  const [menuOpen, setMenuOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (event: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
        setShareOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        setShareOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [menuOpen]);

  const productUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}#/product/${product.id}`
      : `#/product/${product.id}`;
  const shareText = `${product.title} — ${formatINR(product.price)} on MYNTRAZON`;
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(`${shareText}\n${productUrl}`)}`;
  const telegramUrl = `https://t.me/share/url?url=${encodeURIComponent(productUrl)}&text=${encodeURIComponent(shareText)}`;
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handleNativeShare = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.share({
        title: product.title,
        text: shareText,
        url: productUrl,
      });
      setMenuOpen(false);
      setShareOpen(false);
    } catch {
      // User cancelled share sheet
    }
  };

  const handleCopyLink = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(productUrl);
      setCopied(true);
      showToast('Product link copied', 'success');
      window.setTimeout(() => {
        setCopied(false);
      }, 1800);
    } catch {
      showToast('Could not copy product link', 'error');
    }
  };

  const handleAddToWishlistOnly = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (saved) {
      showToast('Already in your Wishlist', 'neutral');
      setMenuOpen(false);
      setShareOpen(false);
      return;
    }
    await toggleWishlist(product);
    setMenuOpen(false);
    setShareOpen(false);
  };

  return (
    <article className="group relative flex flex-col bg-white border border-[#F0F0F2] hover:border-[#D4D5D9] hover:shadow-[0_2px_12px_rgba(40,44,63,0.08)] transition-all">
      <div className="relative aspect-[3/4] w-full overflow-hidden bg-[#F5F5F6]">
        <button
          type="button"
          onClick={() => navigate({ page: 'product', productId: product.id })}
          className="block w-full h-full cursor-pointer text-left"
          aria-label={`View ${product.title}`}
        >
          <SafeImage
            src={product.thumbnail}
            alt={product.title}
            className={`w-full h-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.03] ${
              isOutOfStock ? 'opacity-65' : ''
            }`}
            fallbackLabel={product.category}
          />
        </button>

        {/* Genuine verified rating badge (only shown when real reviews exist) */}
        {ratingInfo && ratingInfo.count > 0 && (
          <div className="absolute bottom-2 left-2 bg-white/92 px-1.5 py-0.5 flex items-center gap-1 text-[10px] font-bold text-[#282C3F] border border-[#EAEAEC]">
            <span>{ratingInfo.avg.toFixed(1)}</span>
            <Star className="w-2.5 h-2.5 fill-[#14958F] text-[#14958F]" />
            <span className="text-[#94969F] font-normal">|</span>
            <span className="font-semibold text-[#535766]">{ratingInfo.count}</span>
          </div>
        )}

        {isOutOfStock && (
          <div className="absolute bottom-2 right-2 bg-[#282C3F]/90 text-white text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5">
            Out of Stock
          </div>
        )}

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void toggleWishlist(product);
          }}
          aria-label={saved ? `Remove ${product.title} from wishlist` : `Save ${product.title} to wishlist`}
          className={`absolute top-2 right-2 w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center bg-white/95 border border-[#EAEAEC] rounded-full transition-colors cursor-pointer ${
            saved ? 'text-[#FF3F6C]' : 'text-[#535766] hover:text-[#FF3F6C]'
          }`}
        >
          <Heart className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${saved ? 'fill-[#FF3F6C]' : ''}`} />
        </button>
      </div>

      <div className="px-2.5 py-2 text-left flex flex-col flex-1 bg-white">
        <button
          type="button"
          onClick={() => navigate({ page: 'product', productId: product.id })}
          className="text-left cursor-pointer"
        >
          <p className="text-[11px] font-bold text-[#282C3F] tracking-tight truncate uppercase">
            {categoryLabel}
          </p>
          <h3 className="mt-0.5 text-[12px] font-normal text-[#535766] leading-snug line-clamp-1 group-hover:text-[#282C3F]">
            {product.title}
          </h3>
        </button>

        <div className="mt-auto pt-2 flex items-end justify-between gap-1.5">
          <button
            type="button"
            onClick={() => navigate({ page: 'product', productId: product.id })}
            className="text-left cursor-pointer min-w-0"
          >
            <ProductPriceDisplay
              sellingPrice={product.price}
              mrp={product.mrp}
              size="card"
            />
            {isOutOfStock && (
              <span className="mt-0.5 block text-[10px] font-semibold text-[#FF3F6C] whitespace-nowrap">
                Sold Out
              </span>
            )}
          </button>

          {/* 3-Dot Action Menu (Share Product & Add to Wishlist) */}
          <div ref={menuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setMenuOpen((prev) => !prev);
                setShareOpen(false);
              }}
              aria-label={`More options for ${product.title}`}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              className="w-7 h-7 flex items-center justify-center rounded-full text-[#535766] hover:text-[#282C3F] hover:bg-[#F5F5F6] transition-colors cursor-pointer"
            >
              <MoreVertical className="w-4 h-4" />
            </button>

            {menuOpen && (
              <div
                role="menu"
                onClick={(e) => e.stopPropagation()}
                className="absolute bottom-full right-0 mb-1.5 w-48 bg-white border border-[#EAEAEC] shadow-[0_6px_24px_rgba(40,44,63,0.16)] py-1 z-30"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => setShareOpen((prev) => !prev)}
                  className="w-full px-3 py-2 text-left text-xs font-medium text-[#282C3F] hover:bg-[#F5F5F6] flex items-center gap-2 cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5 text-[#535766] shrink-0" />
                  <span>Share Product</span>
                </button>

                {shareOpen && (
                  <div className="bg-[#FAFAFB] border-y border-[#F0F0F2] py-1">
                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => {
                        setMenuOpen(false);
                        setShareOpen(false);
                      }}
                      className="w-full px-4 py-1.5 text-left text-[11px] font-medium text-[#282C3F] hover:bg-[#F0F0F2] flex items-center gap-2"
                    >
                      <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                      <span>WhatsApp</span>
                    </a>
                    <a
                      href={telegramUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => {
                        setMenuOpen(false);
                        setShareOpen(false);
                      }}
                      className="w-full px-4 py-1.5 text-left text-[11px] font-medium text-[#282C3F] hover:bg-[#F0F0F2] flex items-center gap-2"
                    >
                      <Send className="w-3 h-3 text-sky-500 shrink-0" />
                      <span>Telegram</span>
                    </a>
                    {canNativeShare && (
                      <button
                        type="button"
                        onClick={(e) => void handleNativeShare(e)}
                        className="w-full px-4 py-1.5 text-left text-[11px] font-medium text-[#282C3F] hover:bg-[#F0F0F2] flex items-center gap-2 cursor-pointer"
                      >
                        <Share2 className="w-3 h-3 text-[#535766] shrink-0" />
                        <span>Other Apps</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => void handleCopyLink(e)}
                      className="w-full px-4 py-1.5 text-left text-[11px] font-medium text-[#282C3F] hover:bg-[#F0F0F2] flex items-center gap-2 cursor-pointer"
                    >
                      {copied ? (
                        <Check className="w-3 h-3 text-emerald-600 shrink-0" />
                      ) : (
                        <Copy className="w-3 h-3 text-[#535766] shrink-0" />
                      )}
                      <span>{copied ? 'Link Copied' : 'Copy Link'}</span>
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  role="menuitem"
                  onClick={(e) => void handleAddToWishlistOnly(e)}
                  className="w-full px-3 py-2 text-left text-xs font-medium text-[#282C3F] hover:bg-[#F5F5F6] flex items-center gap-2 cursor-pointer"
                >
                  <Heart
                    className={`w-3.5 h-3.5 shrink-0 ${
                      saved ? 'fill-[#FF3F6C] text-[#FF3F6C]' : 'text-[#535766]'
                    }`}
                  />
                  <span>{saved ? 'Added to Wishlist' : 'Add to Wishlist'}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </article>
  );
};
