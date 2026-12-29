import React from 'react';
import { Mail, ShieldCheck } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { BrandLogo } from './BrandLogo';

export const MaintenanceScreen: React.FC = () => {
  const { storeSettings, navigate } = useStore();
  return (
    <div className="min-h-screen bg-white flex flex-col items-center justify-center px-6 py-16 text-center">
      <BrandLogo />
      <div className="mt-10 max-w-md border border-zinc-200 p-8 sm:p-10 space-y-4">
        <p className="text-xs font-semibold uppercase tracking-wider text-rose-600">
          Scheduled Maintenance
        </p>
        <h1 className="font-display text-3xl font-semibold text-zinc-900">
          We&apos;ll be right back
        </h1>
        <p className="text-sm text-zinc-600 leading-relaxed">
          {storeSettings.maintenanceMessage ||
            'Myntrazon is undergoing a brief update to serve you better. Thank you for your patience.'}
        </p>
        <div className="pt-3 border-t border-zinc-100">
          <a
            href={`mailto:${storeSettings.supportEmail}`}
            className="inline-flex items-center gap-2 text-sm font-semibold text-zinc-900 hover:text-rose-600"
          >
            <Mail className="w-4 h-4 text-rose-600" />
            {storeSettings.supportEmail}
          </a>
        </div>
        <button
          type="button"
          onClick={() => navigate({ page: 'admin-login' })}
          className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-[#A6833E] cursor-pointer"
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          Admin Login
        </button>
      </div>
    </div>
  );
};
