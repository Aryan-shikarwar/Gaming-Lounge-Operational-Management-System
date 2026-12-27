import React from 'react';
import { Link } from 'react-router-dom';
import { Section } from '../../components/ui/Section';
import { SectionHeading } from '../../components/ui/SectionHeading';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { ARENAOS_TOURNAMENTS_PLACEHOLDER } from '../../config/arenaosData';

export const TournamentPreview: React.FC = () => {
  return (
    <Section background="surface">
      <SectionHeading
        badge="COMPETITIVE CIRCUIT"
        badgeVariant="purple"
        title="Esports & Pool Tournaments"
        subtitle="Prove your skills on the lounge stage. From weekly FC 24 knockout cups to Tekken fight nights and 8-ball pool championships."
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {ARENAOS_TOURNAMENTS_PLACEHOLDER.map((t) => (
          <Card key={t.id} variant="elevated" className="flex flex-col h-full border-border/80 hover:border-brand-purple/50 transition-colors">
            <CardHeader>
              <div className="flex items-center justify-between gap-2 mb-2">
                <Badge variant="purple" size="sm">{t.statusLabel}</Badge>
                <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">{t.format}</span>
              </div>
              <CardTitle className="text-lg">{t.title}</CardTitle>
              <p className="text-xs font-medium text-indigo-300 mt-1">{t.game}</p>
              <CardDescription className="text-xs text-slate-300 mt-2">
                Community tournament hosted with verified brackets, match seeding, and live leaderboards.
              </CardDescription>
            </CardHeader>

            <CardContent className="mt-auto">
              <div className="p-3.5 rounded-xl bg-surface/60 border border-white/[0.06] space-y-2 text-xs">
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">Entry Fee:</span>
                  <span className="font-bold text-white font-display">{t.entryFee}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">Prize Pool:</span>
                  <span className="font-bold text-emerald-400 font-display">{t.prizePool}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">Schedule:</span>
                  <span className="text-slate-300">{t.dateStatus}</span>
                </div>
              </div>
            </CardContent>

            <CardFooter>
              <Link to="/tournaments" className="w-full">
                <Button variant="secondary" size="sm" className="w-full">
                  View Tournament Details →
                </Button>
              </Link>
            </CardFooter>
          </Card>
        ))}
      </div>

      <div className="mt-12 text-center">
        <Link to="/tournaments">
          <Button variant="outline" size="md">
            View All Tournaments & Brackets
          </Button>
        </Link>
      </div>
    </Section>
  );
};
