# PRODUCT REQUIREMENTS DOCUMENT (PRD)
## ESPL — Esports | Pool Lounge | Snack Bar
**Document Version:** 1.0.0  
**Status:** Approved Product Specification  
**Location:** 2nd Floor, Shivam Complex, Dhobi Mor, B.Ed. Road, near Vidya Bharati Chinmaya Vidyalaya, Sadhudera, Birsanagar, Jamshedpur, Jharkhand 831004

---

## 1. Product Vision & Value Proposition

ESPL is a premier hospitality and competitive gaming sanctuary in Jamshedpur, Jharkhand. The platform elevates the physical gaming lounge experience into a seamless digital product. 

### Core Business Objectives:
1. **Acquire & Convert:** Turn casual visitors into booked players through effortless station selection and transparent pricing.
2. **Increase Average Order Value (AOV):** Seamlessly cross-sell gaming peripherals (steering wheels, extra controllers) and thematic food/drinks directly inside the booking flow.
3. **Drive High-Retention Loyalty:** Engage gamers through an integrated XP & Tier progression system, reward redemptions, and community leaderboards.
4. **Empower Operations:** Provide the lounge owner and staff with a real-time command center for station allocations, orders, tournaments, and analytics.

---

## 2. User Personas

| Persona | Role | Primary Needs | Key Pain Points |
| :--- | :--- | :--- | :--- |
| **Aarav (Casual Gamer)** | College student / teen | Quick 1-hour PS5/PS4 session with friends, tasty snacks, transparent pricing. | Arriving at lounge to find all PS5s occupied; confusion over hourly rates. |
| **Vikram (Esports Competitor)** | Competitive gamer | FIFA/FC24, Tekken tournaments, leaderboard standings, high-tier membership. | Lack of tournament schedule visibility; no official record of match wins. |
| **Sneha (Pool Enthusiast)** | Weekend visitor | Reserving a tournament-spec pool table for friends without waiting in line. | Long wait times on weekend evenings; no advance booking facility. |
| **Rajesh (Lounge Owner / Admin)** | Business Owner | Real-time overview of revenue, station occupancy, kitchen orders, customer retention. | Paper registers, double bookings, untracked cash/UPI payments, inventory waste. |
| **Kunal (Front-desk Operator)** | Floor Staff | Fast check-ins via QR pass, quick station status toggles, adding walk-in orders. | Manual calculation of overtime charges; paper slips lost in rush hours. |

---

## 3. Detailed 32-Module Requirements Matrix

### Module 1: Premium Public-Facing Website
* **1.1 Hero Experience:** Immersive dark-aesthetic brand showcase featuring authentic lounge vibe, clear tagline, live operational status badge (Open / Busy / Closed), and quick CTAs ("Book a Station", "Explore Menu", "Upcoming Tournaments").
* **1.2 Atmosphere Showcase:** Interactive highlights for Console Zone (PS5/PS4), Cue Sports (Pool), and Gamer Chow (Snack Bar).
* **1.3 Local Discovery:** Interactive location card with address, landmark references (near Vidya Bharati Chinmaya Vidyalaya), opening hours, and one-tap Google Maps directions.

### Module 2: Gaming & Service Catalogue
* **2.1 Station Categories:** PlayStation 5, PlayStation 4, Tournament Pool.
* **2.2 Game Titles Library:** Showcase of supported titles (e.g., EA FC, Tekken, Mortal Kombat, Gran Turismo, Spider-Man) with genre tags `[CATALOGUE EXPANDABLE VIA ADMIN]`.
* **2.3 Hardware Specs & Add-ons:** DualSense wireless controllers, Racing steering wheels, Pro pool cues.

### Module 3: Dynamic Pricing & Duration Engine
* **3.1 Base Pricing Matrix (Client-Provided):**
  * **PS5:** 30 minutes = ₹70 | 1 hour = ₹120
  * **PS4:** 30 minutes = ₹60 | 1 hour = ₹100
  * **Pool Table:** 30 minutes = ₹100 | 1 hour = ₹180
