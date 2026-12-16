import { describe, expect, it } from 'vitest';
import {
  calculateBudgetSummary,
  createDefaultAssumptions,
  createDefaultPartyConfig,
  generateAlternativeRecommendations,
  generateQuantityRecommendations,
  optimizeBudget,
  runFullCalculation,
  type PartyConfig,
  type ProductItem,
} from '../shared/index.ts';

function makeParty(overrides: Partial<PartyConfig> = {}): PartyConfig {
  return {
    ...createDefaultPartyConfig(),
    totalGuests: 10,
    durationHours: 3,
    maxBudget: 2000,
    currency: 'MXN',
    appetite: 'average',
    mealRole: 'main_meal',
    ...overrides,
  };
}

function makeProduct(overrides: Partial<ProductItem> = {}): ProductItem {
  return {
    id: 'prod-1',
    name: 'Pizza Box',
    store: 'Local Pizzeria',
    category: 'food',
    servingProfile: 'pizza',
    unitPrice: 180,
    priceSource: 'user',
    packageSize: 8,
    packageUnit: 'slices',
    packagesCount: 4,
    purchased: false,
    ...overrides,
  };
}

describe('Budget & Product Calculator', () => {
  it('computes exact product costs, total party cost, cost per guest, and remaining budget', () => {
    const party = makeParty({ totalGuests: 10, maxBudget: 2000 });
    const products: ProductItem[] = [
      makeProduct({
        id: 'chips',
        name: 'Giant chips bag',
        store: 'Supermarket A',
        category: 'snacks',
        servingProfile: 'chips_snacks',
        unitPrice: 80,
        packageSize: 400,
        packageUnit: 'g',
        packagesCount: 3,
      }),
      makeProduct({
        id: 'pizza',
        name: 'Pizza box',
        store: 'Pizza Restaurant',
        category: 'food',
        servingProfile: 'pizza',
        unitPrice: 180,
        packageSize: 8,
        packageUnit: 'slices',
        packagesCount: 4,
      }),
      makeProduct({
        id: 'soda',
        name: 'Large soda',
        store: 'Supermarket A',
        category: 'drinks',
        servingProfile: 'soda_drinks',
        unitPrice: 45,
        packageSize: 2.5,
        packageUnit: 'L',
        packagesCount: 2,
      }),
    ];

    const summary = calculateBudgetSummary(party, products);

    // 80*3 = 240, 180*4 = 720, 45*2 = 90 -> Total = 1050
    expect(summary.itemCalculations.chips.totalCost).toBe(240);
    expect(summary.itemCalculations.pizza.totalCost).toBe(720);
    expect(summary.itemCalculations.soda.totalCost).toBe(90);
    expect(summary.totalCost).toBe(1050);
    expect(summary.userPricedTotal).toBe(1050);
    expect(summary.aiEstimatedTotal).toBe(0);
    expect(summary.totalPackages).toBe(9);
    expect(summary.costPerGuest).toBe(105);
    expect(summary.remainingBudget).toBe(950);
    expect(summary.isOverBudget).toBe(false);
    expect(summary.byStore.find((s) => s.store === 'Supermarket A')?.totalCost).toBe(330);
  });

  it('tracks user-provided prices, AI estimates, and missing prices separately', () => {
    const party = makeParty({ totalGuests: 10, maxBudget: 1000 });
    const products: ProductItem[] = [
      makeProduct({ id: 'p1', unitPrice: 200, priceSource: 'user', packagesCount: 2 }),
      makeProduct({ id: 'p2', unitPrice: 350, priceSource: 'ai_estimate', packagesCount: 1 }),
      makeProduct({ id: 'p3', unitPrice: null, priceSource: 'missing', packagesCount: 2 }),
      // Comparison-only product must NOT be counted in active total
      makeProduct({
        id: 'p4',
        unitPrice: 500,
        priceSource: 'user',
        packagesCount: 5,
        isAlternativeOnly: true,
      }),
    ];

    const summary = calculateBudgetSummary(party, products);

    expect(summary.userPricedTotal).toBe(400);
    expect(summary.aiEstimatedTotal).toBe(350);
    expect(summary.totalCost).toBe(750);
    expect(summary.missingPriceItemsCount).toBe(1);
    expect(summary.isOverBudget).toBe(false);
  });

  it('detects over-budget state and updates immediately when quantity changes', () => {
    const party = makeParty({ totalGuests: 10, maxBudget: 2000 });
    const baseProducts: ProductItem[] = [
      makeProduct({ id: 'p1', unitPrice: 500, packagesCount: 4 }),
      makeProduct({ id: 'p2', unitPrice: 350, packagesCount: 1 }),
    ];

    const overSummary = calculateBudgetSummary(party, baseProducts);
    expect(overSummary.totalCost).toBe(2350);
    expect(overSummary.isOverBudget).toBe(true);
    expect(overSummary.overBudgetAmount).toBe(350);
    expect(overSummary.remainingBudget).toBe(-350);

    // Changing one product quantity updates budget immediately
    const adjustedProducts = baseProducts.map((p) =>
      p.id === 'p1' ? { ...p, packagesCount: 3 } : p,
    );
    const updatedSummary = calculateBudgetSummary(party, adjustedProducts);
    expect(updatedSummary.totalCost).toBe(1850);
    expect(updatedSummary.isOverBudget).toBe(false);
    expect(updatedSummary.remainingBudget).toBe(150);
  });
});

