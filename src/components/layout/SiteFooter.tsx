import React from 'react';
import { Link } from 'react-router-dom';
import { ARENAOS_BUSINESS_INFO, ARENAOS_NAV_LINKS } from '../../config/arenaosData';
import { BrandLogo } from '../shared/BrandLogo';

const CURRENT_YEAR = 2026;

export const SiteFooter: React.FC = () => {
  return (
    <footer className="w-full bg-background-elevated border-t border-border mt-auto pt-14 pb-10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-10 lg:gap-8 pb-12 border-b border-border/60">
          {/* Brand & Overview Column */}
          <div className="lg:col-span-2 flex flex-col space-y-4">
            <BrandLogo />
            <p className="text-sm text-foreground-muted leading-relaxed max-w-sm">
              One workspace for station bookings, point-of-sale, kitchen updates, tournaments, and member rewards. Venue details and sample pricing can be configured for each lounge.
            </p>
            <div className="pt-2 text-xs text-foreground-subtle space-y-1">
              <p className="text-slate-300 font-medium flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                Booking and in-venue service workflows
              </p>
            </div>
          </div>

          {/* Quick Links Column */}
          <div className="flex flex-col space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-white font-display">
              Explore Platform
            </h4>
            <ul className="space-y-2 text-sm text-foreground-muted">
              {ARENAOS_NAV_LINKS.map((link) => (
                <li key={link.href}>
                  <Link to={link.href} className="hover:text-white transition-colors duration-150">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Pricing & Experiences Column */}
          <div className="flex flex-col space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-white font-display">
              Services & Pricing
            </h4>
            <ul className="space-y-2 text-sm text-foreground-muted">
              <li>
                <Link to="/pricing" className="hover:text-white transition-colors">
                  PlayStation 5 (from ₹70)
                </Link>
              </li>
              <li>
                <Link to="/pricing" className="hover:text-white transition-colors">
                  PlayStation 4 (from ₹60)
                </Link>
              </li>
              <li>
                <Link to="/pricing" className="hover:text-white transition-colors">
                  Tournament Pool (from ₹100)
                </Link>
              </li>
              <li>
                <Link to="/pricing" className="hover:text-white transition-colors">
                  Steering Wheel Rig (+₹50)
                </Link>
              </li>
              <li>
                <Link to="/food" className="hover:text-white transition-colors">
                  Gamer Chow & Combos
                </Link>
              </li>
              <li>
                <Link to="/book" className="text-brand-primary hover:text-blue-400 font-medium">
                  Reserve a Station →
                </Link>
              </li>
            </ul>
          </div>

          {/* Location & Directions Column */}
          <div className="flex flex-col space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-white font-display">
              Venue Details
            </h4>
            {ARENAOS_BUSINESS_INFO.isAddressConfirmed ? (
              <>
                <div className="text-xs text-foreground-muted leading-relaxed space-y-1">
                  <p className="font-semibold text-white">{ARENAOS_BUSINESS_INFO.venueName}</p>
                  {ARENAOS_BUSINESS_INFO.addressLines.map((line) => (
                    <p key={line}>{line}</p>
                  ))}
                </div>
                <div className="pt-2">
                  <a
                    href={ARENAOS_BUSINESS_INFO.googleMapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-primary hover:text-blue-400 transition-colors"
                  >
                    <span>Get Directions</span>
                  </a>
                </div>
              </>
            ) : (
              <p className="text-xs text-foreground-muted leading-relaxed">
                Venue address is not configured in this demo. Add a verified location in Admin Settings before publishing.
              </p>
            )}
            <p className="pt-1 text-[10px] text-foreground-subtle">Displayed prices are editable sample values.</p>
          </div>
        </div>

        {/* Bottom Metadata Bar */}
        <div className="pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-foreground-subtle">
          <p>© {CURRENT_YEAR} {ARENAOS_BUSINESS_INFO.name} — Gaming Lounge Operational Management System.</p>
          <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-6">
            <Link to="/contact" className="hover:text-foreground-muted transition-colors">
              Support & Inquiries
            </Link>
            <span className="w-1 h-1 rounded-full bg-border" />
            <Link to="/staff/checkin" className="hover:text-foreground-muted transition-colors font-mono text-[11px]">
              Staff Terminal
            </Link>
            <span className="w-1 h-1 rounded-full bg-border" />
            <Link to="/kitchen" className="hover:text-foreground-muted transition-colors font-mono text-[11px]">
              Kitchen KDS
            </Link>
            <span className="w-1 h-1 rounded-full bg-border" />
            <Link to="/admin" className="text-brand-cyan hover:text-sky-300 transition-colors font-mono text-[11px] font-semibold">
              Admin Control Center
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
};
