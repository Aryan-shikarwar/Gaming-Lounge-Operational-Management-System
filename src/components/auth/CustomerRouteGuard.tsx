import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Shield, Lock, ArrowRight, UserPlus, LogIn } from 'lucide-react';
import { useAuth, enterPreviewRole } from '../../hooks/useAuth';
import { isSupabaseConfigured } from '../../lib/supabase/client';
import { Button } from '../ui/Button';
import { AuthModal } from './AuthModal';

interface CustomerRouteGuardProps {
  children: React.ReactNode;
}

export const CustomerRouteGuard: React.FC<CustomerRouteGuardProps> = ({ children }) => {
  const { isAuthenticated, isLoading, refreshProfile } = useAuth();
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'signin' | 'signup'>('signin');

  if (isLoading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center p-6 space-y-4">
        <div className="relative w-14 h-14 flex items-center justify-center">
          <div className="absolute inset-0 rounded-full border-2 border-brand-cyan/20 border-t-brand-cyan animate-spin" />
          <Shield className="w-6 h-6 text-brand-cyan animate-pulse" />
        </div>
        <div className="text-center space-y-1">
          <p className="text-xs font-mono tracking-widest uppercase text-brand-cyan font-bold">
            LOUNGE VERIFICATION
          </p>
          <p className="text-sm text-foreground-muted">Checking customer authentication...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-surface border border-border/80 rounded-3xl p-6 sm:p-8 text-center space-y-6 shadow-2xl relative overflow-hidden">
          <div className="h-1.5 w-full absolute top-0 left-0 bg-gradient-to-r from-brand-cyan via-brand-primary to-brand-purple" />

          <div className="w-16 h-16 mx-auto rounded-2xl bg-surface-subtle border border-border/60 flex items-center justify-center text-brand-primary shadow-inner">
            <Lock className="w-8 h-8" />
          </div>

          <div className="space-y-2">
            <div className="text-[11px] font-mono uppercase tracking-widest text-brand-cyan font-semibold">
              MEMBER PORTAL
            </div>
            <h2 className="text-2xl font-bold font-heading text-white">
              Sign In to View Your Account
            </h2>
            <p className="text-xs text-foreground-muted leading-relaxed">
              Track your upcoming reservations, access cryptographically verified digital passes, monitor live gaming sessions, and view your earned Lounge XP.
            </p>
          </div>

          <div className="space-y-3 pt-2">
            <Button
              variant="primary"
              className="w-full py-3 font-semibold flex items-center justify-center gap-2 shadow-lg shadow-brand-primary/20"
              onClick={() => {
                setModalMode('signin');
                setAuthModalOpen(true);
              }}
            >
              <LogIn className="w-4 h-4" />
              <span>Sign In with Email</span>
            </Button>

            <Button
              variant="secondary"
              className="w-full py-3 font-semibold flex items-center justify-center gap-2 border-border/80"
              onClick={() => {
                setModalMode('signup');
                setAuthModalOpen(true);
              }}
            >
              <UserPlus className="w-4 h-4" />
              <span>Create New Gamer Account</span>
            </Button>

            {!isSupabaseConfigured() && (
              <Button
                variant="outline"
                className="w-full py-2.5 text-xs font-semibold border-amber-500/40 text-amber-300 hover:bg-amber-500/10"
                onClick={() => enterPreviewRole('customer')}
              >
                Explore Gamer Portal (Preview Sandbox)
              </Button>
            )}
          </div>

          <div className="pt-4 border-t border-border/40 flex items-center justify-between text-xs text-foreground-subtle">
            <Link to="/" className="hover:text-white transition-colors">
              ← Return Home
            </Link>
            <Link to="/book" className="text-brand-cyan hover:underline flex items-center gap-1 font-medium">
              <span>Book a Session</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        <AuthModal
          isOpen={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          defaultMode={modalMode}
          onSuccess={() => {
            refreshProfile();
          }}
        />
      </div>
    );
  }

  return <>{children}</>;
};
