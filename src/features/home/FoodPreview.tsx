import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Section } from '../../components/ui/Section';
import { SectionHeading } from '../../components/ui/SectionHeading';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Tabs } from '../../components/ui/Tabs';
import { ARENAOS_MENU_ITEMS, type MenuItem } from '../../config/arenaosData';
import { getMenuItems } from '../../services/menuService';
import { formatINR } from '../../lib/utils';

export const FoodPreview: React.FC = () => {
  const [items, setItems] = useState<MenuItem[]>(ARENAOS_MENU_ITEMS);
  const [activeTab, setActiveTab] = useState<'all' | 'mains' | 'sides' | 'desserts'>('all');

  useEffect(() => {
    getMenuItems().then((data) => {
      if (data && data.length > 0) {
        setItems(data);
      }
    });
  }, []);

  const filterTabs = [
    { id: 'all', label: 'All Items' },
    { id: 'mains', label: 'Mains & Rolls' },
    { id: 'sides', label: 'Fries & Sides' },
    { id: 'desserts', label: 'Desserts' }
  ];

  const filteredItems = items.filter((item) => {
    if (activeTab === 'all') return true;
    return item.category === activeTab;
  }).slice(0, 8); // Top items for preview

  return (
    <Section background="gradient">
      <SectionHeading
        badge="SNACK BAR"
        badgeVariant="magenta"
        title="Gamer Chow & Snack Bar"
        subtitle="Fresh, made-to-order comfort food crafted for uninterrupted gaming sessions. From loaded burgers to fiery peri-peri fries and post-match desserts."
      />

      <div className="flex justify-center mb-10">
        <Tabs tabs={filterTabs} activeTab={activeTab} onChange={(id) => setActiveTab(id as any)} />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {filteredItems.map((item: MenuItem) => (
          <Card key={item.id} variant="elevated" className="flex flex-col h-full hover:border-brand-magenta/40 transition-colors">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-2 mb-2">
                {/* Veg / Non-Veg Indicator */}
                <span className="flex items-center gap-1.5 text-xs font-semibold">
                  <span
                    className={`inline-block w-3 h-3 rounded-sm border ${
                      item.isVeg ? 'border-emerald-500 p-0.5' : 'border-red-500 p-0.5'
                    }`}
                  >
                    <span
                      className={`block w-full h-full rounded-full ${
                        item.isVeg ? 'bg-emerald-500' : 'bg-red-500'
                      }`}
                    />
                  </span>
                  <span className="text-[11px] text-foreground-subtle">
                    {item.isVeg ? 'VEG' : 'NON-VEG'}
                  </span>
                </span>

                {item.badge && <Badge variant="magenta" size="sm">{item.badge}</Badge>}
              </div>

              <div className="flex items-baseline justify-between gap-2">
                <CardTitle className="text-base sm:text-lg">{item.name}</CardTitle>
              </div>
              <div className="text-lg font-bold text-white font-display mt-1 tracking-tight">
                {formatINR(item.price)}
              </div>
              <CardDescription>{item.description}</CardDescription>
            </CardHeader>

            <CardContent className="mt-auto pt-4 flex items-center justify-between border-t border-white/[0.06] text-xs text-slate-400">
              <span>{item.categoryLabel}</span>
              {item.isSpicy && <span className="text-amber-400 font-medium">🌶️ Spicy</span>}
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="mt-12 flex flex-col sm:flex-row items-center justify-center gap-4">
        <Link to="/food">
          <Button variant="primary" size="md" className="px-6">
            View Full Menu ({ARENAOS_MENU_ITEMS.length} Items) →
          </Button>
        </Link>
        <Link to="/book">
          <Button variant="outline" size="md">
            Order With Station Booking
          </Button>
        </Link>
      </div>
    </Section>
  );
};