* **3.2 Hardware Add-on Rates (Client-Provided):**
  * Extra Controller: +₹30 per session
  * Steering Wheel Controller: +₹50 per session
* **3.3 Dynamic Flexibility:** All rates stored as configurable database tiers with support for future peak/weekend adjustments.

### Module 4: Food & Snack Menu (Gamer Chow)
* **4.1 Curated Items (Client-Provided):**
  * **Main Course:**
    * *Respawn Burger & Fries:* ₹140
    * *OP Burger & Fries:* ₹160
    * *Level-Up Momo (Paneer):* ₹85
    * *MVP Momo (Chicken):* ₹99
    * *XP Roll (Veg):* ₹100
    * *Power-Up Roll (Chicken):* ₹120
    * *Skewer Strike (Chicken):* ₹130
    * *Custom Loadout:* Paneer ₹80 / Chicken ₹100
  * **Sides:**
    * *Noob Fries:* ₹50
    * *Rage Quit Fries:* ₹60
  * **Desserts:**
    * *Game Over Brownie:* ₹70
    * *Final Boss:* ₹85
* **4.2 Categorized Filtering:** Mains, Sides, Desserts, Beverages, Veg/Non-Veg indicators, and spicy/chef-special badges.
* **4.3 In-Booking Food Attachment:** Users can attach meal combos to their gaming slot so food is prepared upon arrival.

### Module 5: Online Booking System & State Machine
* **5.1 Authoritative End-to-End Customer Transaction Flow:**
  1. *Browse Experiences:* Customer browses PS5, PS4, and Pool lounge offerings with verified pricing.
  2. *Select Category & Duration:* Choose station category (PS5 / PS4 / Pool) and duration (30 min / 60 min).
  3. *Select Date & Slot:* Interactive time slot matrix checking category-level availability.
  4. *Customize Loadout:* Optional peripherals (extra controllers ₹30, steering wheel ₹50) and snack bar items.
  5. *Customer Details:* Guest phone and name, or authenticated customer profile.
  6. *Order Review:* Review transparent price breakdown (station + addons + food - discounts).
  7. *Pending Reservation:* Create `pending` booking with a 10-minute slot hold.
  8. *Payment Gateway Order:* Transition to `payment_pending`, initiating Indian gateway order.
  9. *Cryptographic Verification:* Backend verifies HMAC-SHA256 signature, amount, and currency; transitions to `confirmed`.
  10. *Digital Ticket Generation:* Unique high-entropy ticket and QR pass issued (`booking_tickets`).
  11. *Lounge Arrival & QR Scan:* Staff scans QR pass at 2nd Floor Shivam Complex counter.
  12. *Atomic Check-in:* System verifies pass, prevents double redemption, assigns physical hardware bay, and transitions to `checked_in`.
  13. *Active Session & Completion:* Session runs (`in_progress`) and concludes (`completed`), releasing station for sanitization.
* **5.2 Booking State Machine (9 Explicit States):**
  * `pending`: Reservation hold created, slot locked in draft state.
  * `payment_pending`: Gateway payment order initialized.
  * `confirmed`: Payment cryptographically verified; digital ticket issued.
  * `checked_in`: QR pass scanned at front counter; physical console/table assigned.
  * `in_progress`: Gaming session active on lounge floor with countdown timer.
  * `completed`: Session finished; controllers returned and sanitized.
  * `cancelled`: Cancelled prior to start (customer cancelled or staff override).
  * `no_show`: Customer failed to arrive within grace window.
  * `expired`: Reservation draft timed out without completed payment.
* **5.3 Walk-in Support:** Front-desk staff can instantly punch walk-in bookings directly from the staff board with counter UPI/cash payment.

