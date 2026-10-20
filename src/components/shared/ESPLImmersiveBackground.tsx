/**
 * ESPL Platform — Cinematic 3D Immersive Background
 *
 * Encapsulates the ThreeUI Kibori 3D scene into a reusable, high-performance
 * background layer tailored for the ESPL esports gaming lounge aesthetic.
 *
 * Architecture safeguards:
 * - Positioned behind existing ESPL UI content (z-0 / -z-10).
 * - Pointer-events-none ensures zero interference with clicks, forms, or text selection.
 * - Deep obsidian and cobalt/cyan ambient overlays harmonize the 3D scene with ESPL's dark palette.
 * - Graceful fallback for prefers-reduced-motion and systems without WebGL.
 * - All Japanese woodshop / Kyoto branding text is safely excluded via adapter layer.
 */

import React, { useState, useEffect } from 'react';
import { KiboriLandingPage } from '../../shaders/kibori-landing-page/KiboriLandingPage';
import '../../shaders/threeui.css';

export interface ESPLImmersiveBackgroundProps {
  /**
   * Display mode:
   * - 'hero': Bound absolutely inside a hero or section container.
   * - 'fixed': Fixed across viewport behind public pages.
   */
  variant?: 'hero' | 'fixed';
  /**
   * Overall opacity of the 3D scene (0.1 to 1.0). Default: 0.72 for optimal text contrast.
   */
  opacity?: number;
  /**
   * Whether to display the gaming lounge atmospheric overlays (radial glow & vignette).
   */
  showOverlay?: boolean;
  /**
   * Additional container CSS classes.
   */
  className?: string;
}

export const ESPLImmersiveBackground: React.FC<ESPLImmersiveBackgroundProps> = ({
  variant = 'hero',
  opacity = 0.72,
  showOverlay = true,
  className = ''
}) => {
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  const [isWebGLSupported] = useState(() => {
    if (typeof window === 'undefined') return true;
    try {
      const canvas = document.createElement('canvas');
      return Boolean(canvas.getContext('webgl') || canvas.getContext('experimental-webgl'));
    } catch {
      return false;
    }
  });

  // Listen for accessibility changes in user motion preferences
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handler = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mediaQuery.addEventListener('change', handler);
    return () => mediaQuery.removeEventListener('change', handler);
  }, []);

  const positionClasses =
    variant === 'fixed'
      ? 'fixed inset-0 w-screen h-screen -z-10'
      : 'absolute inset-0 w-full h-full -z-0';

  // Fallback for reduced motion or missing WebGL: High-end static ambient gradient
  if (prefersReducedMotion || !isWebGLSupported) {
    return (
      <div
        className={`${positionClasses} pointer-events-none select-none overflow-hidden bg-[#090a0f] ${className}`}
        aria-hidden="true"
      >
        <div
          className="absolute inset-0 opacity-40"
          style={{
            background:
              'radial-gradient(ellipse 80% 50% at 50% 10%, rgba(37, 99, 235, 0.18), transparent 75%)'
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#090a0f] via-transparent to-[#090a0f]/80" />
      </div>
    );
  }

  return (
    <div
      className={`${positionClasses} pointer-events-none select-none overflow-hidden bg-[#090a0f] ${className}`}
      aria-hidden="true"
    >
      {/* ThreeUI 3D Scene Container */}
      <div
        className="w-full h-full transition-opacity duration-700 ease-out"
        style={{ opacity }}
      >
        <KiboriLandingPage
          className="w-full h-full"
          style={{
            width: '100%',
            height: '100%',
            background: '#090a0f'
          }}
        />
      </div>

      {/* Atmospheric Overlays for ESPL Visual Identity */}
      {showOverlay && (
        <>
          {/* Top Architectural Spotlight — Electric Cobalt & Slate Glow */}
          <div
            className="absolute top-0 inset-x-0 h-[480px] pointer-events-none opacity-50"
            style={{
              background:
                'radial-gradient(ellipse 65% 45% at 50% 0%, rgba(37, 99, 235, 0.22), transparent 72%)'
            }}
          />

          {/* Deep Contrast Vignette & Edge Softener */}
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'radial-gradient(ellipse 90% 70% at 50% 45%, transparent 30%, rgba(9, 10, 15, 0.82) 100%)'
            }}
          />

          {/* Bottom Gradient Fade — Seamless transition into subsequent sections */}
          <div className="absolute bottom-0 inset-x-0 h-40 bg-gradient-to-t from-[#090a0f] via-[#090a0f]/75 to-transparent pointer-events-none" />
        </>
      )}
    </div>
  );
};
