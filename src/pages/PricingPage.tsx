import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Section } from '../components/ui/Section';
import { SectionHeading } from '../components/ui/SectionHeading';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { getStationPricingTiers, getPeripheralAddons, type StationPricingTier, type PeripheralAddonItem } from '../services/stationsService';

export const PricingPage: React.FC = () => {
  const [stationPricing, setStationPricing] = useState<StationPricingTier[]>([]);
  const [addons, setAddons] = useState<PeripheralAddonItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    let isMounted = true;
    Promise.all([getStationPricingTiers(), getPeripheralAddons()])
      .then(([tiers, addonList]) => {
        if (isMounted) {
          setStationPricing(tiers);
          setAddons(addonList);
        }
      })
      .catch(() => {
        // Handled by service layer fallback
      })
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const metaConfig: Record<string, { badge: string; accent: string; includes: string[]; bookSlug: string }> = {
    ps5: {
      badge: 'FLAGSHIP',
      accent: 'border-blue-500/40 text-blue-400',
      includes: ['4K HDR 120Hz display', '1x DualSense controller', 'Complete PS5 digital library'],
      bookSlug: 'ps5'
    },
    ps4: {
      badge: 'CO-OP CLASSIC',
      accent: 'border-purple-500/40 text-purple-400',
      includes: ['Full HD gaming display', '1x DualShock 4 controller', 'Multiplayer couch library'],
      bookSlug: 'ps4'
    },
    pool: {
      badge: 'PRECISION SLATE',
      accent: 'border-cyan-500/40 text-cyan-400',
      includes: ['Tournament felt & slate', 'Precision maple cues', 'Aramith match balls & chalk'],
      bookSlug: 'pool'
    }
  };

  const peripheralAddons = addons.length > 0 ? addons : [
    {
      id: 'addon-1',
      name: 'Extra Controller',
      price: 30,
      description: 'Add an additional DualSense / DualShock wireless controller for 2v2 or 4-player co-op matches.'
    },
    {
      id: 'addon-2',
      name: 'Steering Wheel Controller Rig',
      price: 50,
      description: 'Force-feedback racing wheel and pedal cockpit setup for Gran Turismo and competitive sim racers.'
    }
  ];

  const fallbackRates = [
    {
      category: 'PlayStation 5',
      categorySlug: 'ps5',
      rates: [
        { duration: '30 Minutes', price: 70 },
        { duration: '1 Hour', price: 120 }
      ]
    },
    {
      category: 'PlayStation 4',
      categorySlug: 'ps4',
      rates: [
        { duration: '30 Minutes', price: 60 },
        { duration: '1 Hour', price: 100 }
      ]
    },
    {
      category: 'Tournament Pool',
      categorySlug: 'pool',
      rates: [
        { duration: '30 Minutes', price: 100 },
        { duration: '1 Hour', price: 180 }
      ]
    }
  ];

  const displayTiers = stationPricing.length > 0
    ? stationPricing.map((t) => ({
        category: t.categoryName,
        categorySlug: t.categorySlug,
        rates: t.rates
      }))
    : fallbackRates;

  return (
    <div className="flex flex-col w-full py-6 sm:py-10">
      <Section background="transparent">
        <SectionHeading
          badge="TRANSPARENT PRICING"
          badgeVariant="blue"
          title="Session Rates & Peripherals"
          subtitle="Simple, honest session pricing with zero hidden charges. Pay per 30 minutes or save with 1-hour sessions."
        />

        {/* Primary Station Cards Grid with Loading State */}
        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mb-16">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-96 rounded-2xl bg-surface-elevated/60 border border-border/60 p-6 flex flex-col justify-between animate-pulse"
              >
                <div>
                  <div className="h-5 w-24 bg-surface rounded mb-4" />
                  <div className="h-6 w-40 bg-surface rounded mb-3" />
                  <div className="grid grid-cols-2 gap-3 my-6">
                    <div className="h-16 bg-surface rounded-xl" />
                    <div className="h-16 bg-surface rounded-xl" />
                  </div>
                  <div className="space-y-2">
                    <div className="h-3 w-3/4 bg-surface rounded" />
                    <div className="h-3 w-2/3 bg-surface rounded" />
                    <div className="h-3 w-1/2 bg-surface rounded" />
                  </div>
                </div>
                <div className="h-10 w-full bg-surface rounded-xl mt-6" />
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mb-16">
            {displayTiers.map((station, idx) => {
              const meta = metaConfig[station.categorySlug] || metaConfig.ps5;
              return (
                <Card key={idx} variant="elevated" className="flex flex-col border-border/80">
                  <CardHeader className="p-6 pb-4">
                    <div className="flex items-center justify-between mb-2">
                      <Badge variant="blue" size="sm">{meta.badge}</Badge>
                      <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">OFFICIAL RATE</span>
                    </div>
                    <CardTitle className="text-xl">{station.category}</CardTitle>
                    <CardDescription>Calibrated high-performance station</CardDescription>
                  </CardHeader>

                  <CardContent className="p-6 pt-0 flex-1">
                    {/* Rate Boxes */}
                    <div className="grid grid-cols-2 gap-3 my-4">
                      {station.rates.map((r, i) => (
                        <div
                          key={i}
                          className="p-3.5 rounded-xl bg-surface/70 border border-white/[0.06] text-center"
                        >
                          <span className="text-xs text-slate-400 block">{r.duration}</span>
                          <span className="text-2xl font-extrabold text-white font-display tracking-tight mt-1 block">
                            ₹{r.price}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="pt-4 border-t border-white/[0.08]">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-2">
                        Included with station:
                      </span>
                      <ul className="space-y-1.5 text-xs text-slate-300">
                        {meta.includes.map((inc, i) => (
                          <li key={i} className="flex items-center gap-2">
                            <span className="text-emerald-400 font-bold">✓</span>
                            <span>{inc}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </CardContent>

                  <CardFooter className="p-6 pt-0">
                    <Link to={`/book?station=${meta.bookSlug}`} className="w-full">
                      <Button variant="primary" size="md" className="w-full">
                        Book {station.category} →
                      </Button>
                    </Link>
                  </CardFooter>
                </Card>
              );
            })}
          </div>
        )}

        {/* Peripheral Add-ons Section */}
        <div className="rounded-2xl bg-surface-elevated border border-border/80 p-6 sm:p-8 max-w-4xl mx-auto mb-12">
          <div className="flex items-center justify-between pb-4 border-b border-border/60 mb-6">
            <div>
              <Badge variant="blue" size="sm">PERIPHERAL LOADOUT</Badge>
              <h3 className="text-xl font-bold text-white mt-1 font-display">
                Controller & Racing Add-ons
              </h3>
            </div>
            <span className="text-xs text-foreground-subtle hidden sm:inline-block">
              Add at counter or online checkout
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            {peripheralAddons.map((addon, i) => (
              <div key={i} className="p-5 rounded-xl bg-surface border border-border/80 flex flex-col justify-between">
                <div>
                  <div className="flex items-baseline justify-between">
                    <h4 className="text-base font-bold text-white">{addon.name}</h4>
                    <span className="text-lg font-bold text-white font-display">₹{addon.price}</span>
                  </div>
                  <span className="text-[11px] text-foreground-subtle block mb-2">{addon.rateType || 'per session'}</span>
                  <p className="text-xs text-foreground-muted leading-relaxed">{addon.description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Configurable Notice */}
        <div className="text-center text-xs text-foreground-subtle max-w-xl mx-auto">
          <p className="p-3 rounded-lg bg-surface/50 border border-border/40">
            📌 Rates are set according to client baseline specifications and are managed authoritatively via the lounge management system.
          </p>
        </div>
      </Section>
    </div>
  );
};
