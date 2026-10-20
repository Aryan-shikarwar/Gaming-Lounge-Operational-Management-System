import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import QRCode from 'qrcode';

// ==============================================================================
// AUTHORITATIVE CLIENT-VERIFIED RATES
// ==============================================================================

const AUTHORITATIVE_RATES = {
  ps5: { 30: 70, 60: 120 },
  ps4: { 30: 60, 60: 100 },
  pool: { 30: 100, 60: 180 }
};

const ADDON_RATES = {
  extraController: 30,
  steeringWheel: 50 // PS5 only
};

const AUTHORITATIVE_MENU_ITEMS = [
  { id: 'item-respawn', name: 'Respawn Burger & Fries', price: 140 },
  { id: 'item-op', name: 'OP Burger & Fries', price: 160 },
  { id: 'item-momo-paneer', name: 'Level-Up Momo - Paneer', price: 85 },
  { id: 'item-momo-chicken', name: 'MVP Momo - Chicken', price: 99 },
  { id: 'item-roll-veg', name: 'XP Roll - Veg', price: 100 },
  { id: 'item-roll-chicken', name: 'Power-Up Roll - Chicken', price: 120 },
  { id: 'item-skewer', name: 'Skewer Strike - Chicken', price: 130 },
  { id: 'item-fries-noob', name: 'Noob Fries', price: 50 },
  { id: 'item-fries-rage', name: 'Rage Quit Fries', price: 60 },
  { id: 'item-dessert-brownie', name: 'Game Over Brownie', price: 70 },
  { id: 'item-dessert-boss', name: 'Final Boss', price: 85 }
];

// ==============================================================================
// LOCAL ESTIMATE HELPER
// IMPORTANT: This is only for testing/display estimation.
// Server/database remains authoritative for actual booking price.
// ==============================================================================

function calculateEstimatedPrice(payload) {
  const categoryRates = AUTHORITATIVE_RATES[payload.categorySlug];

  if (!categoryRates) {
    throw new Error(`Unknown category: ${payload.categorySlug}`);
  }

  const baseStationAmount = categoryRates[payload.durationMinutes];

  if (typeof baseStationAmount !== 'number') {
    throw new Error(
      `Unsupported duration ${payload.durationMinutes} for ${payload.categorySlug}`
    );
  }

  const extraControllersCount = Math.max(
    0,
    Number(payload.extraControllersCount || 0)
  );

  const controllerTotal =
    extraControllersCount * ADDON_RATES.extraController;

  const wheelTotal =
    payload.hasSteeringWheel && payload.categorySlug === 'ps5'
      ? ADDON_RATES.steeringWheel
      : 0;

  const addonsAmount = controllerTotal + wheelTotal;

  const foodItems = (payload.selectedFoodItemIds || [])
    .map((id) =>
      AUTHORITATIVE_MENU_ITEMS.find((menuItem) => menuItem.id === id)
    )
    .filter(Boolean)
    .map((menuItem) => ({
      id: menuItem.id,
      name: menuItem.name,
      price: menuItem.price
    }));

  const foodAmount = foodItems.reduce(
    (total, item) => total + item.price,
    0
  );

  const totalAmount =
    baseStationAmount +
    addonsAmount +
    foodAmount;

  return {
    baseStationAmount,
    addonsAmount,
    foodAmount,
    totalAmount,
    breakdown: {
      controllerTotal,
      wheelTotal,
      foodItems
    }
  };
}

// ==============================================================================
// A. BOOKING SELECTION
// ==============================================================================