### Module 6: Availability Management & Conflict Engine
* **6.1 Zero Double-Booking Guarantee:** PostgreSQL GiST exclusion constraints (`no_overlapping_active_bookings`) and atomic `check_booking_overlap` reject overlapping time slots on physical stations.
* **6.2 Reservation Hold Mechanism:** Configurable 10-minute temporary reservation lock (`hold_timeout_minutes`) while user completes details and checkout.
* **6.3 Buffer Intervals:** Configurable 5–10 minute turnover buffer between bookings for station sanitization, cable check, and controller recharging.
* **6.4 Dynamic Floor Assignment:** Online bookings reserve category capacity; physical bays (PS5-01, PS5-02) are dynamically assigned during check-in or pre-allocated by staff.

### Module 7: Customer Accounts & Authentication
* **7.1 Authentication Methods:** Passwordless Magic Link, Email/Password, and ready for SMS OTP via Supabase Auth.
* **7.2 Customer Profile:** Avatar, gamer tag / nickname, phone number, favorite games, and XP tier badge.
* **7.3 Session Security:** Secure JWT session tokens with automatic token refresh.

### Module 8: Customer Dashboard
* **8.1 Active & Upcoming Passes:** Card view of booked slots with countdown timers and dynamic QR check-in codes.
* **8.2 Past Visit History:** Detailed history of previous sessions, snacks ordered, and receipts.
* **8.3 Quick Rebook:** One-click rebook of favorite stations and typical time slots.

### Module 9: ESPL Loyalty & XP System
* **9.1 XP Earning Mechanism:**
  * Base rule: 1 XP earned per ₹10 spent on gaming or food `[CONFIGURABLE RULE]`.
  * Bonus XP for tournament participation or referral milestones.
* **9.2 Loyalty Tiers:**
  * *Bronze:* 0 – 499 XP (Base tier)
  * *Silver:* 500 – 1,499 XP (5% food discount)
  * *Gold:* 1,500 – 3,499 XP (10% food discount + 15 min free bonus session per month)
  * *Platinum:* 3,500+ XP (VIP console priority + free tournament entry)
  * *Note: Tier thresholds and perks are fully configurable via admin.*

### Module 10: Rewards & Redemption
* **10.1 Reward Store:** Digital catalogue where users can burn XP for free extra controllers, free fries, or game-time vouchers.
* **10.2 Single-Use Redemption Vouchers:** Unique alphanumeric redemption tokens verified at the counter by staff.

### Module 11: Referral System
* **11.1 Unique Referral Codes:** Every registered customer gets an auto-generated referral code (e.g., `ESPL-AARAV42`).
* **11.2 Milestone Trigger:** When a referred friend completes their first paid session, both referrer and friend earn bonus XP / reward vouchers.
* **11.3 Anti-Fraud:** IP and phone uniqueness checks prevent self-referral loops.

### Module 12: Tournament System & Match Brackets
* **12.1 Tournament Hub:** List of upcoming, active, and past esports tournaments (e.g., FIFA / EA FC Weekend Cup, Tekken 8 Showdown, 8-Ball Pool Championship).
* **12.2 Tournament Details:** Entry fee, prize pool, date, maximum participant limit, game title, rules.
* **12.3 Interactive Bracket Engine:** Single-elimination and double-elimination dynamic visual tournament brackets.

### Module 13: Leaderboards
* **13.1 Lounge Rankings:** Filterable leaderboards by game title, time period (All-Time, Monthly, Weekly).
* **13.2 Gamer Metrics:** Win/loss ratio, tournament trophies, accumulated XP rank.

### Module 14: Membership Architecture
* **14.1 Flexible Passes:** Daily gaming passes, 10-hour punch passes, or monthly gamer club subscriptions.
* **14.2 Pass Tracking:** Auto-deduction of hours when a customer checks into a station.

### Module 15: Offers & Promotions Engine
* **15.1 Coupon Engine:** Promo codes (e.g., `WELCOME50`, `STUDENTPOWER`) supporting percentage or flat rupee discounts.
* **15.2 Rule Conditions:** Minimum order amount, specific station categories, expiry dates, and usage limits per user.

