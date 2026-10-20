import React, { useState, useEffect } from 'react';
import {
  Gift,
  Plus,
  RefreshCw,
  Edit2
} from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { useToast } from '../../components/ui/useToast';
import {
  getAllRewardsAdmin,
  createRewardAdmin,
  updateRewardAdmin,
  type RewardRow
} from '../../services/rewardsService';

export const AdminRewardsPage: React.FC = () => {
  const { showToast } = useToast();
  const [rewards, setRewards] = useState<RewardRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingReward, setEditingReward] = useState<RewardRow | null>(null);

  // Form State
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [xpCost, setXpCost] = useState(200);
  const [rewardType, setRewardType] = useState<'food_item' | 'station_time' | 'discount_voucher'>('food_item');
  const [discountValue, setDiscountValue] = useState(0);
  const [stockLimit, setStockLimit] = useState<string>('');
  const [isActive, setIsActive] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loadRewards = async () => {
    setIsLoading(true);
    const data = await getAllRewardsAdmin();
    setRewards(data);
    setIsLoading(false);
  };

  useEffect(() => {
    let isMounted = true;
    getAllRewardsAdmin()
      .then((data) => {
        if (isMounted) {
          setRewards(data || []);
          setIsLoading(false);
        }
      })
      .catch((err) => {
        console.warn('Failed to load admin rewards:', err);
        if (isMounted) setIsLoading(false);
      });
    return () => {
      isMounted = false;
    };
  }, []);

  const openCreateModal = () => {
    setEditingReward(null);
    setTitle('');
    setDescription('');
    setXpCost(200);
    setRewardType('food_item');
    setDiscountValue(0);
    setStockLimit('');
    setIsActive(true);
    setIsModalOpen(true);
  };

  const openEditModal = (r: RewardRow) => {
    setEditingReward(r);
    setTitle(r.title);
    setDescription(r.description);
    setXpCost(r.xp_cost);
    setRewardType(r.reward_type as any);
    setDiscountValue(r.discount_value);
    setStockLimit(r.stock_limit !== null ? String(r.stock_limit) : '');
    setIsActive(r.is_active);
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) {
      showToast({ type: 'error', title: 'Validation Error', message: 'Title and description are required.' });
      return;
    }
    if (xpCost <= 0) {
      showToast({ type: 'error', title: 'Validation Error', message: 'XP cost must be greater than zero.' });
      return;
    }

    setIsSubmitting(true);
    const parsedStock = stockLimit.trim() === '' ? null : parseInt(stockLimit, 10);

    if (editingReward) {
      const res = await updateRewardAdmin(editingReward.id, {
        title,
        description,
        xp_cost: xpCost,
        reward_type: rewardType,
        discount_value: discountValue,
        stock_limit: parsedStock,
        is_active: isActive
      });

      if (res.success) {
        showToast({ type: 'success', title: 'Reward Updated', message: `"${title}" successfully updated.` });
        setIsModalOpen(false);
        loadRewards();
      } else {
        showToast({ type: 'error', title: 'Update Failed', message: res.error || 'Failed to update reward.' });
      }
    } else {
      const res = await createRewardAdmin({
        title,
        description,
        xp_cost: xpCost,
        reward_type: rewardType,
        discount_value: discountValue,
        stock_limit: parsedStock,
        is_active: isActive
      });

      if (res.success) {
        showToast({ type: 'success', title: 'Reward Created', message: `"${title}" added to catalog.` });
        setIsModalOpen(false);
        loadRewards();
      } else {
        showToast({ type: 'error', title: 'Creation Failed', message: res.error || 'Failed to create reward.' });
      }
    }
    setIsSubmitting(false);
  };

  const toggleActive = async (r: RewardRow) => {
    const res = await updateRewardAdmin(r.id, { is_active: !r.is_active });
    if (res.success) {
      showToast({
        type: 'success',
        title: 'Status Updated',
        message: `Reward marked as ${!r.is_active ? 'Active' : 'Inactive'}.`
      });
      loadRewards();
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/60 pb-5">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-widest text-brand-primary font-semibold">
            LOYALTY STORE CMS
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold font-heading text-white mt-0.5">
            Loyalty Rewards Management
          </h1>
          <p className="text-xs text-foreground-subtle mt-1">
            Configure unlockable rewards, XP redemption costs, and stock availability.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Button variant="outline" size="sm" onClick={loadRewards} disabled={isLoading} className="text-xs gap-1.5">
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>
          <Button variant="primary" size="sm" onClick={openCreateModal} className="text-xs gap-1.5 font-semibold">
            <Plus className="w-4 h-4" />
            <span>Add New Reward</span>
          </Button>
        </div>
      </div>

      {/* Rewards Grid / Table */}
      {isLoading ? (
        <div className="py-16 text-center text-xs text-foreground-muted font-mono">
          Loading loyalty rewards catalog...
        </div>
      ) : rewards.length === 0 ? (
        <Card className="p-8 text-center border-border/60">
          <Gift className="w-10 h-10 text-foreground-muted mx-auto mb-3 opacity-60" />
          <h3 className="text-base font-bold text-white">No Rewards Configured in Database</h3>
          <p className="text-xs text-foreground-muted max-w-md mx-auto mt-1 mb-5">
            The rewards catalog is currently empty. Lounge owners can add snacks, bonus gaming hours, or merchandise vouchers.
          </p>
          <Button variant="outline" size="sm" onClick={openCreateModal} className="text-xs gap-1.5">
            <Plus className="w-3.5 h-3.5" />
            <span>Create First Reward</span>
          </Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {rewards.map((r) => (
            <Card key={r.id} className="p-5 border-border/70 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <Badge variant={r.is_active ? 'success' : 'warning'} className="text-[10px] uppercase font-mono">
                    {r.is_active ? 'Active' : 'Inactive'}
                  </Badge>
                  <span className="text-xs font-mono font-bold text-amber-300">
                    {r.xp_cost} XP
                  </span>
                </div>
                <h3 className="text-base font-bold text-white">{r.title}</h3>
                <p className="text-xs text-foreground-muted mt-1 mb-3 line-clamp-2">{r.description}</p>
                <div className="flex items-center gap-2 text-[11px] font-mono text-foreground-subtle">
                  <span>Type: <strong className="text-foreground">{r.reward_type}</strong></span>
                  {r.stock_limit !== null && (
                    <span>• Stock: <strong className="text-foreground">{r.stock_limit}</strong></span>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-border/40 pt-3 mt-4">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => toggleActive(r)}
                  className="text-xs text-foreground-muted hover:text-white"
                >
                  {r.is_active ? 'Deactivate' : 'Activate'}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => openEditModal(r)}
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

      {/* Create / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <Card className="w-full max-w-lg p-6 bg-surface border-border/80 shadow-2xl">
            <h2 className="text-lg font-bold text-white mb-4">
              {editingReward ? 'Edit Reward Item' : 'Create New Loyalty Reward'}
            </h2>

            <form onSubmit={handleSave} className="space-y-4 text-xs">
              <div>
                <label className="block text-foreground-muted font-medium mb-1">Reward Title *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Complimentary Noob Fries"
                  className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border/80 text-white focus:border-brand-primary outline-none"
                />
              </div>

              <div>
                <label className="block text-foreground-muted font-medium mb-1">Description *</label>
                <textarea
                  required
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe the benefit or voucher terms..."
                  className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border/80 text-white focus:border-brand-primary outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-foreground-muted font-medium mb-1">XP Cost *</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={xpCost}
                    onChange={(e) => setXpCost(parseInt(e.target.value, 10) || 0)}
                    className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border/80 text-white focus:border-brand-primary outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block text-foreground-muted font-medium mb-1">Reward Category</label>
                  <select
                    value={rewardType}
                    onChange={(e) => setRewardType(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border/80 text-white focus:border-brand-primary outline-none"
                  >
                    <option value="food_item">Food & Snack Item</option>
                    <option value="station_time">Station Gaming Time</option>
                    <option value="discount_voucher">Discount Voucher</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-foreground-muted font-medium mb-1">Discount Value (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={discountValue}
                    onChange={(e) => setDiscountValue(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border/80 text-white focus:border-brand-primary outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block text-foreground-muted font-medium mb-1">Stock Limit (Leave empty for unlimited)</label>
                  <input
                    type="number"
                    min={0}
                    value={stockLimit}
                    onChange={(e) => setStockLimit(e.target.value)}
                    placeholder="Unlimited"
                    className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border/80 text-white focus:border-brand-primary outline-none font-mono"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <input
                  type="checkbox"
                  id="isActiveToggle"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="rounded border-border text-brand-primary focus:ring-brand-primary"
                />
                <label htmlFor="isActiveToggle" className="text-foreground-muted font-medium cursor-pointer">
                  Activate this reward immediately in the store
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
                  {isSubmitting ? 'Saving...' : editingReward ? 'Save Changes' : 'Create Reward'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
};
