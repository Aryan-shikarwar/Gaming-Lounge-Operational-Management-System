# ArenaOS — Gaming Lounge Operations

**Live demo:** [arenaos-lounge.vercel.app](https://arenaos-lounge.vercel.app/)  
**Repository:** [Gaming-Lounge-Operational-Management-System](https://github.com/Aryan-shikarwar/Gaming-Lounge-Operational-Management-System)

ArenaOS is a management system for a gaming lounge that offers console gaming, pool, tournaments, and food service. It brings the customer booking journey and the staff's day-to-day operations into one application.

The customer side handles reservations, digital passes, food orders, tournaments, and rewards. The staff and admin side covers check-in, kitchen order handling, point of sale, inventory, pricing, reporting, and venue settings.

## What it includes

### Customer experience

- A booking flow for PS5, PS4, and pool stations.
- Availability checks and temporary booking holds.
- Optional add-ons and snack pre-orders.
- A QR-based digital pass for a booking.
- Food ordering, tournament registration, and rewards.
- Account and membership-related screens.

### Lounge operations

- Staff check-in with QR scanning and manual code lookup.
- A Kitchen Display System with order states: received, preparing, ready, and served.
- Counter POS workflows and printable receipts.
- Daily closing and cash reconciliation.
- Station and menu management.
- Tournament brackets, offers, memberships, and referral workflows.

### Admin access

The admin area contains 17 operational modules. Access is controlled by role, with customer, kitchen, staff, manager, admin, and owner roles represented in the application.

### Booking integrity

The database uses PostgreSQL constraints and server-side operations to protect station availability and booking state. Pricing and booking decisions are checked on the backend rather than relying only on values sent by the browser.

## Technology

| Area | Tools |
| --- | --- |
| Frontend | React 19, TypeScript, React Router |
| Build | Vite |
| Styling | Tailwind CSS 4 |
| Database and authentication | Supabase, PostgreSQL, Row Level Security |
| Server-side workflows | PostgreSQL functions and Supabase Edge Functions |
| QR and scanning | qrcode, jsQR |
| Visual effects | Three.js |
| Tests and linting | Node.js test runner, TypeScript, oxlint |

## Run the project

### Requirements

- Node.js 20 or later
- npm 10 or later

### Install

```bash
git clone https://github.com/Aryan-shikarwar/Gaming-Lounge-Operational-Management-System.git
cd Gaming-Lounge-Operational-Management-System
npm install
npm run dev
```

Vite prints the local address when the development server starts (usually [http://localhost:5173](http://localhost:5173)).

### Preview mode

The app includes a preview experience for exploring parts of the customer and operations flows without connecting a Supabase project. Preview mode is useful for reviewing the interface; it should not be confused with a live backend or real payment processing.

### Connect Supabase

1. Copy the example environment file:

   ```bash
   cp .env.example .env
   ```

2. Set the Supabase URL and publishable/anonymous key used by the Vite client.
3. Apply the SQL migrations in supabase/migrations/ to your Supabase project.
4. Deploy and configure the Edge Functions required by the workflows you intend to use.
5. Review the venue settings and sample data before using the system for a real location.

Do not put a Supabase service-role key or other server secret in a VITE_ variable. Vite variables are exposed to the browser.

## Useful commands

```bash
npm run dev
npm test
npm run lint
npm run build
npm run preview
```

- npm test runs the automated Node.js test suite.
- npm run lint runs oxlint.
- npm run build performs the TypeScript build and creates the production bundle.
- npm run preview serves the built bundle locally.

## Engineering notes

Architecture, database, security, design-system, and QA notes live in [docs/](./docs). Start there when changing the data model or operational workflows.

Before using the application at a real venue, configure the backend, review access policies, test the booking and payment integrations, and verify the deployment environment.

## Demo and licensing notes

The deployed site is a product demonstration. Preview mode uses sample venue data and a clearly labelled payment simulation; it does not take real payments or prove that a live venue, payment gateway, or production database has been configured. In a connected environment, payment confirmation must come from the server-side verification flow. Before using real customer or payment data, configure Supabase, apply and verify the migrations, deploy the required Edge Functions, review Row Level Security policies, and test each operational workflow.

A license file is not currently included in this repository. Confirm the rights to inherited source, artwork, and other third-party assets before redistribution, and retain all applicable third-party notices.
