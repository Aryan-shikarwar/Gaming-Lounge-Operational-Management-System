import React from 'react';
import { Link } from 'react-router-dom';
import { Section } from '../components/ui/Section';
import { Button } from '../components/ui/Button';

export const NotFoundPage: React.FC = () => {
  return (
    <div className="flex-1 flex items-center justify-center py-20">
      <Section background="transparent">
        <div className="max-w-md mx-auto text-center">
          <span className="text-6xl font-black font-mono text-brand-magenta tracking-widest block mb-4">
            404
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white mb-2 font-display">
            Respawn Required
          </h1>
          <p className="text-sm text-foreground-muted mb-8 leading-relaxed">
            The page you are looking for has been moved or does not exist in this lounge arena.
          </p>
          <div className="flex justify-center gap-4">
            <Link to="/">
              <Button variant="primary" size="md">
                Back to Lounge Home
              </Button>
            </Link>
            <Link to="/book">
              <Button variant="outline" size="md">
                Book a Station
              </Button>
            </Link>
          </div>
        </div>
      </Section>
    </div>
  );
};
