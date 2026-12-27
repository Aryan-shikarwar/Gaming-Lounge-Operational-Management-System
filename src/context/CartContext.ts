/**
 * ArenaOS Platform — Customer Cart Context Definition
 */

import { createContext } from 'react';
import type { MenuItem } from '../config/arenaosData';
import type { CreateOrderResult } from '../services/orderService';

export interface CartItem {
  menuItem: MenuItem;
  quantity: number;
  notes?: string;
}

export interface CartContextType {
  items: CartItem[];
  itemCount: number;
  subtotal: number;
  isCartOpen: boolean;
  deliveryLocation: string;
  orderNotes: string;
  bookingId: string | null;
  staleNotice: string | null;
  isSubmitting: boolean;
  addItem: (menuItem: MenuItem, quantity?: number, notes?: string) => void;
  updateQuantity: (menuItemId: string, quantity: number) => void;
  removeItem: (menuItemId: string) => void;
  updateItemNotes: (menuItemId: string, notes: string) => void;
  clearCart: () => void;
  openCart: () => void;
  closeCart: () => void;
  setDeliveryLocation: (location: string) => void;
  setOrderNotes: (notes: string) => void;
  setBookingId: (id: string | null) => void;
  refreshPrices: () => Promise<boolean>;
  submitOrder: () => Promise<CreateOrderResult>;
}

export const CartContext = createContext<CartContextType | undefined>(undefined);
