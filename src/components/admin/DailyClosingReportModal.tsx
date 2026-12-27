import React from 'react';
import {
  X,
  Printer,
  AlertTriangle,
  Building2,
  Calendar,
  Receipt
} from 'lucide-react';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { ARENAOS_BUSINESS_INFO } from '../../config/arenaosData';
import { formatINR, formatDateDisplay } from '../../lib/utils';
import type { DailySalesSummary } from '../../services/adminService';

export interface DailyClosingReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  summary: DailySalesSummary | null;
}

export const DailyClosingReportModal: React.FC<DailyClosingReportModalProps> = ({
  isOpen,
  onClose,
  summary
}) => {
  if (!isOpen || !summary) return null;

  const handlePrint = () => {
    window.print();
  };

  const closingRecord = summary.closingRecord;
  const isClosed = summary.closingStatus === 'closed';
  const openingFloat = closingRecord?.openingFloat ?? 0;
  const countedCash = closingRecord?.countedCash ?? 0;
  const expectedCash = closingRecord?.expectedCash ?? (openingFloat + summary.paymentMethods.cash.total);
  const variance = closingRecord?.cashVariance ?? (countedCash - expectedCash);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="closing-report-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-2xl bg-surface border border-border/80 rounded-3xl shadow-2xl overflow-hidden text-foreground flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Action Bar (Hidden on print) */}
        <div className="flex items-center justify-between p-4 border-b border-border/60 bg-surface-subtle print:hidden">
          <div className="flex items-center gap-2">
            <Receipt className="w-5 h-5 text-brand-cyan" />
            <h3 id="closing-report-title" className="text-sm font-bold font-heading text-foreground">
              Daily Closing & Reconciliation Report
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handlePrint}
              className="text-xs gap-1.5 font-semibold"
            >
              <Printer className="w-3.5 h-3.5 text-brand-cyan" />
              <span>Print Report</span>
            </Button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close closing report modal"
              className="p-1.5 text-foreground-subtle hover:text-foreground rounded-lg hover:bg-surface-elevated transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Printable Container */}
        <div className="overflow-y-auto p-6 space-y-6">
          <div
            id="arenaos-closing-report"
            className="p-6 bg-surface-subtle border border-border/80 rounded-2xl space-y-6 font-mono text-xs text-foreground print:bg-white print:text-black print:border-none print:p-0"
          >
            {/* Top Venue Branding */}
            <div className="text-center space-y-1 pb-4 border-b border-border/60 print:border-black">
              <div className="flex items-center justify-center gap-1.5 font-bold tracking-wider text-sm font-heading">
                <Building2 className="w-4 h-4 text-brand-cyan print:text-black" />
                <span>{ARENAOS_BUSINESS_INFO.name.toUpperCase()} — ESPORTS | POOL LOUNGE | SNACK BAR</span>
              </div>
              <p className="text-[11px] text-foreground-subtle print:text-gray-700 leading-tight">
                {ARENAOS_BUSINESS_INFO.fullAddress}
              </p>
              <div className="text-[10px] uppercase font-bold tracking-widest text-brand-cyan print:text-black pt-1">
                OFFICIAL DAILY FINANCIAL RECONCILIATION AUDIT
              </div>
            </div>

            {/* Business Date & Status Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-surface border border-border/40 print:bg-gray-100 print:border-black">
              <div className="space-y-0.5">
                <div className="text-[10px] text-foreground-subtle print:text-gray-600 uppercase">
                  Business Date (IST)
                </div>
                <div className="font-bold text-sm text-foreground print:text-black flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-brand-cyan print:text-black" />
                  <span>{formatDateDisplay(summary.businessDate + 'T00:00:00')}</span>
                </div>
              </div>

              <div className="space-y-0.5 text-right">
                <div className="text-[10px] text-foreground-subtle print:text-gray-600 uppercase">
                  Closing State
                </div>
                <div>
                  <Badge
                    variant={isClosed ? 'success' : 'warning'}
                    className="text-[11px] font-mono uppercase"
                  >
                    {isClosed ? 'Closed & Reconciled' : 'In Progress (Active)'}
                  </Badge>
                </div>
              </div>
            </div>

            {/* Section 1: Executive Sales Overview */}
            <div className="space-y-2.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-brand-cyan print:text-black border-b border-border/40 pb-1 flex items-center justify-between">
                <span>1. Executive Revenue Summary</span>
                <span>Authoritative</span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="p-3 rounded-xl bg-surface border border-border/40 print:bg-transparent print:border-black">
                  <span className="text-[10px] text-foreground-subtle print:text-gray-600 block">Total Settled Sales</span>
                  <span className="text-base font-bold text-brand-cyan print:text-black">{formatINR(summary.totalSales)}</span>
                </div>
                <div className="p-3 rounded-xl bg-surface border border-border/40 print:bg-transparent print:border-black">
                  <span className="text-[10px] text-foreground-subtle print:text-gray-600 block">Gaming Sessions</span>
                  <span className="text-base font-bold text-foreground print:text-black">{formatINR(summary.gamingSales)}</span>
                </div>
                <div className="p-3 rounded-xl bg-surface border border-border/40 print:bg-transparent print:border-black">
                  <span className="text-[10px] text-foreground-subtle print:text-gray-600 block">Snack Bar & Chow</span>
                  <span className="text-base font-bold text-foreground print:text-black">{formatINR(summary.foodSales)}</span>
                </div>
              </div>
            </div>

            {/* Section 2: Payment Method Breakdown */}
            <div className="space-y-2.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-brand-cyan print:text-black border-b border-border/40 pb-1 flex items-center justify-between">
                <span>2. Revenue Collected by Tender</span>
                <span>Transactions: {summary.transactionCount}</span>
              </div>
              <div className="divide-y divide-border/40 border border-border/40 rounded-xl overflow-hidden print:border-black">
                <div className="flex items-center justify-between p-2.5 bg-surface print:bg-transparent">
                  <span className="font-semibold">Counter Cash</span>
                  <span className="text-foreground-subtle print:text-gray-600 text-[11px]">
                    {summary.paymentMethods.cash.count} transactions
                  </span>
                  <span className="font-bold text-foreground print:text-black">{formatINR(summary.paymentMethods.cash.total)}</span>
                </div>
                <div className="flex items-center justify-between p-2.5 bg-surface print:bg-transparent">
                  <span className="font-semibold">Desk UPI QR</span>
                  <span className="text-foreground-subtle print:text-gray-600 text-[11px]">
                    {summary.paymentMethods.counterUpi.count} transactions
                  </span>
                  <span className="font-bold text-foreground print:text-black">{formatINR(summary.paymentMethods.counterUpi.total)}</span>
                </div>
                <div className="flex items-center justify-between p-2.5 bg-surface print:bg-transparent">
                  <span className="font-semibold">Card Terminal</span>
                  <span className="text-foreground-subtle print:text-gray-600 text-[11px]">
                    {summary.paymentMethods.card.count} transactions
                  </span>
                  <span className="font-bold text-foreground print:text-black">{formatINR(summary.paymentMethods.card.total)}</span>
                </div>
                <div className="flex items-center justify-between p-2.5 bg-surface print:bg-transparent">
                  <span className="font-semibold">Online Gateway</span>
                  <span className="text-foreground-subtle print:text-gray-600 text-[11px]">
                    {summary.paymentMethods.online.count} transactions
                  </span>
                  <span className="font-bold text-foreground print:text-black">{formatINR(summary.paymentMethods.online.total)}</span>
                </div>
              </div>
            </div>

            {/* Section 3: Cash Drawer Reconciliation */}
            <div className="space-y-2.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-brand-cyan print:text-black border-b border-border/40 pb-1 flex items-center justify-between">
                <span>3. Cash Drawer Reconciliation</span>
                <span>Currency: INR</span>
              </div>
              <div className="p-3.5 rounded-xl bg-surface border border-border/40 space-y-2 print:bg-transparent print:border-black">
                <div className="flex justify-between items-center">
                  <span className="text-foreground-subtle print:text-gray-600">Opening Cash Float (+)</span>
                  <span className="font-bold">{formatINR(openingFloat)}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-foreground-subtle print:text-gray-600">Counter Cash Collected (+)</span>
                  <span className="font-bold">{formatINR(summary.paymentMethods.cash.total)}</span>
                </div>
                <div className="flex justify-between items-center text-foreground-subtle print:text-gray-600">
                  <span>Cash Refunds (-)</span>
                  <span>{formatINR(summary.refunded.total)}</span>
                </div>
                <div className="border-t border-dashed border-border/60 my-1 pt-1 flex justify-between items-center font-bold">
                  <span>System Expected Cash (=)</span>
                  <span className="text-brand-cyan print:text-black">{formatINR(expectedCash)}</span>
                </div>
                <div className="flex justify-between items-center font-bold text-sm">
                  <span>Actual Counted Cash</span>
                  <span className="text-foreground print:text-black">{formatINR(countedCash)}</span>
                </div>
                <div className="border-t border-border/60 pt-2 flex justify-between items-center">
                  <span className="font-semibold">Variance / Discrepancy</span>
                  <span
                    className={`font-bold px-2 py-0.5 rounded text-xs ${
                      variance === 0
                        ? 'text-status-success bg-status-success/10'
                        : variance > 0
                        ? 'text-blue-400 bg-blue-500/10'
                        : 'text-status-error bg-status-error/10'
                    }`}
                  >
                    {variance === 0
                      ? '₹0 (BALANCED)'
                      : variance > 0
                      ? `+${formatINR(variance)} (SURPLUS)`
                      : `${formatINR(variance)} (SHORTAGE)`}
                  </span>
                </div>
                {closingRecord?.varianceNotes && (
                  <div className="p-2.5 rounded-lg bg-surface-subtle border border-border/60 text-[11px] space-y-1">
                    <span className="text-foreground-subtle font-semibold block">Discrepancy Explanation Note:</span>
                    <p className="italic text-foreground">{closingRecord.varianceNotes}</p>
                  </div>
                )}
              </div>
            </div>

            {/* Section 4: Operational Warnings & Exceptions */}
            {(summary.unresolved.activeSessionsCount > 0 || summary.unresolved.unpaidOrdersCount > 0 || summary.unpaid.total > 0) && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400 space-y-1.5 print:border-black print:text-black">
                <div className="flex items-center gap-1.5 font-bold text-[11px]">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Unresolved Operational Items on Record</span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-[10px]">
                  <div>Active Sessions: <strong>{summary.unresolved.activeSessionsCount}</strong></div>
                  <div>Unpaid Orders: <strong>{summary.unresolved.unpaidOrdersCount}</strong></div>
                  <div>Unpaid Tab Amount: <strong>{formatINR(summary.unpaid.total)}</strong></div>
                </div>
              </div>
            )}

            {/* Section 5: Durable Audit Sign-off Lines */}
            <div className="pt-6 border-t border-border/60 print:border-black grid grid-cols-2 gap-8 text-[11px]">
              <div className="space-y-8">
                <div className="text-foreground-subtle print:text-gray-600">
                  Staff Attendant Sign-Off:
                </div>
                <div className="border-b border-border/80 print:border-black pb-1">
                  Signature & Date
                </div>
              </div>
              <div className="space-y-8">
                <div className="text-foreground-subtle print:text-gray-600">
                  Manager / Owner Verification:
                </div>
                <div className="border-b border-border/80 print:border-black pb-1">
                  Signature & Date
                </div>
              </div>
            </div>

            {/* Footer Notice */}
            <div className="text-center text-[10px] text-foreground-subtle print:text-gray-600 pt-2">
              Generated via {ARENAOS_BUSINESS_INFO.name} Business Control Center • Authoritative Server Record • Timezone: Asia/Kolkata
            </div>
          </div>
        </div>

        {/* Modal Bottom Controls */}
        <div className="p-4 border-t border-border/60 bg-surface-subtle flex items-center justify-between print:hidden">
          <div className="text-xs text-foreground-subtle">
            Printable for standard physical A4 or 80mm cash drawer archive.
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={onClose} className="text-xs">
              Close
            </Button>
            <Button variant="primary" size="sm" onClick={handlePrint} className="text-xs gap-1.5 font-semibold">
              <Printer className="w-3.5 h-3.5" />
              <span>Print Audit Slip</span>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
