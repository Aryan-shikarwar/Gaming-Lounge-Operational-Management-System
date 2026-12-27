/**
 * ArenaOS Platform — Customer Cart Floating Action Button
 * 
 * Floating bottom-right action trigger showing active cart count and subtotal.
 */

import React from 'react';
import { ShoppingBag } from 'lucide-react';
import { useCart } from '../../context/useCart';
import { formatINR } from '../../lib/utils';

export const CartFloatingButton: React.FC = () => {
  const { itemCount, subtotal, openCart, isCartOpen } = useCart();

  if (isCartOpen || itemCount === 0) return null;

  return (
    <div className="fixed bottom-6 right-6 z-40 animate-in fade-in slide-in-from-bottom-4 duration-300">
      <button
        type="button"
        onClick={openCart}
        className="flex items-center gap-3 px-4 py-3 rounded-full bg-brand-primary text-white border border-white/20 font-semibold shadow-xl shadow-black/60 hover:bg-blue-600 active:scale-95 transition-all cursor-pointer group"
        aria-label={`View Cart with ${itemCount} items`}
      >
        <div className="relative flex items-center justify-center">
          <ShoppingBag className="w-5 h-5 text-white" />
          <span className="absolute -top-2 -right-2.5 bg-white text-brand-primary text-[10px] font-bold rounded-full w-5 h-5 flex items-center justify-center shadow-sm">
            {itemCount}
          </span>
        </div>
        <div className="flex items-center gap-2 pr-1 text-xs sm:text-sm font-sans font-semibold">
          <span>View Cart</span>
          <span className="font-display">• {formatINR(subtotal)}</span>
        </div>
      </button>
    </div>
  );
};
