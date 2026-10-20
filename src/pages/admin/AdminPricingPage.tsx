import React, { useState, useEffect, useCallback } from 'react';
import {
  IndianRupee,
  RefreshCw,
  Edit2,
  AlertTriangle,
  ShieldCheck,
  X
} from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Input } from '../../components/ui/Input';
import { FormField } from '../../components/ui/FormField';
import { useToast } from '../../components/ui/useToast';
import {
  fetchAdminPricingTiers,
  updatePricingTierPrice,
  fetchAdminAddons,
  updateAddonPrice,
  type AdminPricingTierItem,
  type AdminAddonItem
} from '../../services/adminService';
import { formatINR } from '../../lib/utils';

export const AdminPricingPage: React.FC = () => {
  const { showToast } = useToast();
  const [tiers, setTiers] = useState<AdminPricingTierItem[]>([]);
  const [addons, setAddons] = useState<AdminAddonItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Edit Modal State
  const [editingTier, setEditingTier] = useState<AdminPricingTierItem | null>(null);
  const [editingAddon, setEditingAddon] = useState<AdminAddonItem | null>(null);
  const [priceInput, setPriceInput] = useState('');
  const [hasConfirmedHistoricalGuarantee, setHasConfirmedHistoricalGuarantee] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    const [tList, aList] = await Promise.all([
      fetchAdminPricingTiers(),
      fetchAdminAddons()
    ]);
    setTiers(tList);
    setAddons(aList);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    let isMounted = true;
    Promise.all([
      fetchAdminPricingTiers(),
      fetchAdminAddons()
    ]).then(([tList, aList]) => {
      if (isMounted) {
        setTiers(tList || []);
        setAddons(aList || []);
        setIsLoading(false);
      }
    }).catch((err) => {
      console.warn('Failed to load pricing tiers and addons:', err);
      if (isMounted) setIsLoading(false);
    });
    return () => {
      isMounted = false;
    };
  }, []);

  const handleOpenEditTier = (tier: AdminPricingTierItem) => {
    setEditingTier(tier);
    setEditingAddon(null);
    setPriceInput(tier.basePrice.toString());
    setHasConfirmedHistoricalGuarantee(false);
  };

  const handleOpenEditAddon = (addon: AdminAddonItem) => {
    setEditingAddon(addon);
    setEditingTier(null);
    setPriceInput(addon.price.toString());
    setHasConfirmedHistoricalGuarantee(false);
  };

  const handleSavePrice = async (e: React.FormEvent) => {
    e.preventDefault();
    const newPrice = parseFloat(priceInput);
    if (isNaN(newPrice) || newPrice < 0) {
      showToast({ type: 'warning', title: 'Invalid Price', message: 'Please enter a valid non-negative price in INR.' });
      return;
    }

    if (!hasConfirmedHistoricalGuarantee) {
      showToast({
        type: 'warning',
        title: 'Confirmation Required',
        message: 'Please confirm that you understand this change applies to future bookings only.'
      });
      return;
    }

    setIsUpdating(true);

    if (editingTier) {
      const res = await updatePricingTierPrice(editingTier.id, newPrice);
      if (res.success) {
        showToast({
          type: 'success',
          title: 'Pricing Updated',
          message: `${editingTier.categoryName} (${editingTier.durationMinutes}m) updated to ${formatINR(newPrice)}.`
        });
        setEditingTier(null);
        loadData();
      } else {
        showToast({ type: 'error', title: 'Update Failed', message: res.error || 'Failed to update tier price.' });
      }
    } else if (editingAddon) {
      const res = await updateAddonPrice(editingAddon.id, newPrice);
      if (res.success) {
        showToast({
          type: 'success',
          title: 'Add-On Updated',
          message: `${editingAddon.name} updated to ${formatINR(newPrice)}.`
        });
        setEditingAddon(null);
        loadData();
      } else {
        showToast({ type: 'error', title: 'Update Failed', message: res.error || 'Failed to update add-on price.' });
      }
    }

    setIsUpdating(false);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/60 pb-5">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-widest text-brand-cyan font-semibold">
            BUSINESS FINANCIAL CONFIGURATION
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold font-heading text-foreground mt-0.5">
            Pricing Controls & Duration Tiers
          </h1>
          <p className="text-xs text-foreground-subtle mt-1">
            Configure hourly rates, 30-minute rates, and peripheral add-on rates.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={loadData}
          disabled={isLoading}
          className="text-xs gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </Button>
      </div>

      {/* Historical Integrity Guarantee Banner */}
      <div className="p-4 rounded-2xl bg-brand-cyan/5 border border-brand-cyan/20 space-y-1.5 text-xs text-foreground-subtle">
        <div className="flex items-center gap-2 font-bold text-foreground">
          <ShieldCheck className="w-4 h-4 text-brand-cyan" />
          <span>Historical Price Snapshot Invariant</span>
        </div>
        <p className="leading-relaxed text-[11px]">
          Price modifications in this panel update database pricing tiers for future reservations only. Existing confirmed and historical bookings retain their original snapshot prices (`base_station_amount`, `addons_amount`) and are never retroactively modified.
        </p>
      </div>

      {/* Pricing Tiers Table */}
      <div className="space-y-4">
        <h3 className="text-sm font-bold uppercase tracking-wider text-foreground font-mono">
          Gaming Stations & Duration Rates
        </h3>

        {tiers.length === 0 && !isLoading ? (
          <div className="p-6 rounded-2xl bg-surface border border-border/40 text-center text-xs text-foreground-subtle">
            No pricing tiers found in database.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {tiers.map((tier) => (
              <Card key={tier.id} variant="interactive" className="p-5 space-y-3">
                <div className="flex items-start justify-between gap-2 border-b border-border/40 pb-2.5">
                  <div>
                    <h4 className="text-sm font-bold text-foreground">{tier.categoryName}</h4>
                    <div className="text-[11px] font-mono text-brand-cyan">
                      {tier.durationMinutes} Minutes Session
                    </div>
                  </div>
                  <Badge variant="blue" className="text-[10px] font-mono">
                    ACTIVE
                  </Badge>
                </div>

                <div className="flex items-baseline justify-between pt-1">
                  <div className="text-xs text-foreground-subtle font-mono">Base Rate:</div>
                  <div className="text-xl font-bold font-mono text-foreground">
                    {formatINR(tier.basePrice)}
                  </div>
                </div>

                <div className="pt-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleOpenEditTier(tier)}
                    className="w-full justify-center gap-1.5 text-xs"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    <span>Adjust Rate</span>
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Add-on Peripherals Section */}
      <div className="space-y-4 pt-4 border-t border-border/60">
        <h3 className="text-sm font-bold uppercase tracking-wider text-foreground font-mono">
          Peripheral Add-ons & Equipment Rates
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {addons.map((addon) => (
            <Card key={addon.id} variant="interactive" className="p-5 space-y-3">
              <div className="flex items-start justify-between gap-2 border-b border-border/40 pb-2.5">
                <div>
                  <h4 className="text-sm font-bold text-foreground">{addon.name}</h4>
                  <div className="text-[11px] text-foreground-subtle max-w-xs mt-0.5">
                    {addon.description || 'Peripheral addon'}
                  </div>
                </div>
                <Badge variant="success" className="text-[10px] font-mono">
                  ACTIVE
                </Badge>
              </div>

              <div className="flex items-baseline justify-between pt-1">
                <div className="text-xs text-foreground-subtle font-mono">Add-on Fee:</div>
                <div className="text-xl font-bold font-mono text-foreground">
                  {formatINR(addon.price)}
                </div>
              </div>

              <div className="pt-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleOpenEditAddon(addon)}
                  className="w-full justify-center gap-1.5 text-xs"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>Adjust Rate</span>
                </Button>
              </div>
            </Card>
          ))}
        </div>
      </div>

      {/* EDIT PRICE CONFIRMATION MODAL */}
      {(editingTier || editingAddon) && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <Card variant="interactive" className="w-full max-w-md p-6 space-y-5 rounded-3xl bg-surface border-border shadow-2xl">
            <div className="flex items-center justify-between border-b border-border/60 pb-3">
              <div className="flex items-center gap-2">
                <IndianRupee className="w-5 h-5 text-brand-cyan" />
                <h3 className="text-base font-bold text-foreground">
                  Update {editingTier ? `${editingTier.categoryName} (${editingTier.durationMinutes}m)` : editingAddon?.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingTier(null);
                  setEditingAddon(null);
                }}
                className="text-foreground-subtle hover:text-foreground p-1"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSavePrice} className="space-y-4 text-xs">
              <FormField label="New Price (in INR ₹)" required hint="Enter standard rupee amount">
                <Input
                  type="number"
                  min="0"
                  step="1"
                  value={priceInput}
                  onChange={(e) => setPriceInput(e.target.value)}
                  className="font-mono text-lg font-bold"
                  autoFocus
                  required
                />
              </FormField>

              {/* Explicit Historical Guarantee Checkbox */}
              <div className="p-3.5 rounded-xl bg-status-warning/10 border border-status-warning/30 space-y-2">
                <div className="flex items-center gap-2 text-status-warning font-semibold">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Administrative Confirmation Required</span>
                </div>
                <p className="text-[11px] text-foreground-subtle leading-relaxed">
                  Changing this rate updates database pricing tiers immediately for new bookings. Confirmed past reservations are protected from alterations.
                </p>
                <label className="flex items-start gap-2 pt-1 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={hasConfirmedHistoricalGuarantee}
                    onChange={(e) => setHasConfirmedHistoricalGuarantee(e.target.checked)}
                    className="mt-0.5 rounded border-border"
                  />
                  <span className="text-[11px] text-foreground font-medium">
                    I confirm this price update applies to future bookings only.
                  </span>
                </label>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setEditingTier(null);
                    setEditingAddon(null);
                  }}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={isUpdating || !hasConfirmedHistoricalGuarantee}
                  className="font-semibold"
                >
                  {isUpdating ? 'Saving...' : 'Apply Price Change'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
};