describe('Intelligent Quantity Recommendations', () => {
  it('evaluates pizza boxes accurately for 10 guests with snacks & cake vs pizza only', () => {
    const party = makeParty({ totalGuests: 10, durationHours: 3, appetite: 'average' });
    const assumptions = createDefaultAssumptions();

    // Case 1: Pizza + Chips + Cake -> variety adjustment reduces pizza slice demand (10*3*0.85 = 25.5 slices)
    // 3 boxes = 24 slices (94%), 4 boxes = 32 slices (125%) -> 4 boxes flagged excessive!
    const fullSpread: ProductItem[] = [
      makeProduct({ id: 'pizza', servingProfile: 'pizza', packageSize: 8, packageUnit: 'slices', packagesCount: 4 }),
      makeProduct({ id: 'chips', name: 'Chips', category: 'snacks', servingProfile: 'chips_snacks', packageSize: 300, packageUnit: 'g', packagesCount: 2 }),
      makeProduct({ id: 'cake', name: 'Cake', category: 'desserts', servingProfile: 'cake_dessert', packageSize: 12, packageUnit: 'portions', packagesCount: 1 }),
    ];

    const spreadRecs = generateQuantityRecommendations(party, fullSpread, assumptions);
    const pizzaRec = spreadRecs.find((r) => r.productId === 'pizza')!;
    expect(pizzaRec.requiredAmount).toBeCloseTo(25.5, 1);
    expect(pizzaRec.recommendedPackages).toBe(3);
    expect(pizzaRec.status).toBe('excessive');
    expect(pizzaRec.explanationSteps.length).toBeGreaterThan(1);

    // Case 2: Pizza ONLY (no other food/dessert) -> 10*3 = 30 slices -> 4 boxes = 32 slices (107%, optimal!)
    const pizzaOnly = [fullSpread[0]];
    const soloRecs = generateQuantityRecommendations(party, pizzaOnly, assumptions);
    const soloPizzaRec = soloRecs[0];
    expect(soloPizzaRec.requiredAmount).toBe(30);
    expect(soloPizzaRec.recommendedPackages).toBe(4);
    expect(soloPizzaRec.status).toBe('optimal');
  });

  it('scales recommendations for adults vs children, event duration, and appetite', () => {
    const assumptions = createDefaultAssumptions();
    const sodaItem = makeProduct({
      id: 'soda',
      name: 'Soda 2.5L',
      category: 'drinks',
      servingProfile: 'soda_drinks',
      packageSize: 2.5,
      packageUnit: 'L',
      packagesCount: 1,
    });

    const adultParty = makeParty({
      useGuestBreakdown: true,
      adults: 10,
      children: 0,
      durationHours: 3,
    });
    const mixedParty = makeParty({
      useGuestBreakdown: true,
      adults: 4,
      children: 6,
      durationHours: 3,
    });
    const longParty = makeParty({
      useGuestBreakdown: true,
      adults: 10,
      children: 0,
      durationHours: 5,
    });

    const adultSoda = generateQuantityRecommendations(adultParty, [sodaItem], assumptions)[0];
    const mixedSoda = generateQuantityRecommendations(mixedParty, [sodaItem], assumptions)[0];
    const longSoda = generateQuantityRecommendations(longParty, [sodaItem], assumptions)[0];

    expect(mixedSoda.requiredAmount).toBeLessThan(adultSoda.requiredAmount);
    expect(longSoda.requiredAmount).toBeGreaterThan(adultSoda.requiredAmount);
    expect(adultSoda.status).toBe('insufficient'); // 1 bottle (2.5L) is far short of ~6.3L
    expect(adultSoda.recommendedPackages).toBe(3);
  });

  it('includes reserve buffer for disposable plates and cups', () => {
    const party = makeParty({ totalGuests: 20, durationHours: 3 });
    const cups = makeProduct({
      id: 'cups',
      name: 'Plastic Cups',
      category: 'disposables',
      servingProfile: 'cups',
      packageSize: 25,
      packageUnit: 'pieces',
      packagesCount: 1,
    });

    const rec = generateQuantityRecommendations(party, [cups])[0];
    // 20 guests * 2 cups * 1.15 reserve = 46 cups -> needs 2 packs of 25
    expect(rec.requiredAmount).toBe(46);
    expect(rec.recommendedPackages).toBe(2);
    expect(rec.status).toBe('insufficient');
  });
});

