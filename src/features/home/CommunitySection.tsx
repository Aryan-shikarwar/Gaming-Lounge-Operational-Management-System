import React from 'react';
import { Section } from '../../components/ui/Section';
import { SectionHeading } from '../../components/ui/SectionHeading';
import { Card, CardContent } from '../../components/ui/Card';

export const CommunitySection: React.FC = () => {
  const communityPillars = [
    {
      title: 'Tournament-Spec Standards',
      desc: 'Precision dual-shock & DualSense calibration, low-latency 4K gaming panels, and leveled tournament slate pool tables.',
      tag: 'HARDWARE QUALITY'
    },
    {
      title: 'Hygienic & Sanitized Gear',
      desc: 'Controllers, headsets, and pool cues are cleaned and sanitized between every player session for a fresh experience.',
      tag: 'COMFORT & HYGIENE'
    },
    {
      title: 'Fast Kitchen-to-Station Service',
      desc: 'Gamer Chow is prepared fresh in our dedicated snack bar and served straight to your gaming station without pausing the action.',
      tag: 'SEAMLESS HOSPITALITY'
    }
  ];

  return (
    <Section background="surface">
      <SectionHeading
        badge="PLATFORM STANDARD"
        badgeVariant="blue"
        title="Built for Esports Lounges & Players"
        subtitle="Engineered for any modern gaming cafe or cue-sports venue to deliver seamless bookings, sanitized hardware, and fast kitchen-to-bay service."
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-6xl mx-auto">
        {communityPillars.map((item, idx) => (
          <Card key={idx} variant="elevated" className="p-6 border-border/80">
            <CardContent className="p-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-brand-cyan bg-cyan-500/10 px-2 py-0.5 rounded border border-cyan-500/20 inline-block mb-3">
                {item.tag}
              </span>
              <h3 className="text-base sm:text-lg font-bold text-white mb-2">{item.title}</h3>
              <p className="text-xs sm:text-sm text-foreground-muted leading-relaxed">{item.desc}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Review integration notice */}
      <div className="mt-12 text-center text-xs text-foreground-subtle max-w-xl mx-auto">
        <p className="bg-surface p-4 rounded-xl border border-border/50">
          💬 Verified customer reviews and player shoutouts will connect directly to our Google Business and in-house feedback portal in subsequent updates.
        </p>
      </div>
    </Section>
  );
};
