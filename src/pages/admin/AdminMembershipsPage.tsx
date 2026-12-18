import React, { useState, useEffect } from 'react';
import {
  Award,
  Plus,
  RefreshCw,
  Edit2
} from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { useToast } from '../../components/ui/useToast';
import {
  getAllMembershipPlansAdmin,
  createMembershipPlanAdmin,
  updateMembershipPlanAdmin,
  type MembershipPlanRow
} from '../../services/membershipService';

export const AdminMembershipsPage: React.FC = () => {
  const { showToast } = useToast();
  const [plans, setPlans] = useState<MembershipPlanRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<MembershipPlanRow | null>(null);

  // Form State
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState(1000);
  const [durationDays, setDurationDays] = useState(30);
  const [includedHours, setIncludedHours] = useState(10);
  const [isActive, setIsActive] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loadPlans = async () => {
    setIsLoading(true);
    const data = await getAllMembershipPlansAdmin();
    setPlans(data);
    setIsLoading(false);
  };

  useEffect(() => {
    let isMounted = true;
    getAllMembershipPlansAdmin()
      .then((data) => {
        if (isMounted) {
          setPlans(data || []);
          setIsLoading(false);
        }
      })
      .catch((err) => {
        console.warn('Failed to load membership plans:', err);
        if (isMounted) setIsLoading(false);
      });
    return () => {
      isMounted = false;
    };
  }, []);

  const openCreateModal = () => {
    setEditingPlan(null);
    setName('');
    setDescription('');
    setPrice(1000);
    setDurationDays(30);
    setIncludedHours(10);
    setIsActive(true);
    setIsModalOpen(true);
  };

  const openEditModal = (p: MembershipPlanRow) => {
    setEditingPlan(p);
    setName(p.name);
    setDescription(p.description || '');
    setPrice(p.price);
    setDurationDays(p.duration_days);
    setIncludedHours(p.included_hours);
    setIsActive(p.is_active);
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      showToast({ type: 'error', title: 'Validation Error', message: 'Plan name is required.' });
      return;
    }
    if (price < 0 || durationDays <= 0) {
      showToast({ type: 'error', title: 'Validation Error', message: 'Price and duration must be valid positive values.' });
      return;
    }

    setIsSubmitting(true);
    if (editingPlan) {
      const res = await updateMembershipPlanAdmin(editingPlan.id, {
        name,
        description,
        price,
        duration_days: durationDays,
        included_hours: includedHours,
        is_active: isActive
      });

      if (res.success) {
        showToast({ type: 'success', title: 'Plan Updated', message: `Membership plan "${name}" updated.` });
        setIsModalOpen(false);
        loadPlans();
      } else {
        showToast({ type: 'error', title: 'Update Failed', message: res.error || 'Failed to update plan.' });
      }
    } else {
      const res = await createMembershipPlanAdmin({
        name,
        description,
        price,
        duration_days: durationDays,
        included_hours: includedHours,
        is_active: isActive
      });

      if (res.success) {
        showToast({ type: 'success', title: 'Plan Created', message: `Membership plan "${name}" created.` });
        setIsModalOpen(false);
        loadPlans();
      } else {
        showToast({ type: 'error', title: 'Creation Failed', message: res.error || 'Failed to create plan.' });
      }
    }
    setIsSubmitting(false);
  };

  const toggleActive = async (p: MembershipPlanRow) => {
    const res = await updateMembershipPlanAdmin(p.id, { is_active: !p.is_active });
    if (res.success) {
      showToast({
        type: 'success',
        title: 'Status Updated',
        message: `Plan marked as ${!p.is_active ? 'Active' : 'Inactive'}.`
      });
      loadPlans();
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/60 pb-5">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-widest text-brand-primary font-semibold">
            LOUNGE PRO & PASSES
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold font-heading text-white mt-0.5">
            Membership Plans Management
          </h1>
          <p className="text-xs text-foreground-subtle mt-1">
            Configure pre-paid hourly gaming bundles, monthly club subscriptions, and pass pricing.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Button variant="outline" size="sm" onClick={loadPlans} disabled={isLoading} className="text-xs gap-1.5">
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>
          <Button variant="primary" size="sm" onClick={openCreateModal} className="text-xs gap-1.5 font-semibold">
            <Plus className="w-4 h-4" />
            <span>Add Membership Plan</span>
          </Button>
        </div>
      </div>

      {/* Grid */}
      {isLoading ? (
        <div className="py-16 text-center text-xs text-foreground-muted font-mono">
          Loading membership plans...
        </div>
      ) : plans.length === 0 ? (
        <Card className="p-8 text-center border-border/60">
          <Award className="w-10 h-10 text-foreground-muted mx-auto mb-3 opacity-60" />
          <h3 className="text-base font-bold text-white">No Membership Plans in Database</h3>
          <p className="text-xs text-foreground-muted max-w-md mx-auto mt-1 mb-5">
            No official membership plans have been added yet. Create bundle passes (e.g. 10 Hours Pre-paid) or VIP monthly subscriptions.
          </p>
          <Button variant="outline" size="sm" onClick={openCreateModal} className="text-xs gap-1.5">
            <Plus className="w-3.5 h-3.5" />
            <span>Configure First Plan</span>
          </Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {plans.map((p) => (
            <Card key={p.id} className="p-5 border-border/70 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <Badge variant={p.is_active ? 'success' : 'warning'} className="text-[10px] uppercase font-mono">
                    {p.is_active ? 'Active' : 'Inactive'}
                  </Badge>
                  <span className="text-lg font-mono font-black text-white">
                    ₹{p.price}
                  </span>
                </div>
                <h3 className="text-base font-bold text-white">{p.name}</h3>
                {p.description && (
                  <p className="text-xs text-foreground-muted mt-1 mb-3 line-clamp-2">{p.description}</p>
                )}
                <div className="space-y-1 text-[11px] font-mono text-foreground-subtle border-t border-border/40 pt-2.5 mt-2">
                  <div>Validity: <strong className="text-foreground">{p.duration_days} Days</strong></div>
                  <div>Included Time: <strong className="text-foreground">{p.included_hours} Hours</strong></div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-border/40 pt-3 mt-4">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => toggleActive(p)}
                  className="text-xs text-foreground-muted hover:text-white"
                >
                  {p.is_active ? 'Deactivate' : 'Activate'}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => openEditModal(p)}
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
              {editingPlan ? 'Edit Membership Plan' : 'Create New Membership Plan'}
            </h2>

            <form onSubmit={handleSave} className="space-y-4 text-xs">
              <div>
                <label className="block text-foreground-muted font-medium mb-1">Plan Title *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. 10-Hour Squad Gaming Pass"
                  className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border/80 text-white focus:border-brand-primary outline-none"
                />
              </div>

              <div>
                <label className="block text-foreground-muted font-medium mb-1">Description / Included Perks</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="e.g. Valid on any console, free controller swap..."
                  className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border/80 text-white focus:border-brand-primary outline-none"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-foreground-muted font-medium mb-1">Price (₹) *</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={price}
                    onChange={(e) => setPrice(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border/80 text-white focus:border-brand-primary outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block text-foreground-muted font-medium mb-1">Duration (Days) *</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={durationDays}
                    onChange={(e) => setDurationDays(parseInt(e.target.value, 10) || 1)}
                    className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border/80 text-white focus:border-brand-primary outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block text-foreground-muted font-medium mb-1">Gaming Hours</label>
                  <input
                    type="number"
                    min={0}
                    value={includedHours}
                    onChange={(e) => setIncludedHours(parseInt(e.target.value, 10) || 0)}
                    className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border/80 text-white focus:border-brand-primary outline-none font-mono"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <input
                  type="checkbox"
                  id="planActiveToggle"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="rounded border-border text-brand-primary focus:ring-brand-primary"
                />
                <label htmlFor="planActiveToggle" className="text-foreground-muted font-medium cursor-pointer">
                  Activate this plan immediately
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
                  {isSubmitting ? 'Saving...' : editingPlan ? 'Save Changes' : 'Create Plan'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
};
