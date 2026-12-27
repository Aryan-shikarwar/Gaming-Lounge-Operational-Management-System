import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Section } from '../components/ui/Section';
import { SectionHeading } from '../components/ui/SectionHeading';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Tabs } from '../components/ui/Tabs';
import { Input } from '../components/ui/Input';
import { ARENAOS_MENU_ITEMS, type MenuItem } from '../config/arenaosData';
import { getMenuItems } from '../services/menuService';
import { formatINR } from '../lib/utils';
import { useCart } from '../context/useCart';
import { ShoppingBag, Plus, Minus, Check } from 'lucide-react';

export const FoodPage: React.FC = () => {
  const [items, setItems] = useState<MenuItem[]>(ARENAOS_MENU_ITEMS);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [activeCategory, setActiveCategory] = useState<'all' | 'mains' | 'sides' | 'desserts'>('all');
  const [vegOnly, setVegOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const { items: cartItems, addItem, updateQuantity, openCart, itemCount, subtotal } = useCart();

  useEffect(() => {
    let isMounted = true;
    getMenuItems(true)
      .then((data) => {
        if (isMounted && data && data.length > 0) {
          setItems(data);
        }
      })
      .catch(() => {
        // Safe fallback already guaranteed by service layer
      })
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });
    return () => {
      isMounted = false;
    };
  }, []);

  const categoryTabs = [
    { id: 'all', label: 'All Menu' },
    { id: 'mains', label: 'Mains & Rolls' },
    { id: 'sides', label: 'Fries & Sides' },
    { id: 'desserts', label: 'Desserts' }
  ];

  const filteredItems = items.filter((item: MenuItem) => {
    if (activeCategory !== 'all' && item.category !== activeCategory) return false;
    if (vegOnly && !item.isVeg) return false;
    if (searchQuery.trim() && !item.name.toLowerCase().includes(searchQuery.toLowerCase())) {
      return false;
    }
    return true;
  });

  return (
    <div className="flex flex-col w-full py-6 sm:py-10">
      <Section background="transparent">
        <SectionHeading
          badge="GAMER CHOW & KITCHEN"
          badgeVariant="magenta"
          title="Full Snack Bar & Food Menu"
          subtitle="Fuel your gameplay with chef-prepared burgers, artisanal steamed momos, loaded wraps, crispy seasoned fries, and decadent desserts."
        />

        {/* Filter Controls Bar */}
        <div className="flex flex-col md:flex-row items-center justify-between gap-4 mb-8 p-4 rounded-2xl bg-surface-elevated border border-border/80">
          <Tabs
            tabs={categoryTabs}
            activeTab={activeCategory}
            onChange={(id) => setActiveCategory(id as any)}
          />

          <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
            {/* Search Input */}
            <div className="w-full sm:w-56 md:w-52">
              <Input
                placeholder="Search snacks..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                leftIcon={
                  <svg className="w-4 h-4 text-foreground-subtle" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                }
              />
            </div>

            {/* Veg-only toggle button */}
            <button
              type="button"
              onClick={() => setVegOnly(!vegOnly)}
              className={`px-3 py-2 text-xs font-semibold rounded-lg border transition-all cursor-pointer shrink-0 flex items-center gap-1.5 ${
                vegOnly
                  ? 'bg-emerald-500/15 border-emerald-500 text-emerald-400'
                  : 'bg-surface border-border text-foreground-muted hover:text-white'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
              <span>Veg Only</span>
            </button>

            {/* Open Cart Button in Toolbar */}
            {itemCount > 0 && (
              <button
                type="button"
                onClick={openCart}
                className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-brand-primary text-white hover:bg-blue-600 transition-all flex items-center gap-1.5 shrink-0 shadow-sm"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>Cart ({itemCount}) • {formatINR(subtotal)}</span>
              </button>
            )}
          </div>
        </div>

        {/* Menu Items Grid with Loading and Empty States */}
        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 mb-16">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-64 rounded-2xl bg-surface-elevated/60 border border-border/60 p-6 flex flex-col justify-between animate-pulse"
              >
                <div>
                  <div className="h-4 w-20 bg-surface rounded mb-4" />
                  <div className="h-6 w-3/4 bg-surface rounded mb-2" />
                  <div className="h-6 w-24 bg-surface rounded mb-3" />
                  <div className="h-3 w-full bg-surface rounded mb-1" />
                  <div className="h-3 w-4/5 bg-surface rounded" />
                </div>
                <div className="h-4 w-28 bg-surface rounded mt-4" />
              </div>
            ))}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="text-center py-16 px-4 bg-surface-elevated/40 rounded-2xl border border-border/60 mb-16">
            <p className="text-foreground-muted text-base">No snacks found matching your filter criteria.</p>
            <button
              type="button"
              onClick={() => {
                setActiveCategory('all');
                setVegOnly(false);
                setSearchQuery('');
              }}
              className="mt-4 px-4 py-2 text-xs font-semibold rounded-lg bg-surface border border-border text-brand-cyan hover:border-brand-cyan/50 cursor-pointer transition-colors"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 mb-16">
            {filteredItems.map((item: MenuItem) => {
              const cartMatch = cartItems.find((ci) => ci.menuItem.id === item.id);
              const isAvailable = item.isAvailable ?? true;

              return (
                <Card
                  key={item.id}
                  variant="elevated"
                  className={`flex flex-col h-full border-border/70 hover:border-brand-magenta/40 transition-colors ${
                    !isAvailable ? 'opacity-75' : ''
                  }`}
                >
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="flex items-center gap-1.5 text-xs font-semibold">
                        <span
                          className={`inline-block w-3 h-3 rounded-sm border ${
                            item.isVeg ? 'border-emerald-500 p-0.5' : 'border-red-500 p-0.5'
                          }`}
                        >
                          <span
                            className={`block w-full h-full rounded-full ${
                              item.isVeg ? 'bg-emerald-500' : 'bg-red-500'
                            }`}
                          />
                        </span>
                        <span className="text-[11px] text-foreground-subtle">
                          {item.isVeg ? 'VEG' : 'NON-VEG'}
                        </span>
                      </span>

                      <div className="flex items-center gap-1.5">
                        {!isAvailable && (
                          <Badge variant="muted" size="sm" className="font-mono text-[10px]">
                            SOLD OUT
                          </Badge>
                        )}
                        {item.badge && <Badge variant="magenta" size="sm">{item.badge}</Badge>}
                      </div>
                    </div>

                    <CardTitle className="text-lg font-display">{item.name}</CardTitle>
                    <div className="text-xl font-bold text-white font-display mt-1">
                      {formatINR(item.price)}
                    </div>
                    <CardDescription className="text-xs sm:text-sm mt-2">{item.description}</CardDescription>
                  </CardHeader>

                  <CardContent className="mt-auto pt-3 border-t border-border/50 flex flex-col gap-3">
                    <div className="flex items-center justify-between text-xs text-foreground-subtle">
                      <span>{item.categoryLabel}</span>
                      {item.isSpicy && <span className="text-amber-400 font-medium">🌶️ Spicy</span>}
                    </div>

                    {/* Interactive Add to Cart Controls */}
                    <div className="pt-1">
                      {!isAvailable ? (
                        <div className="w-full py-2 px-3 text-center rounded-lg bg-surface-subtle text-foreground-subtle text-xs font-medium border border-border/40">
                          Unavailable
                        </div>
                      ) : cartMatch ? (
                        <div className="flex items-center justify-between bg-surface-subtle border border-border-strong rounded-lg p-1.5">
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.id, cartMatch.quantity - 1)}
                            className="w-7 h-7 rounded-lg flex items-center justify-center bg-surface border border-border/60 text-foreground hover:bg-white/10 hover:text-white transition-colors"
                            aria-label={`Decrease ${item.name} quantity`}
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="font-sans text-xs font-semibold text-white">
                            {cartMatch.quantity} in cart
                          </span>
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.id, cartMatch.quantity + 1)}
                            className="w-7 h-7 rounded-lg flex items-center justify-center bg-surface border border-border/60 text-foreground hover:bg-white/10 hover:text-white transition-colors"
                            aria-label={`Increase ${item.name} quantity`}
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <Button
                          variant="outline"
                          size="sm"
                          className="w-full justify-center text-xs font-semibold gap-1.5 hover:border-white/40 hover:text-white transition-colors"
                          onClick={() => addItem(item, 1)}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add to Order</span>
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}

        {/* Ordering Notice */}
        <div className="rounded-2xl bg-surface-elevated border border-border p-8 text-center max-w-2xl mx-auto space-y-4">
          <Badge variant="blue" size="sm">HOW TO ORDER</Badge>
          <h3 className="text-xl font-bold text-white font-display">
            Fast Kitchen-to-Station & Counter Service
          </h3>
          <p className="text-sm text-foreground-muted leading-relaxed">
            Order directly to your gaming bay or counter. All food orders are freshly prepared in the lounge snack bar kitchen and settled at the desk upon pickup.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {itemCount > 0 && (
              <Button
                variant="primary"
                size="md"
                onClick={openCart}
                className="gap-2"
              >
                <Check className="w-4 h-4" />
                <span>Review Cart & Order ({itemCount})</span>
              </Button>
            )}
            <Link to="/book">
              <Button variant="outline" size="md">
                Book Station & Pre-Order →
              </Button>
            </Link>
          </div>
        </div>
      </Section>
    </div>
  );
};
