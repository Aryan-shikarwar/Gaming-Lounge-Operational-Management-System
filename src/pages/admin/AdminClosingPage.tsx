import React, { useState, useEffect } from 'react';
import {
  Calendar,
  IndianRupee,
  Receipt,
  Printer,
  AlertTriangle,
  RefreshCw,
  Clock,
  User,
  Plus,
  Lock,
  Unlock,
  CheckCircle2,
  Banknote,
  QrCode,
  CreditCard
} from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Input } from '../../components/ui/Input';
import { FormField } from '../../components/ui/FormField';
import { useToast } from '../../components/ui/useToast';
import { useAuth } from '../../hooks/useAuth';
import {
  fetchDailySalesSummary,
  finalizeDailyClosing,
  reopenDailyClosing,
  openRegisterShift,
  getLoungeBusinessDate,
  type DailySalesSummary
} from '../../services/adminService';
import { formatINR, formatDateDisplay, formatTimeDisplay } from '../../lib/utils';
import { DailyClosingReportModal } from '../../components/admin/DailyClosingReportModal';

export const AdminClosingPage: React.FC = () => {
  const { role, isAdmin } = useAuth();
  const { showToast } = useToast();

  // Selected Business Date (defaults to lounge local date in IST)
  const [selectedDate, setSelectedDate] = useState<string>(getLoungeBusinessDate());
  const [summary, setSummary] = useState<DailySalesSummary | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Reconciliation State
  const [openingFloatInput, setOpeningFloatInput] = useState<string>('0');
  const [countedCashInput, setCountedCashInput] = useState<string>('');
  const [varianceNotes, setVarianceNotes] = useState<string>('');
  const [closingNotes, setClosingNotes] = useState<string>('');
  const [isSubmittingClose, setIsSubmittingClose] = useState<boolean>(false);

  // Reopen Modal State
  const [isReopenModalOpen, setIsReopenModalOpen] = useState<boolean>(false);
  const [reopenReason, setReopenReason] = useState<string>('');
  const [isSubmittingReopen, setIsSubmittingReopen] = useState<boolean>(false);

  // Shift Management State
  const [isShiftModalOpen, setIsShiftModalOpen] = useState<boolean>(false);
  const [shiftLabel, setShiftLabel] = useState<string>('Day Shift');
  const [shiftOpeningFloat, setShiftOpeningFloat] = useState<string>('0');
  const [shiftNotes, setShiftNotes] = useState<string>('');
  const [isSubmittingShift, setIsSubmittingShift] = useState<boolean>(false);

  // Report Modal
  const [isReportModalOpen, setIsReportModalOpen] = useState<boolean>(false);

  // Transaction Ledger Filter
  const [tenderFilter, setTenderFilter] = useState<string>('all');

  const isManagerOrAdmin = ['manager', 'admin', 'owner'].includes(role || '');

  // Load authoritative daily summary
  const loadDailySummary = async (targetDate: string) => {
    setIsLoading(true);
    const data = await fetchDailySalesSummary(targetDate);
    setSummary(data);

    // If an existing daily closing record exists, prefill float and counted cash
    if (data.closingRecord) {
      setOpeningFloatInput(String(data.closingRecord.openingFloat || 0));
      if (data.closingRecord.countedCash !== null) {
        setCountedCashInput(String(data.closingRecord.countedCash));
      }
      setVarianceNotes(data.closingRecord.varianceNotes || '');
      setClosingNotes(data.closingRecord.closingNotes || '');
    } else {
      setOpeningFloatInput('0');
      setCountedCashInput('');
      setVarianceNotes('');
      setClosingNotes('');
    }

    setIsLoading(false);
  };

  useEffect(() => {
    let isMounted = true;
    fetchDailySalesSummary(selectedDate).then((data) => {
      if (isMounted) {
        setSummary(data);
        if (data.closingRecord) {
          setOpeningFloatInput(String(data.closingRecord.openingFloat || 0));
          if (data.closingRecord.countedCash !== null) {
            setCountedCashInput(String(data.closingRecord.countedCash));
          }
          setVarianceNotes(data.closingRecord.varianceNotes || '');
          setClosingNotes(data.closingRecord.closingNotes || '');
        } else {
          setOpeningFloatInput('0');
          setCountedCashInput('');
          setVarianceNotes('');
          setClosingNotes('');
        }
        setIsLoading(false);
      }
    });
    return () => {
      isMounted = false;
    };
  }, [selectedDate]);

  // Real-time variance calculation
  const parsedFloat = parseFloat(openingFloatInput) || 0;
  const parsedCountedCash = parseFloat(countedCashInput) || 0;
  const cashCollected = summary?.paymentMethods.cash.total || 0;
  const cashRefunds = summary?.refunded.total || 0;
  const expectedCash = parsedFloat + cashCollected - cashRefunds;
  const variance = !isNaN(parseFloat(countedCashInput)) ? parsedCountedCash - expectedCash : 0;
  const hasVariance = countedCashInput.trim() !== '' && variance !== 0;

  // Finalize Closing Handler
  const handleFinalizeClosing = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!isManagerOrAdmin) {
      showToast({
        type: 'error',
        title: 'Unauthorized',
        message: 'Only managers or administrators have permission to finalize daily closing.'
      });
      return;
    }

    if (countedCashInput.trim() === '' || isNaN(parsedCountedCash) || parsedCountedCash < 0) {
      showToast({
        type: 'error',
        title: 'Counted Cash Required',
        message: 'Please count the physical cash drawer and enter the actual counted cash.'
      });
      return;
    }

    if (hasVariance && (!varianceNotes || varianceNotes.trim().length < 5)) {
      showToast({
        type: 'error',
        title: 'Discrepancy Explanation Required',
        message: `Cash variance of ${formatINR(variance)} detected. Please provide an explanation note.`
      });
      return;
    }

    setIsSubmittingClose(true);

    const result = await finalizeDailyClosing({
      businessDate: selectedDate,
      openingFloat: parsedFloat,
      countedCash: parsedCountedCash,
      varianceNotes: varianceNotes.trim() || undefined,
      closingNotes: closingNotes.trim() || undefined
    });

    setIsSubmittingClose(false);

    if (result.success) {
      showToast({
        type: 'success',
        title: 'Daily Closing Finalized',
        message: `Financial closing for ${formatDateDisplay(selectedDate + 'T00:00:00')} has been locked and reconciled.`
      });
      await loadDailySummary(selectedDate);
    } else {
      showToast({
        type: 'error',
        title: 'Closing Failed',
        message: result.error || 'Unable to finalize daily closing.'
      });
    }
  };

  // Reopen Handler
  const handleReopenClosing = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!isAdmin) {
      showToast({
        type: 'error',
        title: 'Administrative Privilege Required',
        message: 'Only administrators or lounge owners can reopen a closed financial day.'
      });
      return;
    }

    if (!reopenReason.trim()) {
      showToast({
        type: 'error',
        title: 'Reason Required',
        message: 'Please document why this closed business day is being reopened.'
      });
      return;
    }

    setIsSubmittingReopen(true);

    const result = await reopenDailyClosing(selectedDate, reopenReason.trim());
    setIsSubmittingReopen(false);

    if (result.success) {
      showToast({
        type: 'success',
        title: 'Day Reopened',
        message: 'Business day reopened for adjustments. Prior close figures archived in audit log.'
      });
      setIsReopenModalOpen(false);
      setReopenReason('');
      await loadDailySummary(selectedDate);
    } else {
      showToast({
        type: 'error',
        title: 'Reopen Failed',
        message: result.error || 'Failed to reopen business day.'
      });
    }
  };

  // Open Shift Handler
  const handleOpenShift = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmittingShift(true);

    const result = await openRegisterShift(
      selectedDate,
      shiftLabel,
      parseFloat(shiftOpeningFloat) || 0,
      shiftNotes.trim() || undefined
    );

    setIsSubmittingShift(false);

    if (result.success) {
      showToast({
        type: 'success',
        title: 'Shift Opened',
        message: `${shiftLabel} has been opened with initial cash float.`
      });
      setIsShiftModalOpen(false);
      setShiftOpeningFloat('0');
      setShiftNotes('');
      await loadDailySummary(selectedDate);
    } else {
      showToast({
        type: 'error',
        title: 'Could Not Open Shift',
        message: result.error || 'Failed to register shift.'
      });
    }
  };

  // Filter Transactions
  const filteredTransactions = (summary?.transactions || []).filter((tx) => {
    if (tenderFilter === 'all') return true;
    if (tenderFilter === 'cash') return tx.provider === 'cash';
    if (tenderFilter === 'upi') return ['counter_upi', 'upi_qr'].includes(tx.provider);
    if (tenderFilter === 'card') return tx.provider === 'card';
    if (tenderFilter === 'online') return tx.provider === 'razorpay';
    return true;
  });

  const isDayClosed = summary?.closingStatus === 'closed';

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/60 pb-5">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-widest text-brand-cyan font-semibold">
            FINANCIAL AUDIT & SHIFT RECONCILIATION
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold font-heading text-foreground mt-0.5">
            Daily Closing & Cash Balancing
          </h1>
          <p className="text-xs text-foreground-subtle mt-1">
            Authoritative sales summaries, shift handovers, and cash drawer reconciliation for your gaming lounge.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Business Date Picker */}
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-surface border border-border/80">
            <Calendar className="w-4 h-4 text-brand-cyan" />
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="bg-transparent text-xs font-mono text-foreground focus:outline-none"
            />
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => loadDailySummary(selectedDate)}
            disabled={isLoading}
            className="text-xs gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsReportModalOpen(true)}
            className="text-xs gap-1.5 font-semibold text-brand-cyan hover:text-brand-cyan/80"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Report</span>
          </Button>
        </div>
      </div>

      {/* Status Notice Banner */}
      <div className={`p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-4 text-xs ${
        isDayClosed
          ? 'bg-status-success/10 border-status-success/40 text-status-success'
          : 'bg-brand-cyan/5 border-brand-cyan/30 text-brand-cyan'
      }`}>
        <div className="flex items-center gap-2.5">
          {isDayClosed ? (
            <Lock className="w-5 h-5 shrink-0" />
          ) : (
            <Clock className="w-5 h-5 shrink-0" />
          )}
          <div>
            <div className="font-bold uppercase tracking-wider text-[11px]">
              {isDayClosed ? 'Financial Day Locked & Reconciled' : 'Financial Day In Progress (Open)'}
            </div>
            <div className="text-foreground-subtle text-[11px] mt-0.5">
              {isDayClosed
                ? `Reconciled for ${formatDateDisplay(selectedDate + 'T00:00:00')}. Modifications locked.`
                : `Transactions for ${formatDateDisplay(selectedDate + 'T00:00:00')} are actively accumulating in real-time.`}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isDayClosed && isAdmin && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsReopenModalOpen(true)}
              className="text-xs gap-1.5 text-status-warning hover:text-status-warning border-status-warning/40"
            >
              <Unlock className="w-3.5 h-3.5" />
              <span>Reopen Day for Correction</span>
            </Button>
          )}

          {!isDayClosed && (
            <Badge variant="cyan" className="font-mono text-xs">
              Live IST Sync (Asia/Kolkata)
            </Badge>
          )}
        </div>
      </div>

      {/* Section 1: Executive KPI Metrics Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Settled Sales */}
        <Card variant="interactive" className="p-4 space-y-1.5">
          <div className="flex items-center justify-between text-foreground-subtle">
            <span className="text-[11px] font-mono uppercase">Total Settled Sales</span>
            <IndianRupee className="w-4 h-4 text-brand-cyan" />
          </div>
          <div className="text-2xl font-bold font-mono text-brand-cyan">
            {formatINR(summary?.totalSales || 0)}
          </div>
          <div className="text-[11px] text-foreground-subtle flex items-center justify-between pt-1 border-t border-border/40">
            <span>Gaming: {formatINR(summary?.gamingSales || 0)}</span>
            <span>Food: {formatINR(summary?.foodSales || 0)}</span>
          </div>
        </Card>

        {/* Counter Cash Collected */}
        <Card variant="interactive" className="p-4 space-y-1.5">
          <div className="flex items-center justify-between text-foreground-subtle">
            <span className="text-[11px] font-mono uppercase">Counter Cash</span>
            <Banknote className="w-4 h-4 text-status-success" />
          </div>
          <div className="text-2xl font-bold font-mono text-status-success">
            {formatINR(summary?.paymentMethods.cash.total || 0)}
          </div>
          <div className="text-[11px] text-foreground-subtle pt-1 border-t border-border/40">
            {summary?.paymentMethods.cash.count || 0} cash drawer transactions
          </div>
        </Card>

        {/* Digital Counter (UPI & Card) */}
        <Card variant="interactive" className="p-4 space-y-1.5">
          <div className="flex items-center justify-between text-foreground-subtle">
            <span className="text-[11px] font-mono uppercase">Counter Digital</span>
            <QrCode className="w-4 h-4 text-brand-primary" />
          </div>
          <div className="text-2xl font-bold font-mono text-foreground">
            {formatINR((summary?.paymentMethods.counterUpi.total || 0) + (summary?.paymentMethods.card.total || 0))}
          </div>
          <div className="text-[11px] text-foreground-subtle flex items-center justify-between pt-1 border-t border-border/40">
            <span>UPI: {formatINR(summary?.paymentMethods.counterUpi.total || 0)}</span>
            <span>Card: {formatINR(summary?.paymentMethods.card.total || 0)}</span>
          </div>
        </Card>

        {/* Online Gateway Sales */}
        <Card variant="interactive" className="p-4 space-y-1.5">
          <div className="flex items-center justify-between text-foreground-subtle">
            <span className="text-[11px] font-mono uppercase">Online Gateway</span>
            <CreditCard className="w-4 h-4 text-purple-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-purple-400">
            {formatINR(summary?.paymentMethods.online.total || 0)}
          </div>
          <div className="text-[11px] text-foreground-subtle pt-1 border-t border-border/40">
            {summary?.paymentMethods.online.count || 0} customer app payments
          </div>
        </Card>
      </div>

      {/* Main Two-Column Closing Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: CASH DRAWER RECONCILIATION & BALANCING (7 cols) */}
        <div className="lg:col-span-7 space-y-4">
          <Card variant="interactive" className="p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-border/60 pb-3">
              <div className="flex items-center gap-2">
                <Banknote className="w-5 h-5 text-status-success" />
                <h3 className="text-base font-bold font-heading text-foreground">
                  Cash Drawer Balancing & Float Reconciliation
                </h3>
              </div>
              <Badge variant={isDayClosed ? 'success' : 'muted'} className="text-[10px] font-mono uppercase">
                {isDayClosed ? 'Locked Record' : 'Editable Form'}
              </Badge>
            </div>

            <form onSubmit={handleFinalizeClosing} className="space-y-4">
              {/* Step 1: Float and System Calculations */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <FormField label="Opening Cash Float (₹)" required hint="Cash present in drawer at day start">
                  <Input
                    type="number"
                    min="0"
                    step="1"
                    disabled={isDayClosed}
                    value={openingFloatInput}
                    onChange={(e) => setOpeningFloatInput(e.target.value)}
                    className="font-mono font-bold"
                  />
                </FormField>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-foreground-subtle block">
                    Cash Collected (+)
                  </label>
                  <div className="p-2.5 rounded-xl bg-surface-subtle border border-border text-foreground font-mono font-bold text-sm">
                    {formatINR(cashCollected)}
                  </div>
                  <span className="text-[10px] text-foreground-subtle">From {summary?.paymentMethods.cash.count || 0} cash tickets</span>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-brand-cyan block">
                    Expected Drawer Cash (=)
                  </label>
                  <div className="p-2.5 rounded-xl bg-brand-cyan/10 border border-brand-cyan/30 text-brand-cyan font-mono font-bold text-sm">
                    {formatINR(expectedCash)}
                  </div>
                  <span className="text-[10px] text-foreground-subtle">Float + Cash Sales</span>
                </div>
              </div>

              {/* Step 2: Actual Counted Cash & Live Variance */}
              <div className="p-4 rounded-2xl bg-surface-subtle border border-border/80 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                  <FormField label="Actual Cash Counted (₹)" required hint="Physical cash counted by staff">
                    <Input
                      type="number"
                      min="0"
                      step="1"
                      disabled={isDayClosed}
                      placeholder="e.g. 1520"
                      value={countedCashInput}
                      onChange={(e) => setCountedCashInput(e.target.value)}
                      className="font-mono text-base font-bold text-foreground"
                    />
                  </FormField>

                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-foreground-subtle block">
                      Reconciliation Variance
                    </label>
                    <div
                      className={`p-2.5 rounded-xl border font-mono font-bold text-sm flex items-center justify-between ${
                        countedCashInput.trim() === ''
                          ? 'bg-surface border-border text-foreground-subtle'
                          : variance === 0
                          ? 'bg-status-success/15 border-status-success/40 text-status-success'
                          : variance > 0
                          ? 'bg-blue-500/15 border-blue-500/40 text-blue-400'
                          : 'bg-status-error/15 border-status-error/40 text-status-error'
                      }`}
                    >
                      <span>
                        {countedCashInput.trim() === ''
                          ? 'Awaiting Count'
                          : variance === 0
                          ? '₹0.00'
                          : variance > 0
                          ? `+${formatINR(variance)}`
                          : formatINR(variance)}
                      </span>
                      <span className="text-[10px] font-sans uppercase">
                        {countedCashInput.trim() === ''
                          ? 'Pending'
                          : variance === 0
                          ? 'Balanced'
                          : variance > 0
                          ? 'Surplus / Overage'
                          : 'Shortage / Deficit'}
                      </span>
                    </div>
                    <span className="text-[10px] text-foreground-subtle">
                      Counted cash minus expected cash
                    </span>
                  </div>
                </div>

                {/* Mandatory Variance Note if Discrepancy Exists */}
                {hasVariance && (
                  <div className="space-y-1.5 pt-1">
                    <FormField
                      label="Discrepancy Explanation Note"
                      required
                      hint="Required for audit when cash does not balance"
                    >
                      <Input
                        disabled={isDayClosed}
                        placeholder="e.g. Minor cash rounding change; ₹20 discrepancy verified by cashier."
                        value={varianceNotes}
                        onChange={(e) => setVarianceNotes(e.target.value)}
                        className="text-xs"
                      />
                    </FormField>
                  </div>
                )}
              </div>

              {/* Step 3: Closing Notes & Signature Remarks */}
              <FormField label="Operational Closing Notes" hint="Optional handover or register observations">
                <Input
                  disabled={isDayClosed}
                  placeholder="e.g. Clean register turnover; all cash bagged for deposit."
                  value={closingNotes}
                  onChange={(e) => setClosingNotes(e.target.value)}
                  className="text-xs"
                />
              </FormField>

              {/* Unresolved Operational Alerts */}
              {summary && (summary.unresolved.activeSessionsCount > 0 || summary.unresolved.unpaidOrdersCount > 0) && (
                <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/40 text-amber-400 text-xs space-y-1.5">
                  <div className="flex items-center gap-2 font-bold">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Unresolved Items on Lounge Floor</span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-foreground-subtle">
                    There are currently <strong>{summary.unresolved.activeSessionsCount} active gaming bays</strong> occupied and <strong>{summary.unresolved.unpaidOrdersCount} unpaid food orders</strong>. Finalizing daily closing preserves these active states and will NOT terminate patrons or cancel bookings.
                  </p>
                </div>
              )}

              {/* Submit Button */}
              {!isDayClosed ? (
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  disabled={isSubmittingClose}
                  className="w-full text-xs font-bold gap-2 py-3"
                >
                  {isSubmittingClose ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Reconciling & Locking Day...</span>
                    </>
                  ) : (
                    <>
                      <Lock className="w-4 h-4" />
                      <span>Finalize & Lock Daily Closing ({selectedDate})</span>
                    </>
                  )}
                </Button>
              ) : (
                <div className="p-3 rounded-xl bg-status-success/10 border border-status-success/30 text-center text-xs text-status-success font-semibold flex items-center justify-center gap-2">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Financial day is finalized and locked. Print report for archive.</span>
                </div>
              )}
            </form>
          </Card>
        </div>

        {/* RIGHT COLUMN: SHIFTS & EXCEPTION TRACKING (5 cols) */}
        <div className="lg:col-span-5 space-y-4">
          {/* Shift Handover Card */}
          <Card variant="interactive" className="p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-border/60 pb-3">
              <div className="flex items-center gap-2">
                <Clock className="w-5 h-5 text-brand-primary" />
                <h3 className="text-base font-bold font-heading text-foreground">
                  Shift Handover Tracker
                </h3>
              </div>
              {!isDayClosed && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setIsShiftModalOpen(true)}
                  className="text-xs gap-1 py-1 px-2"
                >
                  <Plus className="w-3 h-3" />
                  <span>Open Shift</span>
                </Button>
              )}
            </div>

            {summary?.shifts.length === 0 ? (
              <div className="p-6 text-center text-xs text-foreground-subtle space-y-2">
                <Clock className="w-6 h-6 text-foreground-subtle mx-auto opacity-40" />
                <div>Zero registered shift intervals for this business day.</div>
                <p className="text-[11px]">
                  Attendants can register shift intervals with distinct cash floats for granular shift handovers.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {summary?.shifts.map((s) => (
                  <div
                    key={s.id}
                    className="p-3 rounded-xl bg-surface-subtle border border-border/60 space-y-1.5 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-foreground flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-brand-cyan" />
                        <span>{s.shiftLabel}</span>
                        <span className="text-[11px] text-foreground-subtle font-normal">
                          ({s.staffName || 'Staff'})
                        </span>
                      </span>
                      <Badge
                        variant={s.status === 'open' ? 'cyan' : 'muted'}
                        className="text-[10px] uppercase font-mono py-0"
                      >
                        {s.status}
                      </Badge>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[11px] font-mono text-foreground-subtle pt-1 border-t border-border/40">
                      <div>
                        <span>Float: <strong>{formatINR(s.openingFloat)}</strong></span>
                      </div>
                      <div>
                        <span>Counted: <strong>{typeof s.countedCash === 'number' ? formatINR(s.countedCash) : 'Open'}</strong></span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Exceptions & Unpaid Tabs Card */}
          <Card variant="interactive" className="p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-border/60 pb-2">
              <span className="text-xs font-bold text-foreground uppercase tracking-wider">
                Exceptions & Adjustments
              </span>
              <span className="text-[11px] text-foreground-subtle font-mono">
                Authoritative
              </span>
            </div>

            <div className="divide-y divide-border/40 text-xs">
              <div className="flex items-center justify-between py-2">
                <span className="text-foreground-subtle">Unpaid Tabs / Pay Later</span>
                <span className="font-bold text-foreground">
                  {formatINR(summary?.unpaid.total || 0)} ({summary?.unpaid.count || 0})
                </span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-foreground-subtle">Cancelled Reservations</span>
                <span className="font-bold text-status-error">
                  {formatINR(summary?.cancelled.total || 0)} ({summary?.cancelled.count || 0})
                </span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-foreground-subtle">Refunded Transactions</span>
                <span className="font-bold text-amber-400">
                  {formatINR(summary?.refunded.total || 0)} ({summary?.refunded.count || 0})
                </span>
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* Section 2: Itemized Transaction History Ledger */}
      <div className="space-y-4 pt-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold font-heading text-foreground">
              Itemized Daily Transactions ({filteredTransactions.length})
            </h3>
            <p className="text-xs text-foreground-subtle">
              Every paid and recorded transaction for {formatDateDisplay(selectedDate + 'T00:00:00')}.
            </p>
          </div>

          {/* Tender Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'all', label: 'All Tenders' },
              { id: 'cash', label: 'Cash' },
              { id: 'upi', label: 'UPI QR' },
              { id: 'card', label: 'Card' },
              { id: 'online', label: 'Online' }
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setTenderFilter(f.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                  tenderFilter === f.id
                    ? 'bg-brand-cyan text-black font-semibold'
                    : 'bg-surface border border-border/60 text-foreground-subtle hover:text-foreground'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {filteredTransactions.length === 0 ? (
          <Card variant="interactive" className="p-8 text-center text-xs text-foreground-subtle space-y-2">
            <Receipt className="w-8 h-8 text-foreground-subtle mx-auto opacity-40" />
            <div className="font-semibold">No transactions recorded for this business date.</div>
            <p className="text-[11px] max-w-sm mx-auto">
              Transactions will populate here in real-time as walk-in orders and bookings are settled.
            </p>
          </Card>
        ) : (
          <div className="border border-border/60 rounded-2xl overflow-hidden bg-surface">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-subtle border-b border-border/60 text-[11px] font-mono uppercase text-foreground-subtle">
                  <tr>
                    <th className="py-3 px-4">Time (IST)</th>
                    <th className="py-3 px-4">Receipt #</th>
                    <th className="py-3 px-4">Patron / Reference</th>
                    <th className="py-3 px-4">Tender</th>
                    <th className="py-3 px-4 text-right">Amount</th>
                    <th className="py-3 px-4 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40 font-mono">
                  {filteredTransactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-surface-elevated/40 transition-colors">
                      <td className="py-2.5 px-4 text-foreground-subtle text-[11px]">
                        {formatTimeDisplay(tx.createdAt)}
                      </td>
                      <td className="py-2.5 px-4 font-bold text-foreground">
                        {tx.receiptNumber}
                      </td>
                      <td className="py-2.5 px-4 font-sans text-foreground">
                        <div>{tx.guestName || 'Direct Guest'}</div>
                        <div className="text-[10px] text-foreground-subtle font-mono">
                          {tx.bookingCode || tx.orderCode || 'N/A'}
                        </div>
                      </td>
                      <td className="py-2.5 px-4">
                        <Badge
                          variant={
                            tx.provider === 'cash'
                              ? 'success'
                              : tx.provider === 'razorpay'
                              ? 'purple'
                              : 'cyan'
                          }
                          className="text-[10px] uppercase font-mono py-0"
                        >
                          {tx.provider}
                        </Badge>
                      </td>
                      <td className="py-2.5 px-4 text-right font-bold text-foreground">
                        {formatINR(tx.amount)}
                      </td>
                      <td className="py-2.5 px-4 text-center">
                        <Badge
                          variant={tx.status === 'paid' ? 'success' : 'muted'}
                          className="text-[10px] uppercase py-0"
                        >
                          {tx.status}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* REOPEN MODAL (ADMIN ONLY) */}
      {isReopenModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reopen-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in"
          onClick={() => setIsReopenModalOpen(false)}
        >
          <div
            className="w-full max-w-md bg-surface border border-border/80 rounded-3xl p-6 space-y-4 shadow-2xl text-foreground"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 text-status-warning">
              <Unlock className="w-5 h-5" />
              <h3 id="reopen-modal-title" className="text-base font-bold font-heading text-foreground">
                Reopen Closed Financial Day
              </h3>
            </div>

            <p className="text-xs text-foreground-subtle leading-relaxed">
              You are about to unlock financial date <strong>{selectedDate}</strong>. Prior closing snapshots and variance figures will be immutably preserved in the audit log.
            </p>

            <form onSubmit={handleReopenClosing} className="space-y-4 text-xs">
              <FormField
                label="Administrative Reopen Reason"
                required
                hint="Audit explanation for reopening"
              >
                <textarea
                  required
                  rows={3}
                  value={reopenReason}
                  onChange={(e) => setReopenReason(e.target.value)}
                  placeholder="e.g. Unrecorded counter cash from evening shift discovered; adjusting float."
                  className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border text-foreground"
                />
              </FormField>

              <div className="flex items-center justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsReopenModalOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={isSubmittingReopen}
                  className="font-semibold"
                >
                  {isSubmittingReopen ? 'Unlocking...' : 'Confirm Reopen'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* OPEN SHIFT MODAL */}
      {isShiftModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="shift-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in"
          onClick={() => setIsShiftModalOpen(false)}
        >
          <div
            className="w-full max-w-md bg-surface border border-border/80 rounded-3xl p-6 space-y-4 shadow-2xl text-foreground"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2">
              <Clock className="w-5 h-5 text-brand-cyan" />
              <h3 id="shift-modal-title" className="text-base font-bold font-heading text-foreground">
                Register New Attendant Shift
              </h3>
            </div>

            <form onSubmit={handleOpenShift} className="space-y-4 text-xs">
              <FormField label="Shift Label" required>
                <select
                  value={shiftLabel}
                  onChange={(e) => setShiftLabel(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border text-foreground font-mono"
                >
                  <option value="Morning">Morning Shift</option>
                  <option value="Evening">Evening Shift</option>
                  <option value="General">General / Day Shift</option>
                  <option value="Full Day">Full Day</option>
                </select>
              </FormField>

              <FormField label="Initial Shift Cash Float (₹)" required>
                <Input
                  type="number"
                  min="0"
                  step="1"
                  value={shiftOpeningFloat}
                  onChange={(e) => setShiftOpeningFloat(e.target.value)}
                  className="font-mono font-bold"
                />
              </FormField>

              <FormField label="Shift Notes (Optional)">
                <Input
                  placeholder="e.g. Received drawer from morning attendant."
                  value={shiftNotes}
                  onChange={(e) => setShiftNotes(e.target.value)}
                />
              </FormField>

              <div className="flex items-center justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsShiftModalOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={isSubmittingShift}
                  className="font-semibold"
                >
                  {isSubmittingShift ? 'Opening...' : 'Open Shift'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PRINTABLE CLOSING REPORT MODAL */}
      <DailyClosingReportModal
        isOpen={isReportModalOpen}
        onClose={() => setIsReportModalOpen(false)}
        summary={summary}
      />
    </div>
  );
};
