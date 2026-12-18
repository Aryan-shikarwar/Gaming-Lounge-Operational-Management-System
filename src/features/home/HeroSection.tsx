import React from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { ESPLImmersiveBackground } from '../../components/shared/ESPLImmersiveBackground';

export const HeroSection: React.FC = () => {
  return (
    <section className="relative w-full overflow-hidden pt-12 pb-20 sm:pt-16 sm:pb-28 lg:pt-20 lg:pb-32 bg-background">
      {/* Cinematic 3D Immersive ThreeUI Background Layer */}
      <ESPLImmersiveBackground variant="hero" opacity={0.65} />

      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-8 items-center">
          {/* Left Column: Core Value Proposition & CTAs */}
          <div className="lg:col-span-7 flex flex-col items-start text-left">
            {/* Status & Location Pill */}
            <div className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-surface-elevated border border-white/[0.08] text-xs text-slate-300 mb-8 shadow-sm">
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
              <span className="font-semibold text-white">ArenaOS Lounge Platform</span>
              <span className="text-slate-600">•</span>
              <span className="text-slate-300">Booking, POS, KDS & Tournament Ops</span>
            </div>

            {/* Main Title Hierarchy */}
            <h1 className="text-4xl sm:text-6xl lg:text-7xl font-extrabold tracking-tight text-white font-display leading-[1.05] mb-6">
              ESPORTS. <br className="hidden sm:inline" />
              <span className="text-slate-400 font-light">POOL LOUNGE.</span> <br className="hidden sm:inline" />
              <span className="text-white">SNACK BAR.</span>
            </h1>

            <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-2xl mb-8 font-normal">
              An all-in-one operational platform engineered for modern gaming lounges. Manage PS5 & PS4 bays, tournament slate pool tables, QR check-in, snack bar kitchen display, and loyalty XP from one unified system.
            </p>

            {/* Conversion Action Buttons */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3.5 w-full sm:w-auto mb-10">
              <Link to="/book" className="w-full sm:w-auto">
                <Button
                  variant="primary"
                  size="lg"
                  className="w-full sm:w-auto px-8"
                  rightIcon={
                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                    </svg>
                  }
                >
                  Book Your Session
                </Button>
              </Link>
              <Link to="/pricing" className="w-full sm:w-auto">
                <Button
                  variant="outline"
                  size="lg"
                  className="w-full sm:w-auto px-6"
                >
                  View Rates & Menu
                </Button>
              </Link>
            </div>

            {/* Core Offerings Highlights (Verified Rates) */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 w-full pt-6 border-t border-white/[0.08] text-xs sm:text-sm">
              <div className="flex items-center gap-2 text-slate-300">
                <span className="text-emerald-400 font-bold">✓</span>
                <span>PS5 from ₹70</span>
              </div>
              <div className="flex items-center gap-2 text-slate-300">
                <span className="text-emerald-400 font-bold">✓</span>
                <span>PS4 from ₹60</span>
              </div>
              <div className="flex items-center gap-2 text-slate-300">
                <span className="text-emerald-400 font-bold">✓</span>
                <span>Tournament Pool</span>
              </div>
            </div>
          </div>

          {/* Right Column: Visual Atmosphere Showcase Card */}
          <div className="lg:col-span-5 relative">
            <div className="relative rounded-2xl bg-surface-elevated border border-white/[0.08] p-6 sm:p-7 shadow-2xl shadow-black/80 overflow-hidden">
              <div className="flex items-center justify-between pb-5 border-b border-white/[0.08]">
                <div className="flex items-center gap-2.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                  <span className="text-xs font-bold uppercase tracking-wider text-white font-display">
                    Station Snapshot
                  </span>
                </div>
                <Badge variant="blue" size="sm">CONFIRMED RATES</Badge>
              </div>

              {/* Station Quick Preview Cards */}
              <div className="space-y-3.5 my-5">
                {/* PS5 Row */}
                <div className="p-3.5 rounded-xl bg-surface border border-white/[0.06] flex items-center justify-between hover:border-white/[0.14] transition-colors">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-white font-display">PS5 Gaming</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-300 font-semibold border border-blue-500/20">DualSense</span>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">4K OLED Display Setup</p>
                  </div>
                  <div className="text-right">
                    <span className="text-base font-bold text-white font-display">₹70</span>
                    <span className="text-[11px] text-slate-400 block">/ 30 min</span>
                  </div>
                </div>

                {/* PS4 Row */}
                <div className="p-3.5 rounded-xl bg-surface border border-white/[0.06] flex items-center justify-between hover:border-white/[0.14] transition-colors">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-white font-display">PS4 Multiplayer</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-300 font-semibold border border-indigo-500/20">Co-op</span>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">EA FC & Tekken Ready</p>
                  </div>
                  <div className="text-right">
                    <span className="text-base font-bold text-white font-display">₹60</span>
                    <span className="text-[11px] text-slate-400 block">/ 30 min</span>
                  </div>
                </div>

                {/* Pool Row */}
                <div className="p-3.5 rounded-xl bg-surface border border-white/[0.06] flex items-center justify-between hover:border-white/[0.14] transition-colors">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-white font-display">Championship Pool</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-sky-500/10 text-sky-300 font-semibold border border-sky-500/20">Slate</span>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">8-Ball / 9-Ball Lounge</p>
                  </div>
                  <div className="text-right">
                    <span className="text-base font-bold text-white font-display">₹100</span>
                    <span className="text-[11px] text-slate-400 block">/ 30 min</span>
                  </div>
                </div>
              </div>

              {/* Bottom Quick Callout */}
              <div className="pt-4 border-t border-white/[0.08] flex items-center justify-between text-xs text-slate-400">
                <span>Racing Rig available (+₹50)</span>
                <Link to="/pricing" className="text-sky-400 hover:text-sky-300 font-semibold transition-colors">
                  Full Price Sheet →
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
