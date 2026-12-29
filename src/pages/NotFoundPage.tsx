import React from 'react';
import { useStore } from '../context/StoreContext';

export const NotFoundPage: React.FC = () => {
  const { navigate } = useStore();
  return (
    <div className="max-w-lg mx-auto px-4 py-28 text-center">
      <p className="text-xs font-mono font-semibold text-rose-600 tracking-wider">404</p>
      <h1 className="mt-2 font-display text-3xl font-semibold text-zinc-900">
        Page Not Found
      </h1>
      <p className="mt-3 text-sm text-zinc-600 leading-relaxed">
        The page you are looking for may have moved or no longer exists on Myntrazon.
      </p>
      <div className="mt-7 flex justify-center gap-3">
        <button
          type="button"
          onClick={() => navigate({ page: 'home' })}
          className="px-6 h-11 bg-zinc-900 hover:bg-zinc-800 text-white text-sm font-semibold cursor-pointer"
        >
          Go to Homepage
        </button>
        <button
          type="button"
          onClick={() => navigate({ page: 'catalog', category: 'ALL' })}
          className="px-6 h-11 border border-zinc-300 text-zinc-900 hover:bg-zinc-50 text-sm font-semibold cursor-pointer"
        >
          Browse Store
        </button>
      </div>
    </div>
  );
};
