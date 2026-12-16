import { describe, expect, it } from 'vitest';
import {
  buildStoreOrderBreakdown,
  compareStoreQuotesByProfile,
  createDefaultLocation,
  createDefaultPartyConfig,
  evaluateStoreBundles,
  runStorePriceOptimization,
  type StoreBundleQuote,
  type StoreFeePolicy,
  type StoreProductQuote,
} from '../shared/index.ts';

function makeQuote(overrides: Partial<StoreProductQuote>): StoreProductQuote {
  return {
    id: 'q-1',
    establishmentId: 'oxxo-mx',
    establishmentName: 'OXXO',
    branchName: 'OXXO Reforma 222',
    city: 'Ciudad de México',
    postalCode: '06600',
    productName: 'Chips',
    brand: 'Brand A',
    category: 'snacks',
    servingProfile: 'chips_snacks',
    packageSize: 170,
    packageUnit: 'g',
    pickupPrice: 70,
    deliveryPrice: 75,
    currency: 'MXN',
    inStock: true,
    promotionActive: false,
    sourceName: 'Manual branch check',
    sourceType: 'manual_user',
    verificationStatus: 'user_provided',
    lastVerifiedAt: '2026-12-15T00:00:00.000Z',
    ...overrides,
  };
}

describe('Real-World Store Price Comparison Engine', () => {
  it('normalizes different package sizes (OXXO 170g @ $70 vs 250g @ $85) per 100g', () => {
    const config = { ...createDefaultPartyConfig(), totalGuests: 10, maxBudget: 2000 };
    const quotes: StoreProductQuote[] = [
      makeQuote({
        id: 'oxxo-a',
        productName: 'Papas Clásicas',
        brand: 'Brand A',
        packageSize: 170,
        packageUnit: 'g',
        pickupPrice: 70,
      }),
      makeQuote({
        id: 'oxxo-b',
        productName: 'Papas Familiares',
        brand: 'Brand B',
        packageSize: 250,
        packageUnit: 'g',
        pickupPrice: 85,
      }),
    ];

    const [chipsGroup] = compareStoreQuotesByProfile(
      config,
      quotes,
      ['chips_snacks'],
      'pickup',
    );

    const a = chipsGroup.comparisons.find((c) => c.quote.id === 'oxxo-a')!;
    const b = chipsGroup.comparisons.find((c) => c.quote.id === 'oxxo-b')!;

    // 70 / 1.7 = 41.18 per 100g; 85 / 2.5 = 34.00 per 100g
    expect(a.pricePerStandardUnit).toBeCloseTo(41.18, 2);
    expect(b.pricePerStandardUnit).toBeCloseTo(34.0, 2);
    expect(b.isBestUnitValue).toBe(true);
    expect(a.isBestUnitValue).toBe(false);
    expect(chipsGroup.bestValueQuoteId).toBe('oxxo-b');
    // For 10 guests (650g needed): Brand B needs 3 bags (750g = $255), Brand A needs 4 bags (680g = $280)
    expect(b.packagesNeeded).toBe(3);
    expect(b.itemsSubtotal).toBe(255);
    expect(a.packagesNeeded).toBe(4);
    expect(a.itemsSubtotal).toBe(280);
    expect(b.isLowestTotalForNeed).toBe(true);
  });

  it('compares restaurant pizza bundles against individual items accurately', () => {
    const config = { ...createDefaultPartyConfig(), totalGuests: 10, maxBudget: 2000 };
    const quotes: StoreProductQuote[] = [
      makeQuote({
        id: 'lc-pizza',
        establishmentId: 'little-caesars-mx',
        establishmentName: 'Little Caesars',
        productName: 'Hot-N-Ready Pepperoni',
        brand: 'Little Caesars',
        category: 'food',
        servingProfile: 'pizza',
        packageSize: 8,
        packageUnit: 'slices',
        pickupPrice: 119,
        deliveryPrice: 139,
      }),
      makeQuote({
        id: 'lc-soda',
        establishmentId: 'little-caesars-mx',
        establishmentName: 'Little Caesars',
        productName: 'Refresco 2L',
        brand: 'Pepsi',
        category: 'drinks',
        servingProfile: 'soda_drinks',
        packageSize: 2,
        packageUnit: 'L',
        pickupPrice: 48,
        deliveryPrice: 55,
      }),
    ];

    const bundles: StoreBundleQuote[] = [
      {
        id: 'lc-combo',
        establishmentId: 'little-caesars-mx',
        establishmentName: 'Little Caesars',
        branchName: 'Little Caesars Insurgentes',
        city: 'Ciudad de México',
        postalCode: '06600',
        bundleName: 'Combo 2 Pizzas + Refresco 2L',
        description: '2 large pepperoni pizzas (16 slices) + 2L soda',
        components: [
          { servingProfile: 'pizza', label: '2 Large Pizzas', quantity: 16, unit: 'slices' },
          { servingProfile: 'soda_drinks', label: '2L Soda', quantity: 2, unit: 'L' },
        ],
        pickupPrice: 245,
        deliveryPrice: 280,
        currency: 'MXN',
        promotionActive: true,
        promotionText: 'Combo familiar',
        sourceName: 'Manual branch check',
        sourceType: 'manual_user',
        verificationStatus: 'user_provided',
        lastVerifiedAt: '2026-12-15T00:00:00.000Z',
      },
    ];

    const evals = evaluateStoreBundles(
      config,
      quotes,
      bundles,
      ['pizza', 'soda_drinks'],
      'pickup',
    );
    expect(evals.length).toBe(1);
    expect(evals[0].bundleTotalCost).toBeGreaterThan(0);
    expect(evals[0].individualBaselineCost).toBeGreaterThan(0);
    // 10 guests need 30 slices + 6.3L soda -> 4 combos would be excessive vs 2 combos for pizza,
    // engine computes bundlesNeeded covering all bundle components cleanly
    expect(evals[0].bundlesNeeded).toBeGreaterThanOrEqual(2);
    expect(evals[0].recommendation.length).toBeGreaterThan(10);
  });

  it('computes complete shopping cost including delivery fee, service fee, min order, discount, and tax', () => {
    const policy: StoreFeePolicy = {
      establishmentId: 'walmart-mx',
      deliveryFee: 49,
      serviceFee: 15,
      minOrderAmount: 299,
      storeDiscountAmount: 20,
      taxIncluded: false,
      taxRate: 0.16,
      estimatedTravelCost: 30,
    };

    const items = [
      {
        servingProfile: 'chips_snacks' as const,
        label: 'Giant Chips',
        packagesNeeded: 3,
        unitPrice: 80,
        lineTotal: 240,
        isBundle: false,
        verificationStatus: 'user_provided' as const,
      },
    ];

    const delivery = buildStoreOrderBreakdown(
      'walmart-mx',
      'Walmart',
      'Walmart Buenavista',
      'delivery',
      items,
      policy,
    );
    const pickup = buildStoreOrderBreakdown(
      'walmart-mx',
      'Walmart',
      'Walmart Buenavista',
      'pickup',
      items,
      policy,
    );

    // Subtotal 240 - 20 discount = 220 taxable; tax 16% = 35.20
    expect(delivery.itemsSubtotal).toBe(240);
    expect(delivery.discountAmount).toBe(20);
    expect(delivery.taxAmount).toBe(35.2);
    expect(delivery.deliveryFee).toBe(49);
    expect(delivery.serviceFee).toBe(15);
    expect(delivery.minOrderMet).toBe(false);
    expect(delivery.minOrderShortfall).toBe(59);
    expect(delivery.completeTotal).toBe(319.2);

    // Pickup: no delivery/service fees, includes travel cost ($30), min order not enforced
    expect(pickup.deliveryFee).toBe(0);
    expect(pickup.serviceFee).toBe(0);
    expect(pickup.travelCost).toBe(30);
    expect(pickup.minOrderMet).toBe(true);
    expect(pickup.completeTotal).toBe(285.2);
  });

  it('recommends a smart multi-store combination when cheaper than single-store after fees, and consolidates when fees outweigh savings', () => {
    const config = { ...createDefaultPartyConfig(), totalGuests: 12, maxBudget: 2500 };
    const location = { ...createDefaultLocation(), postalCode: '06600', fulfillment: 'pickup' as const };

    const quotes: StoreProductQuote[] = [
      // Pizza: Little Caesars much cheaper than Walmart frozen pizza
      makeQuote({
        id: 'lc-p',
        establishmentId: 'little-caesars-mx',
        establishmentName: 'Little Caesars',
        category: 'food',
        servingProfile: 'pizza',
        productName: 'Pepperoni Pizza',
        packageSize: 8,
        packageUnit: 'slices',
        pickupPrice: 119,
        deliveryPrice: 139,
      }),
      makeQuote({
        id: 'wm-p',
        establishmentId: 'walmart-mx',
        establishmentName: 'Walmart',
        category: 'food',
        servingProfile: 'pizza',
        productName: 'Bakery Pizza',
        packageSize: 8,
        packageUnit: 'slices',
        pickupPrice: 175,
        deliveryPrice: 175,
      }),
      // Chips & Soda: Walmart much cheaper than OXXO
      makeQuote({
        id: 'wm-c',
        establishmentId: 'walmart-mx',
        establishmentName: 'Walmart',
        category: 'snacks',
        servingProfile: 'chips_snacks',
        productName: 'Chips 400g',
        packageSize: 400,
        packageUnit: 'g',
        pickupPrice: 68,
        deliveryPrice: 68,
      }),
      makeQuote({
        id: 'ox-c',
        establishmentId: 'oxxo-mx',
        establishmentName: 'OXXO',
        category: 'snacks',
        servingProfile: 'chips_snacks',
        productName: 'Chips 400g',
        packageSize: 400,
        packageUnit: 'g',
        pickupPrice: 92,
        deliveryPrice: 96,
      }),
      makeQuote({
        id: 'wm-s',
        establishmentId: 'walmart-mx',
        establishmentName: 'Walmart',
        category: 'drinks',
        servingProfile: 'soda_drinks',
        productName: 'Soda 3L',
        packageSize: 3,
        packageUnit: 'L',
        pickupPrice: 44,
        deliveryPrice: 44,
      }),
    ];

    const result = runStorePriceOptimization({
      config,
      location,
      targetProfiles: ['pizza', 'chips_snacks', 'soda_drinks'],
      quotes,
      bundles: [],
    });

    expect(result.singleStorePickup).not.toBeNull();
    expect(result.multiStorePickup).not.toBeNull();
    // Multi-store should pick Little Caesars for pizza + Walmart for chips & soda!
    expect(result.multiStorePickup!.storeOrders.length).toBe(2);
    expect(result.multiStorePickup!.completeTotal).toBeLessThan(
      result.singleStorePickup!.completeTotal,
    );
    expect(result.savingsVsBestSingleStore).toBeGreaterThan(0);
    expect(result.recommendedPlan?.mode).toBe('multi_store');
  });
});
