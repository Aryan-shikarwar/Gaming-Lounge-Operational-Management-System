import React from 'react';
import { Section } from '../components/ui/Section';
import { SectionHeading } from '../components/ui/SectionHeading';
import { Card, CardHeader, CardTitle, CardContent } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { ESPL_BUSINESS_INFO } from '../config/esplData';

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
          badge="THE ESPL STORY"
          badgeVariant="blue"
          title="About ESPL Gaming Lounge"
          subtitle="Elevating local gaming culture in Jamshedpur through world-class hardware, welcoming hospitality, and competitive community tournaments."
        />

        <div className="max-w-4xl mx-auto space-y-12">
          {/* Mission & Atmosphere */}
          <Card variant="elevated" className="p-6 sm:p-8 border-border/80">
            <h3 className="text-xl font-bold text-white mb-3 font-display">
              A Modern Sanctuary for Gamers & Cue Enthusiasts
            </h3>
            <p className="text-sm sm:text-base text-foreground-muted leading-relaxed mb-4">
              ESPL was created to bridge the gap between casual couch play and professional esports standards in Jamshedpur, Jharkhand. Located conveniently on the 2nd floor of Shivam Complex at Dhobi Mor, we provide a modern, hospitable venue where friends, college squads, and competitive players can play without friction.
            </p>
            <p className="text-sm sm:text-base text-foreground-muted leading-relaxed">
              Whether you are locking horns in a tight EA FC 24 derby on PS5, running a frame on our tournament slate pool tables, or enjoying a fresh Respawn Burger with golden fries, ESPL is built to be your second home.
            </p>
          </Card>

          {/* Facility Pillars */}
          <div>
            <div className="text-center mb-6">
              <Badge variant="cyan" size="sm">FACILITY STANDARDS</Badge>
              <h3 className="text-xl font-bold text-white mt-1 font-display">
                What Sets ESPL Apart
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
              Official Physical Address
            </h4>
            <div className="text-sm text-foreground-muted space-y-1">
              <p className="text-white font-bold text-base">{ESPL_BUSINESS_INFO.name}</p>
              <p>{ESPL_BUSINESS_INFO.addressLines[0]}</p>
              <p>{ESPL_BUSINESS_INFO.addressLines[1]}</p>
              <p>{ESPL_BUSINESS_INFO.addressLines[2]}</p>
            </div>
          </Card>
        </div>
      </Section>
    </div>
  );
};
