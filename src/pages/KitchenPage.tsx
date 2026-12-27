/**
 * ArenaOS Platform — Dedicated Kitchen Display System (KDS)
 * 
 * Route: /kitchen
 * 
 * Provides an operational, touch-optimized ticket pipeline for kitchen staff.
 * Pipeline: RECEIVED -> PREPARING -> READY -> SERVED (or CANCELLED)
 * 
 * STRICT DATA ISOLATION:
 * - Shows ONLY preparation info: Order Code, Items, Quantities, Instructions, Location, Elapsed Time.
 * - Hides all customer finances, loyalty balances, contact numbers, and administrative metrics.
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ChefHat,
  Flame,
  CheckCircle2,
  Clock,
  RefreshCw,
  AlertTriangle,
  MapPin,
  MessageSquare,
  XCircle,
  Volume2,
  VolumeX
} from 'lucide-react';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { useToast } from '../components/ui/useToast';
import {
  fetchKitchenOperationalQueue,
  transitionOrderStatus,
  type OperationalKitchenItem
} from '../services/orderService';
import type { OrderStatus } from '../types/database.types';

export const KitchenPage: React.FC = () => {
  const { showToast } = useToast();
  const [orders, setOrders] = useState<OperationalKitchenItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | 'received' | 'preparing' | 'ready'>('all');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [cancelModalOrderId, setCancelModalOrderId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [currentTime, setCurrentTime] = useState(() => new Date());

  // Digital clock update
  useEffect(() => {
    const clockTimer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(clockTimer);
  }, []);

  const loadQueue = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    const data = await fetchKitchenOperationalQueue();
    setOrders(data);
    if (!silent) setIsLoading(false);
  }, []);

  useEffect(() => {
    let isMounted = true;
    fetchKitchenOperationalQueue().then((data) => {
      if (isMounted) {
        setOrders(data);
        setIsLoading(false);
      }
    });

    // High-frequency 15s refresh for kitchen terminal
    const interval = setInterval(() => {
      fetchKitchenOperationalQueue().then((data) => {
        if (isMounted) {
          setOrders(data);
        }
      });
    }, 15000);

    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, []);

  const counts = useMemo(() => {
    return {
      received: orders.filter((o) => o.status === 'received').length,
      preparing: orders.filter((o) => o.status === 'preparing').length,
      ready: orders.filter((o) => o.status === 'ready').length,
      total: orders.length
    };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    if (statusFilter === 'all') return orders;
    return orders.filter((o) => o.status === statusFilter);
  }, [orders, statusFilter]);

  const handleTransition = async (
    orderId: string,
    newStatus: OrderStatus,
    currentStatus: OrderStatus,
    reason?: string
  ) => {
    const res = await transitionOrderStatus(orderId, newStatus, currentStatus, reason);
    if (res.success) {
      showToast({
        type: 'success',
        title: 'Ticket Updated',
        message: `Order transitioned to ${newStatus.toUpperCase()}`
      });
      loadQueue(true);
    } else {
      showToast({
        type: 'error',
        title: 'Action Blocked',
        message: res.error || 'Invalid transition.'
      });
    }
  };

  const getElapsedMinutes = (dateStr: string) => {
    const diff = Math.floor((currentTime.getTime() - new Date(dateStr).getTime()) / 60000);
    return Math.max(0, diff);
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col p-4 sm:p-6 lg:p-8">
      {/* Top Operational Bar */}
      <header className="border-b border-border/80 pb-5 mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-brand-cyan/15 border border-brand-cyan/40 text-brand-cyan flex items-center justify-center">
            <ChefHat className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-mono uppercase tracking-widest text-brand-cyan font-bold">
                KDS TERMINAL
              </span>
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span className="text-[11px] font-mono text-emerald-400 font-semibold">LIVE</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold font-heading">
              Snack Bar Kitchen Queue
            </h1>
          </div>
        </div>

        {/* Clock & Controls */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="px-3.5 py-1.5 rounded-xl bg-surface-elevated border border-border/70 font-mono text-xs sm:text-sm font-bold text-brand-cyan flex items-center gap-2">
            <Clock className="w-4 h-4 text-foreground-subtle" />
            <span>{currentTime.toLocaleTimeString()}</span>
          </div>

          <button
            type="button"
            onClick={() => setSoundEnabled(!soundEnabled)}
            className={`p-2 rounded-xl border text-xs transition-colors ${
              soundEnabled
                ? 'bg-surface-elevated border-border text-foreground'
                : 'bg-surface border-border text-foreground-subtle'
            }`}
            title={soundEnabled ? 'Mute sound alerts' : 'Enable sound alerts'}
            aria-label="Toggle sound alerts"
          >
            {soundEnabled ? <Volume2 className="w-4 h-4 text-brand-cyan" /> : <VolumeX className="w-4 h-4" />}
          </button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => loadQueue(false)}
            disabled={isLoading}
            className="text-xs gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>
        </div>
      </header>

      {/* Pipeline Status Filter Pills */}
      <div className="flex flex-wrap items-center gap-2 mb-6">
        <button
          type="button"
          onClick={() => setStatusFilter('all')}
          className={`px-3.5 py-2 rounded-xl text-xs font-mono font-bold transition-all ${
            statusFilter === 'all'
              ? 'bg-foreground text-background shadow-md'
              : 'bg-surface-elevated border border-border/70 text-foreground-subtle hover:text-foreground'
          }`}
        >
          All Active ({counts.total})
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('received')}
          className={`px-3.5 py-2 rounded-xl text-xs font-mono font-bold transition-all flex items-center gap-1.5 ${
            statusFilter === 'received'
              ? 'bg-blue-500 text-black shadow-md'
              : 'bg-surface-elevated border border-border/70 text-blue-400 hover:text-blue-300'
          }`}
        >
          <span>Received</span>
          <span className="px-1.5 py-0.5 rounded-full bg-blue-500/20 text-[10px]">
            {counts.received}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('preparing')}
          className={`px-3.5 py-2 rounded-xl text-xs font-mono font-bold transition-all flex items-center gap-1.5 ${
            statusFilter === 'preparing'
              ? 'bg-amber-500 text-black shadow-md'
              : 'bg-surface-elevated border border-border/70 text-amber-400 hover:text-amber-300'
          }`}
        >
          <span>In Prep</span>
          <span className="px-1.5 py-0.5 rounded-full bg-amber-500/20 text-[10px]">
            {counts.preparing}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('ready')}
          className={`px-3.5 py-2 rounded-xl text-xs font-mono font-bold transition-all flex items-center gap-1.5 ${
            statusFilter === 'ready'
              ? 'bg-emerald-500 text-black shadow-md'
              : 'bg-surface-elevated border border-border/70 text-emerald-400 hover:text-emerald-300'
          }`}
        >
          <span>Ready for Pickup</span>
          <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-[10px]">
            {counts.ready}
          </span>
        </button>
      </div>

      {/* Orders Grid */}
      {filteredOrders.length === 0 && !isLoading ? (
        <div className="flex-1 flex flex-col items-center justify-center p-12 text-center max-w-md mx-auto space-y-3">
          <div className="w-16 h-16 rounded-3xl bg-surface-elevated border border-border/70 text-brand-cyan flex items-center justify-center">
            <ChefHat className="w-8 h-8" />
          </div>
          <h2 className="text-lg font-bold font-heading">Kitchen Queue Clear</h2>
          <p className="text-xs text-foreground-subtle leading-relaxed">
            There are currently zero pending tickets matching this view. Incoming food orders from customers and gaming stations will automatically appear here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredOrders.map((order) => {
            const elapsed = getElapsedMinutes(order.createdAt);
            const isLate = elapsed >= 15;

            return (
              <Card
                key={order.id}
                variant="interactive"
                className={`p-5 flex flex-col justify-between space-y-4 border-2 transition-all ${
                  order.status === 'received'
                    ? 'border-blue-500/50 bg-blue-950/10'
                    : order.status === 'preparing'
                    ? 'border-amber-500/50 bg-amber-950/10'
                    : 'border-emerald-500/50 bg-emerald-950/10'
                }`}
              >
                {/* Header */}
                <div>
                  <div className="flex items-start justify-between gap-2 border-b border-border/60 pb-3">
                    <div>
                      <div className="font-mono text-base font-black text-brand-cyan">
                        #{order.orderCode}
                      </div>
                      <div className="text-xs font-semibold text-foreground mt-0.5 flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-brand-magenta" />
                        <span>{order.deliveryLocation}</span>
                      </div>
                      {order.bookingCode && (
                        <div className="text-[11px] font-mono text-foreground-subtle">
                          Booking: {order.bookingCode}
                        </div>
                      )}
                    </div>

                    <div className="text-right">
                      <Badge
                        variant={
                          order.status === 'received'
                            ? 'blue'
                            : order.status === 'preparing'
                            ? 'warning'
                            : 'success'
                        }
                        className="font-mono text-[10px] uppercase font-bold"
                      >
                        {order.status.toUpperCase()}
                      </Badge>
                      <div
                        className={`text-[11px] font-mono font-bold mt-1 flex items-center justify-end gap-1 ${
                          isLate ? 'text-status-error animate-pulse' : 'text-foreground-subtle'
                        }`}
                      >
                        <Clock className="w-3 h-3" />
                        <span>{elapsed}m ago</span>
                      </div>
                    </div>
                  </div>

                  {/* Order-level special instructions */}
                  {order.orderNotes && (
                    <div className="mt-3 p-2 rounded-lg bg-surface-subtle border border-amber-500/30 text-[11px] text-amber-300 flex items-start gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-400" />
                      <span className="font-medium leading-snug">
                        Note: {order.orderNotes}
                      </span>
                    </div>
                  )}

                  {/* Items list */}
                  <div className="mt-3 space-y-2">
                    {order.items.map((item) => (
                      <div
                        key={item.id}
                        className="p-2.5 rounded-xl bg-surface border border-border/50 text-xs"
                      >
                        <div className="flex items-center justify-between font-semibold">
                          <span className="text-foreground">{item.itemName}</span>
                          <span className="font-mono text-sm font-black text-brand-cyan px-2 py-0.5 rounded bg-brand-cyan/10">
                            x{item.quantity}
                          </span>
                        </div>
                        {item.notes && (
                          <div className="text-[11px] text-foreground-subtle italic mt-1 flex items-center gap-1">
                            <MessageSquare className="w-3 h-3" />
                            <span>{item.notes}</span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Status Progression Actions */}
                <div className="pt-3 border-t border-border/60 flex items-center justify-between gap-2">
                  {order.status === 'received' && (
                    <Button
                      variant="primary"
                      size="md"
                      onClick={() => handleTransition(order.id, 'preparing', 'received')}
                      className="w-full justify-center text-xs font-bold gap-1.5 bg-amber-500 hover:bg-amber-400 text-black border-none"
                    >
                      <Flame className="w-4 h-4" />
                      <span>Start Preparing</span>
                    </Button>
                  )}

                  {order.status === 'preparing' && (
                    <Button
                      variant="primary"
                      size="md"
                      onClick={() => handleTransition(order.id, 'ready', 'preparing')}
                      className="w-full justify-center text-xs font-bold gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black border-none"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Mark Ready</span>
                    </Button>
                  )}

                  {order.status === 'ready' && (
                    <Button
                      variant="outline"
                      size="md"
                      onClick={() => handleTransition(order.id, 'served', 'ready')}
                      className="w-full justify-center text-xs font-bold gap-1.5 text-emerald-400 border-emerald-500/40 hover:bg-emerald-500/10"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Mark Served / Delivered</span>
                    </Button>
                  )}

                  {/* Reject / Cancel Trigger */}
                  <button
                    type="button"
                    onClick={() => {
                      setCancelModalOrderId(order.id);
                      setCancelReason('');
                    }}
                    className="p-2 text-foreground-subtle hover:text-status-error transition-colors rounded-lg border border-border/40 hover:border-status-error/40"
                    title="Reject or Cancel Ticket"
                    aria-label="Cancel order"
                  >
                    <XCircle className="w-4 h-4" />
                  </button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Cancellation / Rejection Confirmation Modal */}
      {cancelModalOrderId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl bg-surface border border-border/80 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-2.5 text-status-error">
              <AlertTriangle className="w-5 h-5" />
              <h3 className="text-base font-bold text-foreground">Cancel Food Ticket</h3>
            </div>
            <p className="text-xs text-foreground-subtle leading-relaxed">
              Are you sure you want to cancel this order ticket? This action will mark the ticket as cancelled in the kitchen pipeline.
            </p>
            <div>
              <label className="text-[11px] font-mono text-foreground-subtle block mb-1">
                Reason (Optional):
              </label>
              <input
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="e.g. Out of ingredients, customer request"
                className="w-full text-xs p-2 rounded-lg bg-surface-elevated border border-border/70 text-foreground"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCancelModalOrderId(null)}
              >
                Back
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={() => {
                  const targetId = cancelModalOrderId;
                  setCancelModalOrderId(null);
                  handleTransition(targetId, 'cancelled', 'received', cancelReason);
                }}
              >
                Confirm Cancel
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