describe('Alternative Product Comparisons & Budget Optimization', () => {
  it('recommends a giant chips bag over multiple small bags when cheaper AND covers all guests', () => {
    const party = makeParty({ totalGuests: 15, durationHours: 3, maxBudget: 1500 });
    const products: ProductItem[] = [
      makeProduct({
        id: 'small-chips',
        name: 'Small Chips Bag (150g)',
        store: 'Convenience Store',
        category: 'snacks',
        servingProfile: 'chips_snacks',
        unitPrice: 35,
        packageSize: 150,
        packageUnit: 'g',
        packagesCount: 7, // 1050g for $245
        comparisonGroup: 'chips',
      }),
      makeProduct({
        id: 'giant-chips',
        name: 'Giant Chips Bag (450g)',
        store: 'Warehouse Club',
        category: 'snacks',
        servingProfile: 'chips_snacks',
        unitPrice: 80,
        packageSize: 450,
        packageUnit: 'g',
        packagesCount: 1,
        comparisonGroup: 'chips',
        isAlternativeOnly: true,
      }),
    ];

    const alts = generateAlternativeRecommendations(party, products);
    expect(alts.length).toBe(1);
    expect(alts[0].alternativeProductId).toBe('giant-chips');
    expect(alts[0].meetsGuestNeed).toBe(true);
    // 15 guests * 65g = 975g -> 3 giant bags (1350g) or 2 giant bags (900g is 92.3% < 93% -> 3 bags = $240 vs $245)
    expect(alts[0].alternativeTotalCost).toBeLessThan(alts[0].currentTotalCost);
    expect(alts[0].estimatedSavings).toBeGreaterThan(0);
  });

  it('optimizes an over-budget party back within budget without under-serving guests', () => {
    const party = makeParty({ totalGuests: 10, durationHours: 3, maxBudget: 1400 });
    const products: ProductItem[] = [
      makeProduct({
        id: 'pizza',
        name: 'Pizza Box',
        store: 'Local Pizzeria',
        category: 'food',
        servingProfile: 'pizza',
        unitPrice: 180,
        packageSize: 8,
        packageUnit: 'slices',
        packagesCount: 6, // $1,080 (excessive: 48 slices for 10 guests)
      }),
      makeProduct({
        id: 'chips',
        name: 'Chips Bag',
        store: 'Supermarket A',
        category: 'snacks',
        servingProfile: 'chips_snacks',
        unitPrice: 80,
        packageSize: 300,
        packageUnit: 'g',
        packagesCount: 3, // $240 (900g vs ~552g needed -> excessive)
      }),
      makeProduct({
        id: 'soda',
        name: 'Large Soda',
        store: 'Supermarket A',
        category: 'drinks',
        servingProfile: 'soda_drinks',
        unitPrice: 45,
        packageSize: 2.5,
        packageUnit: 'L',
        packagesCount: 3, // $135 (7.5L vs 6.3L needed -> optimal)
      }),
      makeProduct({
        id: 'cake',
        name: 'Birthday Cake',
        store: 'Bakery',
        category: 'desserts',
        servingProfile: 'cake_dessert',
        unitPrice: 380,
        packageSize: 12,
        packageUnit: 'portions',
        packagesCount: 1, // $380
      }),
    ];

    const result = runFullCalculation(party, products);
    // Initial total: 1080 + 240 + 135 + 380 = 1835 (> 1400 budget)
    expect(result.budget.totalCost).toBe(1835);
    expect(result.budget.isOverBudget).toBe(true);

    const opt = optimizeBudget(party, products);
    expect(opt.suggestions.length).toBeGreaterThanOrEqual(2);
    expect(opt.suggestions.every((s) => s.preservesGuestCoverage)).toBe(true);
    expect(opt.projectedTotal).toBeLessThanOrEqual(1400);
    expect(opt.reachesBudget).toBe(true);
  });
});