### Module 16: Group & Event Inquiry System
* **16.1 Event Form:** Dedicated inquiry flow for birthday parties, clan tournaments, college meetups, and full-lounge private buyouts.
* **16.2 Inquiry Management:** Staff receives notifications and manages inquiry states (Pending, Contacted, Quoted, Booked, Declined).

### Module 17: Digital Ticket & Check-in Pass Architecture
* **17.1 Digital Ticket Pass (`booking_tickets`):**
  * Generated exclusively upon server-side payment capture.
  * Human-readable reference: `ESPL-TCK-XXXX-XXX` (e.g., `ESPL-TCK-8429-PS5`).
  * Cryptographic security: The QR payload contains only a high-entropy 256-bit CSPRNG token (`espl:t:<token>` or web pass URL). Database stores only the irreversible SHA-256 `token_hash`.
  * Display elements: Experience category, reserved date, slot time, duration, attached add-ons/snacks, total paid amount, lounge address, and instructions.
  * Mobile-optimized card layout with live status pill (`Issued`, `Checked In`, `Completed`, `Expired`).
* **17.2 One-Time Atomic Redemption:**
  * Strict single-use lifecycle. When staff scans, the stored procedure atomically transitions status to `redeemed`.
  * Concurrent scan protection: If two staff members scan simultaneously, PostgreSQL row-level locks ensure only one redemption succeeds, and the other receives `ALREADY_REDEEMED`.
  * Physical station allocation: Staff selects or confirms the physical bay (e.g., PS5-01) during redemption.
* **17.3 Itemized Receipt & Export:**
  * Itemized breakdown of console session, peripherals, food items, discounts, and payment transaction reference.
  * Future-ready delivery channels: Browser print/PDF, customer account wallet, optional WhatsApp/Email pass dispatch.

### Module 18: Admin Executive Dashboard
* **18.1 KPI Overview:** Today's gross revenue, active station occupancy rate, pending bookings, active food orders.
* **18.2 Live Alert Center:** Notifications on incoming bookings, low inventory flags, and unassigned walk-ins.

### Module 19: Booking Operations & Live Station Board
* **19.1 Real-Time Station Matrix:** Visual grid of all physical stations (PS5-1, PS5-2, PS4-1, Pool-1, etc.) color-coded by status:
  * Green: Available
  * Amber: Reserved / Arriving Soon
  * Blue: In Session (with countdown timer)
  * Red: Overtime
  * Gray: Maintenance / Cleaning
* **19.2 Manual Override & Walk-in Punching:** Ability for front-desk staff to extend sessions, cancel, or seat walk-ins with 2 clicks.

### Module 20: Customer Management (CRM)
* **20.1 Customer Directory:** Searchable list with total visits, lifetime spend, XP balance, contact info, and internal staff notes (e.g., "Prefers Controller 2 with KontrolFreeks").
* **20.2 Account Sanctions:** Ability to ban or flag disruptive users.

### Module 21: Resource & Station Fleet Management
* **21.1 Asset CRUD:** Add, edit, or temporarily disable stations (PS5, PS4, Pool Table).
* **21.2 Add-on Inventory:** Track available extra controllers and racing steering wheels.

### Module 22: Food & Snack Menu CMS (Kitchen Display Ready)
* **22.1 Menu Manager:** Real-time item pricing updates, mark items as "Sold Out" instantly, upload food photography.
* **22.2 Kitchen Display System (KDS):** Dedicated view for kitchen staff showing live food prep tickets tied to station numbers.

### Module 23: Reward Management
* **23.1 Reward Configurator:** Create new rewards, define XP costs, set stock limits, and track redemption audits.

### Module 24: Tournament Management
* **24.1 Tournament Creator:** Set dates, entry fees, prize details, seed players, advance winners through match brackets, and publish results.

### Module 25: Offer & Campaign Manager
* **25.1 Promo Code Management:** Create coupon codes, set valid date ranges, monitor discount burn rate.

