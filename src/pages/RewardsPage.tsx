import React from 'react';
import { Section } from '../components/ui/Section';
import { SectionHeading } from '../components/ui/SectionHeading';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';

export const RewardsPage: React.FC = () => {
  const tiers = [
    {
      name: 'Bronze Player',
      range: '0 – 499 XP',
      badge: 'TIER 1',
      perks: [
        'Earn 1 XP per ₹10 spent',
        'Standard station reservations',
        'Early tournament notice'
      ]
    },
    {
      name: 'Silver Gamer',
      range: '500 – 1,499 XP',
      badge: 'TIER 2',
      perks: [
        '5% discount on all food & snacks',
        '1.2x XP multiplier on gaming hours',
        'Free controller swap'
      ]
    },
    {
      name: 'Gold Elite',
      range: '1,500 – 3,499 XP',
      badge: 'TIER 3',
      perks: [
        '10% food discount',
        '15 min free gaming bonus monthly',
        '1.5x XP multiplier',
        'Priority station booking line'
      ]
    },
    {
      name: 'Platinum Champion',
      range: '3,500+ XP',
      badge: 'TIER 4',
      perks: [
        'VIP priority on all PS5 stations',
        'Free entry into monthly cup',
        'Complimentary dessert on visit',
        'Official Lounge Member Jersey'
      ]
    }
  ];

  const rewardStore = [
    { name: 'Complimentary Noob Fries', cost: '150 XP', category: 'Snack Bar' },
    { name: '30-Minute Console Extension', cost: '250 XP', category: 'Gaming' },
    { name: 'Free Steering Wheel Session', cost: '200 XP', category: 'Peripherals' },
    { name: '1-Hour PS5 Gaming Pass', cost: '400 XP', category: 'VIP Gaming' },
    { name: 'Game Over Brownie Treat', cost: '220 XP', category: 'Dessert' }
  ];

  return (
    <div className="flex flex-col w-full py-6 sm:py-10">
      <Section background="transparent">
        <SectionHeading
          badge="LOYALTY ARCHITECTURE"
          badgeVariant="gold"
          title="Lounge XP & Player Progression"
          subtitle="Transform your lounge sessions into tangible perks. Earn points automatically on every console booking, pool game, and snack order."
        />

        {/* 4-Column Tier Matrix */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-16">
          {tiers.map((t, idx) => (
            <Card key={idx} variant="elevated" className="flex flex-col border-border/80">
              <CardHeader className="p-6">
                <div className="flex items-center justify-between mb-2">
                  <Badge variant="gold" size="sm">{t.badge}</Badge>
                  <span className="text-xs font-sans font-semibold text-amber-400">{t.range}</span>
                </div>
                <CardTitle className="text-lg sm:text-xl font-display">{t.name}</CardTitle>
                <CardDescription className="text-xs mt-1">Unlock with match play</CardDescription>
              </CardHeader>

              <CardContent className="p-6 pt-0 flex-1">
                <div className="pt-3 border-t border-border/50">
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-foreground-subtle mb-3">
                    Tier Benefits:
                  </h4>
                  <ul className="space-y-2 text-xs sm:text-sm text-foreground-muted">
                    {t.perks.map((p, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="text-amber-400 font-bold">✓</span>
                        <span>{p}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Reward Store Items Preview */}
        <div className="rounded-2xl bg-surface-elevated border border-border/80 p-6 sm:p-8 max-w-4xl mx-auto mb-16">
          <div className="flex items-center justify-between pb-4 border-b border-border/60 mb-6">
            <div>
              <Badge variant="blue" size="sm">REDEMPTION STORE</Badge>
              <h3 className="text-xl font-bold text-white mt-1 font-display">
                What You Can Redeem With XP
              </h3>
            </div>
            <span className="text-xs text-foreground-subtle">
              Single-use counter vouchers
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {rewardStore.map((r, i) => (
              <div
                key={i}
                className="p-4 rounded-xl bg-surface border border-border/60 flex items-center justify-between"
              >
                <div>
                  <h4 className="text-sm font-bold text-white">{r.name}</h4>
                  <span className="text-xs text-foreground-subtle">{r.category}</span>
                </div>
                <span className="font-sans text-xs font-bold text-amber-400 bg-amber-500/10 px-2.5 py-1 rounded-md border border-amber-500/20">
                  {r.cost}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Referral Scheme Section */}
        <div className="rounded-2xl bg-surface-elevated border border-border/80 p-8 max-w-3xl mx-auto text-center">
          <Badge variant="blue" size="sm">REFERRAL LOOP</Badge>
          <h3 className="text-xl font-bold text-white mt-2 font-display">
            Invite Your Squad, Earn Together
          </h3>
          <p className="text-sm text-foreground-muted mt-2 max-w-xl mx-auto leading-relaxed">
            Every registered player receives a personal referral code. When your friend completes their first verified session at ArenaOS, both of you unlock 100 bonus XP.
          </p>
        </div>
      </Section>
    </div>
  );
};
