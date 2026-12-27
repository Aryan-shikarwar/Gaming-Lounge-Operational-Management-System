import React from 'react';
import { Section } from '../../components/ui/Section';
import { SectionHeading } from '../../components/ui/SectionHeading';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { ESPL_BUSINESS_INFO } from '../../config/esplData';

export const LocationSection: React.FC = () => {
  return (
    <Section background="gradient">
      <SectionHeading
        badge="MULTI-VENUE READY"
        badgeVariant="blue"
        title="Configurable Lounge Identity"
        subtitle="Designed to power any gaming lounge — customize venue address, operating hours, station bays, and Google Maps routing from settings."
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start max-w-6xl mx-auto">
        {/* Left Column: Physical Address & Directions */}
        <div className="lg:col-span-7 space-y-6">
          <Card variant="elevated" className="p-6 sm:p-8 border-border/80">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-surface-elevated border border-white/10 flex items-center justify-center text-slate-100 shrink-0">
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              </div>

              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 font-display">
                  Demo venue configuration
                </span>
                <h3 className="text-xl font-bold text-white mt-1">
                  {ESPL_BUSINESS_INFO.venueName}
                </h3>
                <div className="mt-2 text-sm text-foreground-muted leading-relaxed space-y-0.5">
                  <p>{ESPL_BUSINESS_INFO.addressLines[0]}</p>
                  <p className="text-white font-medium">{ESPL_BUSINESS_INFO.landmark}</p>
                  <p>{ESPL_BUSINESS_INFO.addressLines[2]}</p>
                </div>

                <div className="mt-6 flex flex-wrap gap-3">
                  <a
                    href={ESPL_BUSINESS_INFO.googleMapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Button
                      variant="primary"
                      size="sm"
                      rightIcon={
                        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                        </svg>
                      }
                    >
                      Open in Google Maps
                    </Button>
                  </a>
                </div>
              </div>
            </div>
          </Card>
        </div>

        {/* Right Column: Operational Hours & Desk Contact */}
        <div className="lg:col-span-5 space-y-6">
          <Card variant="elevated" className="p-6 border-border/80">
            <CardHeader className="p-0 pb-4 border-b border-border/60">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-surface border border-border flex items-center justify-center text-amber-400">
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
                <CardTitle className="text-base sm:text-lg">Operating Schedule</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="p-0 pt-4 space-y-3 text-xs sm:text-sm">
              <div className="flex justify-between items-center">
                <span className="text-foreground-muted">Operating hours:</span>
                <span className="font-semibold text-white font-mono">{ESPL_BUSINESS_INFO.isHoursConfirmed ? ESPL_BUSINESS_INFO.openingHoursDisplay : 'Not configured for this demo'}</span>
              </div>
              <p className="text-[11px] text-foreground-subtle italic border-t border-border/40 pt-2">
                * Add verified venue hours before enabling customer-facing reservations.
              </p>
            </CardContent>
          </Card>

          <Card variant="elevated" className="p-6 border-border/80">
            <CardHeader className="p-0 pb-3">
              <CardTitle className="text-base">Front-Desk & Booking</CardTitle>
            </CardHeader>
            <CardContent className="p-0 text-xs sm:text-sm text-foreground-muted space-y-2">
              <p>Add a verified venue contact and location in Admin Settings before enabling front-desk enquiries.</p>
              <div className="pt-2">
                <span className="text-[11px] font-mono text-brand-cyan bg-cyan-500/10 px-2.5 py-1 rounded border border-cyan-500/20 inline-block">
                  Advance online booking opens at /book
                </span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </Section>
  );
};
