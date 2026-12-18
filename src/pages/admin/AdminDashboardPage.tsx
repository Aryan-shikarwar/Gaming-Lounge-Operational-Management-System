import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Monitor,
  CalendarCheck,
  IndianRupee,
  ChefHat,
  AlertTriangle,
  ArrowRight,
  RefreshCw,
  QrCode,
  BarChart3,
  AlertCircle,
  ShoppingCart,
  Scale,
  ExternalLink
} from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import {
  fetchOwnerDashboardMetrics,
  fetchAdminStations,
  fetchKitchenOrders,
  fetchActiveSessions,
  getLoungeBusinessDate,
  type OwnerDashboardMetrics,
  type AdminStationItem,
  type KitchenOrderItem,
  type ActiveSessionItem
} from '../../services/adminService';
import { formatINR } from '../../lib/utils';

export const AdminDashboardPage: React.FC = () => {
  const currentBusinessDate = getLoungeBusinessDate();

  const [metrics, setMetrics] = useState<OwnerDashboardMetrics | null>(null);
  const [stations, setStations] = useState<AdminStationItem[]>([]);
  const [stationsLoaded, setStationsLoaded] = useState(false);
  const [kitchenOrders, setKitchenOrders] = useState<KitchenOrderItem[]>([]);
  const [activeSessions, setActiveSessions] = useState<ActiveSessionItem[]>([]);
  const [sessionsLoaded, setSessionsLoaded] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lastRefreshed, setLastRefreshed] = useState<Date>(() => new Date());

  const loadMetrics = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    setStationsLoaded(false);
    setSessionsLoaded(false);
    const results = await Promise.allSettled([
      fetchOwnerDashboardMetrics(currentBusinessDate),
      fetchAdminStations(),
      fetchKitchenOrders(),
      fetchActiveSessions()
    ]);
    const [metricsResult, stationsResult, kitchenResult, sessionsResult] = results;
    const errors: string[] = [];

    if (metricsResult.status === 'fulfilled') {
      setMetrics(metricsResult.value);
    } else {
      setMetrics(null);
      errors.push(metricsResult.reason instanceof Error ? metricsResult.reason.message : 'Owner metrics could not be loaded.');
    }

    if (stationsResult.status === 'fulfilled') {
      setStations(stationsResult.value);
      setStationsLoaded(true);
    } else {
      setStations([]);
      errors.push(stationsResult.reason instanceof Error ? stationsResult.reason.message : 'Station inventory could not be loaded.');
    }

    if (kitchenResult.status === 'fulfilled') {
      setKitchenOrders(kitchenResult.value);
    } else {
      setKitchenOrders([]);
      errors.push(kitchenResult.reason instanceof Error ? kitchenResult.reason.message : 'Kitchen orders could not be loaded.');
    }

    if (sessionsResult.status === 'fulfilled') {
      setActiveSessions(sessionsResult.value);
      setSessionsLoaded(true);
    } else {
      setActiveSessions([]);
      errors.push(sessionsResult.reason instanceof Error ? sessionsResult.reason.message : 'Active sessions could not be loaded.');
    }

    setLoadError(errors.length > 0 ? errors.join(' ') : null);
    setLastRefreshed(new Date());
    setIsLoading(false);
  }, [currentBusinessDate]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadMetrics();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadMetrics]);

  // Derived metrics and display values
  const availableStationsCount = stations.filter((s) => s.status === 'available' && s.isActive).length;
  const maintenanceStationsCount = stations.filter((s) => s.status === 'maintenance' || !s.isActive).length;
  const totalCategorySales = (metrics?.revenue.gamingSales || 0) + (metrics?.revenue.foodSales || 0);
  const gamingPercent = totalCategorySales > 0
    ? Math.round(((metrics?.revenue.gamingSales || 0) / totalCategorySales) * 100)
    : 50;
  const foodPercent = totalCategorySales > 0 ? 100 - gamingPercent : 50;

  return (
    <div className="space-y-6">
      {/* Top Header & Business Date Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/60 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-mono uppercase tracking-widest text-brand-cyan font-semibold">
              BUSINESS CONTROL CENTER
            </span>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-brand-cyan/10 text-brand-cyan border border-brand-cyan/30 font-mono">
              IST (Asia/Kolkata)
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold font-heading text-foreground mt-0.5">
            Owner & Operations Dashboard
          </h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-foreground-subtle mt-1 font-mono">
            <span>Operational Business Date: <strong className="text-foreground">{metrics?.businessDate || currentBusinessDate}</strong></span>
            <span>•</span>
            <span>Last Sync: {lastRefreshed.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="outline"
            size="sm"
            onClick={loadMetrics}
            disabled={isLoading}
            className="text-xs gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>{isLoading ? 'Refreshing...' : 'Refresh Feed'}</span>
          </Button>

          <Link to="/admin/analytics">
            <Button variant="outline" size="sm" className="text-xs gap-1.5 border-brand-cyan/40 text-brand-cyan hover:bg-brand-cyan/10">
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Revenue Analytics</span>
            </Button>
          </Link>

          <Link to="/staff/checkin">
            <Button variant="primary" size="sm" className="text-xs gap-1.5 font-semibold">
              <QrCode className="w-3.5 h-3.5" />
              <span>Counter Check-In</span>
            </Button>
          </Link>
        </div>
      </div>

      {/* Database Error / Offline Notice */}
      {metrics && !metrics.isAvailable && !isLoading && (
        <div className="p-4 rounded-2xl bg-status-warning/10 border border-status-warning/30 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-start gap-2.5 text-status-warning">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-foreground">Database Metrics Offline / Unreachable</p>
              <p className="text-foreground-subtle text-[11px] mt-0.5">
                {metrics.errorMessage || 'Live RPC function was not reached. Ensure Migration 15 is configured in your database.'}
              </p>
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={loadMetrics} className="text-xs">
            Retry Connection
          </Button>
        </div>
      )}

      {loadError && !isLoading && (
        <div role="alert" className="p-4 rounded-2xl bg-status-error/10 border border-status-error/30 text-xs">
          <p className="font-semibold text-status-error">Dashboard data could not be loaded</p>
          <p className="text-foreground-subtle mt-1">{loadError}</p>
        </div>
      )}

      {/* Unconfigured Bays Notice (Regression compatibility) */}
      {stationsLoaded && stations.length === 0 && !isLoading && (
        <div className="p-4 rounded-2xl bg-brand-cyan/5 border border-brand-cyan/20 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-brand-cyan font-medium">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>No stations registered. Physical station inventory is currently unconfigured.</span>
          </div>
          <Link to="/admin/stations">
            <Button variant="primary" size="sm" className="text-xs">
              Configure Stations
            </Button>
          </Link>
        </div>
      )}

      {/* Operational Warnings Bar: Unpaid Floor Items or Cash Discrepancies */}
      {metrics && (metrics.unresolved.unpaidOrdersCount > 0 || metrics.unresolved.unpaidAmount > 0 || (metrics.closing.cashVariance !== null && metrics.closing.cashVariance !== 0)) && (
        <div className="p-4 rounded-2xl bg-status-error/10 border border-status-error/30 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5 text-status-error font-medium">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>
              Floor Attention Required: {metrics.unresolved.unpaidOrdersCount} unpaid order(s) ({formatINR(metrics.unresolved.unpaidAmount)})
              {metrics.closing.cashVariance !== null && metrics.closing.cashVariance !== undefined && metrics.closing.cashVariance !== 0 && (
                <> • Cash Discrepancy: {formatINR(metrics.closing.cashVariance)}</>
              )}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Link to="/admin/pos">
              <Button variant="outline" size="sm" className="text-xs border-status-error/40 text-status-error hover:bg-status-error/10">
                Counter POS
              </Button>
            </Link>
            <Link to="/admin/closing">
              <Button variant="outline" size="sm" className="text-xs border-status-error/40 text-status-error hover:bg-status-error/10">
                Daily Closing
              </Button>
            </Link>
          </div>
        </div>
      )}

      {/* Top Row: 4 Authoritative KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: Settled Revenue */}
        <Link to="/admin/closing" className="block group">
          <Card variant="interactive" className="p-5 space-y-2 h-full group-hover:border-status-success/50 transition-colors">
            <div className="flex items-center justify-between text-foreground-subtle">
              <span className="text-xs font-mono uppercase tracking-wider">Settled Revenue</span>
              <IndianRupee className="w-4 h-4 text-status-success" />
            </div>
            <div className="text-2xl sm:text-3xl font-bold font-mono text-status-success">
              {metrics && !metrics.isAvailable
                ? '—'
                : metrics
                ? formatINR(metrics.revenue.totalSales)
                : '—'}
            </div>
            <div className="text-[11px] text-foreground-subtle flex items-center justify-between">
              <span>
                {metrics?.isAvailable
                  ? `${metrics.revenue.transactionCount} Transactions`
                  : 'Metrics Offline'}
              </span>
              <Badge
                variant={!metrics?.isAvailable ? 'muted' : metrics.closing.status === 'closed' ? 'success' : 'cyan'}
                className="text-[9px] py-0 px-1 font-mono uppercase"
              >
                {!metrics?.isAvailable ? 'Offline' : metrics.closing.status === 'closed' ? 'Closed' : 'Paid Only'}
              </Badge>
            </div>
          </Card>
        </Link>

        {/* KPI 2: Today's Bookings & Status Breakdown */}
        <Link to="/admin/bookings" className="block group">
          <Card variant="interactive" className="p-5 space-y-2 h-full group-hover:border-brand-primary/50 transition-colors">
            <div className="flex items-center justify-between text-foreground-subtle">
              <span className="text-xs font-mono uppercase tracking-wider">Today&apos;s Bookings</span>
              <CalendarCheck className="w-4 h-4 text-brand-primary" />
            </div>
            <div className="text-2xl sm:text-3xl font-bold font-mono text-foreground">
              {metrics && !metrics.isAvailable ? '—' : metrics ? metrics.bookings.total : 0}
            </div>
            <div className="text-[11px] text-foreground-subtle flex items-center gap-1.5 flex-wrap">
              {metrics && !metrics.isAvailable ? (
                <span className="text-status-warning">Data Unreachable</span>
              ) : (
                <>
                  <span className="text-brand-cyan">{metrics?.bookings.checkedIn || 0} Active</span>
                  <span>•</span>
                  <span className="text-status-success">{metrics?.bookings.completed || 0} Done</span>
                  <span>•</span>
                  <span className="text-foreground-subtle">{metrics?.bookings.cancelled || 0} Canc.</span>
                </>
              )}
            </div>
          </Card>
        </Link>

        {/* KPI 3: Physical Station Occupancy & Active Sessions */}
        <Link to="/admin/stations" className="block group">
          <Card variant="interactive" className="p-5 space-y-2 h-full group-hover:border-brand-cyan/50 transition-colors">
            <div className="flex items-center justify-between text-foreground-subtle">
              <span className="text-xs font-mono uppercase tracking-wider">Station Occupancy</span>
              <Monitor className="w-4 h-4 text-brand-cyan" />
            </div>
            <div className="text-2xl sm:text-3xl font-bold font-mono text-foreground">
              {metrics && metrics.isAvailable
                ? metrics.stations.total > 0
                  ? `${metrics.stations.occupancyRate}%`
                  : 'Not configured'
                : stations.length > 0
                ? `${stations.length} Bays`
                : stationsLoaded
                ? 'Not configured'
                : '—'}
            </div>
            <div className="text-[11px] text-foreground-subtle flex items-center justify-between">
              <span>
                {metrics?.isAvailable
                  ? metrics.stations.available
                  : stationsLoaded ? availableStationsCount : '—'} Available
              </span>
              {activeSessions.length > 0 ? (
                <span className="text-brand-cyan font-semibold">{activeSessions.length} In Session</span>
              ) : maintenanceStationsCount > 0 ? (
                <span className="text-status-warning">{maintenanceStationsCount} Maint/Offline</span>
              ) : (
                <span>{sessionsLoaded ? '0 In Session' : 'Session data unavailable'}</span>
              )}
            </div>
          </Card>
        </Link>

        {/* KPI 4: Snack Bar & Daily Closing Status */}
        <Link to="/admin/closing" className="block group">
          <Card variant="interactive" className="p-5 space-y-2 h-full group-hover:border-brand-cyan/50 transition-colors">
            <div className="flex items-center justify-between text-foreground-subtle">
              <span className="text-xs font-mono uppercase tracking-wider">Register Status</span>
              <Scale className="w-4 h-4 text-brand-cyan" />
            </div>
            <div className="text-2xl sm:text-3xl font-bold font-mono capitalize text-foreground">
              {metrics?.closing.status === 'closed' ? 'Closed' : 'Active'}
            </div>
            <div className="text-[11px] text-foreground-subtle flex items-center justify-between">
              <span>{kitchenOrders.length > 0 ? `${kitchenOrders.length} in kitchen` : 'Kitchen standby'}</span>
              <Badge
                variant={metrics?.closing.status === 'closed' ? 'success' : 'cyan'}
                className="text-[9px] py-0 px-1 font-mono uppercase"
              >
                {metrics?.closing.status === 'closed' ? 'Closed' : 'In Progress'}
              </Badge>
            </div>
          </Card>
        </Link>
      </div>

      {/* Middle Section: Revenue Split & Station Fleet Health */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Gaming vs Food Sales Breakdown Card */}
        <Card variant="interactive" className="p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-status-success/10 border border-status-success/30 text-status-success flex items-center justify-center">
                <IndianRupee className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-foreground">Category Revenue Split</h3>
                <p className="text-xs text-foreground-subtle">Authoritative partition between gaming consoles and snack bar.</p>
              </div>
            </div>
            <Link to="/admin/analytics">
              <Button variant="outline" size="sm" className="text-xs gap-1">
                <span>Trends</span>
                <ArrowRight className="w-3 h-3" />
              </Button>
            </Link>
          </div>

          <div className="space-y-3">
            {/* Split Progress Bar */}
            <div className="w-full bg-surface-subtle h-3.5 rounded-full overflow-hidden flex border border-border/60">
              <div
                className="bg-brand-primary h-full transition-all duration-500"
                style={{ width: `${totalCategorySales > 0 ? gamingPercent : 50}%` }}
                title={`Gaming: ${gamingPercent}%`}
              />
              <div
                className="bg-brand-cyan h-full transition-all duration-500"
                style={{ width: `${totalCategorySales > 0 ? foodPercent : 50}%` }}
                title={`Food: ${foodPercent}%`}
              />
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="p-3 rounded-xl bg-surface border border-border/50">
                <div className="flex items-center gap-1.5 text-xs text-foreground-subtle">
                  <span className="w-2.5 h-2.5 rounded-full bg-brand-primary inline-block" />
                  <span>Gaming & Console Bays</span>
                </div>
                <div className="text-lg font-bold font-mono text-foreground mt-1">
                  {metrics && !metrics.isAvailable ? '—' : formatINR(metrics?.revenue.gamingSales || 0)}
                </div>
                <div className="text-[11px] text-foreground-subtle mt-0.5">
                  {metrics && !metrics.isAvailable
                    ? 'Metrics offline'
                    : totalCategorySales > 0
                    ? `${gamingPercent}% of gross sales`
                    : 'No revenue recorded'}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-surface border border-border/50">
                <div className="flex items-center gap-1.5 text-xs text-foreground-subtle">
                  <span className="w-2.5 h-2.5 rounded-full bg-brand-cyan inline-block" />
                  <span>Snack Bar & Chow</span>
                </div>
                <div className="text-lg font-bold font-mono text-foreground mt-1">
                  {metrics && !metrics.isAvailable ? '—' : formatINR(metrics?.revenue.foodSales || 0)}
                </div>
                <div className="text-[11px] text-foreground-subtle mt-0.5">
                  {metrics && !metrics.isAvailable
                    ? 'Metrics offline'
                    : totalCategorySales > 0
                    ? `${foodPercent}% of gross sales`
                    : 'No revenue recorded'}
                </div>
              </div>
            </div>
          </div>
        </Card>

        {/* Physical Station Fleet Health Card */}
        <Card variant="interactive" className="p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-brand-cyan/10 border border-brand-cyan/30 text-brand-cyan flex items-center justify-center">
                <Monitor className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-foreground">Station Fleet Status</h3>
                <p className="text-xs text-foreground-subtle">Real-time availability of PS5, PS4, and Pool tables.</p>
              </div>
            </div>
            <Link to="/admin/stations">
              <Button variant="outline" size="sm" className="text-xs gap-1">
                <span>Manage</span>
                <ArrowRight className="w-3 h-3" />
              </Button>
            </Link>
          </div>

          <div className="grid grid-cols-3 gap-2.5 text-center">
            <div className="p-3.5 rounded-xl bg-status-success/10 border border-status-success/30 font-mono">
              <div className="text-xs text-status-success uppercase font-semibold">Available</div>
              <div className="text-2xl font-bold text-foreground mt-1">
                {metrics?.isAvailable ? metrics.stations.available : stationsLoaded ? availableStationsCount : '—'}
              </div>
              <div className="text-[10px] text-foreground-subtle mt-0.5">Ready for walk-in</div>
            </div>

            <div className="p-3.5 rounded-xl bg-brand-cyan/10 border border-brand-cyan/30 font-mono">
              <div className="text-xs text-brand-cyan uppercase font-semibold">Occupied</div>
              <div className="text-2xl font-bold text-foreground mt-1">
                {metrics?.isAvailable ? metrics.stations.occupied : sessionsLoaded ? activeSessions.length : '—'}
              </div>
              <div className="text-[10px] text-foreground-subtle mt-0.5">Active sessions</div>
            </div>

            <div className="p-3.5 rounded-xl bg-status-warning/10 border border-status-warning/30 font-mono">
              <div className="text-xs text-status-warning uppercase font-semibold">Maint / Off</div>
              <div className="text-2xl font-bold text-foreground mt-1">
                {metrics?.isAvailable ? metrics.stations.maintenance : stationsLoaded ? maintenanceStationsCount : '—'}
              </div>
              <div className="text-[10px] text-foreground-subtle mt-0.5">Hardware hold</div>
            </div>
          </div>

          <div className="text-xs text-foreground-subtle flex items-center justify-between border-t border-border/40 pt-3">
            <span>
              Total registered bays:{' '}
              <strong>{metrics?.isAvailable ? metrics.stations.total : stationsLoaded ? stations.length : '—'}</strong>
            </span>
            <span>
              Floor utilization:{' '}
              <strong>
                {metrics?.isAvailable
                  ? metrics.stations.total > 0 ? `${metrics.stations.occupancyRate}%` : 'Not configured'
                  : '—'}
              </strong>
            </span>
          </div>
        </Card>
      </div>

      {/* Bottom Section: Live Feeds & Recent Activity (Bookings & Orders) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Recent Bookings Feed */}
        <Card variant="interactive" className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CalendarCheck className="w-4 h-4 text-brand-primary" />
              <h3 className="text-base font-bold text-foreground">Recent Reservations (Today)</h3>
            </div>
            <Link to="/admin/bookings">
              <span className="text-xs text-brand-cyan hover:underline flex items-center gap-1 font-mono">
                View All <ExternalLink className="w-3 h-3" />
              </span>
            </Link>
          </div>

          {metrics?.recentBookings && metrics.recentBookings.length > 0 ? (
            <div className="space-y-2.5">
              {metrics.recentBookings.map((b) => (
                <div
                  key={b.id}
                  className="p-3 rounded-xl bg-surface border border-border/50 flex items-center justify-between text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-foreground">{b.bookingCode}</span>
                      <Badge
                        variant={b.status === 'confirmed' ? 'cyan' : b.status === 'completed' ? 'success' : 'muted'}
                        className="text-[9px] py-0 px-1 font-mono uppercase"
                      >
                        {b.status}
                      </Badge>
                    </div>
                    <div className="text-foreground-subtle">
                      {b.guestName} • <span className="font-mono text-brand-cyan">{b.stationCode || b.categoryName}</span>
                    </div>
                  </div>
                  <div className="text-right font-mono">
                    <div className="font-bold text-foreground">{formatINR(b.totalAmount)}</div>
                    <div className="text-[10px] text-foreground-subtle">
                      {b.startTime ? new Date(b.startTime).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : 'Walk-in'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-8 rounded-xl bg-surface-subtle border border-border/40 text-center text-xs text-foreground-subtle space-y-1">
              <p className="font-medium text-foreground">No bookings recorded for this business date.</p>
              <p className="text-[11px]">Reservations made at the counter or online will populate here automatically.</p>
            </div>
          )}
        </Card>

        {/* Recent Kitchen / Snack Bar Orders Feed */}
        <Card variant="interactive" className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ChefHat className="w-4 h-4 text-brand-cyan" />
              <h3 className="text-base font-bold text-foreground">Recent Food & Snack Orders</h3>
            </div>
            <Link to="/admin/kitchen">
              <span className="text-xs text-brand-cyan hover:underline flex items-center gap-1 font-mono">
                Kitchen KDS <ExternalLink className="w-3 h-3" />
              </span>
            </Link>
          </div>

          {metrics?.recentOrders && metrics.recentOrders.length > 0 ? (
            <div className="space-y-2.5">
              {metrics.recentOrders.map((o) => (
                <div
                  key={o.id}
                  className="p-3 rounded-xl bg-surface border border-border/50 flex items-center justify-between text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-foreground">{o.orderCode}</span>
                      <Badge
                        variant={o.status === 'served' ? 'success' : o.status === 'preparing' ? 'cyan' : 'warning'}
                        className="text-[9px] py-0 px-1 font-mono uppercase"
                      >
                        {o.status}
                      </Badge>
                      <Badge
                        variant={o.paymentStatus === 'paid' ? 'success' : 'muted'}
                        className="text-[9px] py-0 px-1 font-mono uppercase"
                      >
                        {o.paymentStatus}
                      </Badge>
                    </div>
                    <div className="text-[11px] text-foreground-subtle font-mono">
                      Order Placed: {new Date(o.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })}
                    </div>
                  </div>
                  <div className="text-right font-mono">
                    <div className="font-bold text-foreground">{formatINR(o.totalAmount)}</div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-8 rounded-xl bg-surface-subtle border border-border/40 text-center text-xs text-foreground-subtle space-y-1">
              <p className="font-medium text-foreground">No snack bar orders recorded for this business date.</p>
              <p className="text-[11px]">Orders placed via Counter POS or Customer Portal will populate here automatically.</p>
            </div>
          )}
        </Card>
      </div>

      {/* Operational Quick Launcher Modules */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Link to="/admin/pos" className="block">
          <Card variant="interactive" className="p-4 hover:border-brand-primary/60 transition-all flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-brand-primary/10 text-brand-primary flex items-center justify-center shrink-0">
              <ShoppingCart className="w-4 h-4" />
            </div>
            <div>
              <div className="font-bold text-xs text-foreground">Counter POS</div>
              <div className="text-[10px] text-foreground-subtle">Walk-in billing</div>
            </div>
          </Card>
        </Link>

        <Link to="/admin/closing" className="block">
          <Card variant="interactive" className="p-4 hover:border-brand-cyan/60 transition-all flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-brand-cyan/10 text-brand-cyan flex items-center justify-center shrink-0">
              <Scale className="w-4 h-4" />
            </div>
            <div>
              <div className="font-bold text-xs text-foreground">Daily Closing</div>
              <div className="text-[10px] text-foreground-subtle">Shift handover</div>
            </div>
          </Card>
        </Link>

        <Link to="/admin/analytics" className="block">
          <Card variant="interactive" className="p-4 hover:border-brand-cyan/60 transition-all flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-brand-cyan/10 text-brand-cyan flex items-center justify-center shrink-0">
              <BarChart3 className="w-4 h-4" />
            </div>
            <div>
              <div className="font-bold text-xs text-foreground">Analytics</div>
              <div className="text-[10px] text-foreground-subtle">Multi-date reports</div>
            </div>
          </Card>
        </Link>

        <Link to="/admin/pricing" className="block">
          <Card variant="interactive" className="p-4 hover:border-brand-primary/60 transition-all flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-brand-primary/10 text-brand-primary flex items-center justify-center shrink-0">
              <IndianRupee className="w-4 h-4" />
            </div>
            <div>
              <div className="font-bold text-xs text-foreground">Pricing Controls</div>
              <div className="text-[10px] text-foreground-subtle">Verified tariffs</div>
            </div>
          </Card>
        </Link>
      </div>
    </div>
  );
};
