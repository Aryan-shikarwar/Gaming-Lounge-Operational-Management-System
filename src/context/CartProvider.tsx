/**
 * ArenaOS Platform — Customer Cart Provider
 * 
 * Provides reactive cart state management, stale-price detection,
 * item quantity stepper, order notes, fulfillment location selector,
 * and server-authoritative checkout trigger.
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import type { MenuItem } from '../config/arenaosData';
import { getMenuItems } from '../services/menuService';
import { createCustomerOrder, type CreateOrderResult } from '../services/orderService';
import { CartContext, type CartItem } from './CartContext';

// Keep the legacy key so existing browser carts remain available after the rebrand.
const STORAGE_KEY = 'espl_customer_cart_v1';

export const CartProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [items, setItems] = useState<CartItem[]>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        return JSON.parse(stored);
      }
    } catch {
      // Ignore parse errors
    }
    return [];
  });

  const [isCartOpen, setIsCartOpen] = useState(false);
  const [deliveryLocation, setDeliveryLocation] = useState<string>('Counter Pickup');
  const [orderNotes, setOrderNotes] = useState<string>('');
  const [bookingId, setBookingId] = useState<string | null>(null);
  const [staleNotice, setStaleNotice] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Sync to local storage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Storage unavailable or full
    }
  }, [items]);

  const itemCount = useMemo(() => {
    return items.reduce((acc, it) => acc + it.quantity, 0);
  }, [items]);

  const subtotal = useMemo(() => {
    return items.reduce((acc, it) => acc + it.menuItem.price * it.quantity, 0);
  }, [items]);

  const addItem = useCallback((menuItem: MenuItem, quantity = 1, notes = '') => {
    if (quantity <= 0) return;
    setStaleNotice(null);

    setItems((prev) => {
      const existingIdx = prev.findIndex((i) => i.menuItem.id === menuItem.id);
      if (existingIdx >= 0) {
        const updated = [...prev];
        const newQty = Math.min(updated[existingIdx].quantity + quantity, 50);
        updated[existingIdx] = {
          ...updated[existingIdx],
          quantity: newQty,
          notes: notes || updated[existingIdx].notes
        };
        return updated;
      }
      return [...prev, { menuItem, quantity: Math.min(quantity, 50), notes }];
    });
  }, []);

  const updateQuantity = useCallback((menuItemId: string, quantity: number) => {
    setStaleNotice(null);
    if (quantity <= 0) {
      setItems((prev) => prev.filter((i) => i.menuItem.id !== menuItemId));
      return;
    }
    const clampedQty = Math.min(quantity, 50);
    setItems((prev) =>
      prev.map((i) => (i.menuItem.id === menuItemId ? { ...i, quantity: clampedQty } : i))
    );
  }, []);

  const removeItem = useCallback((menuItemId: string) => {
    setStaleNotice(null);
    setItems((prev) => prev.filter((i) => i.menuItem.id !== menuItemId));
  }, []);

  const updateItemNotes = useCallback((menuItemId: string, notes: string) => {
    setItems((prev) =>
      prev.map((i) => (i.menuItem.id === menuItemId ? { ...i, notes } : i))
    );
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
    setStaleNotice(null);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
  }, []);

  const openCart = useCallback(() => setIsCartOpen(true), []);
  const closeCart = useCallback(() => setIsCartOpen(false), []);

  /**
   * Refreshes prices against the live catalog and verifies item availability.
   * Protects against stale client prices before final submission.
   */
  const refreshPrices = useCallback(async (): Promise<boolean> => {
    if (items.length === 0) return true;

    try {
      const freshCatalog = await getMenuItems(true);
      const catalogMap = new Map(freshCatalog.map((c) => [c.id, c]));

      let pricesChanged = false;
      let hasSoldOut = false;

      const updatedItems = items.map((cartItem) => {
        const fresh = catalogMap.get(cartItem.menuItem.id);
        if (!fresh) return cartItem;

        if (fresh.price !== cartItem.menuItem.price) {
          pricesChanged = true;
        }
        if (fresh.isAvailable === false) {
          hasSoldOut = true;
        }

        return {
          ...cartItem,
          menuItem: {
            ...cartItem.menuItem,
            price: fresh.price,
            isAvailable: fresh.isAvailable
          }
        };
      });

      setItems(updatedItems);

      if (hasSoldOut) {
        setStaleNotice('One or more items in your cart are currently out of stock.');
        return false;
      }

      if (pricesChanged) {
        setStaleNotice('Some item prices were updated to match current catalog rates.');
      }

      return true;
    } catch {
      return true;
    }
  }, [items]);

  const submitOrder = useCallback(async (): Promise<CreateOrderResult> => {
    if (items.length === 0) {
      return { success: false, error: 'Cart is empty.' };
    }

    setIsSubmitting(true);
    setStaleNotice(null);

    try {
      // 1. Stale-price protection: verify and sync current catalog
      await refreshPrices();

      // Check if any item is marked unavailable
      const unavailable = items.find((it) => it.menuItem.isAvailable === false);
      if (unavailable) {
        setIsSubmitting(false);
        const err = `"${unavailable.menuItem.name}" is currently sold out. Please remove it to proceed.`;
        setStaleNotice(err);
        return { success: false, error: err };
      }

      // 2. Dispatch server-authoritative order creation
      const result = await createCustomerOrder({
        items: items.map((i) => ({
          menuItemId: i.menuItem.id,
          quantity: i.quantity,
          notes: i.notes
        })),
        deliveryLocation,
        orderNotes,
        bookingId: bookingId || undefined
      });

      if (result.success) {
        clearCart();
        setIsCartOpen(false);
      } else {
        setStaleNotice(result.error || 'Failed to place order.');
      }

      setIsSubmitting(false);
      return result;
    } catch (err: any) {
      setIsSubmitting(false);
      const errMessage = err?.message || 'Unexpected checkout error.';
      setStaleNotice(errMessage);
      return { success: false, error: errMessage };
    }
  }, [items, deliveryLocation, orderNotes, bookingId, refreshPrices, clearCart]);

  return (
    <CartContext.Provider
      value={{
        items,
        itemCount,
        subtotal,
        isCartOpen,
        deliveryLocation,
        orderNotes,
        bookingId,
        staleNotice,
        isSubmitting,
        addItem,
        updateQuantity,
        removeItem,
        updateItemNotes,
        clearCart,
        openCart,
        closeCart,
        setDeliveryLocation,
        setOrderNotes,
        setBookingId,
        refreshPrices,
        submitOrder
      }}
    >
      {children}
    </CartContext.Provider>
  );
};
