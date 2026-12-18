import React from 'react';
import { Link } from 'react-router-dom';
import { Section } from '../../components/ui/Section';
import { SectionHeading } from '../../components/ui/SectionHeading';
import { Card, CardHeader, CardTitle, CardDescription } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';

export const LoyaltyPreview: React.FC = () => {
  const tiers = [
    {
      name: 'Bronze Player',
      range: '0 – 499 XP',
      perk: 'Base tier, standard session rewards, early tournament registration access.',
      badge: 'STARTER'
    },
    {
      name: 'Silver Gamer',
      range: '500 – 1,499 XP',
      perk: '5% discount on Gamer Chow snacks, 1.2x XP earning rate on console gaming.',
      badge: 'POPULAR'
    },
    {
      name: 'Gold Elite',
      range: '1,500 – 3,499 XP',
      perk: '10% food discount, 15 minutes complimentary gaming bonus per month.',
      badge: 'ELITE'
    },
    {
      name: 'Platinum Champion',
      range: '3,500+ XP',
      perk: 'VIP priority console reservation, free tournament entries, custom gamer jersey.',
      badge: 'PRESTIGE'
    }
  ];

  return (
    <Section background="gradient">
      <SectionHeading
        badge="LOUNGE XP REWARDS"
        badgeVariant="gold"
        title="Play • Earn • Level Up • Redeem"
        subtitle="Every hour you game and every snack you order earns XP points. Turn your match time into free station extensions, food perks, and exclusive tournament entry."
      />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {tiers.map((tier, idx) => (
          <Card key={idx} variant="elevated" className="flex flex-col h-full border-border/70 hover:border-amber-400/40 transition-colors">
            <CardHeader className="flex-1 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <Badge variant="gold" size="sm">{tier.badge}</Badge>
                  <span className="text-xs font-mono font-bold text-amber-300">{tier.range}</span>
                </div>
                <CardTitle className="text-lg">{tier.name}</CardTitle>
                <CardDescription className="mt-2 text-xs sm:text-sm">
                  {tier.perk}
                </CardDescription>
              </div>

              <div className="mt-6 pt-3 border-t border-border/50 text-[11px] text-foreground-subtle flex items-center justify-between">
                <span>Tier Progression</span>
                <span className="text-amber-400 font-semibold">Tier #{idx + 1}</span>
              </div>
            </CardHeader>
          </Card>
        ))}
      </div>

      <div className="mt-12 text-center">
        <Link to="/rewards">
          <Button variant="secondary" size="md">
            Explore Full XP Loyalty & Perks Program
          </Button>
        </Link>
      </div>
    </Section>
  );
};
