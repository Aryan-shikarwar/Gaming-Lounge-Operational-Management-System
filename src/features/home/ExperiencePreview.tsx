import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Section } from '../../components/ui/Section';
import { SectionHeading } from '../../components/ui/SectionHeading';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { ARENAOS_EXPERIENCES, type StationExperience } from '../../config/arenaosData';
import { getStationExperiences } from '../../services/stationsService';

export const ExperiencePreview: React.FC = () => {
  const [experiences, setExperiences] = useState<StationExperience[]>(ARENAOS_EXPERIENCES);

  useEffect(() => {
    getStationExperiences().then((data) => {
      if (data && data.length > 0) {
        setExperiences(data);
      }
    });
  }, []);

  return (
    <Section background="surface">
      <SectionHeading
        badge="THE ARENA"
        badgeVariant="blue"
        title="Gaming & Cue Sports Arena"
        subtitle="Designed from the ground up for high-precision esports and relaxed cue sports. Every station is calibrated for peak frame rates and ergonomic comfort."
      />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {experiences.map((exp) => {
          const badgeVariants: Record<string, 'blue' | 'purple' | 'cyan' | 'magenta'> = {
            blue: 'blue',
            purple: 'purple',
            cyan: 'cyan',
            magenta: 'magenta'
          };

          return (
            <Card
              key={exp.id}
              variant="elevated"
              className="flex flex-col h-full border-white/[0.08] hover:border-white/[0.2] transition-all duration-200 group"
            >
              <CardHeader className="pt-6">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <Badge variant={badgeVariants[exp.accentColor] || 'blue'} size="sm">
                    {exp.badge}
                  </Badge>
                  <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                    {exp.category}
                  </span>
                </div>
                <CardTitle className="text-lg">{exp.title}</CardTitle>
                <p className="text-xs font-medium text-slate-400 mt-1">{exp.tagline}</p>
                <CardDescription className="mt-2 text-xs leading-relaxed text-slate-300">{exp.description}</CardDescription>
              </CardHeader>

              <CardContent className="flex-1 flex flex-col justify-between">
                {/* Hardware Specs list */}
                <div className="space-y-1.5 my-3">
                  {exp.specs.map((spec, i) => (
                    <div key={i} className="flex items-center gap-2 text-xs text-slate-300">
                      <span className="text-blue-400 shrink-0 font-bold">•</span>
                      <span className="line-clamp-1">{spec}</span>
                    </div>
                  ))}
                </div>

                {/* Pricing Box */}
                <div className="p-3.5 rounded-xl bg-surface/60 border border-white/[0.06] mt-4">
                  <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">
                    Sample Rates
                  </div>
                  <div className="space-y-1.5">
                    {exp.pricing.map((price, idx) => (
                      <div key={idx} className="flex items-center justify-between text-xs">
                        <span className="text-slate-300">{price.duration}</span>
                        <span className="font-bold text-white font-display">{price.label}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </CardContent>

              <CardFooter>
                <Link to={`/book?station=${exp.category}`} className="w-full">
                  <Button variant="outline" size="sm" className="w-full">
                    Select Station →
                  </Button>
                </Link>
              </CardFooter>
            </Card>
          );
        })}
      </div>

      <div className="mt-12 text-center">
        <Link to="/pricing">
          <Button variant="secondary" size="md">
            View Complete Pricing & Peripherals Sheet
          </Button>
        </Link>
      </div>
    </Section>
  );
};
