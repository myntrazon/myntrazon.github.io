import React from 'react';
import { QrCode, ShoppingBag, Trash2 } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatINR } from '../lib/media';
import { SafeImage } from '../components/SafeImage';

export const BagPage: React.FC = () => {
  const { user, cart, updateBagQuantity, removeFromBag, navigate, openAuthModal } = useStore();

  const totalAmount = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);

  if (!user) {
    return (
      <div className="max-w-lg mx-auto px-4 py-24 text-center">
        <ShoppingBag className="w-10 h-10 text-zinc-300 mx-auto mb-4" />
        <h1 className="font-display text-2xl font-semibold text-zinc-900">Your Shopping Bag</h1>
        <p className="mt-2 text-sm text-zinc-600">
          Sign in to view your saved items and check out using each product&apos;s dedicated UPI QR code.
        </p>
        <button
          type="button"
          onClick={() => openAuthModal('Sign in to access your Shopping Bag.')}
          className="mt-6 px-6 py-3 bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold cursor-pointer"
        >
          Sign In / Register
        </button>
      </div>
    );
  }

  if (cart.length === 0) {
    return (
      <div className="max-w-lg mx-auto px-4 py-24 text-center">
        <ShoppingBag className="w-10 h-10 text-zinc-300 mx-auto mb-4" />
        <h1 className="font-display text-2xl font-semibold text-zinc-900">Your bag is empty</h1>
        <p className="mt-2 text-sm text-zinc-600">
          Explore our Men, Women, Kids, Home, Beauty, and GenZ collections to add your favorites.
        </p>
        <button
          type="button"
          onClick={() => navigate({ page: 'catalog', category: 'ALL' })}
          className="mt-6 px-6 py-3 bg-zinc-900 hover:bg-zinc-800 text-white text-sm font-semibold cursor-pointer"
        >
          Continue Shopping
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="pb-6 border-b border-zinc-200 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-zinc-900">
            Shopping Bag
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Each product has its own unique UPI payment QR code. Check out each item individually below so the correct QR code is displayed.
          </p>
        </div>
        <span className="text-sm font-semibold text-zinc-900 tabular-nums">
          {cart.length} {cart.length === 1 ? 'item' : 'items'}
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-8 items-start">
        {/* Items List */}
        <div className="lg:col-span-8 divide-y divide-zinc-200 border border-zinc-200 bg-white">
          {cart.map((item) => (
            <div key={item.id} className="p-4 sm:p-5 flex gap-4 sm:gap-5">
              <button
                type="button"
                onClick={() => navigate({ page: 'product', productId: item.productId })}
                className="w-24 sm:w-28 aspect-[3/4] bg-zinc-100 shrink-0 overflow-hidden cursor-pointer"
              >
                <SafeImage src={item.thumbnail} alt={item.title} className="w-full h-full object-cover object-top" />
              </button>

              <div className="flex-1 min-w-0 flex flex-col">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <button
                      type="button"
                      onClick={() => navigate({ page: 'product', productId: item.productId })}
                      className="text-left text-sm sm:text-base font-semibold text-zinc-900 hover:text-rose-600 transition-colors cursor-pointer"
                    >
                      {item.title}
                    </button>
                    <p className="mt-1 text-xs text-zinc-500">
                      Size: {item.selectedSize} · Unit Price: {formatINR(item.price)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void removeFromBag(item.id)}
                    aria-label={`Remove ${item.title}`}
                    className="p-1.5 text-zinc-400 hover:text-rose-600 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="mt-auto pt-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="inline-flex items-center border border-zinc-300">
                    <button
                      type="button"
                      onClick={() => void updateBagQuantity(item.id, item.quantity - 1)}
                      className="w-8 h-8 text-zinc-700 hover:bg-zinc-100 cursor-pointer"
                      aria-label="Decrease quantity"
                    >
                      −
                    </button>
                    <span className="w-9 text-center text-xs font-semibold tabular-nums">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => void updateBagQuantity(item.id, item.quantity + 1)}
                      className="w-8 h-8 text-zinc-700 hover:bg-zinc-100 cursor-pointer"
                      aria-label="Increase quantity"
                    >
                      +
                    </button>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="text-sm font-semibold text-zinc-900 tabular-nums">
                      {formatINR(item.price * item.quantity)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        navigate({
                          page: 'checkout',
                          productId: item.productId,
                          selectedSize: item.selectedSize,
                          quantity: item.quantity,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-4 h-9 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      Buy Now
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Summary Panel */}
        <aside className="lg:col-span-4 border border-zinc-200 bg-zinc-50 p-6 space-y-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-900">
            Bag Summary
          </h2>
          <div className="space-y-2 text-sm border-b border-zinc-200 pb-4">
            <div className="flex justify-between text-zinc-600">
              <span>Bag Subtotal</span>
              <span className="tabular-nums font-medium text-zinc-900">{formatINR(totalAmount)}</span>
            </div>
            <div className="flex justify-between text-zinc-600">
              <span>Shipping</span>
              <span className="font-medium text-zinc-900">Free</span>
            </div>
            <div className="flex justify-between text-zinc-600">
              <span>Payment Mode</span>
              <span className="font-medium text-zinc-900">Online UPI QR Only</span>
            </div>
          </div>
          <div className="flex justify-between text-base font-semibold text-zinc-900">
            <span>Total Value</span>
            <span className="tabular-nums">{formatINR(totalAmount)}</span>
          </div>
          <p className="text-xs text-zinc-600 leading-relaxed pt-1">
            To ensure every payment goes through its exact product-specific QR code, please click <strong>Buy Now</strong> next to each item above. Cash On Delivery is not available.
          </p>
        </aside>
      </div>
    </div>
  );
};
