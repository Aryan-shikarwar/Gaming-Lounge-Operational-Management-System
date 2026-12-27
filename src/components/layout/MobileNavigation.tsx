import React, { useEffect } from 'react';
import { NavLink, Link } from 'react-router-dom';
import { ARENAOS_NAV_LINKS, ARENAOS_BUSINESS_INFO } from '../../config/arenaosData';
import { Button } from '../ui/Button';
import { IconButton } from '../ui/IconButton';
import { BrandLogo } from '../shared/BrandLogo';
import { cn } from '../../lib/utils';
import { isSupabaseConfigured } from '../../lib/supabase/client';

export interface MobileNavigationProps {
  isOpen: boolean;
  onClose: () => void;
}

export const MobileNavigation: React.FC<MobileNavigationProps> = ({ isOpen, onClose }) => {
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Mobile Navigation Menu"
      className="fixed inset-0 z-50 lg:hidden flex flex-col"
    >
      {/* Backdrop */}
      <div
        onClick={onClose}
        className="fixed inset-0 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200"
      />

      {/* Drawer */}
      <div className="relative w-full max-w-xs sm:max-w-sm h-full bg-surface-elevated border-r border-border p-6 flex flex-col justify-between shadow-2xl z-10 animate-in slide-in-from-left duration-200">
        <div>
          {/* Header */}
          <div className="flex items-center justify-between pb-6 border-b border-border/60">
            <BrandLogo />
            <IconButton
              aria-label="Close navigation"
              variant="ghost"
              size="sm"
              onClick={onClose}
            >
              <svg className="w-5 h-5 text-foreground-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </IconButton>
          </div>

          {/* Links */}
          <nav className="flex flex-col gap-1.5 mt-6" aria-label="Mobile primary navigation">
            {ARENAOS_NAV_LINKS.map((link) => (
              <NavLink
                key={link.href}
                to={link.href}
                onClick={onClose}
                className={({ isActive }) =>
                  cn(
                    'flex items-center px-4 py-3 rounded-xl text-sm font-semibold transition-colors duration-150',
                    isActive
                      ? 'bg-brand-blue/15 text-brand-cyan border border-brand-cyan/20'
                      : 'text-foreground-muted hover:text-white hover:bg-white/5'
                  )
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>
        </div>

        {/* Bottom CTA & Info */}
        <div className="pt-6 border-t border-border/60 flex flex-col gap-3">
          <Link to="/account" onClick={onClose} className="w-full">
            <Button variant="secondary" size="md" className="w-full text-xs font-semibold">
              Gamer Account & Passes
            </Button>
          </Link>

          <Link to="/book" onClick={onClose} className="w-full">
            <Button variant="primary" size="lg" className="w-full">
              Book Your Session
            </Button>
          </Link>

          <div className="text-left text-xs text-foreground-subtle space-y-2">
            {!isSupabaseConfigured() && (
              <div
                role="status"
                aria-label="Application running in Preview Mode with demo data"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-[11px] font-mono text-amber-400 font-medium"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" aria-hidden="true" />
                <span>Preview Mode — Demo Data</span>
              </div>
            )}
            <p className="font-medium text-foreground-muted">{ARENAOS_BUSINESS_INFO.name}</p>
            {ARENAOS_BUSINESS_INFO.isAddressConfirmed ? (
              <>
                <p className="line-clamp-2">{ARENAOS_BUSINESS_INFO.venueName}</p>
                <p className="line-clamp-2">{ARENAOS_BUSINESS_INFO.fullAddress}</p>
              </>
            ) : (
              <p>Venue location has not been configured for this preview.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
