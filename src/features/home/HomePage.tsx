import React from 'react';
import { HeroSection } from './HeroSection';
import { ExperiencePreview } from './ExperiencePreview';
import { FoodPreview } from './FoodPreview';
import { TournamentPreview } from './TournamentPreview';
import { LoyaltyPreview } from './LoyaltyPreview';
import { OffersPreview } from './OffersPreview';
import { CommunitySection } from './CommunitySection';
import { LocationSection } from './LocationSection';

export const HomePage: React.FC = () => {
  return (
    <div className="flex flex-col w-full">
      <HeroSection />
      <ExperiencePreview />
      <FoodPreview />
      <TournamentPreview />
      <LoyaltyPreview />
      <OffersPreview />
      <CommunitySection />
      <LocationSection />
    </div>
  );
};