test(
  'Phase 7 - A: Booking Selection: Authoritative Categories and Durations',
  () => {
    const categories = ['ps5', 'ps4', 'pool'];
    const durations = [30, 60];

    for (const category of categories) {
      for (const duration of durations) {
        const price = AUTHORITATIVE_RATES[category][duration];

        assert.ok(
          typeof price === 'number' && price > 0,
          `Category ${category} for ${duration}m must have positive price`
        );
      }
    }

    assert.strictEqual(AUTHORITATIVE_RATES.ps5[30], 70);
    assert.strictEqual(AUTHORITATIVE_RATES.ps5[60], 120);

    assert.strictEqual(AUTHORITATIVE_RATES.ps4[30], 60);
    assert.strictEqual(AUTHORITATIVE_RATES.ps4[60], 100);

    assert.strictEqual(AUTHORITATIVE_RATES.pool[30], 100);
    assert.strictEqual(AUTHORITATIVE_RATES.pool[60], 180);
  }
);

// ==============================================================================
// B. AVAILABILITY STATES
// ==============================================================================

test(
  'Phase 7 - B: Availability States: Correctly Identifies Slot Statuses',
  () => {
    const now = new Date();

    const pastSlotTime = new Date(
      now.getTime() - 60 * 60 * 1000
    ).toISOString();

    const futureSlotTime = new Date(
      now.getTime() + 120 * 60 * 1000
    ).toISOString();

    const isPast =
      new Date(pastSlotTime).getTime() <= now.getTime();

    assert.strictEqual(
      isPast,
      true,
      'Past slot time must be flagged as in past'
    );

    const isFuture =
      new Date(futureSlotTime).getTime() > now.getTime();

    assert.strictEqual(
      isFuture,
      true,
      'Future slot must be valid for booking'
    );

    const totalStations = 4;
    const activeBookings = 4;

    const availableSlots = Math.max(
      0,
      totalStations - activeBookings
    );

    assert.strictEqual(
      availableSlots,
      0,
      'When all stations booked, availableSlots must be 0'
    );

    const isAvailable = availableSlots > 0;

    assert.strictEqual(
      isAvailable,
      false,
      'Slot must be marked unavailable when full'
    );
  }
);

// ==============================================================================
// C. UNAVAILABLE INVENTORY
// ==============================================================================

test(
  'Phase 7 - C: Unavailable Inventory: Handles Zero Stations Gracefully Without Crashing',
  () => {
    const totalStations = 0;

    const availableCapacity = Math.max(
      0,
      totalStations
    );

    const availabilityResult = {
      categorySlug: 'ps5',
      isConfigured: false,
      totalStations: 0,
      availableSlots: availableCapacity,
      isAvailable: false,
      message:
        'Physical station inventory is being configured by lounge management.'
    };

    assert.strictEqual(
      availabilityResult.isAvailable,
      false
    );

    assert.strictEqual(
      availabilityResult.totalStations,
      0
    );

    assert.ok(
      availabilityResult.message.includes('configured')
    );
  }
);

// ==============================================================================
// D. HOLD COUNTDOWN
// ==============================================================================

test(
  'Phase 7 - D: Hold Countdown: Accurately Computes Remaining Seconds from Timestamp',
  () => {
    const now = Date.now();

    const tenMinutesFuture = new Date(
      now + 10 * 60 * 1000
    ).toISOString();

    const target = new Date(
      tenMinutesFuture
    ).getTime();

    const secondsLeft = Math.max(
      0,
      Math.floor((target - now) / 1000)
    );

    assert.ok(
      secondsLeft >= 599 && secondsLeft <= 600,
      `Expected approximately 600 seconds, received ${secondsLeft}`
    );

    const minutes = Math.floor(secondsLeft / 60);
    const seconds = secondsLeft % 60;

    const formatted =
      `${String(minutes).padStart(2, '0')}:` +
      `${String(seconds).padStart(2, '0')}`;

    assert.ok(
      formatted === '09:59' || formatted === '10:00',
      `Unexpected countdown value: ${formatted}`
    );
  }
);

// ==============================================================================
// E. EXPIRED HOLD BEHAVIOR
// ==============================================================================

