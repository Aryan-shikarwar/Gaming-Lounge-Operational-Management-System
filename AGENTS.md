# AGENTS.MD — PERMANENT ENGINEERING RULES FOR ESPL

**Project:** ESPL — Esports | Pool Lounge | Snack Bar  
**Physical Address:** 2nd Floor, Shivam Complex, Dhobi Mor, B.Ed. Road, near Vidya Bharati Chinmaya Vidyalaya, Sadhudera, Birsanagar, Jamshedpur, Jharkhand 831004  
**Architectural Baseline:** React 19/18 + TypeScript + Vite + Tailwind CSS + Supabase (PostgreSQL 16, Auth, Storage, RLS)

---

## 1. Core Engineering Commandments

Any AI agent, developer, or automated process working on this codebase MUST abide strictly by the following rules:

### Rule 1: Preserve Established Architecture
Do NOT unilaterally introduce alternative frameworks (e.g., Next.js, Firebase, Redux, Prisma). The established architecture uses Vite, React, TypeScript, Tailwind CSS with semantic CSS tokens, and Supabase. Maintain this foundation.

### Rule 2: Never Overwrite or Rewrite Blindly
Always inspect existing code files and their directory dependencies before proposing or executing modifications. Incremental, disciplined, modular evolution is required.

### Rule 3: Zero Secrets in Frontend Code
Never commit or expose private backend keys (e.g., `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_KEY_SECRET`, `WHATSAPP_ACCESS_TOKEN`) in client code or `.env` templates intended for the browser. Only public environment variables (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) are permitted in client bundles.

### Rule 4: Zero Fake Business Information
Never invent:
- Fictional prices or rates
- Unconfirmed opening/closing hours
- Unconfirmed telephone numbers or email addresses
- Fabricated customer testimonials or star ratings
- Imaginary awards, certifications, or statistics
If a data point has not been verified by the client, it MUST be marked as configurable / `[TO BE CONFIRMED BY CLIENT]`.

### Rule 5: Client-Provided Content is Authoritative
Always use the verified pricing and menu items provided by ESPL:
- **PS5 Gaming:** 30 min: ₹70 | 1 hr: ₹120
- **PS4 Gaming:** 30 min: ₹60 | 1 hr: ₹100
- **Pool Table:** 30 min: ₹100 | 1 hr: ₹180
- **Add-ons:** Extra Controller: ₹30 | Steering Wheel: ₹50
- **Main Course:** Respawn Burger & Fries (₹140), OP Burger & Fries (₹160), Level-Up Momo - Paneer (₹85), MVP Momo - Chicken (₹99), XP Roll - Veg (₹100), Power-Up Roll - Chicken (₹120), Skewer Strike - Chicken (₹130), Custom Loadout - Paneer (₹80) / Chicken (₹100)
- **Sides:** Noob Fries (₹50), Rage Quit Fries (₹60)
- **Desserts:** Game Over Brownie (₹70), Final Boss (₹85)

### Rule 6: Rigorous Responsive Testing (320px to 1920px)
Never assume a component looks acceptable because it renders on desktop. All layouts must be verified down to 320px without horizontal overflow, clipped labels, or inaccessible touch targets.

### Rule 7: Accessible UI by Default
All interactive elements must feature:
- Semantic HTML tags (`<button>`, `<a href>`, `<nav>`, `<header>`)
- Explicit `aria-label` tags on icon-only controls
- Visible focus rings (`focus-visible:ring-2`)
- Compliance with `@media (prefers-reduced-motion: reduce)`

### Rule 8: Verification Before Completion
Never claim a task or phase is complete without executing and verifying:
1. `npm run build` (zero TypeScript errors, clean bundle)
2. Lint and format checks
3. Runtime console verification (zero uncaught errors)

---

## 2. Coding Conventions & Structure

* **Components:** Place reusable UI primitives in `src/components/ui/`, layouts in `src/components/layout/`, and feature-specific components in `src/features/<domain>/`.
* **Config Data:** Keep business content, prices, and navigation items separated in `src/config/` so they can seamlessly bind to Supabase later.
* **Styling:** Use semantic CSS token variables (defined in `src/index.css`) rather than hardcoding arbitrary colors across components.
* **Typing:** Strict TypeScript. Avoid `any`. All schemas validated via Zod where user input is processed.
