import React from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { StoreProvider, useStore } from './context/StoreContext';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { AuthModal } from './components/AuthModal';
import { LiveChatWidget } from './components/LiveChatWidget';
import { HomePage } from './pages/HomePage';
import { CatalogPage } from './pages/CatalogPage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { CheckoutAddressPage } from './pages/CheckoutAddressPage';
import { OrderConfirmPage } from './pages/OrderConfirmPage';
import { BagPage } from './pages/BagPage';
import { WishlistPage } from './pages/WishlistPage';
import { AccountPage } from './pages/AccountPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { AdminLoginPage } from './pages/AdminLoginPage';
import { PolicyPage } from './pages/PolicyPage';
import { TrackOrderPage } from './pages/TrackOrderPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { MaintenanceScreen } from './components/MaintenanceScreen';

const AppShell: React.FC = () => {
  const { route, toast, storeSettings, isAdmin, authReady } = useStore();

  // Dedicated standalone Admin Login page (never wrapped in customer header/footer)
  if (route.page === 'admin-login') {
    return (
      <div className="min-h-screen bg-[#FAFBFC] text-[#282C3F]">
        <AdminLoginPage />
        {toast && (
          <div
            role="status"
            aria-live="polite"
            className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-5 py-2.5 text-xs font-semibold shadow-lg ${
              toast.tone === 'error'
                ? 'bg-rose-600 text-white'
                : 'bg-[#282C3F] text-white'
            }`}
          >
            {toast.message}
          </div>
        )}
      </div>
    );
  }

  const isMaintenanceBlocked =
    authReady &&
    Boolean(storeSettings.maintenanceMode) &&
    !isAdmin &&
    route.page !== 'admin';

  if (isMaintenanceBlocked) {
    return (
      <div className="min-h-screen flex flex-col bg-white text-zinc-900">
        <MaintenanceScreen />
        <AuthModal />
      </div>
    );
  }

  const renderPage = () => {
    switch (route.page) {
      case 'home':
        return <HomePage />;
      case 'catalog':
        return <CatalogPage />;
      case 'product':
        return <ProductDetailPage productId={route.productId} />;
      case 'checkout':
        return (
          <CheckoutPage
            productId={route.productId}
            initialSize={route.selectedSize}
            initialQty={route.quantity}
            initialCoupon={route.couponCode}
          />
        );
      case 'checkout-address':
        return (
          <CheckoutAddressPage
            productId={route.productId}
            initialSize={route.selectedSize}
            initialQty={route.quantity}
            initialCoupon={route.couponCode}
          />
        );
      case 'order-confirm':
        return (
          <OrderConfirmPage
            productId={route.productId}
            txRef={route.txRef}
            sessionToken={route.sessionToken}
            orderId={route.orderId}
            initialSize={route.selectedSize}
            initialQty={route.quantity}
            initialCoupon={route.couponCode}
          />
        );
      case 'bag':
        return <BagPage />;
      case 'wishlist':
        return <WishlistPage />;
      case 'track':
        return <TrackOrderPage />;
      case 'account':
        return <AccountPage />;
      case 'admin':
        return <AdminDashboardPage />;
      case 'policy':
        return <PolicyPage slug={route.slug} />;
      case 'notfound':
        return <NotFoundPage />;
      default:
        return <HomePage />;
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-white text-zinc-900">
      <Header />
      <main className="flex-1">{renderPage()}</main>
      <Footer />
      <AuthModal />
      <LiveChatWidget />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-20 left-1/2 -translate-x-1/2 z-50 px-5 py-2.5 text-xs font-semibold shadow-lg transition-opacity ${
            toast.tone === 'error'
              ? 'bg-rose-600 text-white'
              : toast.tone === 'success'
              ? 'bg-zinc-900 text-white'
              : 'bg-zinc-800 text-white'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <StoreProvider>
        <AppShell />
      </StoreProvider>
    </ErrorBoundary>
  );
}