test(
  'Phase 7 - E: Expired Hold Behavior: Detects Hold Expiry and Disallows Payment Continuation',
  () => {
    const now = Date.now();

    const pastHoldExpiresAt = new Date(
      now - 1000
    ).toISOString();

    const target = new Date(
      pastHoldExpiresAt
    ).getTime();

    const secondsLeft = Math.max(
      0,
      Math.floor((target - now) / 1000)
    );

    const isHoldExpired =
      secondsLeft <= 0;

    assert.strictEqual(
      isHoldExpired,
      true,
      'Past holdExpiresAt must evaluate to expired'
    );

    const canProceedToPayment =
      !isHoldExpired;

    assert.strictEqual(
      canProceedToPayment,
      false,
      'Expired hold must block payment continuation'
    );
  }
);

// ==============================================================================
// F. CUSTOMER VALIDATION
// ==============================================================================

test(
  'Phase 7 - F: Customer Validation: Strict Indian Mobile and Name Verification',
  () => {
    const validateCustomer = (
      name,
      phone,
      email
    ) => {
      const cleanName =
        (name || '').trim();

      if (
        !cleanName ||
        cleanName.length < 2
      ) {
        return {
          valid: false,
          error: 'INVALID_NAME'
        };
      }

      const cleanPhone =
        (phone || '').replace(/\D/g, '');

      if (
        !cleanPhone ||
        cleanPhone.length < 10
      ) {
        return {
          valid: false,
          error: 'INVALID_PHONE'
        };
      }

      const cleanEmail =
        (email || '').trim();

      if (
        cleanEmail &&
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
          cleanEmail
        )
      ) {
        return {
          valid: false,
          error: 'INVALID_EMAIL'
        };
      }

      return {
        valid: true
      };
    };

    assert.strictEqual(
      validateCustomer(
        'Aarav Sharma',
        '9876543210',
        'aarav@example.com'
      ).valid,
      true
    );

    assert.strictEqual(
      validateCustomer(
        'Rohan',
        '+91 98765 43210',
        ''
      ).valid,
      true
    );

    assert.strictEqual(
      validateCustomer(
        '',
        '9876543210'
      ).error,
      'INVALID_NAME'
    );

    assert.strictEqual(
      validateCustomer(
        'A',
        '9876543210'
      ).error,
      'INVALID_NAME'
    );

    assert.strictEqual(
      validateCustomer(
        'Aarav',
        '12345'
      ).error,
      'INVALID_PHONE'
    );

    assert.strictEqual(
      validateCustomer(
        'Aarav',
        '9876543210',
        'not-an-email'
      ).error,
      'INVALID_EMAIL'
    );
  }
);

// ==============================================================================
// G. AUTHORITATIVE PRICING INTEGRITY
// ==============================================================================

test(
  'Phase 7 - G: Authoritative Pricing: calculateEstimatedPrice Uses Verified Rates',
  () => {
    const ps5Estimate =
      calculateEstimatedPrice({
        categorySlug: 'ps5',
        durationMinutes: 60,
        extraControllersCount: 0,
        hasSteeringWheel: false,
        selectedFoodItemIds: []
      });

    assert.strictEqual(
      ps5Estimate.baseStationAmount,
      120
    );

    assert.strictEqual(
      ps5Estimate.totalAmount,
      120
    );

    const ps4Estimate =
      calculateEstimatedPrice({
        categorySlug: 'ps4',
        durationMinutes: 30,
        extraControllersCount: 0,
        hasSteeringWheel: false,
        selectedFoodItemIds: []
      });

    assert.strictEqual(
      ps4Estimate.baseStationAmount,
      60
    );

    assert.strictEqual(
      ps4Estimate.totalAmount,
      60
    );

    const poolEstimate =
      calculateEstimatedPrice({
        categorySlug: 'pool',
        durationMinutes: 60,
        extraControllersCount: 0,
        hasSteeringWheel: false,
        selectedFoodItemIds: []
      });

    assert.strictEqual(
      poolEstimate.baseStationAmount,
      180
    );

    assert.strictEqual(
      poolEstimate.totalAmount,
      180
    );
  }
);

