import React from 'react';
import { Section } from '../components/ui/Section';
import { SectionHeading } from '../components/ui/SectionHeading';
import { Card, CardHeader, CardTitle, CardContent } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { ARENAOS_BUSINESS_INFO } from '../config/arenaosData';

export const AboutPage: React.FC = () => {
  const facilities = [
    {
      title: 'Console Arena',
      desc: 'Dedicated PlayStation 5 and PlayStation 4 setups with low-input-lag gaming displays and ergonomic gaming seating.'
    },
    {
      title: 'Championship Pool',
      desc: 'Regulation slate 8-ball and 9-ball tables with tournament-grade cloth felt, weighted cues, and ambient spectator lighting.'
    },
    {
      title: 'In-House Snack Bar',
      desc: 'Freshly prepared thematic comfort food, crispy peri-peri fries, gourmet momos, and decadent brownies made on site.'
    },
    {
      title: 'Acoustic Comfort & Air Conditioning',
      desc: 'Clean, fully air-conditioned, acoustically balanced environment designed for comfortable multi-hour competitive matches.'
    }
  ];

  return (
    <div className="flex flex-col w-full py-6 sm:py-10">
      <Section background="transparent">
        <SectionHeading
          badge="PLATFORM VISION"
          badgeVariant="blue"
          title="About ArenaOS Gaming Lounges"
          subtitle="Built to elevate gaming lounge hospitality through world-class hardware management, frictionless booking, and community tournaments."
        />

        <div className="max-w-4xl mx-auto space-y-12">
          {/* Mission & Atmosphere */}
          <Card variant="elevated" className="p-6 sm:p-8 border-border/80">
            <h3 className="text-xl font-bold text-white mb-3 font-display">
              A Modern Sanctuary for Gamers & Cue Enthusiasts
            </h3>
            <p className="text-sm sm:text-base text-foreground-muted leading-relaxed mb-4">
              ArenaOS was engineered to bridge the gap between casual couch play and professional esports lounge operations. Built as a customizable platform for gaming lounges, cue clubs, and snack bars, it lets players book stations, earn XP, and order food without friction.
            </p>
            <p className="text-sm sm:text-base text-foreground-muted leading-relaxed">
              Whether a venue hosts intense EA FC 24 derbies on PS5, tournament-grade 8-ball pool brackets, or serves fresh burgers and fries straight to a gaming bay, ArenaOS connects every counter, kitchen screen, and player pass in real time.
            </p>
          </Card>

          {/* Facility Pillars */}
          <div>
            <div className="text-center mb-6">
              <Badge variant="cyan" size="sm">FACILITY STANDARDS</Badge>
              <h3 className="text-xl font-bold text-white mt-1 font-display">
                What Sets Our Platform Apart
              </h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              {facilities.map((f, i) => (
                <Card key={i} variant="elevated" className="p-6 border-border/70">
                  <CardHeader className="p-0 pb-2">
                    <CardTitle className="text-base sm:text-lg">{f.title}</CardTitle>
                  </CardHeader>
                  <CardContent className="p-0">
                    <p className="text-xs sm:text-sm text-foreground-muted leading-relaxed">{f.desc}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>

          {/* Location Verification Card */}
          <Card variant="elevated" className="p-6 sm:p-8 border-border/80">
            <h4 className="text-xs font-bold uppercase tracking-wider text-brand-cyan mb-2">
              Venue Configuration
            </h4>
            <div className="text-sm text-foreground-muted space-y-1">
              <p className="text-white font-bold text-base">{ARENAOS_BUSINESS_INFO.name} — {ARENAOS_BUSINESS_INFO.venueName}</p>
              {ARENAOS_BUSINESS_INFO.isAddressConfirmed ? (
                <p>{ARENAOS_BUSINESS_INFO.fullAddress}</p>
              ) : (
                <p>Venue address is not configured in this demo. Set a verified location in Admin Settings before publishing.</p>
              )}
            </div>
          </Card>
        </div>
      </Section>
    </div>
  );
};
