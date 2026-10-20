import React, { useState, useEffect } from 'react';
import {
  Tag,
  Plus,
  RefreshCw,
  Edit2
} from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { useToast } from '../../components/ui/useToast';
import {
  getAllOffersAdmin,
  createOfferAdmin,
  updateOfferAdmin,
  type OfferRow
} from '../../services/offersService';
import { formatDateDisplay } from '../../lib/utils';

export const AdminOffersPage: React.FC = () => {
  const { showToast } = useToast();
  const [offers, setOffers] = useState<OfferRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingOffer, setEditingOffer] = useState<OfferRow | null>(null);

  // Form State
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [discountType, setDiscountType] = useState<'flat' | 'percentage'>('flat');
  const [discountValue, setDiscountValue] = useState(50);
  const [minSpend, setMinSpend] = useState<number>(100);
  const [validFrom, setValidFrom] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loadOffers = async () => {
    setIsLoading(true);
    const data = await getAllOffersAdmin();
    setOffers(data);
    setIsLoading(false);
  };

  useEffect(() => {
    let isMounted = true;
    getAllOffersAdmin()
      .then((data) => {
        if (isMounted) {
          setOffers(data || []);
          setIsLoading(false);
        }
      })
      .catch((err) => {
        console.warn('Failed to load admin offers:', err);
        if (isMounted) setIsLoading(false);
      });
    return () => {
      isMounted = false;
    };
  }, []);

  const openCreateModal = () => {
    setEditingOffer(null);
    setCode('');
    setTitle('');
    setDescription('');
    setDiscountType('flat');
    setDiscountValue(50);
    setMinSpend(100);

    const now = new Date();
    const nextMonth = new Date();
    nextMonth.setDate(now.getDate() + 30);
    setValidFrom(now.toISOString().slice(0, 16));
    setValidUntil(nextMonth.toISOString().slice(0, 16));
    setIsActive(true);
    setIsModalOpen(true);
  };

  const openEditModal = (o: OfferRow) => {
    setEditingOffer(o);
    setCode(o.code);
    setTitle(o.title);
    setDescription(o.description || '');
    setDiscountType(o.discount_type);
    setDiscountValue(o.discount_value);
    setMinSpend(o.min_spend || 0);
    setValidFrom(new Date(o.valid_from).toISOString().slice(0, 16));
    setValidUntil(new Date(o.valid_until).toISOString().slice(0, 16));
    setIsActive(o.is_active);
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || !title.trim()) {
      showToast({ type: 'error', title: 'Validation Error', message: 'Promo code and title are required.' });
      return;
    }
    if (new Date(validUntil) <= new Date(validFrom)) {
      showToast({ type: 'error', title: 'Validation Error', message: 'Valid until date must be after valid from date.' });
      return;
    }

    setIsSubmitting(true);
    if (editingOffer) {
      const res = await updateOfferAdmin(editingOffer.id, {
        code,
        title,
        description,
        discount_type: discountType,
        discount_value: discountValue,
        min_spend: minSpend,
        valid_from: new Date(validFrom).toISOString(),
        valid_until: new Date(validUntil).toISOString(),
        is_active: isActive
      });

      if (res.success) {
        showToast({ type: 'success', title: 'Offer Updated', message: `Promo code "${code.toUpperCase()}" updated.` });
        setIsModalOpen(false);
        loadOffers();
      } else {
        showToast({ type: 'error', title: 'Update Failed', message: res.error || 'Failed to update offer.' });
      }
    } else {
      const res = await createOfferAdmin({
        code,
        title,
        description,
        discount_type: discountType,
        discount_value: discountValue,
        min_spend: minSpend,
        valid_from: new Date(validFrom).toISOString(),
        valid_until: new Date(validUntil).toISOString(),
        is_active: isActive
      });

      if (res.success) {
        showToast({ type: 'success', title: 'Offer Created', message: `Promo code "${code.toUpperCase()}" created.` });
        setIsModalOpen(false);
        loadOffers();
      } else {
        showToast({ type: 'error', title: 'Creation Failed', message: res.error || 'Failed to create offer.' });
      }
    }
    setIsSubmitting(false);
  };

  const toggleActive = async (o: OfferRow) => {
    const res = await updateOfferAdmin(o.id, { is_active: !o.is_active });
    if (res.success) {
      showToast({
        type: 'success',
        title: 'Status Updated',
        message: `Offer marked as ${!o.is_active ? 'Active' : 'Inactive'}.`
      });
      loadOffers();
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/60 pb-5">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-widest text-brand-primary font-semibold">
            PROMOTIONS ENGINE
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold font-heading text-white mt-0.5">
            Offers & Coupons Management
          </h1>
          <p className="text-xs text-foreground-subtle mt-1">
            Configure discount codes, flat vs percentage rules, minimum spend thresholds, and date validity.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Button variant="outline" size="sm" onClick={loadOffers} disabled={isLoading} className="text-xs gap-1.5">
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>
          <Button variant="primary" size="sm" onClick={openCreateModal} className="text-xs gap-1.5 font-semibold">
            <Plus className="w-4 h-4" />
            <span>Create Promo Code</span>
          </Button>
        </div>
      </div>

      {/* Offers Grid / Table */}
      {isLoading ? (
        <div className="py-16 text-center text-xs text-foreground-muted font-mono">
          Loading promotional offers...
        </div>
      ) : offers.length === 0 ? (
        <Card className="p-8 text-center border-border/60">
          <Tag className="w-10 h-10 text-foreground-muted mx-auto mb-3 opacity-60" />
          <h3 className="text-base font-bold text-white">No Offers Configured in Database</h3>
          <p className="text-xs text-foreground-muted max-w-md mx-auto mt-1 mb-5">
            The promotions catalog is currently empty. Create official promotional codes for grand opening discounts or festive campaigns.
          </p>
          <Button variant="outline" size="sm" onClick={openCreateModal} className="text-xs gap-1.5">
            <Plus className="w-3.5 h-3.5" />
            <span>Create First Promo Code</span>
          </Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {offers.map((o) => (
            <Card key={o.id} className="p-5 border-border/70 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <Badge variant={o.is_active ? 'success' : 'warning'} className="text-[10px] uppercase font-mono">
                    {o.is_active ? 'Active' : 'Inactive'}
                  </Badge>
                  <span className="text-xs font-mono font-bold text-brand-cyan uppercase">
                    {o.discount_type === 'flat' ? `₹${o.discount_value} OFF` : `${o.discount_value}% OFF`}
                  </span>
                </div>
                <div className="font-mono text-sm font-extrabold text-white tracking-wider mb-1">
                  {o.code}
                </div>
                <h3 className="text-sm font-bold text-white">{o.title}</h3>
                {o.description && (
                  <p className="text-xs text-foreground-muted mt-1 mb-3 line-clamp-2">{o.description}</p>
                )}
                <div className="space-y-1 text-[11px] font-mono text-foreground-subtle border-t border-border/40 pt-2.5 mt-2">
                  <div>Min Spend: <strong className="text-foreground">₹{o.min_spend || 0}</strong></div>
                  <div>Valid To: <strong className="text-foreground">{formatDateDisplay(o.valid_until)}</strong></div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-border/40 pt-3 mt-4">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => toggleActive(o)}
                  className="text-xs text-foreground-muted hover:text-white"
                >
                  {o.is_active ? 'Deactivate' : 'Activate'}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => openEditModal(o)}
                  className="text-xs gap-1"
                >
                  <Edit2 className="w-3 h-3" />
                  <span>Edit</span>
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <Card className="w-full max-w-lg p-6 bg-surface border-border/80 shadow-2xl">
            <h2 className="text-lg font-bold text-white mb-4">
              {editingOffer ? 'Edit Promotional Offer' : 'Create New Promo Code'}
            </h2>

            <form onSubmit={handleSave} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-foreground-muted font-medium mb-1">Promo Code *</label>
                  <input
                    type="text"
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="e.g. WELCOME50"
                    className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border/80 text-white focus:border-brand-primary outline-none font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block text-foreground-muted font-medium mb-1">Discount Type</label>
                  <select
                    value={discountType}
                    onChange={(e) => setDiscountType(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border/80 text-white focus:border-brand-primary outline-none"
                  >
                    <option value="flat">Flat Rupee (₹)</option>
                    <option value="percentage">Percentage (%)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-foreground-muted font-medium mb-1">Offer Title *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. First Match Special"
                  className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border/80 text-white focus:border-brand-primary outline-none"
                />
              </div>

              <div>
                <label className="block text-foreground-muted font-medium mb-1">Description / Terms</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Terms and conditions..."
                  className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border/80 text-white focus:border-brand-primary outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-foreground-muted font-medium mb-1">
                    {discountType === 'flat' ? 'Discount Amount (₹) *' : 'Discount Percentage (%) *'}
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={discountValue}
                    onChange={(e) => setDiscountValue(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border/80 text-white focus:border-brand-primary outline-none font-mono"
                  />
                </div>
                <div>
                  <label className="block text-foreground-muted font-medium mb-1">Minimum Booking Spend (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={minSpend}
                    onChange={(e) => setMinSpend(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border/80 text-white focus:border-brand-primary outline-none font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-foreground-muted font-medium mb-1">Valid From *</label>
                  <input
                    type="datetime-local"
                    required
                    value={validFrom}
                    onChange={(e) => setValidFrom(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border/80 text-white focus:border-brand-primary outline-none font-mono"
                  />
                </div>
                <div>
                  <label className="block text-foreground-muted font-medium mb-1">Valid Until *</label>
                  <input
                    type="datetime-local"
                    required
                    value={validUntil}
                    onChange={(e) => setValidUntil(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border/80 text-white focus:border-brand-primary outline-none font-mono"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <input
                  type="checkbox"
                  id="offerActiveToggle"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="rounded border-border text-brand-primary focus:ring-brand-primary"
                />
                <label htmlFor="offerActiveToggle" className="text-foreground-muted font-medium cursor-pointer">
                  Activate this offer immediately
                </label>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-border/60">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setIsModalOpen(false)}
                  disabled={isSubmitting}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={isSubmitting}
                  className="font-semibold"
                >
                  {isSubmitting ? 'Saving...' : editingOffer ? 'Save Changes' : 'Create Offer'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
};
