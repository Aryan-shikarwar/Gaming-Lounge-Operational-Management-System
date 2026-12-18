import React, { useState } from 'react';
import { Section } from '../components/ui/Section';
import { SectionHeading } from '../components/ui/SectionHeading';
import { Tabs } from '../components/ui/Tabs';
import { Badge } from '../components/ui/Badge';
import { Card } from '../components/ui/Card';

export const GalleryPage: React.FC = () => {
  const [activeCategory, setActiveCategory] = useState<'all' | 'gaming' | 'pool' | 'food' | 'lounge'>('all');

  const categories = [
    { id: 'all', label: 'All Photos' },
    { id: 'gaming', label: 'Console Arena' },
    { id: 'pool', label: 'Pool Tables' },
    { id: 'food', label: 'Gamer Chow' },
    { id: 'lounge', label: 'Lounge Vibe' }
  ];

  const galleryItems = [
    {
      id: 'g1',
      category: 'gaming',
      title: 'PS5 Flagship Station',
      subtitle: '4K OLED Display & DualSense Wireless',
      accent: 'blue',
      tag: 'PS5 ARENA'
    },
    {
      id: 'g2',
      category: 'pool',
      title: 'Tournament Pool Table',
      subtitle: 'Regulation Felt Slate & Ambient Overhead Lighting',
      accent: 'cyan',
      tag: 'CHAMPIONSHIP SLATE'
    },
    {
      id: 'g3',
      category: 'food',
      title: 'Respawn Burger & Seasoned Fries',
      subtitle: 'House Special Gourmet Snack Bar Combo',
      accent: 'magenta',
      tag: 'GAMER CHOW'
    },
    {
      id: 'g4',
      category: 'gaming',
      title: 'Multiplayer Co-op Bay',
      subtitle: 'PS4 4-Player Couch Gaming Setup',
      accent: 'purple',
      tag: 'CO-OP ARENA'
    },
    {
      id: 'g5',
      category: 'food',
      title: 'Rage Quit Peri-Peri Fries',
      subtitle: 'Smoky spiced fries with house chipotle emulsion',
      accent: 'magenta',
      tag: 'SNACK BAR'
    },
    {
      id: 'g6',
      category: 'lounge',
      title: 'Lounge Seating & Reception',
      subtitle: 'Acoustic comfort and air-conditioned environment',
      accent: 'blue',
      tag: 'RECEPTION'
    }
  ];

  const filteredItems = galleryItems.filter((item) => {
    if (activeCategory === 'all') return true;
    return item.category === activeCategory;
  });

  return (
    <div className="flex flex-col w-full py-6 sm:py-10">
      <Section background="transparent">
        <SectionHeading
          badge="VISUAL SHOWCASE"
          badgeVariant="blue"
          title="Lounge Atmosphere & Facilities"
          subtitle="Take a visual tour through our gaming stations, tournament pool lounge, and artisan snack bar located in the Central Gaming Hub."
        />

        <div className="flex justify-center mb-10">
          <Tabs
            tabs={categories}
            activeTab={activeCategory}
            onChange={(id) => setActiveCategory(id as any)}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 mb-16">
          {filteredItems.map((item) => (
            <Card
              key={item.id}
              variant="elevated"
              className="flex flex-col border-border/80 group overflow-hidden"
            >
              {/* Aspect Ratio Image Container */}
              <div className="relative aspect-[16/10] bg-surface flex flex-col justify-end p-6 border-b border-border/60 overflow-hidden">
                <div className="absolute inset-0 bg-gradient-to-t from-surface via-surface/40 to-transparent" />
                <div
                  className={`absolute top-0 right-0 w-32 h-32 rounded-full blur-xl opacity-15 ${
                    item.accent === 'blue'
                      ? 'bg-blue-600'
                      : item.accent === 'cyan'
                      ? 'bg-sky-500'
                      : item.accent === 'purple'
                      ? 'bg-indigo-600'
                      : 'bg-rose-500'
                  }`}
                />

                <div className="relative z-10">
                  <Badge variant={item.accent as any} size="sm">{item.tag}</Badge>
                  <h4 className="text-lg font-bold text-white mt-2 group-hover:text-blue-400 transition-colors">
                    {item.title}
                  </h4>
                  <p className="text-xs text-foreground-muted mt-1 leading-relaxed">
                    {item.subtitle}
                  </p>
                </div>
              </div>
            </Card>
          ))}
        </div>

        <div className="text-center text-xs text-foreground-subtle max-w-xl mx-auto">
          <p className="p-3 rounded-lg bg-surface/50 border border-border/40">
            📷 Direct high-resolution photography feeds will link to Supabase Storage as new client media assets are integrated.
          </p>
        </div>
      </Section>
    </div>
  );
};
