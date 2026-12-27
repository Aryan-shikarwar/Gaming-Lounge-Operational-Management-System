import React, { useState, useEffect } from 'react';
import { NavLink, Link } from 'react-router-dom';
import { ARENAOS_NAV_LINKS } from '../../config/arenaosData';
import { Button } from '../ui/Button';
import { IconButton } from '../ui/IconButton';
import { BrandLogo } from '../shared/BrandLogo';
import { MobileNavigation } from './MobileNavigation';
import { cn } from '../../lib/utils';
import { useAuth } from '../../hooks/useAuth';
import { AuthModal } from '../auth/AuthModal';
import { User } from 'lucide-react';
import { isSupabaseConfigured } from '../../lib/supabase/client';

export const SiteHeader: React.FC = () => {
  const [isScrolled, setIsScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const { isAuthenticated, profile, refreshProfile } = useAuth();

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 20);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  return (
    <>
      <header
        className={cn(
          'sticky top-0 z-40 w-full transition-all duration-200 border-b',
          isScrolled
            ? 'bg-background/90 backdrop-blur-md border-border/80 shadow-lg shadow-black/50 py-3'
            : 'bg-background/60 backdrop-blur-sm border-transparent py-4 sm:py-5'
        )}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          {/* Brand Identity */}
          <div className="flex items-center gap-3">
            <BrandLogo />
            {!isSupabaseConfigured() && (
              <div
                role="status"
                aria-label="Application running in Preview Mode with demo data"
                className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-[11px] font-mono text-amber-400 font-medium tracking-wide shadow-sm"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" aria-hidden="true" />
                <span>Preview Mode — Demo Data</span>
              </div>
            )}
          </div>

          {/* Desktop Navigation Links */}
          <nav
            aria-label="Desktop primary navigation"
            className="hidden lg:flex items-center gap-1 xl:gap-2 text-sm font-medium"
          >
            {ARENAOS_NAV_LINKS.map((link) => (
              <NavLink
                key={link.href}
                to={link.href}
                className={({ isActive }) =>
                  cn(
                    'px-3 py-1.5 rounded-lg transition-colors duration-150',
                    isActive
                      ? 'text-white bg-white/10 font-semibold'
                      : 'text-foreground-muted hover:text-white hover:bg-white/5'
                  )
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>

          {/* Action CTAs */}
          <div className="flex items-center gap-2 sm:gap-3">
            {isAuthenticated ? (
              <Link
                to="/account"
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-surface-subtle/80 hover:bg-surface-subtle border border-border/80 hover:border-border-strong text-xs font-semibold text-white transition-all shadow-sm"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                <span className="font-mono text-xs max-w-[100px] sm:max-w-[140px] truncate">
                  {profile?.gamer_tag || 'Account'}
                </span>
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border/80 hover:border-white/20 text-xs font-medium text-foreground-muted hover:text-white transition-colors"
              >
                <User className="w-3.5 h-3.5 text-foreground-muted" />
                <span>Sign In</span>
              </button>
            )}

            <Link to="/book">
              <Button
                variant="primary"
                size="sm"
                className="font-medium px-4 sm:px-5"
              >
                Book Now
              </Button>
            </Link>

            {/* Mobile Hamburger Button */}
            <div className="lg:hidden">
              <IconButton
                aria-label="Open mobile menu"
                variant="secondary"
                size="md"
                onClick={() => setMobileMenuOpen(true)}
              >
                <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </IconButton>
            </div>
          </div>
        </div>
      </header>

      {/* Mobile Drawer */}
      <MobileNavigation isOpen={mobileMenuOpen} onClose={() => setMobileMenuOpen(false)} />

      {/* Auth Modal */}
      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        defaultMode="signin"
        onSuccess={() => {
          refreshProfile();
        }}
      />
    </>
  );
};
