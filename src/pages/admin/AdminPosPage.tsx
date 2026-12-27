import React, { useState, useEffect } from 'react';
import {
  ShoppingCart,
  Gamepad2,
  UtensilsCrossed,
  Plus,
  Minus,
  Trash2,
  CheckCircle2,
  User,
  Phone,
  RefreshCw,
  CreditCard,
  QrCode,
  Banknote
} from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Input } from '../../components/ui/Input';
import { FormField } from '../../components/ui/FormField';
import { useToast } from '../../components/ui/useToast';
import {
  fetchAdminStations,
  recordCounterPosTransaction,
  calculateAuthoritativeBookingRate,
  type AdminStationItem,
  type PosReceipt
} from '../../services/adminService';
import { fetchStationCategories, type StationCategoryItem } from '../../services/bookingDomainService';
import { ARENAOS_MENU_ITEMS, type MenuItem } from '../../config/arenaosData';
import { formatINR } from '../../lib/utils';
import { PosReceiptModal } from '../../components/admin/PosReceiptModal';

export const AdminPosPage: React.FC = () => {
  const { showToast } = useToast();

  // Reference Data
  const [categories, setCategories] = useState<StationCategoryItem[]>([]);
  const [stations, setStations] = useState<AdminStationItem[]>([]);
  const [isLoadingRefs, setIsLoadingRefs] = useState<boolean>(true);
  const [referenceLoadError, setReferenceLoadError] = useState<string | null>(null);

  // Active View Tab on Left Panel
  const [activeTab, setActiveTab] = useState<'gaming' | 'food'>('gaming');

  // 1. Gaming Walk-in Session State
  const [includeGaming, setIncludeGaming] = useState<boolean>(true);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('');
  const [selectedStationId, setSelectedStationId] = useState<string>('');
  const [durationMinutes, setDurationMinutes] = useState<30 | 60>(60);
  const [extraControllers, setExtraControllers] = useState<number>(0);
  const [hasSteeringWheel, setHasSteeringWheel] = useState<boolean>(false);

  // 2. Customer State
  const [guestName, setGuestName] = useState<string>('');
  const [guestPhone, setGuestPhone] = useState<string>('');

  // 3. Food Items Cart State
  const [foodMenuFilter, setFoodMenuFilter] = useState<'all' | 'mains' | 'sides' | 'desserts'>('all');
  const [cartItems, setCartItems] = useState<{ [menuItemId: string]: number }>({});

  // 4. Payment Settle State
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'counter_upi' | 'card' | 'unpaid'>('cash');
  const [paymentStatus, setPaymentStatus] = useState<'paid' | 'unpaid'>('paid');
  const [staffNotes, setStaffNotes] = useState<string>('');
  const [cashTendered, setCashTendered] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // 5. Receipt Modal State
  const [completedReceipt, setCompletedReceipt] = useState<PosReceipt | null>(null);
  const [isReceiptModalOpen, setIsReceiptModalOpen] = useState(false);

  useEffect(() => {
    let isMounted = true;
    Promise.all([
      fetchStationCategories(),
      fetchAdminStations()
    ]).then(([cats, stList]) => {
      if (isMounted) {
        setReferenceLoadError(null);
        setCategories(cats || []);
        setStations(stList || []);
        if (cats && cats.length > 0) {
          setSelectedCategoryId(cats[0].id);
        }
        setIsLoadingRefs(false);
      }
    }).catch((err) => {
      console.warn('Failed to load POS categories or stations:', err);
      if (isMounted) {
        setReferenceLoadError(err instanceof Error ? err.message : 'POS reference data could not be loaded.');
        setIsLoadingRefs(false);
      }
    });
    return () => {
      isMounted = false;
    };
  }, []);

  const selectedCategoryObj = categories.find((c) => c.id === selectedCategoryId);
  const selectedCategorySlug = (selectedCategoryObj?.slug || 'ps5') as 'ps5' | 'ps4' | 'pool';

  // Calculate Gaming Totals
  const gamingRateCalc = includeGaming
    ? calculateAuthoritativeBookingRate(
        selectedCategorySlug,
        durationMinutes,
        extraControllers,
        hasSteeringWheel
      )
    : { baseStationAmount: 0, addonsAmount: 0, totalAmount: 0 };

  // Calculate Food Totals
  const menuMap = new Map<string, MenuItem>(ARENAOS_MENU_ITEMS.map((m) => [m.id, m]));
  const foodLineItems = Object.entries(cartItems)
    .filter(([, qty]) => qty > 0)
    .map(([itemId, qty]) => {
      const item = menuMap.get(itemId);
      return {
        id: itemId,
        name: item?.name || 'Item',
        unitPrice: item?.price || 0,
        quantity: qty,
        total: (item?.price || 0) * qty
      };
    });

  const foodTotalAmount = foodLineItems.reduce((acc, it) => acc + it.total, 0);
  const grandTotalAmount = gamingRateCalc.totalAmount + foodTotalAmount;

  // Food Cart Handlers
  const handleAddFoodItem = (itemId: string) => {
    setCartItems((prev) => ({
      ...prev,
      [itemId]: (prev[itemId] || 0) + 1
    }));
  };

  const handleDecrementFoodItem = (itemId: string) => {
    setCartItems((prev) => {
      const current = prev[itemId] || 0;
      if (current <= 1) {
        const next = { ...prev };
        delete next[itemId];
        return next;
      }
      return { ...prev, [itemId]: current - 1 };
    });
  };

  const handleClearCart = () => {
    setCartItems({});
    setIncludeGaming(false);
    setGuestName('');
    setGuestPhone('');
    setExtraControllers(0);
    setHasSteeringWheel(false);
    setStaffNotes('');
    setCashTendered('');
  };

  const handleResetForNewSale = () => {
    setCartItems({});
    setIncludeGaming(true);
    setGuestName('');
    setGuestPhone('');
    setExtraControllers(0);
    setHasSteeringWheel(false);
    setStaffNotes('');
    setCashTendered('');
    setSelectedStationId('');
  };

  // Submit Counter Transaction
  const handleSettleTransaction = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!guestName.trim()) {
      showToast({ type: 'warning', title: 'Customer Name Required', message: 'Please enter customer or player name.' });
      return;
    }

    if (includeGaming && !selectedCategoryId) {
      showToast({ type: 'warning', title: 'Experience Required', message: 'Please select a gaming category.' });
      return;
    }

    if (!includeGaming && foodLineItems.length === 0) {
      showToast({ type: 'warning', title: 'Empty Transaction', message: 'Please add a gaming session or food items.' });
      return;
    }

    setIsSubmitting(true);

    const payload = {
      guestName: guestName.trim(),
      guestPhone: guestPhone.trim() || 'COUNTER-WALKIN',
      categoryId: includeGaming ? selectedCategoryId : undefined,
      stationId: includeGaming && selectedStationId ? selectedStationId : undefined,
      durationMinutes: includeGaming ? durationMinutes : undefined,
      extraControllers: includeGaming ? extraControllers : 0,
      hasSteeringWheel: includeGaming ? hasSteeringWheel : false,
      foodItems: foodLineItems.map((fi) => ({
        menuItemId: fi.id,
        quantity: fi.quantity
      })),
      paymentMethod,
      paymentStatus,
      staffNotes: staffNotes.trim() || undefined
    };

    const result = await recordCounterPosTransaction(payload);
    setIsSubmitting(false);

    if (result.success && result.receipt) {
      showToast({
        type: 'success',
        title: 'Transaction Settled',
        message: `Receipt ${result.receipt.receiptNumber} issued for ${formatINR(result.receipt.totalAmount)}.`
      });
      setCompletedReceipt(result.receipt);
      setIsReceiptModalOpen(true);
    } else {
      showToast({
        type: 'error',
        title: 'Billing Failed',
        message: result.error || 'Failed to record counter transaction.'
      });
    }
  };

  const filteredMenuItems = ARENAOS_MENU_ITEMS.filter((item) => {
    if (foodMenuFilter === 'all') return true;
    return item.category === foodMenuFilter;
  });

  const parsedCash = parseFloat(cashTendered);
  const changeDue = !isNaN(parsedCash) && parsedCash >= grandTotalAmount ? parsedCash - grandTotalAmount : 0;

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/60 pb-5">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-widest text-brand-cyan font-semibold">
            COUNTER BILLING & POINT OF SALE
          </div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl sm:text-3xl font-bold font-heading text-foreground mt-0.5">
              Lounge POS & Cashier
            </h1>
            {isLoadingRefs && (
              <Badge variant="cyan" className="text-[10px] gap-1 font-mono animate-pulse">
                <RefreshCw className="w-2.5 h-2.5 animate-spin" />
                Syncing Stations...
              </Badge>
            )}
          </div>
          <p className="text-xs text-foreground-subtle mt-1">
            Fast counter checkout for walk-in console gaming, tournament pool tables, and snack bar orders.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Button
            variant="outline"
            size="sm"
            onClick={handleClearCart}
            className="text-xs gap-1.5 text-foreground-subtle hover:text-foreground"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear Cart</span>
          </Button>

          <Button
            variant="primary"
            size="sm"
            onClick={handleResetForNewSale}
            className="text-xs gap-1.5 font-semibold"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Walk-in Sale</span>
          </Button>
        </div>
      </div>

      {referenceLoadError && (
        <div role="alert" className="p-4 rounded-2xl bg-status-error/10 border border-status-error/30 text-xs">
          <p className="font-semibold text-status-error">POS station data could not be loaded</p>
          <p className="text-foreground-subtle mt-1">{referenceLoadError}</p>
        </div>
      )}

      {/* Main Two-Column POS Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: SELECTION WORKBENCH (7 cols) */}
        <div className="lg:col-span-7 space-y-4">
          {/* Module Switcher Tabs */}
          <div className="flex items-center gap-2 p-1.5 bg-surface border border-border/60 rounded-2xl">
            <button
              type="button"
              onClick={() => setActiveTab('gaming')}
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all ${
                activeTab === 'gaming'
                  ? 'bg-brand-cyan text-black shadow-md'
                  : 'text-foreground-subtle hover:text-foreground'
              }`}
            >
              <Gamepad2 className="w-4 h-4" />
              <span>Gaming Walk-In</span>
              {includeGaming && (
                <span className="w-2 h-2 rounded-full bg-status-success animate-pulse" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('food')}
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all ${
                activeTab === 'food'
                  ? 'bg-brand-cyan text-black shadow-md'
                  : 'text-foreground-subtle hover:text-foreground'
              }`}
            >
              <UtensilsCrossed className="w-4 h-4" />
              <span>Snack Bar & Chow</span>
              {foodLineItems.length > 0 && (
                <Badge variant="blue" className="text-[10px] py-0 px-1.5 font-mono">
                  {foodLineItems.reduce((acc, i) => acc + i.quantity, 0)}
                </Badge>
              )}
            </button>
          </div>

          {/* TAB 1: GAMING REGISTRATION */}
          {activeTab === 'gaming' && (
            <Card variant="interactive" className="p-5 space-y-5">
              <div className="flex items-center justify-between border-b border-border/40 pb-3">
                <div className="flex items-center gap-2 font-bold text-foreground text-sm">
                  <Gamepad2 className="w-4 h-4 text-brand-cyan" />
                  <span>Gaming Experience Configuration</span>
                </div>
                <label className="flex items-center gap-2 text-xs font-mono cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeGaming}
                    onChange={(e) => setIncludeGaming(e.target.checked)}
                    className="rounded border-border text-brand-cyan focus:ring-brand-cyan"
                  />
                  <span>Include Gaming Bay</span>
                </label>
              </div>

              {includeGaming ? (
                <div className="space-y-4 text-xs">
                  {/* Category Selection */}
                  <FormField label="Experience Platform" required>
                    <div className="grid grid-cols-3 gap-2">
                      {categories.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            setSelectedCategoryId(c.id);
                            if (c.slug !== 'ps5') setHasSteeringWheel(false);
                          }}
                          className={`p-3 rounded-2xl border text-center transition-all ${
                            selectedCategoryId === c.id
                              ? 'bg-brand-cyan text-black font-bold border-brand-cyan shadow-md'
                              : 'bg-surface-subtle border-border/60 text-foreground-subtle hover:text-foreground'
                          }`}
                        >
                          <div className="text-xs uppercase font-mono">{c.slug.toUpperCase()}</div>
                          <div className="text-[11px] truncate mt-0.5">{c.name}</div>
                        </button>
                      ))}
                    </div>
                  </FormField>

                  {/* Duration Selection */}
                  <div className="grid grid-cols-2 gap-3">
                    <FormField label="Play Duration" required>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setDurationMinutes(30)}
                          className={`py-2 px-3 rounded-xl border text-xs font-mono font-semibold transition-all ${
                            durationMinutes === 30
                              ? 'bg-brand-cyan text-black border-brand-cyan font-bold'
                              : 'bg-surface-subtle border-border text-foreground-subtle hover:text-foreground'
                          }`}
                        >
                          30 Minutes
                        </button>
                        <button
                          type="button"
                          onClick={() => setDurationMinutes(60)}
                          className={`py-2 px-3 rounded-xl border text-xs font-mono font-semibold transition-all ${
                            durationMinutes === 60
                              ? 'bg-brand-cyan text-black border-brand-cyan font-bold'
                              : 'bg-surface-subtle border-border text-foreground-subtle hover:text-foreground'
                          }`}
                        >
                          60 Min (1h)
                        </button>
                      </div>
                    </FormField>

                    {/* Specific Bay Allocation */}
                    <FormField label="Physical Station Bay (Optional)">
                      <select
                        value={selectedStationId}
                        onChange={(e) => setSelectedStationId(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border text-foreground font-mono"
                      >
                        <option value="">Auto-Allocate Available</option>
                        {stations
                          .filter((s) => !selectedCategoryId || s.categoryId === selectedCategoryId)
                          .map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.stationCode} - {s.name} ({s.status.toUpperCase()})
                            </option>
                          ))}
                      </select>
                    </FormField>
                  </div>

                  {/* Peripherals Addons */}
                  <div className="p-3.5 rounded-2xl bg-surface-subtle border border-border/60 space-y-3">
                    <div className="flex items-center justify-between text-[11px] font-mono">
                      <span className="font-semibold text-foreground uppercase tracking-wider">
                        Console Peripherals & Add-ons
                      </span>
                      <span className="text-foreground-subtle">Official Venue Rates</span>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-[11px] text-foreground-subtle block mb-1">
                          Extra Controllers (+₹30 each)
                        </label>
                        <select
                          value={extraControllers}
                          onChange={(e) => setExtraControllers(parseInt(e.target.value, 10))}
                          className="w-full px-3 py-1.5 rounded-xl bg-surface border border-border text-foreground font-mono"
                        >
                          <option value={0}>0 (Standard)</option>
                          <option value={1}>+1 Extra Controller (₹30)</option>
                          <option value={2}>+2 Extra Controllers (₹60)</option>
                          <option value={3}>+3 Extra Controllers (₹90)</option>
                          <option value={4}>+4 Extra Controllers (₹120)</option>
                        </select>
                      </div>

                      <div>
                        <label className="text-[11px] text-foreground-subtle block mb-1">
                          Steering Wheel Rig (+₹50)
                        </label>
                        <button
                          type="button"
                          disabled={selectedCategorySlug !== 'ps5'}
                          onClick={() => setHasSteeringWheel(!hasSteeringWheel)}
                          className={`w-full py-1.5 px-3 rounded-xl border text-[11px] font-mono font-medium transition-colors ${
                            hasSteeringWheel
                              ? 'bg-brand-cyan text-black font-bold border-brand-cyan'
                              : 'bg-surface border-border text-foreground-subtle'
                          } ${selectedCategorySlug !== 'ps5' ? 'opacity-40 cursor-not-allowed' : ''}`}
                        >
                          {selectedCategorySlug !== 'ps5'
                            ? 'PS5 Only'
                            : hasSteeringWheel
                            ? 'Wheel Added (+₹50)'
                            : 'No Wheel Rig'}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Gaming Subtotal Notice */}
                  <div className="p-3 rounded-xl bg-surface border border-border flex items-center justify-between font-mono text-xs">
                    <span className="text-foreground-subtle">
                      Rate: ₹{gamingRateCalc.baseStationAmount} + Addons: ₹{gamingRateCalc.addonsAmount}
                    </span>
                    <span className="font-bold text-foreground">
                      Gaming Subtotal: <strong className="text-brand-cyan">{formatINR(gamingRateCalc.totalAmount)}</strong>
                    </span>
                  </div>
                </div>
              ) : (
                <div className="p-8 text-center text-xs text-foreground-subtle space-y-2">
                  <p>Gaming bay is excluded. This bill will be recorded as a Snack Bar order only.</p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setIncludeGaming(true)}
                    className="text-xs"
                  >
                    Add Gaming Bay
                  </Button>
                </div>
              )}
            </Card>
          )}

          {/* TAB 2: SNACK BAR MENU */}
          {activeTab === 'food' && (
            <Card variant="interactive" className="p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/40 pb-3">
                <div className="flex items-center gap-2 font-bold text-foreground text-sm">
                  <UtensilsCrossed className="w-4 h-4 text-brand-cyan" />
                  <span>Snack Bar & Gamer Chow Catalog</span>
                </div>

                {/* Category Filter Pills */}
                <div className="flex items-center gap-1.5 text-xs">
                  {(['all', 'mains', 'sides', 'desserts'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setFoodMenuFilter(tab)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-mono capitalize transition-colors ${
                        foodMenuFilter === tab
                          ? 'bg-brand-cyan text-black font-semibold'
                          : 'bg-surface-subtle text-foreground-subtle hover:text-foreground'
                      }`}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
              </div>

              {/* Food Items Catalog Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[480px] overflow-y-auto pr-1 scrollbar-thin">
                {filteredMenuItems.map((item) => {
                  const currentQty = cartItems[item.id] || 0;
                  return (
                    <div
                      key={item.id}
                      className={`p-3.5 rounded-2xl border transition-all text-xs flex flex-col justify-between space-y-2.5 ${
                        currentQty > 0
                          ? 'bg-brand-cyan/5 border-brand-cyan/50 shadow-sm'
                          : 'bg-surface-subtle border-border/60 hover:border-border'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-start justify-between gap-1">
                          <span className="font-bold text-foreground leading-snug">{item.name}</span>
                          <span className="font-mono font-bold text-brand-cyan shrink-0">{formatINR(item.price)}</span>
                        </div>
                        <div className="flex items-center gap-2 text-[10px]">
                          <span className={`px-1.5 py-0.2 rounded font-mono ${item.isVeg ? 'bg-emerald-500/20 text-emerald-400' : 'bg-rose-500/20 text-rose-400'}`}>
                            {item.isVeg ? 'VEG' : 'NON-VEG'}
                          </span>
                          <span className="text-foreground-subtle capitalize">{item.category}</span>
                        </div>
                        <p className="text-[11px] text-foreground-subtle line-clamp-1">{item.description}</p>
                      </div>

                      <div className="flex items-center justify-between pt-1 border-t border-border/30">
                        <span className="text-[11px] font-mono text-foreground-subtle">
                          {currentQty > 0 ? `${currentQty} in cart` : 'Not in cart'}
                        </span>

                        <div className="flex items-center gap-1.5">
                          {currentQty > 0 ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleDecrementFoodItem(item.id)}
                                className="w-7 h-7 rounded-lg bg-surface border border-border flex items-center justify-center text-foreground hover:bg-surface-elevated"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="w-6 text-center font-mono font-bold">{currentQty}</span>
                              <button
                                type="button"
                                onClick={() => handleAddFoodItem(item.id)}
                                className="w-7 h-7 rounded-lg bg-brand-cyan text-black flex items-center justify-center font-bold hover:bg-brand-cyan/90"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </>
                          ) : (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleAddFoodItem(item.id)}
                              className="text-[11px] py-1 px-2.5 gap-1 h-7"
                            >
                              <Plus className="w-3 h-3" />
                              <span>Add</span>
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}
        </div>

        {/* RIGHT COLUMN: LIVE COUNTER BILL & SETTLE (5 cols) */}
        <div className="lg:col-span-5 space-y-4">
          <Card variant="interactive" className="p-5 space-y-4 bg-gradient-to-br from-surface via-surface to-surface-subtle border-border/80 shadow-xl">
            <div className="flex items-center justify-between border-b border-border/60 pb-3">
              <div className="flex items-center gap-2">
                <ShoppingCart className="w-4 h-4 text-brand-cyan" />
                <h3 className="text-base font-bold font-heading text-foreground">Live Bill & Order</h3>
              </div>
              <Badge variant="blue" className="font-mono text-[10px]">
                COUNTER DESK
              </Badge>
            </div>

            {/* Customer Inputs */}
            <div className="space-y-3 text-xs">
              <FormField label="Customer Name" required>
                <div className="relative">
                  <User className="w-3.5 h-3.5 text-foreground-subtle absolute left-3 top-3" />
                  <Input
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    placeholder="e.g. Rahul Sharma"
                    className="pl-8 text-xs"
                    required
                  />
                </div>
              </FormField>

              <FormField label="Phone Number" hint="Used for digital receipt & pass identification">
                <div className="relative">
                  <Phone className="w-3.5 h-3.5 text-foreground-subtle absolute left-3 top-3" />
                  <Input
                    value={guestPhone}
                    onChange={(e) => setGuestPhone(e.target.value)}
                    placeholder="e.g. 9876543210"
                    className="pl-8 text-xs font-mono"
                  />
                </div>
              </FormField>
            </div>

            {/* Itemized Bill Breakdown */}
            <div className="space-y-2 border-t border-b border-border/60 py-3 text-xs font-mono">
              <div className="text-[10px] text-foreground-subtle uppercase tracking-wider font-semibold">
                Itemized Summary
              </div>

              {includeGaming && (
                <div className="space-y-1 bg-surface-subtle p-2.5 rounded-xl border border-border/40">
                  <div className="flex justify-between items-center text-foreground font-semibold">
                    <span>{selectedCategoryObj?.name || 'Gaming'} ({durationMinutes}m)</span>
                    <span>{formatINR(gamingRateCalc.baseStationAmount)}</span>
                  </div>
                  {extraControllers > 0 && (
                    <div className="flex justify-between items-center text-[11px] text-foreground-subtle">
                      <span>+ {extraControllers}x Extra Controller</span>
                      <span>{formatINR(extraControllers * 30)}</span>
                    </div>
                  )}
                  {hasSteeringWheel && (
                    <div className="flex justify-between items-center text-[11px] text-foreground-subtle">
                      <span>+ Steering Wheel Rig</span>
                      <span>{formatINR(50)}</span>
                    </div>
                  )}
                </div>
              )}

              {foodLineItems.length > 0 && (
                <div className="space-y-1.5 bg-surface-subtle p-2.5 rounded-xl border border-border/40">
                  <div className="text-[10px] text-foreground-subtle uppercase">Snack Bar Items</div>
                  {foodLineItems.map((item) => (
                    <div key={item.id} className="flex justify-between items-center text-[11px]">
                      <span className="text-foreground truncate max-w-[170px]">{item.name} x {item.quantity}</span>
                      <span className="font-semibold text-foreground">{formatINR(item.total)}</span>
                    </div>
                  ))}
                </div>
              )}

              {!includeGaming && foodLineItems.length === 0 && (
                <div className="p-4 text-center text-foreground-subtle text-xs">
                  No items added to bill yet.
                </div>
              )}
            </div>

            {/* Totals Section */}
            <div className="space-y-1.5 font-mono text-xs">
              <div className="flex justify-between text-foreground-subtle">
                <span>Gaming Total:</span>
                <span>{formatINR(gamingRateCalc.totalAmount)}</span>
              </div>
              <div className="flex justify-between text-foreground-subtle">
                <span>Snack Bar Total:</span>
                <span>{formatINR(foodTotalAmount)}</span>
              </div>
              <div className="flex justify-between items-center text-base font-bold text-foreground pt-2 border-t border-border/60">
                <span>TOTAL PAYABLE:</span>
                <span className="text-xl text-brand-cyan">{formatINR(grandTotalAmount)}</span>
              </div>
            </div>

            {/* Payment Method Selector */}
            <div className="space-y-2 pt-2 border-t border-border/40 text-xs">
              <label className="text-[11px] font-mono text-foreground-subtle uppercase block">
                Counter Payment Method
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'cash', label: 'Cash', icon: Banknote },
                  { id: 'counter_upi', label: 'Desk UPI', icon: QrCode },
                  { id: 'card', label: 'Card', icon: CreditCard }
                ].map((m) => {
                  const Icon = m.icon;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setPaymentMethod(m.id as any)}
                      className={`p-2 rounded-xl border text-center transition-all flex flex-col items-center gap-1 ${
                        paymentMethod === m.id
                          ? 'bg-brand-cyan text-black font-bold border-brand-cyan shadow-sm'
                          : 'bg-surface-subtle border-border/60 text-foreground-subtle hover:text-foreground'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span className="text-[11px]">{m.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Cash Calculator (If Cash selected) */}
              {paymentMethod === 'cash' && (
                <div className="p-2.5 rounded-xl bg-surface-subtle border border-border/40 grid grid-cols-2 gap-2 text-xs font-mono">
                  <div>
                    <label className="text-[10px] text-foreground-subtle uppercase block">Cash Given (₹)</label>
                    <Input
                      type="number"
                      value={cashTendered}
                      onChange={(e) => setCashTendered(e.target.value)}
                      placeholder="e.g. 500"
                      className="text-xs font-mono mt-0.5"
                    />
                  </div>
                  <div className="flex flex-col justify-end">
                    <span className="text-[10px] text-foreground-subtle uppercase block">Change Due</span>
                    <span className={`text-sm font-bold mt-1 ${changeDue > 0 ? 'text-status-success' : 'text-foreground-subtle'}`}>
                      {formatINR(changeDue)}
                    </span>
                  </div>
                </div>
              )}

              {/* Payment Settlement Status */}
              <div className="flex items-center justify-between text-xs pt-1">
                <span className="text-foreground-subtle text-[11px]">Settlement Status:</span>
                <button
                  type="button"
                  onClick={() => setPaymentStatus(paymentStatus === 'paid' ? 'unpaid' : 'paid')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-mono font-semibold transition-colors ${
                    paymentStatus === 'paid'
                      ? 'bg-status-success/20 text-status-success'
                      : 'bg-amber-500/20 text-amber-400'
                  }`}
                >
                  {paymentStatus === 'paid' ? 'PAID IMMEDIATELY' : 'UNPAID / COUNTER TAB'}
                </button>
              </div>
            </div>

            {/* Attendant Notes */}
            <div className="pt-1">
              <Input
                value={staffNotes}
                onChange={(e) => setStaffNotes(e.target.value)}
                placeholder="Attendant notes (e.g. 100 Rs advance paid...)"
                className="text-xs"
              />
            </div>

            {/* Settle & Issue Receipt Button */}
            <Button
              variant="primary"
              size="lg"
              onClick={handleSettleTransaction}
              disabled={isSubmitting || grandTotalAmount <= 0}
              className="w-full font-bold text-sm gap-2 bg-brand-cyan text-black hover:bg-brand-cyan/90 py-3 shadow-lg shadow-brand-cyan/20"
            >
              {isSubmitting ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Processing Settlement...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Settle & Issue Receipt ({formatINR(grandTotalAmount)})</span>
                </>
              )}
            </Button>
          </Card>
        </div>
      </div>

      {/* RECEIPT MODAL */}
      <PosReceiptModal
        isOpen={isReceiptModalOpen}
        onClose={() => setIsReceiptModalOpen(false)}
        receipt={completedReceipt}
        onNewTransaction={handleResetForNewSale}
      />
    </div>
  );
};