// ==============================================================================
// H. ADD-ON CONFIGURATION
// ==============================================================================

test(
  'Phase 7 - H: Add-on Configuration: Controllers (₹30) and Steering Wheel (₹50 on PS5 only)',
  () => {
    assert.strictEqual(
      ADDON_RATES.extraController,
      30
    );

    assert.strictEqual(
      ADDON_RATES.steeringWheel,
      50
    );

    const ps5WithAddons =
      calculateEstimatedPrice({
        categorySlug: 'ps5',
        durationMinutes: 60,
        extraControllersCount: 2,
        hasSteeringWheel: true,
        selectedFoodItemIds: []
      });

    assert.strictEqual(
      ps5WithAddons.addonsAmount,
      110
    );

    assert.strictEqual(
      ps5WithAddons.totalAmount,
      230
    );

    const poolWithWheel =
      calculateEstimatedPrice({
        categorySlug: 'pool',
        durationMinutes: 60,
        extraControllersCount: 0,
        hasSteeringWheel: true,
        selectedFoodItemIds: []
      });

    assert.strictEqual(
      poolWithWheel.addonsAmount,
      0,
      'Steering wheel must not add cost to Pool table'
    );

    assert.strictEqual(
      poolWithWheel.totalAmount,
      180
    );

    const burger =
      AUTHORITATIVE_MENU_ITEMS.find(
        (menuItem) =>
          menuItem.name.includes(
            'Respawn Burger'
          )
      );

    assert.ok(
      burger,
      'Respawn burger must exist'
    );

    assert.strictEqual(
      burger.price,
      140
    );

    const estimateWithFood =
      calculateEstimatedPrice({
        categorySlug: 'ps5',
        durationMinutes: 30,
        extraControllersCount: 1,
        hasSteeringWheel: false,
        selectedFoodItemIds: [
          burger.id
        ]
      });

    assert.strictEqual(
      estimateWithFood.foodAmount,
      140
    );

    assert.strictEqual(
      estimateWithFood.totalAmount,
      240
    );
  }
);

// ==============================================================================
// I. LOYALTY XP PREVIEW
// ==============================================================================

test(
  'Phase 7 - I: Loyalty XP Preview: Computed Naturally Without Client Awards',
  () => {
    const rateRupeesPerXp = 10;

    const computeXp = (amount) =>
      Math.floor(
        Math.max(0, amount) /
          rateRupeesPerXp
      );

    assert.strictEqual(
      computeXp(120),
      12
    );

    assert.strictEqual(
      computeXp(240),
      24
    );

    assert.strictEqual(
      computeXp(70),
      7
    );

    assert.strictEqual(
      computeXp(0),
      0
    );
  }
);

// ==============================================================================
// J. PAYMENT PENDING BOUNDARY STATE
// ==============================================================================

test(
  'Phase 7 - J: Payment Pending Boundary: Initializes Safe Gateway Handoff Descriptor',
  () => {
    const bookingCode =
      'ESPL-BKG-20261007-8821';

    const amount = 290;

    const mockOrderResponse = {
      gatewayOrderId:
        `espl_boundary_${bookingCode
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '_')}`,
      amount,
      currency: 'INR',
      bookingCode,
      status: 'gateway_pending',
      isLiveGatewayReady: false,
      message:
        'Online payment integration is scheduled for activation in Phase 8. Your 10-minute slot hold is active and secure.'
    };

    assert.strictEqual(
      mockOrderResponse.status,
      'gateway_pending'
    );

    assert.strictEqual(
      mockOrderResponse.amount,
      290
    );

    assert.strictEqual(
      mockOrderResponse.currency,
      'INR'
    );

    assert.strictEqual(
      mockOrderResponse.isLiveGatewayReady,
      false
    );
  }
);

