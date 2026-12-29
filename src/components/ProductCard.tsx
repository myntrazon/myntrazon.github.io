import React from 'react';
import { Heart, Star } from 'lucide-react';
import { Product } from '../types';
import { formatINR } from '../lib/media';
import { useStore } from '../context/StoreContext';
import { SafeImage } from './SafeImage';

interface ProductCardProps {
  product: Product;
}

export const ProductCard: React.FC<ProductCardProps> = ({ product }) => {
  const { navigate, toggleWishlist, isWishlisted, getAvailableStock, productRatings, resolveCategoryName } = useStore();
  const saved = isWishlisted(product.id);
  const totalStock = getAvailableStock(product.id);
  const isOutOfStock = totalStock !== null && totalStock <= 0;
  const ratingInfo = productRatings[product.id];
  const categoryLabel = resolveCategoryName(product);

  return (
    <article className="group flex flex-col bg-white border border-[#F0F0F2] hover:border-[#D4D5D9] hover:shadow-[0_2px_12px_rgba(40,44,63,0.08)] transition-all">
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

      <button
        type="button"
        onClick={() => navigate({ page: 'product', productId: product.id })}
        className="px-2.5 py-2 text-left flex flex-col flex-1 cursor-pointer bg-white"
      >
        <p className="text-[11px] font-bold text-[#282C3F] tracking-tight truncate uppercase">
          {categoryLabel}
        </p>
        <h3 className="mt-0.5 text-[12px] font-normal text-[#535766] leading-snug line-clamp-1 group-hover:text-[#282C3F]">
          {product.title}
        </h3>
        <div className="mt-auto pt-1.5 flex items-baseline justify-between gap-1.5">
          <span className="text-[13px] font-bold text-[#282C3F] tabular-nums">
            {formatINR(product.price)}
          </span>
          <span
            className={`text-[10px] font-semibold whitespace-nowrap ${
              isOutOfStock ? 'text-[#FF3F6C]' : 'text-[#03A685]'
            }`}
          >
            {isOutOfStock ? 'Sold Out' : 'UPI QR'}
          </span>
        </div>
      </button>
    </article>
  );
};
