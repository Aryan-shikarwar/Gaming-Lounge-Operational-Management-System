import React from 'react';
import { Outlet } from 'react-router-dom';
import { SiteHeader } from '../components/layout/SiteHeader';
import { SiteFooter } from '../components/layout/SiteFooter';
import { CartProvider } from '../context/CartProvider';
import { CartDrawer } from '../components/food/CartDrawer';
import { CartFloatingButton } from '../components/food/CartFloatingButton';

import { ErrorBoundary } from '../components/shared/ErrorBoundary';

export const RootLayout: React.FC = () => {
  return (
    <CartProvider>
      <div className="flex flex-col min-h-screen bg-background text-foreground selection:bg-brand-blue/30 selection:text-white">
        {/* Skip to Main Content Link for A11y */}
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2 focus:bg-brand-blue focus:text-white focus:rounded-md focus:shadow-lg"
        >
          Skip to main content
        </a>

        {/* Global Site Header */}
        <SiteHeader />

        {/* Main Content Viewport */}
        <main id="main-content" className="flex-1 flex flex-col focus:outline-none">
          <ErrorBoundary>
            <Outlet />
          </ErrorBoundary>
        </main>

        {/* Global Site Footer */}
        <SiteFooter />

        {/* Customer Cart Drawer & Trigger */}
        <CartDrawer />
        <CartFloatingButton />
      </div>
    </CartProvider>
  );
};
