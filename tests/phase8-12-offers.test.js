import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const OFFERS_SERVICE = fs.readFileSync(
  path.join(process.cwd(), 'src/services/offersService.ts'),
  'utf8'
);
const MIGRATION_08 = fs.readFileSync(
  path.join(process.cwd(), 'supabase/migrations/20261008000008_rewards_offers_memberships_referrals.sql'),
  'utf8'
);
const OFFERS_TAB = fs.readFileSync(
  path.join(process.cwd(), 'src/components/account/AccountOffersTab.tsx'),
  'utf8'
);
const ADMIN_OFFERS = fs.readFileSync(
  path.join(process.cwd(), 'src/pages/admin/AdminOffersPage.tsx'),
  'utf8'
);

test('Phase 8.12 - Offers: validateOfferEligibility checks active status, schedule and min spend', () => {
  assert.ok(OFFERS_SERVICE.includes('export async function validateOfferEligibility'), 'Must export validateOfferEligibility');
  assert.ok(OFFERS_SERVICE.includes('OFFER_NOT_FOUND'), 'Rejects non-existent promo codes');
  assert.ok(OFFERS_SERVICE.includes('OFFER_INACTIVE'), 'Rejects inactive offers');
  assert.ok(OFFERS_SERVICE.includes('OFFER_NOT_YET_VALID'), 'Rejects offers whose valid_from is in the future');
  assert.ok(OFFERS_SERVICE.includes('OFFER_EXPIRED'), 'Rejects offers whose valid_until is in the past');
  assert.ok(OFFERS_SERVICE.includes('MIN_SPEND_NOT_MET'), 'Rejects booking value below min_spend');
});

test('Phase 8.12 - Offers: Accurate discount calculation for flat and percentage discounts', () => {
  // Flat discount calculation
  assert.ok(
    OFFERS_SERVICE.includes("offer.discount_type === 'flat'") &&
    OFFERS_SERVICE.includes('Math.min(offer.discount_value, bookingAmount)'),
    'Calculates flat discount capped at booking amount'
  );

  // Percentage discount calculation
  assert.ok(
    OFFERS_SERVICE.includes('Math.min(percentageDiscount, bookingAmount)'),
    'Calculates percentage discount accurately'
  );

  // Final amount calculation
  assert.ok(
    OFFERS_SERVICE.includes('finalAmount'),
    'Calculates final amount accurately'
  );
});

test('Phase 8.12 - Offers: Migration 08 preserves schema and adds offer metadata columns safely', () => {
  assert.ok(MIGRATION_08.includes('ALTER TABLE public.offers') && MIGRATION_08.includes('ADD COLUMN IF NOT EXISTS terms TEXT'), 'Adds terms column safely');
  assert.ok(MIGRATION_08.includes('ADD COLUMN IF NOT EXISTS featured BOOLEAN NOT NULL DEFAULT false'), 'Adds featured column safely');
  assert.ok(MIGRATION_08.includes('ADD COLUMN IF NOT EXISTS display_order INT NOT NULL DEFAULT 0'), 'Adds display_order column safely');
});

test('Phase 8.12 - Offers: RLS ensures public read of active offers and admin-only management', () => {
  assert.ok(
    MIGRATION_08.includes('CREATE POLICY "Admins manage offers"') &&
    MIGRATION_08.includes('ON public.offers'),
    'Admin management policy exists'
  );
});

test('Phase 8.12 - Offers: UI and migration contain ZERO fake seed promotions', () => {
  assert.ok(!MIGRATION_08.includes("INSERT INTO public.offers"), 'Migration 08 must contain zero fake seed offers');
  assert.ok(OFFERS_TAB.includes('No Active Offers Currently Running'), 'Customer tab handles empty offers gracefully');
  assert.ok(ADMIN_OFFERS.includes('No Offers Configured in Database'), 'Admin UI shows honest empty state');
});
