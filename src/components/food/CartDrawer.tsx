/**
 * ArenaOS Platform — Customer Cart Drawer Component
 * 
 * Mobile-first slide-out cart drawer with quantity steppers, fulfillment
 * location choices, item notes, stale-price warnings, and counter payment notice.
 */

import React, { useState } from 'react';
import {
  X,
  Plus,
  Minus,
  Trash2,
  ShoppingBag,
  AlertCircle,
  MessageSquare,
  CheckCircle2,
  MapPin,
  Clock
} from 'lucide-react';
import { useCart } from '../../context/useCart';
import { Button } from '../ui/Button';
import { formatINR } from '../../lib/utils';
import { useToast } from '../ui/useToast';
import { XpPreviewBadge } from '../../features/booking/XpPreviewBadge';

export const CartDrawer: React.FC = () => {
  const {
    items,
    itemCount,
    subtotal,
    isCartOpen,
    closeCart,
    updateQuantity,
    removeItem,
    updateItemNotes,
    clearCart,
    deliveryLocation,
    setDeliveryLocation,
    orderNotes,
    setOrderNotes,
    staleNotice,
    isSubmitting,
    submitOrder
  } = useCart();

  const { showToast } = useToast();
  const [editingNotesId, setEditingNotesId] = useState<string | null>(null);
  const [completedOrder, setCompletedOrder] = useState<{
    orderCode: string;
    totalAmount: number;
  } | null>(null);

  if (!isCartOpen) return null;

  const handleCheckout = async () => {
    const res = await submitOrder();
    if (res.success && res.orderCode) {
      setCompletedOrder({
        orderCode: res.orderCode,
        totalAmount: res.totalAmount || subtotal
      });
      showToast({
        type: 'success',
        title: 'Order Placed Successfully!',
        message: `Order #${res.orderCode} sent to Lounge Kitchen.`
      });
    } else {
      showToast({
        type: 'error',
        title: 'Order Placement Failed',
        message: res.error || 'Please review your items and try again.'
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cart-title"
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/70 backdrop-blur-sm transition-opacity"
        onClick={() => {
          if (!isSubmitting) closeCart();
        }}
      />

      {/* Drawer Panel */}
      <div className="absolute inset-y-0 right-0 max-w-full flex pl-6 sm:pl-10">
        <div className="w-screen max-w-md bg-surface border-l border-border/70 flex flex-col shadow-2xl text-foreground">
          {/* Header */}
          <div className="p-4 sm:p-5 border-b border-border/60 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-brand-cyan/10 border border-brand-cyan/30 text-brand-cyan flex items-center justify-center">
                <ShoppingBag className="w-4 h-4" />
              </div>
              <div>
                <h2 id="cart-title" className="text-base font-bold font-heading">
                  Snack Bar Order
                </h2>
                <div className="text-[11px] text-foreground-subtle font-mono">
                  {itemCount} {itemCount === 1 ? 'item' : 'items'} selected
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={closeCart}
              className="p-1.5 rounded-lg text-foreground-subtle hover:text-foreground hover:bg-surface-elevated transition-colors"
              aria-label="Close cart drawer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Success State After Order Placement */}
          {completedOrder ? (
            <div className="p-6 flex-1 flex flex-col items-center justify-center text-center space-y-4">
              <div className="w-16 h-16 rounded-full bg-status-success/15 border border-status-success/30 text-status-success flex items-center justify-center animate-bounce">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div>
                <div className="text-[11px] font-sans uppercase tracking-widest text-emerald-400 font-bold">
                  Order Confirmed
                </div>
                <h3 className="text-2xl font-bold font-mono text-white mt-1">
                  #{completedOrder.orderCode}
                </h3>
                <p className="text-xs text-foreground-subtle mt-2 max-w-xs mx-auto leading-relaxed">
                  Your ticket has been dispatched to the Snack Bar kitchen. Please pay{' '}
                  <span className="font-bold text-white font-display">
                    {formatINR(completedOrder.totalAmount)}
                  </span>{' '}
                  at the counter upon pickup or bay service.
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-surface-subtle border border-border/80 text-xs text-foreground-subtle text-left w-full space-y-1.5 font-sans">
                <div className="flex justify-between">
                  <span>Fulfillment:</span>
                  <span className="text-foreground">{deliveryLocation}</span>
                </div>
                <div className="flex justify-between">
                  <span>Payment Mode:</span>
                  <span className="text-foreground">Counter / Desk</span>
                </div>
              </div>

              <Button
                variant="primary"
                size="md"
                className="w-full mt-4"
                onClick={() => {
                  setCompletedOrder(null);
                  closeCart();
                }}
              >
                Done
              </Button>
            </div>
          ) : (
            <>
              {/* Stale Warning Banner */}
              {staleNotice && (
                <div className="mx-4 mt-4 p-3 rounded-xl bg-status-error/15 border border-status-error/30 text-status-error text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{staleNotice}</span>
                </div>
              )}

              {/* Items List or Empty State */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
                {items.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center space-y-3 py-12">
                    <div className="w-12 h-12 rounded-full bg-surface-elevated text-foreground-subtle flex items-center justify-center">
                      <ShoppingBag className="w-6 h-6" />
                    </div>
                    <h4 className="text-sm font-semibold text-foreground">Your cart is empty</h4>
                    <p className="text-xs text-foreground-subtle max-w-xs leading-relaxed">
                      Explore our menu of gamer burgers, loaded fries, momos, and desserts to fuel your gaming session.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {items.map((it) => (
                      <div
                        key={it.menuItem.id}
                        className="p-3.5 rounded-xl bg-surface-elevated border border-border/60 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                              <span
                                className={`w-2 h-2 rounded-full ${
                                  it.menuItem.isVeg ? 'bg-emerald-400' : 'bg-red-400'
                                }`}
                              />
                              <span>{it.menuItem.name}</span>
                            </div>
                            <div className="text-[11px] font-display text-slate-300 mt-0.5">
                              {formatINR(it.menuItem.price)} each
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => removeItem(it.menuItem.id)}
                            className="text-foreground-subtle hover:text-status-error p-1 transition-colors"
                            aria-label={`Remove ${it.menuItem.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {/* Quantity Stepper & Line Total */}
                        <div className="flex items-center justify-between pt-1">
                          <div className="flex items-center gap-2 bg-surface-subtle border border-border/80 rounded-lg p-1">
                            <button
                              type="button"
                              onClick={() => updateQuantity(it.menuItem.id, it.quantity - 1)}
                              className="w-6 h-6 rounded flex items-center justify-center text-foreground-subtle hover:text-foreground hover:bg-surface transition-colors"
                              aria-label="Decrease quantity"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="font-sans text-xs font-semibold px-1 min-w-5 text-center">
                              {it.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateQuantity(it.menuItem.id, it.quantity + 1)}
                              className="w-6 h-6 rounded flex items-center justify-center text-foreground-subtle hover:text-foreground hover:bg-surface transition-colors"
                              aria-label="Increase quantity"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>

                          <div className="text-right">
                            <span className="text-xs font-display font-semibold text-white">
                              {formatINR(it.menuItem.price * it.quantity)}
                            </span>
                          </div>
                        </div>

                        {/* Special Instructions */}
                        <div>
                          {editingNotesId === it.menuItem.id ? (
                            <div className="mt-1 flex items-center gap-1.5">
                              <input
                                type="text"
                                defaultValue={it.notes || ''}
                                placeholder="e.g. extra crispy, no mayo"
                                className="w-full text-[11px] px-2 py-1 rounded bg-surface border border-border/80 text-foreground focus:outline-none focus:border-brand-cyan"
                                onBlur={(e) => {
                                  updateItemNotes(it.menuItem.id, e.target.value);
                                  setEditingNotesId(null);
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    updateItemNotes(it.menuItem.id, (e.target as any).value);
                                    setEditingNotesId(null);
                                  }
                                }}
                                autoFocus
                              />
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setEditingNotesId(it.menuItem.id)}
                              className="text-[10px] text-foreground-subtle hover:text-brand-cyan flex items-center gap-1 transition-colors mt-0.5"
                            >
                              <MessageSquare className="w-3 h-3" />
                              <span>{it.notes ? `Note: "${it.notes}"` : '+ Add item note'}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    ))}

                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        onClick={clearCart}
                        className="text-[11px] text-foreground-subtle hover:text-status-error transition-colors"
                      >
                        Clear Cart
                      </button>
                    </div>
                  </div>
                )}

                {/* Fulfillment Details (Only when items exist) */}
                {items.length > 0 && (
                  <div className="mt-6 pt-4 border-t border-border/60 space-y-4">
                    <div>
                      <label className="text-xs font-bold text-foreground flex items-center gap-1.5 mb-2">
                        <MapPin className="w-3.5 h-3.5 text-brand-cyan" />
                        <span>Fulfillment Location</span>
                      </label>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        {[
                          'Counter Pickup',
                          'Lounge Area',
                          'Gaming Bay 1-4',
                          'Pool Table Zone'
                        ].map((loc) => (
                          <button
                            key={loc}
                            type="button"
                            onClick={() => setDeliveryLocation(loc)}
                            className={`p-2 rounded-xl text-left border text-xs font-mono transition-colors ${
                              deliveryLocation === loc
                                ? 'bg-brand-cyan/15 border-brand-cyan text-brand-cyan font-semibold'
                                : 'bg-surface-elevated border-border/60 text-foreground-subtle hover:text-foreground'
                            }`}
                          >
                            {loc}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-bold text-foreground flex items-center gap-1.5 mb-1.5">
                        <MessageSquare className="w-3.5 h-3.5 text-brand-magenta" />
                        <span>Order Special Instructions</span>
                      </label>
                      <textarea
                        value={orderNotes}
                        onChange={(e) => setOrderNotes(e.target.value)}
                        placeholder="Allergies, spice preference, or specific requests..."
                        rows={2}
                        className="w-full text-xs p-2.5 rounded-xl bg-surface-elevated border border-border/70 text-foreground placeholder:text-foreground-subtle/60 focus:outline-none focus:border-brand-magenta"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Footer Summary & Checkout */}
              {items.length > 0 && (
                <div className="p-4 sm:p-5 border-t border-border/60 bg-surface-elevated/40 space-y-3">
                  <div className="space-y-1.5 text-xs">
                    <div className="flex justify-between text-foreground-subtle">
                      <span>Subtotal ({itemCount} items)</span>
                      <span className="font-display text-white font-semibold">
                        {formatINR(subtotal)}
                      </span>
                    </div>
                    <div className="flex justify-between text-[11px] text-foreground-subtle">
                      <span>Taxes & Kitchen Service</span>
                      <span className="text-status-success font-medium">Included</span>
                    </div>
                    <div className="flex justify-between text-sm font-bold text-foreground pt-1.5 border-t border-border/40">
                      <span>Total Amount</span>
                      <span className="font-display text-white text-base font-bold">
                        {formatINR(subtotal)}
                      </span>
                    </div>
                  </div>

                  {/* XP Earning Preview */}
                  <div className="pt-2 border-t border-border/40">
                    <XpPreviewBadge amount={subtotal} activityType="food" showExplanation={true} />
                  </div>

                  {/* Payment Boundary Notice */}
                  <div className="p-2.5 rounded-xl bg-surface-subtle border border-border/60 text-[11px] text-foreground-subtle flex items-start gap-2">
                    <Clock className="w-3.5 h-3.5 text-brand-cyan shrink-0 mt-0.5" />
                    <span>
                      Payment is settled at the front desk / lounge counter upon receipt.
                    </span>
                  </div>

                  <Button
                    variant="primary"
                    size="lg"
                    className="w-full justify-center text-xs sm:text-sm font-bold gap-2"
                    disabled={isSubmitting}
                    onClick={handleCheckout}
                  >
                    {isSubmitting ? (
                      <span>Placing Order...</span>
                    ) : (
                      <span>Place Order • {formatINR(subtotal)}</span>
                    )}
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
