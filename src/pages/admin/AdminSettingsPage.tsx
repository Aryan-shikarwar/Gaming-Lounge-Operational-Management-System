import React from 'react';
import {
  MapPin,
  Clock,
  ShieldCheck,
  Coins
} from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { ARENAOS_BUSINESS_INFO } from '../../config/arenaosData';

export const AdminSettingsPage: React.FC = () => {
  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="border-b border-border/60 pb-5">
        <div className="text-[11px] font-mono uppercase tracking-widest text-brand-cyan font-semibold">
          SYSTEM & BUSINESS CONFIGURATION
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold font-heading text-foreground mt-0.5">
          Venue & Platform Settings
        </h1>
        <p className="text-xs text-foreground-subtle mt-1">
          Lounge identity, verified address, and operational business rules.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Card 1: Verified Venue Identity */}
        <Card variant="interactive" className="p-6 space-y-4">
          <div className="flex items-center gap-2.5 border-b border-border/40 pb-3">
            <MapPin className="w-5 h-5 text-brand-cyan" />
            <h3 className="text-base font-bold text-foreground">Physical Venue Identity</h3>
          </div>

          <div className="space-y-2.5 text-xs">
            <div>
              <div className="text-foreground-subtle text-[11px]">Venue Name:</div>
              <div className="font-semibold text-foreground">{ARENAOS_BUSINESS_INFO.name} — {ARENAOS_BUSINESS_INFO.venueName}</div>
            </div>
            <div>
              <div className="text-foreground-subtle text-[11px]">Configured Address:</div>
              <div className="font-mono text-foreground leading-relaxed">
                {ARENAOS_BUSINESS_INFO.isAddressConfirmed ? ARENAOS_BUSINESS_INFO.fullAddress : 'Not configured — add a verified venue address.'}
              </div>
            </div>
            <div>
              <div className="text-foreground-subtle text-[11px]">Instagram Handle:</div>
              <div className="font-mono text-brand-cyan">{ARENAOS_BUSINESS_INFO.instagramHandle || 'Not configured'}</div>
            </div>
          </div>
        </Card>

        {/* Card 2: Operating Schedule Status */}
        <Card variant="interactive" className="p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-border/40 pb-3">
            <div className="flex items-center gap-2.5">
              <Clock className="w-5 h-5 text-status-warning" />
              <h3 className="text-base font-bold text-foreground">Operating Schedule</h3>
            </div>
            <Badge variant="success" className="text-[10px] font-mono">
              CONFIGURABLE
            </Badge>
          </div>

          <div className="p-4 rounded-xl bg-brand-cyan/10 border border-brand-cyan/30 space-y-2 text-xs">
            <div className="flex items-center justify-between font-bold text-brand-cyan">
              <span>Configured Hours</span>
              <span className="font-mono">{ARENAOS_BUSINESS_INFO.isHoursConfirmed ? ARENAOS_BUSINESS_INFO.openingHoursDisplay : 'Not configured'}</span>
            </div>
            <p className="text-foreground-subtle leading-relaxed text-[11px]">
              Opening hours, last-booking cutoffs, and holiday overrides are managed via <code className="font-mono text-foreground">business_settings</code> in Supabase so any gaming lounge can customize its schedule.
            </p>
          </div>
        </Card>

        {/* Card 3: Financial Defaults & Loyalty XP */}
        <Card variant="interactive" className="p-6 space-y-4">
          <div className="flex items-center gap-2.5 border-b border-border/40 pb-3">
            <Coins className="w-5 h-5 text-status-success" />
            <h3 className="text-base font-bold text-foreground">Financial & XP Settings</h3>
          </div>

          <div className="space-y-2.5 text-xs font-mono">
            <div className="flex justify-between border-b border-border/40 pb-2">
              <span className="text-foreground-subtle">Currency:</span>
              <span className="font-bold text-foreground">INR (₹)</span>
            </div>
            <div className="flex justify-between border-b border-border/40 pb-2">
              <span className="text-foreground-subtle">XP Accrual Rate:</span>
              <span className="font-bold text-brand-cyan">1 XP per ₹10 spent</span>
            </div>
            <div className="flex justify-between pt-1">
              <span className="text-foreground-subtle">Payment Gateway:</span>
              <span className="text-brand-cyan">Razorpay (Test / Live via Env)</span>
            </div>
          </div>
        </Card>

        {/* Card 4: Ticket & Security Parameters */}
        <Card variant="interactive" className="p-6 space-y-4">
          <div className="flex items-center gap-2.5 border-b border-border/40 pb-3">
            <ShieldCheck className="w-5 h-5 text-brand-cyan" />
            <h3 className="text-base font-bold text-foreground">Security Invariants</h3>
          </div>

          <div className="space-y-2 text-xs text-foreground-subtle leading-relaxed">
            <div>
              <span className="font-bold text-foreground">Holding Window: </span>
              10 minutes holding window with automatic expiration.
            </div>
            <div>
              <span className="font-bold text-foreground">QR Verification: </span>
              256-bit CSPRNG high-entropy token with SHA-256 server digest.
            </div>
            <div>
              <span className="font-bold text-foreground">Concurrency: </span>
              GiST temporal exclusion constraint on `(station_id, start_time, end_time)`.
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
};