### Module 26: Business Analytics & Reporting
* **26.1 Revenue Trends:** Daily, weekly, and monthly revenue breakdowns by gaming vs. food sales.
* **26.2 Peak Utilization Heatmaps:** Hour-of-day vs. Day-of-week occupancy charts to optimize staffing and promotional pricing.
* **26.3 Top Titles & Menu Items:** Best-selling snacks and most played console games.

### Module 27: Multichannel Notification Architecture
* **27.1 In-App Notifications:** Real-time toast alerts and notification inbox for booking confirmations and tournament announcements.
* **27.2 Email Integration Stubs:** Transactional receipt templates (Resend / SendGrid / Supabase Mailer).

### Module 28: Payment Integration Architecture
* **28.1 Indian Payment Ecosystem:** Prepared for UPI (Google Pay, PhonePe, Paytm), Net Banking, and Cards via Razorpay.
* **28.2 Hybrid Settlement:** Supports "Pay Online Now" as well as "Pay at Lounge (UPI / Cash)".
* **28.3 Security:** Cryptographic webhook verification, zero raw card data stored.

### Module 29: WhatsApp Integration Architecture
* **29.1 WhatsApp Notification Engine:** Prepared for WhatsApp Cloud API / Twilio to dispatch:
  * Instant booking confirmation with QR pass link
  * Reminder 30 minutes before session
  * Post-visit XP summary and review request

### Module 30: Role-Based Access Control (RBAC) & Security
* **30.1 Defined Roles:**
  * `Customer`: Read public catalog, manage own profile/bookings/rewards.
  * `Staff`: Check-in guests, view live station board, operate KDS, punch walk-ins.
  * `Admin / Owner`: Full platform access, financial reports, pricing adjustments, user management.
* **30.2 Row-Level Security:** 100% database queries gated by PostgreSQL RLS.

### Module 31: Production Deployment Readiness & PWA
* **31.1 Production Build Pipeline:** Zero TypeScript errors, zero lint warnings, optimized production chunks.
* **31.2 Offline-ready PWA:** Progressive Web App manifest, offline QR pass caching, high reliability on spotty mobile networks.

### Module 32: High-Quality Responsive UX
* **32.1 Multi-Device Support:** Pixel-perfect from 320px ultra-compact phones to 4K ultra-wide monitors.
* **32.2 Touch-Optimized UI:** 44px+ hit targets, swipeable sheets on mobile, keyboard navigation on desktop.

---

## 4. Confirmed Client Data vs. Configurable Items

### 4.1 Confirmed Client Data (Non-Negotiable Defaults)
* **Brand Name:** ESPL — Esports | Pool Lounge | Snack Bar
* **Physical Address:** 2nd Floor, Shivam Complex, Dhobi Mor, B.Ed. Road, near Vidya Bharati Chinmaya Vidyalaya, Sadhudera, Birsanagar, Jamshedpur, Jharkhand 831004.
* **Base Console & Pool Rates:**
  * PS5: 30m = ₹70 | 1h = ₹120
  * PS4: 30m = ₹60 | 1h = ₹100
  * Pool: 30m = ₹100 | 1h = ₹180
  * Extra Controller: ₹30 | Steering Wheel: ₹50
* **Food Menu Items & Prices:** All 12 items as specified in Module 4.

### 4.2 Items Marked as Configurable (Pending Client Confirmation)
* Exact count of physical PS5 stations, PS4 stations, and Pool tables `[CONFIGURABLE / DEFAULT: 4 PS5, 3 PS4, 2 Pool]`.
* Lounge operating hours (e.g. 11:00 AM – 10:30 PM) `[CONFIGURABLE / DEFAULT: 11:00 AM – 11:00 PM]`.
* Official contact telephone / WhatsApp number `[CONFIGURABLE / PENDING CLIENT INPUT]`.
* Official email address `[CONFIGURABLE / PENDING CLIENT INPUT]`.
* Live Razorpay & WhatsApp Cloud API credentials `[FUTURE INTEGRATION]`.
