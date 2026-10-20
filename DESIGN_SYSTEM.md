# DESIGN SYSTEM & BRAND GUIDELINES
## ESPL — Esports | Pool Lounge | Snack Bar
**Document Version:** 1.0.0  
**Status:** Approved Design System Specification  
**Design Philosophy:** Premium Gaming Lounge + Modern Hospitality + High-End Product Design

---

## 1. Design Philosophy & Aesthetic Principles

ESPL is not a noisy, neon-overloaded arcade from 1999, nor is it a sterile, generic corporate SaaS template. It is an upscale gaming sanctuary and social lounge designed for contemporary players.

### 1.1 Guiding Principles
1. **Sophisticated Dark Foundation:** Deep obsidian, graphite, and midnight blue surfaces that feel rich, cinematic, and easy on the eyes during prolonged sessions.
2. **Intentional Accent Glow:** Luminescent accents (Electric Blue, Neon Purple, Cyber Cyan, and Hot Magenta) are reserved strictly for high-priority interactive states, status badges, and hero focal points.
3. **Hospitality Warmth Meets Esports Precision:** Clean, legible typography and appetizing presentation for the food menu, contrasted with razor-sharp data tables and bracket trees for tournaments.
4. **Physicality & Tactile Depth:** Layered elevation using subtle 1px border highlights, gentle backdrop blurs (`backdrop-blur-md`), and purposeful micro-interactions that mirror physical console controllers.
5. **No Cheap Tropes:** No random particle confetti, no flashing neon banners, no low-contrast illegible text, and zero fake marketing fluff.

---

## 2. Color Palette & Token System

### 2.1 Surface & Background Tokens
All surfaces use custom HSL variables to guarantee smooth theme transitions and consistent contrast ratios.

| Token | Hex Equivalent | Description | Usage |
| :--- | :--- | :--- | :--- |
| `--bg-void` | `#08090C` | Deepest pitch dark | Canvas background, modal scrim backdrop |
| `--bg-surface-1` | `#0E1017` | Obsidian base | Primary card background, navigation bar |
| `--bg-surface-2` | `#161924` | Elevated graphite | Card interior, dropdowns, input background |
| `--bg-surface-3` | `#1E2333` | Interactive hover | Hover states, active tabs, secondary buttons |
| `--border-subtle` | `rgba(255, 255, 255, 0.08)` | 1px hairline border | Card dividers, input borders |
| `--border-highlight`| `rgba(255, 255, 255, 0.16)` | Active boundary | Focused inputs, hovered cards |

### 2.2 Primary Brand & Accent Tokens

| Brand Color | Token | Hex | Role & Psychology |
| :--- | :--- | :--- | :--- |
| **Electric Blue** | `--color-brand-blue` | `#2563EB` | PlayStation-inspired authority, primary CTAs, active bookings |
| **Neon Purple** | `--color-brand-purple` | `#9333EA` | Lounge atmosphere, tournament badges, VIP tiers |
| **Cyber Cyan** | `--color-brand-cyan` | `#06B6D4` | High-tech clarity, pool table highlights, available station slots |
| **Pulse Magenta** | `--color-brand-magenta`| `#E11D48` | Snack bar excitement, hot specials, urgent alerts, overtime flags |
| **Gold XP** | `--color-brand-gold` | `#F59E0B` | Gamer XP points, trophy icons, loyalty tier progression |

### 2.3 Semantic Status Tokens

| Status | Color Token | Hex | Badge Semantic |
| :--- | :--- | :--- | :--- |
| **Available / Success** | `--color-success` | `#10B981` | Station Ready, Booking Confirmed, Slot Free |
| **Warning / Hold** | `--color-warning` | `#F59E0B` | Slot Reserved (10m hold), Session Ending Soon |
| **Occupied / Busy** | `--color-busy` | `#3B82F6` | Station In-Session, Tournament Live |
| **Critical / Error** | `--color-danger` | `#EF4444` | Session Overtime, Double-booking prevented, Cancelled |

---

## 3. Typography Hierarchy

### 3.1 Font Stack
* **Display & Headings:** `Outfit`, sans-serif (Geometric, high-impact, modern European arcade feel).
* **Body & User Interface:** `Inter`, -apple-system, BlinkMacSystemFont, sans-serif (Supreme readability at 12–16px across iOS and Android).
* **Numerical & Data:** `JetBrains Mono`, monospace (Fixed-width slot times, pricing, booking IDs, match scores).

### 3.2 Type Scale

