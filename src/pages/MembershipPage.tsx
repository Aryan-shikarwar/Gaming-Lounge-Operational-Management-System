import React from 'react';
import { Link } from 'react-router-dom';
import { Section } from '../components/ui/Section';
import { SectionHeading } from '../components/ui/SectionHeading';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';

export const MembershipPage: React.FC = () => {
  const passes = [
    {
      title: 'Squad Gaming Pass',
      badge: 'FLEXIBLE',
      hours: '10 Hours Pre-paid',
      price: '₹1,050 [Preview]',
      perks: [
        'Valid on any PS5 or PS4 station',
        'Shareable with 1 friend',
        'Valid for 45 days',
        'Complimentary controller swap'
      ]
    },
    {
      title: 'Monthly Gamer Club',
      badge: 'MOST POPULAR',
      hours: '25 Hours + Perks',
      price: '₹2,400 [Preview]',
      perks: [
        'Dedicated console booking line',
        '10% discount on Gamer Chow food',
        '1 Free tournament entry per month',
        'Valid for 30 days'
      ]
    },
    {
      title: 'Cue Master Pool Pass',
      badge: 'CUE SPORTS',
      hours: '15 Pool Hours',
      price: '₹2,200 [Preview]',
      perks: [
        'Guaranteed table priority',
        'Free cue stick chalk & accessories',
        'Valid for 60 days',
        'Access to member-only 8-ball ladder'
      ]
    }
  ];

  return (
    <div className="flex flex-col w-full py-6 sm:py-10">
      <Section background="transparent">
        <SectionHeading
          badge="PASSES & SUBSCRIPTIONS"
          badgeVariant="gold"
          title="Lounge Memberships & Pre-paid Passes"
          subtitle="Frequent players save on hourly console and pool time with prepaid multi-hour passes and monthly club memberships."
        />

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 max-w-6xl mx-auto mb-16">
          {passes.map((pass, idx) => (
            <Card key={idx} variant="elevated" className="flex flex-col border-border/80">
              <CardHeader className="p-6">
                <div className="flex items-center justify-between mb-2">
                  <Badge variant="gold" size="sm">{pass.badge}</Badge>
                  <span className="text-xs font-sans font-semibold text-slate-300">{pass.hours}</span>
                </div>
                <CardTitle className="text-xl font-display">{pass.title}</CardTitle>
                <div className="text-2xl font-bold text-white font-display mt-2">{pass.price}</div>
                <CardDescription className="text-xs mt-1">Pre-paid hourly bundle</CardDescription>
              </CardHeader>

              <CardContent className="p-6 pt-0 flex-1">
                <div className="pt-3 border-t border-border/50">
                  <ul className="space-y-2 text-xs sm:text-sm text-foreground-muted">
                    {pass.perks.map((p, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="text-brand-primary font-bold">✓</span>
                        <span>{p}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </CardContent>

              <CardFooter className="p-6 pt-0">
                <Link to="/contact" className="w-full">
                  <Button variant="secondary" size="sm" className="w-full">
                    Inquire at Front Desk
                  </Button>
                </Link>
              </CardFooter>
            </Card>
          ))}
        </div>

        <div className="text-center text-xs text-foreground-subtle max-w-xl mx-auto">
          <p className="p-3 rounded-lg bg-surface/50 border border-border/40">
            ℹ️ Pass architecture is prepared for automatic hours tracking upon Supabase customer portal activation in Phase 4.
          </p>
        </div>
      </Section>
    </div>
  );
};
