import React, { useState } from 'react';
import { NavLink, Outlet, Link, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  CalendarCheck,
  Monitor,
  IndianRupee,
  UtensilsCrossed,
  Gamepad2,
  ChefHat,
  Settings,
  ShieldCheck,
  Users,
  Trophy,
  Tag,
  Gift,
  Award,
  BarChart3,
  ExternalLink,
  QrCode,
  Menu,
  X,
  ShoppingCart,
  Scale
} from 'lucide-react';
import { useAuth, enterPreviewRole, exitPreviewRole, type PreviewRole } from '../hooks/useAuth';
import { Badge } from '../components/ui/Badge';
import { AdminRouteGuard } from '../components/admin/AdminRouteGuard';
import { AdminErrorBoundary } from '../components/admin/AdminErrorBoundary';
import { cn } from '../lib/utils';
import { isSupabaseConfigured } from '../lib/supabase/client';

export const AdminLayout: React.FC = () => {
  const { profile, role, isAdmin, isPreviewAuth } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();

  // Navigation Links Definition with Role-Aware Visibility
  const primaryNav = [
    {
      to: '/admin/dashboard',
      label: 'Operational Overview',
      icon: LayoutDashboard,
      roles: ['staff', 'manager', 'admin']
    },
    {
      to: '/admin/bookings',
      label: 'Bookings & Overrides',
      icon: CalendarCheck,
      roles: ['staff', 'manager', 'admin']
    },
    {
      to: '/admin/pos',
      label: 'Counter POS & Billing',
      icon: ShoppingCart,
      roles: ['staff', 'manager', 'admin']
    },
    {
      to: '/admin/closing',
      label: 'Daily Closing & Balancing',
      icon: Scale,
      roles: ['staff', 'manager', 'admin']
    },
    {
      to: '/admin/analytics',
      label: 'Business Analytics',
      icon: BarChart3,
      roles: ['manager', 'admin']
    },
    {
      to: '/admin/stations',
      label: 'Station Inventory & Bays',
      icon: Monitor,
      roles: ['staff', 'manager', 'admin']
    },
    {
      to: '/admin/pricing',
      label: 'Pricing & Durations',
      icon: IndianRupee,
      roles: ['admin'] // Only admin/owner can change pricing
    },
    {
      to: '/admin/menu',
      label: 'Snack Bar Menu',
      icon: UtensilsCrossed,
      roles: ['manager', 'admin']
    },
    {
      to: '/admin/games',
      label: 'Games Catalog',
      icon: Gamepad2,
      roles: ['manager', 'admin']
    },
    {
      to: '/admin/rewards',
      label: 'Rewards Store',
      icon: Gift,
      roles: ['manager', 'admin']
    },
    {
      to: '/admin/offers',
      label: 'Promotions & Offers',
      icon: Tag,
      roles: ['admin']
    },
    {
      to: '/admin/memberships',
      label: 'Membership Plans',
      icon: Award,
      roles: ['admin']
    },
    {
      to: '/admin/referrals',
      label: 'Referral Tracking',
      icon: Users,
      roles: ['manager', 'admin']
    },
    {
      to: '/admin/tournaments',
      label: 'Tournaments & Brackets',
      icon: Trophy,
      roles: ['manager', 'admin']
    },
    {
      to: '/admin/kitchen',
      label: 'Kitchen Display (KDS)',
      icon: ChefHat,
      roles: ['kitchen', 'staff', 'manager', 'admin']
    },
    {
      to: '/admin/settings',
      label: 'Venue Settings',
      icon: Settings,
      roles: ['admin'] // Only admin/owner can change settings
    },
    {
      to: '/admin/audit',
      label: 'Security & Audit Log',
      icon: ShieldCheck,
      roles: ['admin'] // Only admin/owner can view audit logs
    }
  ];

  const futureModules = [
    { label: 'Customer CRM', icon: Users }
  ];

  const userRole: string = role || 'staff';

  return (
    <AdminRouteGuard requiredRoles={['staff', 'manager', 'admin', 'owner', 'kitchen']}>
      <div className="min-h-screen bg-background flex flex-col lg:flex-row">
        {/* DESKTOP SIDEBAR */}
        <aside className="hidden lg:flex flex-col w-64 shrink-0 bg-surface/95 border-r border-border/80 sticky top-0 h-screen overflow-y-auto scrollbar-thin">
          {/* Brand Identity */}
          <div className="p-5 border-b border-border/60 flex items-center justify-between">
            <Link to="/admin/dashboard" className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-brand-cyan to-brand-primary flex items-center justify-center font-bold text-black font-mono text-sm shadow-md">
                AO
              </div>
              <div>
                <div className="font-bold font-heading text-sm text-foreground tracking-wide">
                  ARENAOS ADMIN
                </div>
                <div className="text-[10px] font-mono text-brand-cyan uppercase tracking-wider font-semibold">
                  Control Center
                </div>
              </div>
            </Link>

            <Badge variant="blue" className="text-[10px] font-mono uppercase px-2 py-0.5">
              {userRole}
            </Badge>
          </div>

          {/* Preview Mode Staging Badge & RBAC Role Switcher */}
          {!isSupabaseConfigured() && (
            <div
              role="status"
              aria-label="Admin Control Center operating in Preview Mode with demo data"
              className="px-4 py-2.5 bg-amber-500/10 border-b border-amber-500/20 text-[11px] font-mono text-amber-300 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse shrink-0" aria-hidden="true" />
                  <span className="font-semibold">Preview Mode</span>
                </div>
                {isPreviewAuth && (
                  <button
                    type="button"
                    onClick={exitPreviewRole}
                    className="text-[10px] underline hover:text-white"
                  >
                    Exit
                  </button>
                )}
              </div>
              {isPreviewAuth && (
                <div className="flex items-center gap-1 flex-wrap">
                  {(['admin', 'staff', 'kitchen'] as PreviewRole[]).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => enterPreviewRole(r)}
                      className={cn(
                        'px-1.5 py-0.5 rounded text-[9px] uppercase border transition-colors',
                        role === r
                          ? 'bg-amber-400 text-black font-bold border-amber-400'
                          : 'border-amber-500/30 text-amber-300 hover:bg-amber-500/20'
                      )}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Quick Terminal Links */}
          <div className="px-4 py-3 border-b border-border/40 space-y-1">
            <Link
              to="/staff/checkin"
              className="flex items-center gap-2 px-3 py-2 rounded-xl bg-brand-cyan/10 border border-brand-cyan/30 text-brand-cyan text-xs font-semibold hover:bg-brand-cyan/20 transition-colors"
            >
              <QrCode className="w-4 h-4" />
              <span>Counter Check-In</span>
            </Link>
          </div>

          {/* Core Navigation Items */}
          <nav className="p-3 space-y-1 flex-1" aria-label="Admin Navigation">
            <div className="px-3 py-1.5 text-[10px] font-mono uppercase tracking-widest text-foreground-subtle font-semibold">
              Operational Modules
            </div>

            {primaryNav.map((item) => {
              const Icon = item.icon;
              const isAllowed = userRole === 'kitchen'
                ? item.to === '/admin/kitchen'
                : (item.roles.includes(userRole) || isAdmin);

              if (!isAllowed) return null;

              const isActive = location.pathname === item.to;

              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={cn(
                    'flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all duration-150',
                    isActive
                      ? 'bg-brand-cyan/15 text-brand-cyan font-semibold border border-brand-cyan/30 shadow-sm'
                      : 'text-foreground-muted hover:text-foreground hover:bg-surface-elevated'
                  )}
                >
                  <Icon className={cn('w-4 h-4 shrink-0', isActive ? 'text-brand-cyan' : 'text-foreground-subtle')} />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}

            {/* Prepared Future Modules Section */}
            <div className="pt-4 px-3 py-1.5 text-[10px] font-mono uppercase tracking-widest text-foreground-subtle font-semibold">
              Prepared Modules
            </div>
            {futureModules.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.label}
                  className="flex items-center justify-between px-3 py-1.5 rounded-xl text-xs text-foreground-subtle/60 cursor-not-allowed select-none"
                  title="Architecturally prepared for upcoming operational phases"
                >
                  <div className="flex items-center gap-2.5">
                    <Icon className="w-3.5 h-3.5" />
                    <span>{item.label}</span>
                  </div>
                  <span className="text-[9px] font-mono uppercase px-1.5 py-0.2 rounded bg-surface border border-border/40 text-foreground-subtle">
                    Soon
                  </span>
                </div>
              );
            })}
          </nav>

          {/* User Profile Footer */}
          <div className="p-4 border-t border-border/60 bg-surface-subtle/40 text-xs">
            <div className="flex items-center justify-between mb-2">
              <span className="font-semibold text-foreground truncate max-w-[120px]">
                {profile?.full_name || 'Staff Member'}
              </span>
              <Link to="/" className="text-foreground-subtle hover:text-foreground inline-flex items-center gap-1 text-[11px]">
                <span>Lounge Site</span>
                <ExternalLink className="w-3 h-3" />
              </Link>
            </div>
            <div className="text-[10px] font-mono text-foreground-subtle truncate">
              {profile?.email || 'Logged in'}
            </div>
          </div>
        </aside>

        {/* MOBILE TOPBAR */}
        <header className="lg:hidden sticky top-0 z-40 bg-surface/95 backdrop-blur-md border-b border-border/80 px-4 py-3 flex items-center justify-between">
          <Link to="/admin/dashboard" className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-brand-cyan flex items-center justify-center font-bold text-black font-mono text-xs">
              AO
            </div>
            <span className="font-bold font-heading text-sm text-foreground">ARENAOS ADMIN</span>
          </Link>

          <div className="flex items-center gap-2">
            {!isSupabaseConfigured() && (
              <span
                role="status"
                aria-label="Preview Mode active"
                className="px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-[9px] font-mono text-amber-300 font-semibold"
              >
                Preview Mode
              </span>
            )}
            <Badge variant="blue" className="text-[10px] font-mono uppercase">
              {userRole}
            </Badge>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-1.5 rounded-lg text-foreground-subtle hover:text-foreground hover:bg-surface-elevated"
              aria-label="Toggle admin navigation menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </header>

        {/* MOBILE DRAWER */}
        {mobileMenuOpen && (
          <div className="lg:hidden fixed inset-0 z-50 bg-background/95 backdrop-blur-md p-6 overflow-y-auto space-y-4">
            <div className="flex items-center justify-between border-b border-border/60 pb-4">
              <div className="font-bold text-foreground">Admin Modules</div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 text-foreground-subtle"
                aria-label="Close menu"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <nav className="space-y-1.5">
              <Link
                to="/staff/checkin"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-brand-cyan/10 border border-brand-cyan/30 text-brand-cyan text-sm font-semibold"
              >
                <QrCode className="w-4 h-4" />
                <span>Counter Check-In Terminal</span>
              </Link>

              {primaryNav.map((item) => {
                const Icon = item.icon;
                const isAllowed = userRole === 'kitchen'
                  ? item.to === '/admin/kitchen'
                  : (item.roles.includes(userRole) || isAdmin);
                if (!isAllowed) return null;

                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium',
                        isActive
                          ? 'bg-brand-cyan/15 text-brand-cyan font-bold border border-brand-cyan/30'
                          : 'text-foreground-muted hover:text-foreground hover:bg-surface'
                      )
                    }
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>
          </div>
        )}

        {/* MAIN OPERATIONAL WORKSPACE */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full space-y-6">
          <AdminErrorBoundary>
            <Outlet />
          </AdminErrorBoundary>
        </main>
      </div>
    </AdminRouteGuard>
  );
};
