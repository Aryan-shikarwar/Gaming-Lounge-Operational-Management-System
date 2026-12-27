import React, { useState, useEffect, useCallback } from 'react';
import {
  RefreshCw,
  Power,
  ShieldCheck,
  Edit2,
  Check,
  X
} from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Input } from '../../components/ui/Input';
import { useToast } from '../../components/ui/useToast';
import {
  getMenuItems,
  updateMenuItemAvailability,
  updateMenuItemPrice
} from '../../services/menuService';
import type { MenuItem } from '../../config/arenaosData';
import { formatINR } from '../../lib/utils';

export const AdminMenuPage: React.FC = () => {
  const { showToast } = useToast();
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'mains' | 'sides' | 'desserts'>('all');
  const [editingPriceItemId, setEditingPriceItemId] = useState<string | null>(null);
  const [priceInput, setPriceInput] = useState<string>('');

  const loadMenu = useCallback(async () => {
    setIsLoading(true);
    const items = await getMenuItems(true);
    setMenuItems(items);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    let isMounted = true;
    getMenuItems(true)
      .then((items) => {
        if (isMounted) {
          setMenuItems(items);
          setIsLoading(false);
        }
      })
      .catch((err) => {
        console.warn('Failed to load menu items:', err);
        if (isMounted) setIsLoading(false);
      });
    return () => {
      isMounted = false;
    };
  }, []);

  const handleToggleAvailability = async (item: MenuItem) => {
    const nextState = !(item.isAvailable ?? true);
    const res = await updateMenuItemAvailability(item.id, nextState);
    if (res.success) {
      showToast({
        type: 'success',
        title: 'Availability Toggled',
        message: `${item.name} is now ${nextState ? 'marked in-stock' : 'marked sold-out'}.`
      });
      loadMenu();
    } else {
      showToast({
        type: 'error',
        title: 'Update Failed',
        message: res.error || 'Could not update availability.'
      });
    }
  };

  const handleSavePrice = async (itemId: string) => {
    const numPrice = Number(priceInput);
    if (isNaN(numPrice) || numPrice < 0) {
      showToast({
        type: 'error',
        title: 'Invalid Price',
        message: 'Price must be a non-negative number.'
      });
      return;
    }

    const res = await updateMenuItemPrice(itemId, numPrice);
    if (res.success) {
      showToast({
        type: 'success',
        title: 'Price Updated',
        message: `Catalog price updated to ${formatINR(numPrice)}.`
      });
      setEditingPriceItemId(null);
      loadMenu();
    } else {
      showToast({
        type: 'error',
        title: 'Price Update Failed',
        message: res.error || 'Failed to update catalog price.'
      });
    }
  };

  const filteredItems = menuItems.filter((item) => {
    const matchesSearch =
      item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.description.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCat = categoryFilter === 'all' || item.category === categoryFilter;
    return matchesSearch && matchesCat;
  });

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/60 pb-5">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-widest text-brand-cyan font-semibold">
            SNACK BAR & GAMER CHOW
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold font-heading text-foreground mt-0.5">
            Menu Item Management
          </h1>
          <p className="text-xs text-foreground-subtle mt-1">
            Manage food offerings, availability status, and kitchen catalog.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={loadMenu}
          disabled={isLoading}
          className="text-xs gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Refresh Menu</span>
        </Button>
      </div>

      {/* Historical Guarantee Banner */}
      <div className="p-4 rounded-2xl bg-surface-subtle border border-border/60 space-y-1.5 text-xs text-foreground-subtle">
        <div className="flex items-center gap-2 font-bold text-foreground">
          <ShieldCheck className="w-4 h-4 text-brand-cyan" />
          <span>Historical Order Integrity</span>
        </div>
        <p className="leading-relaxed text-[11px]">
          Menu prices are strictly snapshotted into `order_items.unit_price` at the moment an order or reservation is created. Adjusting menu prices in the catalog never alters the settled totals of past customer receipts.
        </p>
      </div>

      {/* Search and Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {(['all', 'mains', 'sides', 'desserts'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium uppercase font-mono transition-colors ${
                categoryFilter === cat
                  ? 'bg-brand-cyan text-black font-semibold'
                  : 'bg-surface border border-border/60 text-foreground-subtle hover:text-foreground'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="w-full sm:w-64">
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search items..."
            className="text-xs"
          />
        </div>
      </div>

      {/* Menu Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredItems.map((item) => {
          const isAvail = item.isAvailable ?? true;
          const isEditingPrice = editingPriceItemId === item.id;

          return (
            <Card key={item.id} variant="interactive" className="p-5 space-y-3">
              <div className="flex items-start justify-between gap-2 border-b border-border/40 pb-2.5">
                <div>
                  <h4 className="text-sm font-bold text-foreground">{item.name}</h4>
                  <div className="text-[11px] font-mono text-brand-cyan uppercase">
                    {item.category} {item.isVeg ? '• Veg' : '• Non-Veg'}
                  </div>
                </div>
                <Badge variant={isAvail ? 'success' : 'muted'} className="text-[10px] font-mono">
                  {isAvail ? 'AVAILABLE' : 'SOLDOUT'}
                </Badge>
              </div>

              <p className="text-xs text-foreground-subtle leading-relaxed line-clamp-2">
                {item.description}
              </p>

              <div className="flex items-center justify-between pt-2 border-t border-border/40 text-xs">
                {isEditingPrice ? (
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-xs">₹</span>
                    <input
                      type="number"
                      value={priceInput}
                      onChange={(e) => setPriceInput(e.target.value)}
                      className="w-20 px-2 py-1 text-xs rounded bg-surface border border-brand-cyan text-foreground font-mono"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={() => handleSavePrice(item.id)}
                      className="p-1 rounded bg-brand-cyan text-black hover:bg-brand-cyan/90"
                      title="Save Price"
                      aria-label="Save Price"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingPriceItemId(null)}
                      className="p-1 rounded bg-surface border border-border text-foreground-subtle hover:text-foreground"
                      title="Cancel"
                      aria-label="Cancel Price Edit"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <span className="font-bold font-mono text-foreground text-sm">
                      {formatINR(item.price)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPriceItemId(item.id);
                        setPriceInput(item.price.toString());
                      }}
                      className="text-foreground-subtle hover:text-brand-cyan transition-colors"
                      title="Edit Price"
                      aria-label={`Edit Price for ${item.name}`}
                    >
                      <Edit2 className="w-3 h-3" />
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => handleToggleAvailability(item)}
                  className={`p-1.5 rounded-lg border transition-colors ${
                    isAvail
                      ? 'border-status-success/30 text-status-success hover:bg-status-success/10'
                      : 'border-status-error/30 text-status-error hover:bg-status-error/10'
                  }`}
                  title={isAvail ? 'Mark Out of Stock' : 'Mark Available'}
                  aria-label={`Toggle Availability for ${item.name}`}
                >
                  <Power className="w-3.5 h-3.5" />
                </button>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
};
