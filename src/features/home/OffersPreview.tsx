import React from 'react';
import { Section } from '../../components/ui/Section';
import { SectionHeading } from '../../components/ui/SectionHeading';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { ARENAOS_OFFERS_PLACEHOLDER } from '../../config/arenaosData';

export const OffersPreview: React.FC = () => {
  return (
    <Section background="surface">
      <SectionHeading
        badge="PROMOTIONS & COMBOS"
        badgeVariant="cyan"
        title="Active Lounge Offers"
        subtitle="Special squad discounts, weekday gaming passes, and combo deals managed directly through our lounge desk."
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl mx-auto">
        {ARENAOS_OFFERS_PLACEHOLDER.map((offer) => (
          <Card key={offer.id} variant="elevated" className="border-border/80 hover:border-brand-cyan/40 transition-colors">
            <CardHeader>
              <div className="flex items-center justify-between gap-2 mb-2">
                <Badge variant="cyan" size="sm">{offer.discountBadge}</Badge>
                <span className="font-mono text-xs font-bold text-white bg-white/10 px-2 py-0.5 rounded border border-white/10">
                  {offer.code}
                </span>
              </div>
              <CardTitle>{offer.title}</CardTitle>
              <CardDescription className="mt-1">{offer.description}</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-[11px] text-foreground-subtle italic border-t border-border/40 pt-3">
                * {offer.terms}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>
    </Section>
  );
};
