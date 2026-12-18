import React, { useState } from 'react';
import { useAuth, enterPreviewRole } from '../../hooks/useAuth';
import { isSupabaseConfigured } from '../../lib/supabase/client';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { ShieldAlert, RefreshCw, Lock } from 'lucide-react';
import { AuthModal } from '../auth/AuthModal';
import type { UserRole } from '../../types/database.types';

interface AdminRouteGuardProps {
  children: React.ReactNode;
  requiredRoles?: UserRole[];
}

export const AdminRouteGuard: React.FC<AdminRouteGuardProps> = ({
  children,
  requiredRoles = ['staff', 'manager', 'admin']
}) => {
  const { user, profile, isStaff, isAdmin, isLoading, isAuthenticated, refreshProfile } = useAuth();
  const [authModalOpen, setAuthModalOpen] = useState(false);

  if (isLoading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6">
        <Card variant="interactive" className="p-8 text-center max-w-md mx-auto space-y-3">
          <RefreshCw className="w-8 h-8 text-brand-cyan animate-spin mx-auto" />
          <h3 className="text-sm font-semibold text-foreground">Verifying Authorization...</h3>
          <p className="text-xs text-foreground-subtle">
            Authenticating operational credentials with Supabase RLS gateway.
          </p>
        </Card>
      </div>
    );
  }

  // 1. Unauthenticated Gate
  if (!isAuthenticated) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6">
        <Card variant="interactive" className="p-8 text-center max-w-md mx-auto space-y-4 border-status-error/30">
          <div className="w-12 h-12 rounded-full bg-status-error/10 border border-status-error/30 text-status-error flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold font-heading text-foreground">Staff Login Required</h2>
          <p className="text-xs text-foreground-subtle leading-relaxed">
            Administrative and operational portals are restricted to authorized lounge team members.
          </p>
          <div className="pt-2 flex flex-col gap-2">
            <Button variant="primary" size="sm" onClick={() => setAuthModalOpen(true)}>
              Sign In to Staff Account
            </Button>
            {!isSupabaseConfigured() && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => enterPreviewRole('admin')}
                className="border-amber-500/40 text-amber-300 hover:bg-amber-500/10"
              >
                Explore Admin Control Center (Preview Sandbox)
              </Button>
            )}
          </div>
        </Card>
        <AuthModal
          isOpen={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          defaultMode="signin"
          onSuccess={() => {
            refreshProfile();
          }}
        />
      </div>
    );
  }

  // 2. Customer Role Exclusion Gate
  if (!isStaff) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6">
        <Card variant="interactive" role="alert" className="p-8 text-center max-w-md mx-auto space-y-4 border-status-error/30">
          <div className="w-12 h-12 rounded-full bg-status-error/10 border border-status-error/30 text-status-error flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold font-heading text-foreground">403 — Access Forbidden</h2>
          <p className="text-xs text-foreground-subtle leading-relaxed">
            Your account ({user?.email}) is registered as a <span className="font-mono text-brand-cyan font-bold">customer</span>. Access to the Lounge Business Control Center is prohibited.
          </p>
          <div className="pt-2">
            <Button variant="outline" size="sm" onClick={() => (window.location.href = '/')}>
              Return to Lounge Home
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  // 3. Specific Sub-Module Role Verification
  const userRole: UserRole = profile?.role || 'staff';
  const hasSpecificRole = requiredRoles.includes(userRole) || isAdmin;

  if (!hasSpecificRole) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6">
        <Card variant="interactive" role="alert" className="p-8 text-center max-w-md mx-auto space-y-4 border-status-warning/30">
          <div className="w-12 h-12 rounded-full bg-status-warning/10 border border-status-warning/30 text-status-warning flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold font-heading text-foreground">Restricted Module</h2>
          <p className="text-xs text-foreground-subtle leading-relaxed">
            Your role (<span className="font-mono text-brand-cyan font-semibold">{userRole}</span>) does not have permission to view or modify this configuration module. Please contact a Lounge Owner or Administrator.
          </p>
          <div className="pt-2">
            <Button variant="outline" size="sm" onClick={() => (window.location.href = '/admin')}>
              Back to Operations Dashboard
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  return <>{children}</>;
};
