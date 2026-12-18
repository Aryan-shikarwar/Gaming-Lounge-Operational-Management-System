import React from 'react';
import { Link } from 'react-router-dom';
import { cn } from '../../lib/utils';

export interface BrandLogoProps {
  className?: string;
  showSubtitle?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ className, showSubtitle = true }) => {
  return (
    <Link
      to="/"
      className={cn(
        'group inline-flex items-center gap-3 transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan rounded-lg p-1 -m-1',
        className
      )}
      aria-label="ArenaOS Home - Gaming Lounge Operational Management System"
    >
      {/* Brand Icon */}
      <div className="relative w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-surface-elevated border border-white/[0.12] flex items-center justify-center overflow-hidden shadow-sm group-hover:border-white/[0.25] group-hover:bg-surface-hover transition-all">
        <svg
          className="w-5 h-5 text-slate-100 group-hover:text-white transition-colors"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {/* Gamepad / Controller silhouette */}
          <line x1="6" y1="12" x2="10" y2="12" />
          <line x1="8" y1="10" x2="8" y2="14" />
          <line x1="15" y1="13" x2="15.01" y2="13" />
          <line x1="18" y1="11" x2="18.01" y2="11" />
          <rect x="2" y="6" width="20" height="12" rx="4" />
        </svg>
      </div>

      {/* Brand Text */}
      <div className="flex flex-col text-left">
        <span className="font-extrabold text-lg sm:text-xl tracking-tight text-white font-display leading-none">
          ArenaOS
        </span>
        {showSubtitle && (
          <span className="text-[10px] sm:text-[11px] font-semibold text-slate-400 tracking-wider uppercase mt-1 leading-none">
            Esports • Pool • Snack Bar
          </span>
        )}
      </div>
    </Link>
  );
};
