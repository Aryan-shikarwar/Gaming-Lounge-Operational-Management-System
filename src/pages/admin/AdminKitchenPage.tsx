import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  ChefHat,
  RefreshCw,
  Clock,
  CheckCircle2,
  Flame,
  Check,
  ExternalLink
} from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { useToast } from '../../components/ui/useToast';
import {
  fetchKitchenOrders,
  updateKitchenOrderStatus,
  type KitchenOrderItem
} from '../../services/adminService';

export const AdminKitchenPage: React.FC = () => {
  const { showToast } = useToast();
  const [orders, setOrders] = useState<KitchenOrderItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const loadOrders = useCallback(async () => {
    setIsLoading(true);
    const list = await fetchKitchenOrders();
    setOrders(list);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    let isMounted = true;
    fetchKitchenOrders()
      .then((list) => {
        if (isMounted) {
          setOrders(list || []);
          setIsLoading(false);
        }
      })
      .catch((err) => {
        console.warn('Failed to load kitchen queue orders:', err);
        if (isMounted) setIsLoading(false);
      });

    // Auto-refresh orders every 30 seconds for live kitchen display
    const interval = setInterval(() => {
      fetchKitchenOrders()
        .then((list) => {
          if (isMounted) {
            setOrders(list || []);
          }
        })
        .catch(() => {});
    }, 30000);
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, []);

  const handleStatusChange = async (
    orderId: string,
    newStatus: 'received' | 'preparing' | 'ready' | 'served'
  ) => {
    const res = await updateKitchenOrderStatus(orderId, newStatus);
    if (res.success) {
      showToast({
        type: 'success',
        title: 'Order Status Updated',
        message: `Order transitioned to ${newStatus.toUpperCase()}.`
      });
      loadOrders();
    } else {
      showToast({ type: 'error', title: 'Update Failed', message: res.error || 'Failed to update order status.' });
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/60 pb-5">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-widest text-brand-cyan font-semibold">
            KITCHEN DISPLAY SYSTEM (KDS)
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold font-heading text-foreground mt-0.5">
            Snack Bar Kitchen Queue
          </h1>
          <p className="text-xs text-foreground-subtle mt-1">
            Order tickets, preparation stages, and delivery dispatch for gaming bays.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link to="/kitchen" target="_blank">
            <Button
              variant="primary"
              size="sm"
              className="text-xs gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Launch Standalone KDS</span>
            </Button>
          </Link>

          <Button
            variant="outline"
            size="sm"
            onClick={loadOrders}
            disabled={isLoading}
            className="text-xs gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh Queue</span>
          </Button>
        </div>
      </div>

      {/* Orders Board */}
      {orders.length === 0 && !isLoading ? (
        <Card variant="interactive" className="p-12 text-center space-y-3 max-w-md mx-auto">
          <div className="w-12 h-12 rounded-full bg-brand-cyan/10 border border-brand-cyan/30 text-brand-cyan flex items-center justify-center mx-auto">
            <ChefHat className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-foreground">Kitchen Queue Clear</h3>
          <p className="text-xs text-foreground-subtle leading-relaxed">
            There are currently zero pending food or beverage tickets in the live database. New food orders from customer bookings or the lounge counter will appear here in real time.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {orders.map((order) => (
            <Card key={order.id} variant="interactive" className="p-5 space-y-4">
              <div className="flex items-start justify-between border-b border-border/40 pb-3">
                <div>
                  <div className="font-mono text-xs font-bold text-brand-cyan">
                    {order.orderCode}
                  </div>
                  <div className="text-xs font-semibold text-foreground mt-0.5">
                    Destination: {order.stationName || 'Counter Pickup'}
                  </div>
                  {order.bookingCode && (
                    <div className="text-[11px] text-foreground-subtle font-mono">
                      Booking: {order.bookingCode}
                    </div>
                  )}
                </div>

                <Badge
                  variant={
                    order.status === 'received'
                      ? 'blue'
                      : order.status === 'preparing'
                      ? 'warning'
                      : 'success'
                  }
                  className="font-mono text-[10px] uppercase"
                >
                  {order.status.toUpperCase()}
                </Badge>
              </div>

              {/* Items List */}
              <div className="space-y-2 text-xs">
                {(order.items || []).map((it) => (
                  <div key={it.id} className="p-2.5 rounded-xl bg-surface-subtle border border-border/40">
                    <div className="flex justify-between font-semibold text-foreground">
                      <span>{it.itemName}</span>
                      <span className="font-mono text-brand-cyan font-bold">x{it.quantity}</span>
                    </div>
                    {it.notes && (
                      <div className="text-[11px] text-foreground-subtle italic mt-1">
                        Note: {it.notes}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Order Time */}
              <div className="text-[11px] text-foreground-subtle font-mono flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-brand-cyan" />
                <span>
                  Ordered:{' '}
                  {order.createdAt
                    ? (() => {
                        try {
                          return new Date(order.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                        } catch {
                          return '—';
                        }
                      })()
                    : '—'}
                </span>
              </div>

              {/* Action Transitions */}
              <div className="pt-2 border-t border-border/40 flex items-center justify-between gap-2">
                {order.status === 'received' && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => handleStatusChange(order.id, 'preparing')}
                    className="w-full justify-center text-xs gap-1.5"
                  >
                    <Flame className="w-3.5 h-3.5" />
                    <span>Start Preparing</span>
                  </Button>
                )}

                {order.status === 'preparing' && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => handleStatusChange(order.id, 'ready')}
                    className="w-full justify-center text-xs gap-1.5 bg-status-success text-black hover:bg-status-success/90"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Mark Ready for Pickup</span>
                  </Button>
                )}

                {order.status === 'ready' && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleStatusChange(order.id, 'served')}
                    className="w-full justify-center text-xs gap-1.5 text-status-success border-status-success/30"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Mark Delivered / Served</span>
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};