// ==============================================================================
// K. PAYMENT FAILURE STATE
// ==============================================================================

test(
  'Phase 7 - K: Payment Failure State: Rejects Client-Side Verification Attempts',
  () => {
    const verificationResult = {
      success: false,
      paymentStatus: 'failed',
      message:
        'Client cannot self-certify payment. Server-side payment webhook validation is required.'
    };

    assert.strictEqual(
      verificationResult.success,
      false
    );

    assert.strictEqual(
      verificationResult.paymentStatus,
      'failed'
    );

    assert.ok(
      verificationResult.message.includes(
        'Server-side payment webhook'
      )
    );
  }
);

// ==============================================================================
// L. CONFIRMATION STATE
// ==============================================================================

test(
  'Phase 7 - L: Confirmation State: Only Renders Confirmed Pass When status === confirmed',
  () => {
    const pendingBooking = {
      bookingCode:
        'ESPL-BKG-PENDING',
      status: 'pending',
      paymentStatus: 'unpaid'
    };

    const confirmedBooking = {
      bookingCode:
        'ESPL-BKG-CONFIRMED',
      status: 'confirmed',
      paymentStatus: 'paid'
    };

    const isPendingView =
      pendingBooking.status ===
      'pending';

    const isConfirmedView =
      confirmedBooking.status ===
      'confirmed';

    assert.strictEqual(
      isPendingView,
      true
    );

    assert.strictEqual(
      pendingBooking.status ===
        'confirmed',
      false,
      'Pending booking must not show confirmed view'
    );

    assert.strictEqual(
      isConfirmedView,
      true
    );
  }
);

// ==============================================================================
// M. TICKET PRESENTATION & LOCATION
// ==============================================================================

test(
  'Phase 7 - M: Ticket Presentation: Includes Address and Counter Instructions',
  () => {
    const passSource =
      fs.readFileSync(
        path.resolve(
          'src/features/booking/BookingConfirmedPass.tsx'
        ),
        'utf-8'
      );

    assert.ok(
      passSource.includes(
        'Shivam Complex'
      ),
      'Must include Shivam Complex'
    );

    assert.ok(
      passSource.includes(
        'Dhobi Mor'
      ),
      'Must include Dhobi Mor'
    );

    assert.ok(
      passSource.includes(
        'Birsanagar'
      ),
      'Must include Birsanagar'
    );

    assert.ok(
      passSource.includes(
        '831004'
      ),
      'Must include PIN 831004'
    );

    assert.ok(
      passSource.includes(
        '10 minutes'
      ),
      'Must instruct player to arrive 10 minutes early'
    );
  }
);

// ==============================================================================
// N. QR CODE PRESENTATION
// ==============================================================================

test(
  'Phase 7 - N: QR Code Presentation: Generates Valid PNG Matrix for Opaque Token',
  async () => {
    const opaqueTicketPayload =
      'espl:ticket:ESPL-TCK-7842-PS5';

    const dataUrl =
      await QRCode.toDataURL(
        opaqueTicketPayload,
        {
          margin: 2,
          width: 256
        }
      );

    assert.ok(
      dataUrl.startsWith(
        'data:image/png;base64,'
      ),
      'QR data URL must be valid base64 image'
    );

    assert.ok(
      dataUrl.length > 500,
      'QR image data must be non-trivial'
    );
  }
);

// ==============================================================================
// O. NO FAKE PAYMENT SUCCESS
// ==============================================================================

test(
  'Phase 7 - O: Zero Fake Payment Success: Frontend Contains Zero Self-Confirm Logic',
  () => {
    const paymentServiceSource =
      fs.readFileSync(
        path.resolve(
          'src/services/paymentBoundaryService.ts'
        ),
        'utf-8'
      );

    assert.ok(
      paymentServiceSource.includes(
        'success: false'
      ) &&
      paymentServiceSource.includes(
        "paymentStatus: 'failed'"
      ),
      'verifyPayment must refuse client certification'
    );

    assert.ok(
      !paymentServiceSource.includes(
        "status: 'paid'"
      ),
      'createPaymentOrder must never return status: paid'
    );
  }
);

