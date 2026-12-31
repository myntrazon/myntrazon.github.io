import React from 'react';
import { Heart, ShoppingBag, Trash2 } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { SafeImage } from '../components/SafeImage';
import { ProductPriceDisplay } from '../components/ProductPriceDisplay';

export const WishlistPage: React.FC = () => {
  const { user, wishlist, products, addToBag, toggleWishlist, navigate, openAuthModal } = useStore();

  if (!user) {
    return (
      <div className="max-w-lg mx-auto px-4 py-24 text-center">
        <Heart className="w-10 h-10 text-zinc-300 mx-auto mb-4" />
        <h1 className="font-display text-2xl font-semibold text-zinc-900">Your Wishlist</h1>
        <p className="mt-2 text-sm text-zinc-600">
          Sign in to save your favorite styles and view them across devices.
        </p>
        <button
          type="button"
          onClick={() => openAuthModal('Sign in to view your Wishlist.')}
          className="mt-6 px-6 py-3 bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold cursor-pointer"
        >
          Sign In / Register
        </button>
      </div>
    );
  }

  if (wishlist.length === 0) {
    return (
      <div className="max-w-lg mx-auto px-4 py-24 text-center">
        <Heart className="w-10 h-10 text-zinc-300 mx-auto mb-4" />
        <h1 className="font-display text-2xl font-semibold text-zinc-900">Nothing saved yet</h1>
        <p className="mt-2 text-sm text-zinc-600">
          Tap the heart icon on any product to keep it in your wishlist.
        </p>
        <button
          type="button"
          onClick={() => navigate({ page: 'catalog', category: 'ALL' })}
          className="mt-6 px-6 py-3 bg-zinc-900 hover:bg-zinc-800 text-white text-sm font-semibold cursor-pointer"
        >
          Browse Collections
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="pb-6 border-b border-zinc-200 flex items-baseline justify-between">
        <h1 className="font-display text-2xl sm:text-3xl font-semibold text-zinc-900">My Wishlist</h1>
        <span className="text-sm text-zinc-600 tabular-nums">{wishlist.length} items</span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-5 pt-8">
        {wishlist.map((item) => {
          const liveProduct = products.find((p) => p.id === item.productId);
          return (
            <div key={item.productId} className="border border-zinc-200 bg-white flex flex-col">
              <div className="relative aspect-[3/4] bg-zinc-100 overflow-hidden">
                <button
                  type="button"
                  onClick={() => navigate({ page: 'product', productId: item.productId })}
                  className="w-full h-full block cursor-pointer"
                >
                  <SafeImage src={item.thumbnail} alt={item.title} className="w-full h-full object-cover object-top" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    liveProduct
                      ? void toggleWishlist(liveProduct)
                      : void toggleWishlist({
                          id: item.productId,
                          title: item.title,
                          description: '',
                          price: item.price,
                          sizes: ['Free Size'],
                          category: item.category,
                          subcategory: '',
                          thumbnail: item.thumbnail,
                          imageRefs: [],
                          qrProductId: item.productId,
                          active: true,
                          featured: false,
                        })
                  }
                  aria-label="Remove from wishlist"
                  className="absolute top-2 right-2 w-8 h-8 bg-white border border-zinc-200 flex items-center justify-center text-zinc-500 hover:text-rose-600 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="p-3.5 flex flex-col flex-1">
                <p className="text-[11px] text-zinc-500">{item.category}</p>
                <h2 className="mt-1 text-sm font-semibold text-zinc-900 line-clamp-2">{item.title}</h2>
                <ProductPriceDisplay
                  sellingPrice={liveProduct?.price ?? item.price}
                  mrp={liveProduct?.mrp}
                  size="card"
                  className="mt-2"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (liveProduct) {
                      void addToBag(liveProduct, liveProduct.sizes[0] || 'Free Size', 1);
                    } else {
                      navigate({ page: 'product', productId: item.productId });
                    }
                  }}
                  className="mt-3 w-full h-9 border border-zinc-900 text-zinc-900 hover:bg-zinc-900 hover:text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  Move to Bag
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
