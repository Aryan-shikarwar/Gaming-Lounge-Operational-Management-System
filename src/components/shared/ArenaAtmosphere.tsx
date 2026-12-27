import React from 'react';

export interface ArenaAtmosphereProps {
  variant?: 'hero' | 'fixed';
  opacity?: number;
  className?: string;
}

/**
 * Lightweight, original ArenaOS backdrop.
 *
 * The effect is CSS-only: it does not embed an unrelated third-party landing
 * page, create a cross-origin iframe, or depend on WebGL being available.
 */
export const ArenaAtmosphere: React.FC<ArenaAtmosphereProps> = ({
  variant = 'hero',
  opacity = 0.7,
  className = '',
}) => {
  const placement = variant === 'fixed' ? 'fixed inset-0' : 'absolute inset-0';

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none select-none overflow-hidden ${placement} ${className}`}
      style={{ opacity }}
    >
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 62% 58% at 78% 18%, rgba(33, 104, 218, 0.30), transparent 72%), radial-gradient(ellipse 55% 54% at 12% 76%, rgba(0, 186, 176, 0.18), transparent 70%), linear-gradient(145deg, #080d18 0%, #0b1220 52%, #070b14 100%)',
        }}
      />
      <div
        className="absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            'linear-gradient(rgba(148, 163, 184, 0.12) 1px, transparent 1px), linear-gradient(90deg, rgba(148, 163, 184, 0.12) 1px, transparent 1px)',
          backgroundSize: '48px 48px',
          maskImage: 'linear-gradient(to bottom, black, transparent 88%)',
        }}
      />
      <div className="absolute -right-24 top-12 h-80 w-80 rounded-full bg-blue-500/10 blur-3xl" />
      <div className="absolute -bottom-32 left-1/4 h-80 w-80 rounded-full bg-cyan-400/10 blur-3xl" />
      <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-[#080d18] via-[#080d18]/70 to-transparent" />
    </div>
  );
};