| Level | Size | Weight | Tracking | Line Height | Usage |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Hero Display** | 48px – 64px | 800 (Extrabold) | -0.03em | 1.1 | Homepage Hero Title |
| **H1** | 36px – 44px | 700 (Bold) | -0.02em | 1.15 | Section Headings, Page Titles |
| **H2** | 28px – 32px | 700 (Bold) | -0.015em| 1.2 | Card Titles, Modal Headers |
| **H3** | 20px – 24px | 600 (Semibold) | -0.01em | 1.3 | Station Names, Menu Items |
| **Body Large** | 18px | 400 / 500 | 0 | 1.5 | Hero Subtext, Introductory copy |
| **Body Regular** | 15px – 16px | 400 (Regular) | 0 | 1.5 | Default text, descriptions |
| **Body Small** | 13px – 14px | 500 (Medium) | +0.01em | 1.4 | Form labels, metadata |
| **Caption / Code**| 11px – 12px | 600 (Semibold) | +0.04em | 1.3 | Badges, Timestamps, Tokens |

---

## 4. Spacing, Radius & Elevation System

### 4.1 Spacing Scale (4px Base Grid)
* `xs`: 4px
* `sm`: 8px
* `md`: 12px
* `lg`: 16px
* `xl`: 24px
* `2xl`: 32px
* `3xl`: 48px
* `4xl`: 64px

### 4.2 Corner Radii
* `radius-sm`: 6px (Badges, tags, small inputs)
* `radius-md`: 10px (Standard buttons, dropdowns, inputs)
* `radius-lg`: 16px (Cards, modal dialogs, drawers)
* `radius-xl`: 24px (Hero containers, floating bottom navigation)
* *Rule:* Never use excessive pill rounding on standard content cards. Keep geometric structure crisp.

### 4.3 Shadows & Ambient Glows
* **Subtle Elevation:** `0 4px 20px -2px rgba(0, 0, 0, 0.5)`
* **Blue Brand Glow:** `0 0 25px -5px rgba(37, 99, 235, 0.35)`
* **Purple Brand Glow:** `0 0 25px -5px rgba(147, 51, 234, 0.35)`
* **Cyan Ambient:** `0 0 20px -4px rgba(6, 182, 212, 0.3)`

---

## 5. Core UI Component Specifications

### 5.1 Interactive Buttons
* **Primary (Glow Action):** Solid Electric Blue or Neon Purple with subtle radial gradient. Slight scale on press (`active:scale-[0.98]`). High contrast white text.
* **Secondary (Ghost Outline):** Dark surface with `--border-subtle`, brightening on hover with subtle cyan/purple hairline border.
* **Touch Target:** Minimum 44px × 44px on all viewports.

### 5.2 Station Cards (PS5, PS4, Pool Table)
* Header with Station Type badge (`PS5`, `PS4`, `POOL`).
* Hardware specification chips (4K HDR OLED, DualSense Controller, Pro Slate).
* Live status pill (e.g. `AVAILABLE NOW`, `IN SESSION: 24m remaining`).
* Rate display: 30m / 1h side-by-side toggle.

### 5.3 Food & Beverage Cards (Gamer Chow)
* Clean high-res food photo container with subtle gradient vignette.
* Thematic dish title (e.g. `Respawn Burger & Fries`, `Game Over Brownie`).
* Dietary indicator badge (Green dot for Veg, Red triangle for Non-Veg).
* Clear price tag formatted in Indian Rupee notation (`₹140`).
* Quick "+ Add to Station" button.

### 5.4 Digital Pass & QR Ticket
* High-contrast dark ticket design with perforated visual seam.
* Crisp SVG QR code optimized for scanning in dim lounge lighting.
* Big monospace session slot time (`18:30 – 19:30`).
* Station allocation tag (`STATION #PS5-02`).

---

## 6. Motion & Micro-Interactions

### 6.1 Transition Timing
* Quick feedback (buttons, toggles): `150ms ease-out`
* Drawer, modal, accordion expands: `250ms cubic-bezier(0.16, 1, 0.3, 1)`
* Page view transitions: `200ms ease`

### 6.2 Accessibility & Reduced Motion
* Strict support for `@media (prefers-reduced-motion: reduce)`.
* All flashing, ambient glows, or pulsing animations are replaced with clean, static indicators when reduced motion is preferred.

---

## 7. Responsive Breakpoint Strategy

* **Mobile Compact (`320px – 389px`):** Single column, stacked station options, bottom bar navigation.
* **Mobile Standard (`390px – 639px`):** Optimized cards, touch-friendly booking carousel, full-screen checkout modal.
* **Tablet (`640px – 1023px`):** 2-column station grid, collapsible drawer navigation, split food menu.
* **Desktop (`1024px – 1439px`):** 3-column station grid, persistent summary sidebar during booking, expansive tournament bracket viewer.
* **Ultra-wide (`1440px+`):** Max container width capped at 1280px or 1400px for admin dashboards to prevent excessive eye travel.