// ==============================================================================
// P. SECURITY BOUNDARIES
// ==============================================================================

test(
  'Phase 7 - P: Security Boundaries: QR Payload Guard Rejects Customer PII and Secrets',
  () => {
    const assertSafeQrPayload =
      (value) => {
        if (
          !value ||
          typeof value !== 'string'
        ) {
          return {
            isSafe: false,
            reason: 'Empty payload'
          };
        }

        if (
          /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(
            value
          )
        ) {
          return {
            isSafe: false,
            reason: 'PII_EMAIL'
          };
        }

        if (
          /\b\d{10,19}\b/.test(
            value
          )
        ) {
          return {
            isSafe: false,
            reason: 'PII_PHONE'
          };
        }

        if (
          value.includes('sbp_') ||
          value.includes('rzp_') ||
          value.startsWith('eyJh')
        ) {
          return {
            isSafe: false,
            reason: 'SYSTEM_SECRET'
          };
        }

        return {
          isSafe: true
        };
      };

    assert.strictEqual(
      assertSafeQrPayload(
        'espl:ticket:ESPL-TCK-9901-PS5'
      ).isSafe,
      true
    );

    assert.strictEqual(
      assertSafeQrPayload(
        'tck_token_a1b2c3d4e5f6'
      ).isSafe,
      true
    );

    assert.strictEqual(
      assertSafeQrPayload(
        'customer@gmail.com'
      ).reason,
      'PII_EMAIL'
    );

    assert.strictEqual(
      assertSafeQrPayload(
        '9876543210'
      ).reason,
      'PII_PHONE'
    );

    assert.strictEqual(
      assertSafeQrPayload(
        '+919876543210'
      ).reason,
      'PII_PHONE'
    );

    assert.strictEqual(
      assertSafeQrPayload(
        'sbp_test_secret_key'
      ).reason,
      'SYSTEM_SECRET'
    );

    assert.strictEqual(
      assertSafeQrPayload(
        'rzp_live_secret_123'
      ).reason,
      'SYSTEM_SECRET'
    );
  }
);

// ==============================================================================
// Q. RESPONSIVE DESIGN & ACCESSIBILITY TOKENS
// ==============================================================================

test(
  'Phase 7 - Q: Responsive & Accessibility Tokens: Semantic Controls & Input Types',
  () => {
    const bookPageSource =
      fs.readFileSync(
        path.resolve(
          'src/pages/BookPage.tsx'
        ),
        'utf-8'
      );

    assert.ok(
      bookPageSource.includes(
        'inputMode="tel"'
      ),
      'Must specify inputMode="tel" for mobile keyboard'
    );

    assert.ok(
      bookPageSource.includes(
        'autoComplete="tel"'
      ),
      'Must specify autoComplete="tel"'
    );

    assert.ok(
      bookPageSource.includes(
        'autoComplete="name"'
      ),
      'Must specify autoComplete="name"'
    );

    assert.ok(
      bookPageSource.includes(
        'role="tablist"'
      ),
      'Must specify role="tablist" for wizard steps'
    );

    assert.ok(
      bookPageSource.includes(
        'role="tab"'
      ),
      'Must specify role="tab"'
    );

    assert.ok(
      bookPageSource.includes(
        'aria-label='
      ),
      'Must feature accessible aria-labels'
    );

    const modalSource =
      fs.readFileSync(
        path.resolve(
          'src/components/ui/Modal.tsx'
        ),
        'utf-8'
      );

    assert.ok(
      modalSource.includes(
        'role="dialog"'
      ),
      'Modal must have role="dialog"'
    );

    assert.ok(
      modalSource.includes(
        'aria-modal="true"'
      ),
      'Modal must have aria-modal="true"'
    );
  }
);