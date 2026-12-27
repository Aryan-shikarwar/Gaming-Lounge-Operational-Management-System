import React, { useEffect, useState, useCallback } from 'react';
import {
  Download,
  IndianRupee,
  RefreshCw,
  TrendingUp,
  AlertTriangle,
  Users,
  UtensilsCrossed,
  Gamepad2,
  Scale,
  Info
} from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import {
  fetchBusinessAnalyticsReport,
  exportAnalyticsToCSV,
  getLoungeBusinessDate,
  type BusinessAnalyticsReport
} from '../../services/adminService';
import { formatINR } from '../../lib/utils';

type DatePreset = 'today' | '7days' | '30days' | 'custom';

function getPastDateString(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export const AdminAnalyticsPage: React.FC = () => {
  const currentBusinessDate = getLoungeBusinessDate();

  const [datePreset, setDatePreset] = useState<DatePreset>('7days');
  const [startDate, setStartDate] = useState<string>(getPastDateString(6));
  const [endDate, setEndDate] = useState<string>(currentBusinessDate);
  const [report, setReport] = useState<BusinessAnalyticsReport | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<'trends' | 'payments' | 'food' | 'closings'>('trends');

  const loadReport = useCallback(async (start: string, end: string) => {
    setIsLoading(true);
    try {
      const data = await fetchBusinessAnalyticsReport(start, end);
      setReport(data);
    } catch {
      // Safe fallback returned with isAvailable = false
    } finally {
      setIsLoading(false);
    }
  }, []);

  const handlePresetChange = (preset: DatePreset) => {
    setDatePreset(preset);
    let newStart = startDate;
    const newEnd = currentBusinessDate;

    if (preset === 'today') {
      newStart = currentBusinessDate;
    } else if (preset === '7days') {
      newStart = getPastDateString(6);
    } else if (preset === '30days') {
      newStart = getPastDateString(29);
    }

    if (preset !== 'custom') {
      setStartDate(newStart);
      setEndDate(newEnd);
      loadReport(newStart, newEnd);
    }
  };

  const handleCustomApply = () => {
    if (startDate > endDate) {
      alert('Start date cannot be after end date.');
      return;
    }
    loadReport(startDate, endDate);
  };

  const handleExportCSV = () => {
    if (!report) return;
    const csvString = exportAnalyticsToCSV(report);
    const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `arenaos_business_analytics_${report.startDate}_to_${report.endDate}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    let isMounted = true;
    fetchBusinessAnalyticsReport(startDate, endDate).then((data) => {
      if (isMounted) {
        setReport(data);
        setIsLoading(false);
      }
    });
    return () => {
      isMounted = false;
    };
  }, [startDate, endDate]);

  const maxDailyRevenue = report?.revenueTrends && report.revenueTrends.length > 0
    ? Math.max(...report.revenueTrends.map((d) => d.totalSales), 1)
    : 1;

  const totalTenderRevenue = (report?.summary.totalRevenue || 0);
  const cashShare = totalTenderRevenue > 0 ? Math.round(((report?.summary.cashRevenue || 0) / totalTenderRevenue) * 100) : 0;
  const upiShare = totalTenderRevenue > 0 ? Math.round(((report?.summary.upiRevenue || 0) / totalTenderRevenue) * 100) : 0;
  const cardShare = totalTenderRevenue > 0 ? Math.round(((report?.summary.cardRevenue || 0) / totalTenderRevenue) * 100) : 0;
  const onlineShare = totalTenderRevenue > 0 ? Math.round(((report?.summary.onlineRevenue || 0) / totalTenderRevenue) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/60 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-mono uppercase tracking-widest text-brand-cyan font-semibold">
              EXECUTIVE INTELLIGENCE
            </span>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-brand-cyan/10 text-brand-cyan border border-brand-cyan/30 font-mono">
              IST Timezone
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold font-heading text-foreground mt-0.5">
            Business & Revenue Analytics
          </h1>
          <p className="text-xs text-foreground-subtle mt-1 font-mono">
            Reporting Period: <strong className="text-foreground">{startDate}</strong> to <strong className="text-foreground">{endDate}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="outline"
            size="sm"
            onClick={() => loadReport(startDate, endDate)}
            disabled={isLoading}
            className="text-xs gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>{isLoading ? 'Loading...' : 'Refresh'}</span>
          </Button>

          <Button
            variant="primary"
            size="sm"
            onClick={handleExportCSV}
            disabled={!report || isLoading}
            className="text-xs gap-1.5 font-semibold"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV Report</span>
          </Button>
        </div>
      </div>

      {/* Date Filter Bar */}
      <Card variant="interactive" className="p-4 bg-surface/80">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-1.5 flex-wrap">
            <Button
              variant={datePreset === 'today' ? 'primary' : 'outline'}
              size="sm"
              onClick={() => handlePresetChange('today')}
              className="text-xs py-1 px-3"
            >
              Today
            </Button>
            <Button
              variant={datePreset === '7days' ? 'primary' : 'outline'}
              size="sm"
              onClick={() => handlePresetChange('7days')}
              className="text-xs py-1 px-3"
            >
              Last 7 Days
            </Button>
            <Button
              variant={datePreset === '30days' ? 'primary' : 'outline'}
              size="sm"
              onClick={() => handlePresetChange('30days')}
              className="text-xs py-1 px-3"
            >
              Last 30 Days
            </Button>
            <Button
              variant={datePreset === 'custom' ? 'primary' : 'outline'}
              size="sm"
              onClick={() => setDatePreset('custom')}
              className="text-xs py-1 px-3"
            >
              Custom Range
            </Button>
          </div>

          {datePreset === 'custom' && (
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1 text-xs">
                <span className="text-foreground-subtle">From:</span>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="bg-surface border border-border/80 rounded-lg px-2.5 py-1 text-xs text-foreground font-mono focus:outline-none focus:ring-1 focus:ring-brand-cyan"
                />
              </div>
              <div className="flex items-center gap-1 text-xs">
                <span className="text-foreground-subtle">To:</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="bg-surface border border-border/80 rounded-lg px-2.5 py-1 text-xs text-foreground font-mono focus:outline-none focus:ring-1 focus:ring-brand-cyan"
                />
              </div>
              <Button
                variant="primary"
                size="sm"
                onClick={handleCustomApply}
                className="text-xs py-1 px-3"
              >
                Apply
              </Button>
            </div>
          )}
        </div>
      </Card>

      {/* Offline / Error Banner */}
      {report && !report.isAvailable && !isLoading && (
        <div className="p-4 rounded-2xl bg-status-warning/10 border border-status-warning/30 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-status-warning font-medium">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Database Analytics Offline: {report.errorMessage || 'RPC invocation failed.'}</span>
          </div>
          <Button variant="outline" size="sm" onClick={() => loadReport(startDate, endDate)} className="text-xs">
            Retry
          </Button>
        </div>
      )}

      {/* KPI Cards Row (Summary Totals) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: Gross Settled Revenue */}
        <Card variant="interactive" className="p-5 space-y-2">
          <div className="flex items-center justify-between text-foreground-subtle">
            <span className="text-xs font-mono uppercase tracking-wider">Settled Gross Revenue</span>
            <IndianRupee className="w-4 h-4 text-status-success" />
          </div>
          <div className="text-2xl sm:text-3xl font-bold font-mono text-status-success">
            {report ? formatINR(report.summary.totalRevenue) : '—'}
          </div>
          <div className="text-[11px] text-foreground-subtle flex items-center justify-between">
            <span>{report?.summary.transactionCount || 0} Transactions</span>
            <span className="text-brand-cyan font-mono">Paid Only</span>
          </div>
        </Card>

        {/* KPI 2: Gaming Revenue */}
        <Card variant="interactive" className="p-5 space-y-2">
          <div className="flex items-center justify-between text-foreground-subtle">
            <span className="text-xs font-mono uppercase tracking-wider">Gaming Console Sales</span>
            <Gamepad2 className="w-4 h-4 text-brand-primary" />
          </div>
          <div className="text-2xl sm:text-3xl font-bold font-mono text-foreground">
            {report ? formatINR(report.summary.gamingRevenue) : '—'}
          </div>
          <div className="text-[11px] text-foreground-subtle flex items-center justify-between">
            <span>Console Sessions</span>
            <span>{report && report.summary.totalRevenue > 0 ? `${Math.round((report.summary.gamingRevenue / report.summary.totalRevenue) * 100)}% of total` : '0%'}</span>
          </div>
        </Card>

        {/* KPI 3: Food & Snack Bar Revenue */}
        <Card variant="interactive" className="p-5 space-y-2">
          <div className="flex items-center justify-between text-foreground-subtle">
            <span className="text-xs font-mono uppercase tracking-wider">Snack Bar Revenue</span>
            <UtensilsCrossed className="w-4 h-4 text-brand-cyan" />
          </div>
          <div className="text-2xl sm:text-3xl font-bold font-mono text-foreground">
            {report ? formatINR(report.summary.foodRevenue) : '—'}
          </div>
          <div className="text-[11px] text-foreground-subtle flex items-center justify-between">
            <span>Kitchen & Food</span>
            <span>{report && report.summary.totalRevenue > 0 ? `${Math.round((report.summary.foodRevenue / report.summary.totalRevenue) * 100)}% of total` : '0%'}</span>
          </div>
        </Card>

        {/* KPI 4: Patron Retention & Completion */}
        <Card variant="interactive" className="p-5 space-y-2">
          <div className="flex items-center justify-between text-foreground-subtle">
            <span className="text-xs font-mono uppercase tracking-wider">Patron Retention</span>
            <Users className="w-4 h-4 text-brand-cyan" />
          </div>
          <div className="text-2xl sm:text-3xl font-bold font-mono text-foreground">
            {report ? `${report.retention.repeatRate}%` : '—'}
          </div>
          <div className="text-[11px] text-foreground-subtle flex items-center justify-between">
            <span>{report?.retention.repeatPatrons || 0} Repeat / {report?.retention.uniquePatrons || 0} Patrons</span>
            <span className="text-status-success">{report?.bookings.cancellationRate || 0}% Canc. Rate</span>
          </div>
        </Card>
      </div>

      {/* Analytics Tabs Navigation */}
      <div className="flex items-center gap-2 border-b border-border/60 pb-2 overflow-x-auto scrollbar-none">
        <Button
          variant={activeTab === 'trends' ? 'primary' : 'outline'}
          size="sm"
          onClick={() => setActiveTab('trends')}
          className="text-xs gap-1.5"
        >
          <TrendingUp className="w-3.5 h-3.5" />
          <span>Daily Revenue Trends</span>
        </Button>
        <Button
          variant={activeTab === 'payments' ? 'primary' : 'outline'}
          size="sm"
          onClick={() => setActiveTab('payments')}
          className="text-xs gap-1.5"
        >
          <IndianRupee className="w-3.5 h-3.5" />
          <span>Payment Tender Split</span>
        </Button>
        <Button
          variant={activeTab === 'food' ? 'primary' : 'outline'}
          size="sm"
          onClick={() => setActiveTab('food')}
          className="text-xs gap-1.5"
        >
          <UtensilsCrossed className="w-3.5 h-3.5" />
          <span>Popular Food Items</span>
        </Button>
        <Button
          variant={activeTab === 'closings' ? 'primary' : 'outline'}
          size="sm"
          onClick={() => setActiveTab('closings')}
          className="text-xs gap-1.5"
        >
          <Scale className="w-3.5 h-3.5" />
          <span>Daily Closing History</span>
        </Button>
      </div>

      {/* TAB 1: Daily Revenue Trends */}
      {activeTab === 'trends' && (
        <Card variant="interactive" className="p-6 space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-foreground">Daily Revenue Performance</h3>
              <p className="text-xs text-foreground-subtle">Aggregated sales by business date in Indian Standard Time (IST).</p>
            </div>
            <Badge variant="cyan" className="font-mono text-xs">
              {report?.revenueTrends.length || 0} Active Days
            </Badge>
          </div>

          {/* Visual Daily Revenue Chart */}
          {report?.revenueTrends && report.revenueTrends.length > 0 ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-surface border border-border/60 space-y-3">
                <div className="text-xs font-mono uppercase text-foreground-subtle font-semibold">
                  Revenue Intensity (Relative Daily Peak)
                </div>
                <div className="grid grid-cols-1 gap-2.5">
                  {report.revenueTrends.map((d) => {
                    const widthPercent = Math.max(Math.round((d.totalSales / maxDailyRevenue) * 100), 2);
                    return (
                      <div key={d.date} className="space-y-1">
                        <div className="flex items-center justify-between text-xs font-mono">
                          <span className="font-bold text-foreground">{d.date}</span>
                          <span className="text-status-success font-semibold">{formatINR(d.totalSales)} ({d.txCount} tx)</span>
                        </div>
                        <div className="w-full bg-surface-subtle h-3 rounded-full overflow-hidden flex border border-border/40">
                          <div
                            className="bg-brand-cyan h-full transition-all duration-300"
                            style={{ width: `${widthPercent}%` }}
                            title={`Daily Sales: ${formatINR(d.totalSales)}`}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Detailed Breakdown Table */}
              <div className="overflow-x-auto rounded-xl border border-border/60">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-surface-subtle text-foreground-subtle font-mono uppercase border-b border-border/60">
                    <tr>
                      <th className="p-3">Date (IST)</th>
                      <th className="p-3 text-right">Total Revenue</th>
                      <th className="p-3 text-right">Gaming Sales</th>
                      <th className="p-3 text-right">Food Sales</th>
                      <th className="p-3 text-right">Cash</th>
                      <th className="p-3 text-right">UPI QR</th>
                      <th className="p-3 text-right">Card</th>
                      <th className="p-3 text-right">Online</th>
                      <th className="p-3 text-right">Transactions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/40 font-mono">
                    {report.revenueTrends.map((d) => (
                      <tr key={d.date} className="hover:bg-surface-subtle/50 transition-colors">
                        <td className="p-3 font-bold text-foreground">{d.date}</td>
                        <td className="p-3 text-right font-bold text-status-success">{formatINR(d.totalSales)}</td>
                        <td className="p-3 text-right text-foreground">{formatINR(d.gamingSales)}</td>
                        <td className="p-3 text-right text-foreground">{formatINR(d.foodSales)}</td>
                        <td className="p-3 text-right text-foreground-subtle">{formatINR(d.cashSales)}</td>
                        <td className="p-3 text-right text-foreground-subtle">{formatINR(d.upiSales)}</td>
                        <td className="p-3 text-right text-foreground-subtle">{formatINR(d.cardSales)}</td>
                        <td className="p-3 text-right text-foreground-subtle">{formatINR(d.onlineSales)}</td>
                        <td className="p-3 text-right text-foreground">{d.txCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="p-8 rounded-xl bg-surface-subtle border border-border/40 text-center text-xs text-foreground-subtle">
              No revenue transactions recorded in the selected date range.
            </div>
          )}
        </Card>
      )}

      {/* TAB 2: Payment Tender Split */}
      {activeTab === 'payments' && (
        <Card variant="interactive" className="p-6 space-y-6">
          <div>
            <h3 className="text-base font-bold text-foreground">Payment Method Tender Distribution</h3>
            <p className="text-xs text-foreground-subtle">Reconciled breakdown across Cash, Counter UPI QR, POS Card Terminal, and Razorpay Online Gateway.</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl bg-surface border border-border/60 space-y-2">
              <div className="flex items-center justify-between text-xs font-mono text-foreground-subtle">
                <span>CASH TENDER</span>
                <span className="font-bold text-foreground">{cashShare}%</span>
              </div>
              <div className="text-2xl font-bold font-mono text-status-success">
                {formatINR(report?.summary.cashRevenue || 0)}
              </div>
              <div className="w-full bg-surface-subtle h-2 rounded-full overflow-hidden">
                <div className="bg-status-success h-full" style={{ width: `${cashShare}%` }} />
              </div>
            </div>

            <div className="p-4 rounded-xl bg-surface border border-border/60 space-y-2">
              <div className="flex items-center justify-between text-xs font-mono text-foreground-subtle">
                <span>COUNTER UPI QR</span>
                <span className="font-bold text-foreground">{upiShare}%</span>
              </div>
              <div className="text-2xl font-bold font-mono text-brand-cyan">
                {formatINR(report?.summary.upiRevenue || 0)}
              </div>
              <div className="w-full bg-surface-subtle h-2 rounded-full overflow-hidden">
                <div className="bg-brand-cyan h-full" style={{ width: `${upiShare}%` }} />
              </div>
            </div>

            <div className="p-4 rounded-xl bg-surface border border-border/60 space-y-2">
              <div className="flex items-center justify-between text-xs font-mono text-foreground-subtle">
                <span>CARD TERMINAL</span>
                <span className="font-bold text-foreground">{cardShare}%</span>
              </div>
              <div className="text-2xl font-bold font-mono text-brand-primary">
                {formatINR(report?.summary.cardRevenue || 0)}
              </div>
              <div className="w-full bg-surface-subtle h-2 rounded-full overflow-hidden">
                <div className="bg-brand-primary h-full" style={{ width: `${cardShare}%` }} />
              </div>
            </div>

            <div className="p-4 rounded-xl bg-surface border border-border/60 space-y-2">
              <div className="flex items-center justify-between text-xs font-mono text-foreground-subtle">
                <span>ONLINE GATEWAY</span>
                <span className="font-bold text-foreground">{onlineShare}%</span>
              </div>
              <div className="text-2xl font-bold font-mono text-foreground">
                {formatINR(report?.summary.onlineRevenue || 0)}
              </div>
              <div className="w-full bg-surface-subtle h-2 rounded-full overflow-hidden">
                <div className="bg-foreground-subtle h-full" style={{ width: `${onlineShare}%` }} />
              </div>
            </div>
          </div>
        </Card>
      )}

      {/* TAB 3: Popular Food Items */}
      {activeTab === 'food' && (
        <Card variant="interactive" className="p-6 space-y-5">
          <div>
            <h3 className="text-base font-bold text-foreground">Popular Snack Bar & Kitchen Items</h3>
            <p className="text-xs text-foreground-subtle">Item-level volume and revenue ranking for the selected period.</p>
          </div>

          {report?.popularFood && report.popularFood.length > 0 ? (
            <div className="overflow-x-auto rounded-xl border border-border/60">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-surface-subtle text-foreground-subtle font-mono uppercase border-b border-border/60">
                  <tr>
                    <th className="p-3">Rank</th>
                    <th className="p-3">Item Name</th>
                    <th className="p-3 text-right">Quantity Sold</th>
                    <th className="p-3 text-right">Revenue Generated</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40 font-mono">
                  {report.popularFood.map((item, idx) => (
                    <tr key={item.name} className="hover:bg-surface-subtle/50 transition-colors">
                      <td className="p-3 font-bold text-brand-cyan">#{idx + 1}</td>
                      <td className="p-3 font-bold text-foreground font-sans">{item.name}</td>
                      <td className="p-3 text-right text-foreground">{item.quantitySold} units</td>
                      <td className="p-3 text-right font-bold text-status-success">{formatINR(item.totalRevenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-8 rounded-xl bg-surface-subtle border border-border/40 text-center text-xs text-foreground-subtle">
              No food items sold during this period.
            </div>
          )}
        </Card>
      )}

      {/* TAB 4: Daily Closings History */}
      {activeTab === 'closings' && (
        <Card variant="interactive" className="p-6 space-y-5">
          <div>
            <h3 className="text-base font-bold text-foreground">Daily Shift Closings & Cash Reconciliation Ledger</h3>
            <p className="text-xs text-foreground-subtle">Historical audit trail of register balancing, float, and variance reports.</p>
          </div>

          {report?.closingsHistory && report.closingsHistory.length > 0 ? (
            <div className="overflow-x-auto rounded-xl border border-border/60">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-surface-subtle text-foreground-subtle font-mono uppercase border-b border-border/60">
                  <tr>
                    <th className="p-3">Business Date</th>
                    <th className="p-3">Status</th>
                    <th className="p-3 text-right">Total Sales</th>
                    <th className="p-3 text-right">Opening Float</th>
                    <th className="p-3 text-right">Expected Cash</th>
                    <th className="p-3 text-right">Counted Cash</th>
                    <th className="p-3 text-right">Variance</th>
                    <th className="p-3">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40 font-mono">
                  {report.closingsHistory.map((c) => (
                    <tr key={c.businessDate} className="hover:bg-surface-subtle/50 transition-colors">
                      <td className="p-3 font-bold text-foreground">{c.businessDate}</td>
                      <td className="p-3">
                        <Badge variant={c.status === 'closed' ? 'success' : 'cyan'} className="text-[10px] py-0 font-mono uppercase">
                          {c.status}
                        </Badge>
                      </td>
                      <td className="p-3 text-right text-foreground font-bold">{formatINR(c.totalSales)}</td>
                      <td className="p-3 text-right text-foreground-subtle">{formatINR(c.openingFloat)}</td>
                      <td className="p-3 text-right text-foreground-subtle">{formatINR(c.expectedCash)}</td>
                      <td className="p-3 text-right text-foreground">{c.countedCash !== null && c.countedCash !== undefined ? formatINR(c.countedCash) : '—'}</td>
                      <td className={`p-3 text-right font-bold ${c.cashVariance && c.cashVariance !== 0 ? 'text-status-error' : 'text-status-success'}`}>
                        {c.cashVariance !== null && c.cashVariance !== undefined ? formatINR(c.cashVariance) : '₹0'}
                      </td>
                      <td className="p-3 text-foreground-subtle font-sans">{c.varianceNotes || 'Balanced cleanly'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-8 rounded-xl bg-surface-subtle border border-border/40 text-center text-xs text-foreground-subtle">
              No daily closing sessions recorded in this period.
            </div>
          )}
        </Card>
      )}

      {/* Methodology, Definitions & Data Limitations Accordion */}
      <Card variant="interactive" className="p-5 bg-surface/60 border-border/60 space-y-3">
        <div className="flex items-center gap-2 text-foreground font-bold text-xs uppercase tracking-wider font-mono">
          <Info className="w-4 h-4 text-brand-cyan" />
          <span>Metric Definitions & Data Integrity Guarantees</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-foreground-subtle leading-relaxed">
          <div>
            <strong className="text-foreground">Revenue Partition & Zero Double-Counting:</strong>
            <p className="mt-0.5">
              Settled gross revenue is derived strictly from transactions with status <code>paid</code> in <code>public.payments</code>.
              For combo bookings, food amount embedded in total booking price is subtracted from gaming sales and allocated to snack bar revenue.
            </p>
          </div>
          <div>
            <strong className="text-foreground">IST Midnight Boundaries:</strong>
            <p className="mt-0.5">
              All transactions are grouped according to Indian Standard Time (<code>Asia/Kolkata</code>) using <code>timezone(&apos;Asia/Kolkata&apos;, created_at)::DATE</code> to prevent late-evening sessions from spilling across calendar dates.
            </p>
          </div>
          <div>
            <strong className="text-foreground">Patron Retention Definition:</strong>
            <p className="mt-0.5">
              Retention rate is calculated strictly from completed reservations with verifiable customer identities. Walk-in guests without telephone numbers are not counted in the repeat retention denominator to avoid data skew.
            </p>
          </div>
          <div>
            <strong className="text-foreground">RFC 4180 CSV Export:</strong>
            <p className="mt-0.5">
              Exported CSV reports include UTF-8 BOM encoding for complete Microsoft Excel compatibility, strict column header alignment, and quote-escaped strings for special characters.
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
};
