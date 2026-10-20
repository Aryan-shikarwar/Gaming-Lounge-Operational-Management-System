import React from 'react';
import { Link } from 'react-router-dom';
import { ESPL_BUSINESS_INFO, ESPL_NAV_LINKS } from '../../config/esplData';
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
              Jamshedpur's premier esports, console gaming sanctuary, tournament-grade pool lounge, and artisan snack bar. Designed for competitive squads and casual hangouts.
            </p>
            <div className="pt-2 text-xs text-foreground-subtle space-y-1">
              <p className="text-slate-300 font-medium flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                Live Walk-in & Advance Online Reservations
              </p>
            </div>
          </div>

          {/* Quick Links Column */}
          <div className="flex flex-col space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-white font-display">
              Explore ESPL
            </h4>
            <ul className="space-y-2 text-sm text-foreground-muted">
              {ESPL_NAV_LINKS.map((link) => (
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
              Lounge Location
            </h4>
            <div className="text-xs text-foreground-muted leading-relaxed space-y-1">
              <p className="font-semibold text-white">Shivam Complex (2nd Floor)</p>
              <p>Dhobi Mor, B.Ed. Road</p>
              <p>Near Vidya Bharati Chinmaya Vidyalaya</p>
              <p>Sadhudera, Birsanagar</p>
              <p>Jamshedpur, Jharkhand 831004</p>
            </div>
            <div className="pt-2">
              <a
                href={ESPL_BUSINESS_INFO.googleMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-primary hover:text-blue-400 transition-colors"
              >
                <span>Get Driving Directions</span>
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                </svg>
              </a>
            </div>
          </div>
        </div>

        {/* Bottom Metadata Bar */}
        <div className="pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-foreground-subtle">
          <p>© {CURRENT_YEAR} ESPL Gaming Lounge. All rights reserved.</p>
          <div className="flex items-center gap-6">
            <Link to="/contact" className="hover:text-foreground-muted transition-colors">
              Support & Inquiries
            </Link>
            <span className="w-1 h-1 rounded-full bg-border" />
            <Link to="/staff/checkin" className="hover:text-foreground-muted transition-colors font-mono text-[11px]">
              Staff Terminal
            </Link>
            <span className="w-1 h-1 rounded-full bg-border" />
            <span className="text-slate-400">Jamshedpur, Jharkhand</span>
          </div>
        </div>
      </div>
    </footer>
  );
};
