import {
  DEFAULT_PROFILES,
  createDefaultAssumptions,
  formatAmountWithUnit,
  formatCurrency,
} from './assumptions.ts';
import {
  calculateBudgetSummary,
  computeProductCalculation,
  resolveGuestCounts,
  roundMoney,
} from './calculator.ts';
import type {
  AlternativeRecommendation,
  BudgetOptimizationResult,
  FullCalculationResult,
  OptimizationSuggestion,
  PartyConfig,
  ProductItem,
  QuantityRecommendation,
  QuantityStatus,
  ServingAssumptionsConfig,
  ServingProfileKey,
} from './types.ts';

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function getDurationFactor(durationHours: number, slopePerHour: number): number {
  if (slopePerHour <= 0) return 1;
  const safeHours = clamp(Number(durationHours) || 3, 0.5, 16);
  const raw = 1 + (safeHours - 3) * slopePerHour;
  return Number(clamp(raw, 0.7, 2.0).toFixed(2));
}

/**
 * Computes variety/substitution factor so the engine does NOT assume every guest
 * eats a full standalone meal of every single product when multiple food/drink options exist.
 */
function getVarietyFactor(
  profileKey: ServingProfileKey,
  activeProfiles: Set<ServingProfileKey>,
  enabled: boolean,
): { factor: number; reason: string | null } {
  if (!enabled) return { factor: 1, reason: null };

  const hasPizza = activeProfiles.has('pizza');
  const hasMainFood = activeProfiles.has('main_food');
  const hasSnacks = activeProfiles.has('chips_snacks');
  const hasCake = activeProfiles.has('cake_dessert');
  const hasSoda = activeProfiles.has('soda_drinks');
  const hasWaterJuice = activeProfiles.has('water_juice');

  if (profileKey === 'pizza' || profileKey === 'main_food') {
    if (hasPizza && hasMainFood) {
      return {
        factor: 0.62,
        reason: '×0.62 variety sharing because both pizza and another main dish are served',
      };
    }
    if (hasSnacks && hasCake) {
      return {
        factor: 0.85,
        reason: '×0.85 variety adjustment because snacks and dessert are also served',
      };
    }
    if (hasSnacks || hasCake) {
      return {
        factor: 0.92,
        reason: `×0.92 variety adjustment because ${hasSnacks ? 'snacks are' : 'dessert is'} also served`,
      };
    }
  }

  if (profileKey === 'chips_snacks') {
    if ((hasPizza || hasMainFood) && hasCake) {
      return {
        factor: 0.85,
        reason: '×0.85 variety adjustment because main food and dessert are also served',
      };
    }
    if (hasPizza || hasMainFood) {
      return {
        factor: 0.9,
        reason: '×0.90 variety adjustment because main food is also served',
      };
    }
  }

  if (profileKey === 'soda_drinks' || profileKey === 'water_juice') {
    if (hasSoda && hasWaterJuice) {
      return {
        factor: 0.68,
        reason: '×0.68 beverage split because both soda and water/juice are available',
      };
    }
  }

  return { factor: 1, reason: null };
}

export interface ProfileDemandResult {
  requiredAmount: number;
  unit: string;
  explanationSteps: string[];
}

/**
 * Computes required total quantity for a given serving profile, returning transparent
 * step-by-step math explanations.
 */
export function computeProfileDemand(
  profileKey: ServingProfileKey,
  config: PartyConfig,
  assumptions: ServingAssumptionsConfig,
  activeProfiles: Set<ServingProfileKey>,
): ProfileDemandResult {
  const profile =
    assumptions.profiles[profileKey] ?? DEFAULT_PROFILES[profileKey] ?? DEFAULT_PROFILES.custom;
  const { totalGuests, adults, children } = resolveGuestCounts(config);
  const steps: string[] = [];

  // 1. Base guest need (adults vs children)
  let baseNeed: number;
  if (config.useGuestBreakdown && children > 0) {
    const adultPart = adults * profile.perAdultBase;
    const childPerGuest = Number((profile.perAdultBase * profile.childMultiplier).toFixed(2));
    const childPart = children * childPerGuest;
    baseNeed = adultPart + childPart;
    steps.push(
      `Base need: (${adults} adults × ${profile.perAdultBase}) + (${children} children × ${childPerGuest}) = ${Number(baseNeed.toFixed(1))} ${profile.baseUnit}`,
    );
  } else {
    baseNeed = totalGuests * profile.perAdultBase;
    steps.push(
      `Base need: ${totalGuests} guests × ${profile.perAdultBase} ${profile.baseUnit}/guest = ${Number(baseNeed.toFixed(1))} ${profile.baseUnit}`,
    );
  }

  let running = baseNeed;

  // 2. Duration factor
  const durationFactor = getDurationFactor(
    config.durationHours,
    profile.durationSlopePerHour,
  );
  if (durationFactor !== 1) {
    running *= durationFactor;
    steps.push(
      `Duration (${config.durationHours}h vs 3h baseline): ×${durationFactor} → ${Number(running.toFixed(1))} ${profile.baseUnit}`,
    );
  }

  // 3. Appetite factor
  const appetiteFactor = profile.scalesWithAppetite
    ? (assumptions.appetiteMultipliers[config.appetite] ?? 1)
    : 1;
  if (appetiteFactor !== 1) {
    running *= appetiteFactor;
    steps.push(
      `Guest appetite (${config.appetite}): ×${appetiteFactor} → ${Number(running.toFixed(1))} ${profile.baseUnit}`,
    );
  }

  // 4. Meal role factor
  const mealFactor =
    config.mealRole === 'snacks_only' ? profile.snacksOnlyMultiplier : 1;
  if (mealFactor !== 1) {
    running *= mealFactor;
    steps.push(
      `Snacks-only event mode: ×${mealFactor} → ${Number(running.toFixed(1))} ${profile.baseUnit}`,
    );
  }

  // 5. Variety adjustment
  const variety = getVarietyFactor(
    profileKey,
    activeProfiles,
    assumptions.varietyAdjustmentEnabled,
  );
  if (variety.factor !== 1 && variety.reason) {
    running *= variety.factor;
    steps.push(
      `Variety factor (${variety.reason}) → ${Number(running.toFixed(1))} ${profile.baseUnit}`,
    );
  }

  // 6. Reserve buffer (disposables, cake, drinks)
  if (profile.reserveMultiplier !== 1) {
    running *= profile.reserveMultiplier;
    const pct = Math.round((profile.reserveMultiplier - 1) * 100);
    steps.push(
      `Reserve buffer (+${pct}%): ×${profile.reserveMultiplier} → ${Number(running.toFixed(1))} ${profile.baseUnit}`,
    );
  }

  const requiredAmount = Number(Math.max(1, running).toFixed(1));
  return {
    requiredAmount,
    unit: profile.baseUnit,
    explanationSteps: steps,
  };
}

/**
 * Determines the ideal package count for a given required amount and package size.
 * For disposables, always rounds up so you never run out of plates/cups.
 * For food/snacks/drinks, avoids forcing an entire extra package when floor already meets >=93% of demand.
 */
export function calculateRecommendedPackages(
  requiredAmount: number,
  normalizedPackageSize: number,
  profileKey: ServingProfileKey,
): number {
  if (normalizedPackageSize <= 0 || requiredAmount <= 0) return 1;
  const exact = requiredAmount / normalizedPackageSize;
  const floored = Math.floor(exact);
  const ceiled = Math.ceil(exact);

  const strictRoundUpProfiles: ServingProfileKey[] = [
    'plates',
    'cups',
    'napkins',
    'cake_dessert',
  ];
  if (strictRoundUpProfiles.includes(profileKey)) {
    return Math.max(1, ceiled);
  }

  if (floored >= 1 && floored * normalizedPackageSize >= requiredAmount * 0.93) {
    return floored;
  }
  return Math.max(1, ceiled);
}

export function generateQuantityRecommendations(
  config: PartyConfig,
  products: ProductItem[],
  assumptions: ServingAssumptionsConfig = createDefaultAssumptions(),
): QuantityRecommendation[] {
  const activeProducts = products.filter((p) => !p.isAlternativeOnly);
  const activeProfiles = new Set<ServingProfileKey>(
    activeProducts.map((p) => p.servingProfile),
  );

  // Sum combined quantity per servingProfile across all active products
  const profileTotals = new Map<ServingProfileKey, number>();
  const profileItemCounts = new Map<ServingProfileKey, number>();
  const calcMap = new Map<string, ReturnType<typeof computeProductCalculation>>();

  for (const item of activeProducts) {
    const calc = computeProductCalculation(item, assumptions);
    calcMap.set(item.id, calc);
    profileTotals.set(
      item.servingProfile,
      (profileTotals.get(item.servingProfile) ?? 0) + calc.totalQuantityNormalized,
    );
    profileItemCounts.set(
      item.servingProfile,
      (profileItemCounts.get(item.servingProfile) ?? 0) + 1,
    );
  }

  return activeProducts.map((item) => {
    const calc = calcMap.get(item.id)!;
    const isNonConsumable =
      item.category === 'decorations' ||
      (item.category === 'other' && item.servingProfile === 'custom');

    if (isNonConsumable) {
      return {
        productId: item.id,
        productName: item.name,
        servingProfile: item.servingProfile,
        status: 'not_applicable' as QuantityStatus,
        requiredAmount: calc.totalQuantityNormalized,
        selectedAmount: calc.totalQuantityNormalized,
        combinedProfileSelectedAmount: calc.totalQuantityNormalized,
        unit: calc.normalizedUnit,
        recommendedPackages: Math.max(1, item.packagesCount),
        selectedPackages: item.packagesCount,
        coveragePercent: 100,
        explanationSteps: [
          'Non-consumable or custom flat item — quantity is set manually by your event preferences.',
        ],
        summaryText: 'Manual quantity (not scaled by guest appetite).',
      };
    }

    const demand = computeProfileDemand(
      item.servingProfile,
      config,
      assumptions,
      activeProfiles,
    );
    const itemsInProfile = profileItemCounts.get(item.servingProfile) ?? 1;
    const combinedSelected = profileTotals.get(item.servingProfile) ?? 0;

    // If multiple products share a profile (e.g. Pepperoni + Cheese pizza),
    // split the profile's target share evenly as a reference while evaluating combined coverage.
    const itemTargetAmount = demand.requiredAmount / itemsInProfile;
    const recommendedPackages = calculateRecommendedPackages(
      itemTargetAmount,
      calc.normalizedPackageSize,
      item.servingProfile,
    );

    const coveragePercent =
      demand.requiredAmount > 0
        ? Math.round((combinedSelected / demand.requiredAmount) * 100)
        : 100;

    const steps = [...demand.explanationSteps];
    if (itemsInProfile > 1) {
      steps.push(
        `Shared across ${itemsInProfile} active items in this category: combined selected is ${formatAmountWithUnit(combinedSelected, demand.unit)} vs. ${formatAmountWithUnit(demand.requiredAmount, demand.unit)} needed (${coveragePercent}%).`,
      );
    }
    steps.push(
      `Package sizing: ${formatAmountWithUnit(calc.normalizedPackageSize, demand.unit)}/package → recommended ${recommendedPackages} ${recommendedPackages === 1 ? 'package' : 'packages'} (${formatAmountWithUnit(recommendedPackages * calc.normalizedPackageSize, demand.unit)}).`,
    );

    let status: QuantityStatus = 'optimal';
    let summaryText = '';

    if (coveragePercent < 90) {
      status = 'insufficient';
      const deficit = Math.max(0, demand.requiredAmount - combinedSelected);
      summaryText = `Short by ~${formatAmountWithUnit(deficit, demand.unit)} (${coveragePercent}% of guest need). Consider ${recommendedPackages} ${recommendedPackages === 1 ? 'pkg' : 'pkgs'}.`;
    } else if (
      item.packagesCount > recommendedPackages &&
      coveragePercent > 122
    ) {
      status = 'excessive';
      const surplus = Math.max(0, combinedSelected - demand.requiredAmount);
      summaryText = `More than needed (+${formatAmountWithUnit(surplus, demand.unit)}, ${coveragePercent}% coverage). ${recommendedPackages} ${recommendedPackages === 1 ? 'pkg' : 'pkgs'} would comfortably cover guests.`;
    } else {
      status = 'optimal';
      summaryText = `Well-sized (${coveragePercent}% of estimated ${formatAmountWithUnit(demand.requiredAmount, demand.unit)} need).`;
    }

    return {
      productId: item.id,
      productName: item.name,
      servingProfile: item.servingProfile,
      status,
      requiredAmount: demand.requiredAmount,
      selectedAmount: calc.totalQuantityNormalized,
      combinedProfileSelectedAmount: combinedSelected,
      unit: demand.unit,
      recommendedPackages,
      selectedPackages: item.packagesCount,
      coveragePercent,
      explanationSteps: steps,
      summaryText,
    };
  });
}

/**
 * Compares products within the same comparison group or serving profile
 * (including user-entered alternatives) to surface better price-per-serving options
 * that STILL satisfy guest quantity requirements.
 */
export function generateAlternativeRecommendations(
  config: PartyConfig,
  products: ProductItem[],
  assumptions: ServingAssumptionsConfig = createDefaultAssumptions(),
): AlternativeRecommendation[] {
  const activeProducts = products.filter((p) => !p.isAlternativeOnly);
  const activeProfiles = new Set<ServingProfileKey>(
    activeProducts.map((p) => p.servingProfile),
  );
  const recommendations: AlternativeRecommendation[] = [];

  for (const current of activeProducts) {
    const currentCalc = computeProductCalculation(current, assumptions);
    if (!currentCalc.hasPrice || current.unitPrice === null || current.packagesCount <= 0) {
      continue;
    }

    const groupKey = current.comparisonGroup?.trim().toLowerCase();
    const candidates = products.filter((candidate) => {
      if (candidate.id === current.id) return false;
      if (candidate.unitPrice === null || candidate.priceSource === 'missing') return false;
      if (candidate.unitPrice <= 0) return false;
      const candGroup = candidate.comparisonGroup?.trim().toLowerCase();
      if (groupKey && candGroup) {
        return groupKey === candGroup;
      }
      return candidate.servingProfile === current.servingProfile;
    });

    if (candidates.length === 0) continue;

    const demand = computeProfileDemand(
      current.servingProfile,
      config,
      assumptions,
      activeProfiles,
    );

    // Must meet at least the guest need (or current quantity if item is custom)
    const targetAmount =
      current.servingProfile === 'custom'
        ? currentCalc.totalQuantityNormalized
        : demand.requiredAmount;

    const currentCost = currentCalc.totalCost;
    const currentPackagesNeeded = calculateRecommendedPackages(
      targetAmount,
      currentCalc.normalizedPackageSize,
      current.servingProfile,
    );

    let bestCandidate: AlternativeRecommendation | null = null;

    for (const alt of candidates) {
      const altCalc = computeProductCalculation(alt, assumptions);
      if (altCalc.normalizedPackageSize <= 0 || alt.unitPrice === null) continue;

      const altPackagesNeeded = calculateRecommendedPackages(
        targetAmount,
        altCalc.normalizedPackageSize,
        alt.servingProfile,
      );
      const altTotalQuantity = altPackagesNeeded * altCalc.normalizedPackageSize;
      const meetsGuestNeed = altTotalQuantity >= targetAmount * 0.92;
      if (!meetsGuestNeed) continue;

      const altTotalCost = roundMoney(altPackagesNeeded * alt.unitPrice);
      const savings = roundMoney(currentCost - altTotalCost);

      // Only recommend if genuinely cheaper for the full guest requirement
      if (savings <= 0.5) continue;

      const currentUnitCostLabel =
        currentCalc.pricePerStandardUnit !== null
          ? `${formatCurrency(currentCalc.pricePerStandardUnit, config.currency)}/${currentCalc.standardUnitLabel}`
          : 'N/A';
      const altUnitCostLabel =
        altCalc.pricePerStandardUnit !== null
          ? `${formatCurrency(altCalc.pricePerStandardUnit, config.currency)}/${altCalc.standardUnitLabel}`
          : 'N/A';

      const reason = `Switching to ${altPackagesNeeded}× "${alt.name}" (${alt.store || 'alt store'}) costs ${formatCurrency(altTotalCost, config.currency)} vs ${formatCurrency(currentCost, config.currency)} — saving ${formatCurrency(savings, config.currency)} (${altUnitCostLabel} vs ${currentUnitCostLabel}) while still providing ${formatAmountWithUnit(altTotalQuantity, demand.unit)} for your guests.`;

      const suggestion: AlternativeRecommendation = {
        id: `alt:${current.id}:${alt.id}`,
        currentProductId: current.id,
        currentProductName: current.name,
        alternativeProductId: alt.id,
        alternativeProductName: alt.name,
        alternativeStore: alt.store || 'Unspecified Store',
        servingProfile: current.servingProfile,
        currentPackagesNeeded,
        alternativePackagesNeeded: altPackagesNeeded,
        currentTotalCost: currentCost,
        alternativeTotalCost: altTotalCost,
        estimatedSavings: savings,
        currentUnitCostLabel,
        alternativeUnitCostLabel: altUnitCostLabel,
        meetsGuestNeed,
        reason,
      };

      if (!bestCandidate || suggestion.estimatedSavings > bestCandidate.estimatedSavings) {
        bestCandidate = suggestion;
      }
    }

    if (bestCandidate) {
      recommendations.push(bestCandidate);
    }
  }

  return recommendations.sort((a, b) => b.estimatedSavings - a.estimatedSavings);
}

/**
 * Deterministic budget optimizer:
 * 1) Reduces surplus packages above guest recommendations first (preserves 100% guest coverage).
 * 2) Recommends better-value alternatives that satisfy full guest needs.
 * 3) Only if still over budget, suggests trimming non-essential optional items.
 */
export function optimizeBudget(
  config: PartyConfig,
  products: ProductItem[],
  assumptions: ServingAssumptionsConfig = createDefaultAssumptions(),
  overrideTargetBudget?: number,
): BudgetOptimizationResult {
  const budget = calculateBudgetSummary(config, products, assumptions);
  const recs = generateQuantityRecommendations(config, products, assumptions);
  const alternatives = generateAlternativeRecommendations(config, products, assumptions);

  const targetBudget =
    overrideTargetBudget !== undefined
      ? Math.max(0, overrideTargetBudget)
      : budget.maxBudget;

  const currentTotal = budget.totalCost;
  const suggestions: OptimizationSuggestion[] = [];
  const touchedProducts = new Set<string>();
  let projectedTotal = currentTotal;

  // Step 1: Trim surplus packages where user is buying more than recommended
  const surplusCandidates = recs
    .filter((r) => r.status === 'excessive' && r.selectedPackages > r.recommendedPackages)
    .map((r) => {
      const product = products.find((p) => p.id === r.productId);
      const unitPrice = product && product.priceSource !== 'missing' ? (product.unitPrice ?? 0) : 0;
      const trimCount = r.selectedPackages - r.recommendedPackages;
      const savings = roundMoney(trimCount * unitPrice);
      return { rec: r, product, savings };
    })
    .filter((entry) => entry.product && entry.savings > 0)
    .sort((a, b) => b.savings - a.savings);

  for (const { rec, product, savings } of surplusCandidates) {
    if (!product) continue;
    suggestions.push({
      id: `opt:surplus:${product.id}`,
      type: 'reduce_surplus',
      productId: product.id,
      productName: product.name,
      currentPackages: rec.selectedPackages,
      suggestedPackages: rec.recommendedPackages,
      savings,
      preservesGuestCoverage: true,
      explanation: `Reduce "${product.name}" from ${rec.selectedPackages} to ${rec.recommendedPackages} packages to save ${formatCurrency(savings, config.currency)} while still covering your ${budget.totalGuests} guests.`,
    });
    projectedTotal = roundMoney(projectedTotal - savings);
    touchedProducts.add(product.id);
  }

  // Step 2: Better-value alternatives (only if they save money and meet guest needs)
  for (const alt of alternatives) {
    if (touchedProducts.has(alt.currentProductId)) continue;
    const currentItem = products.find((p) => p.id === alt.currentProductId);
    if (!currentItem) continue;
    suggestions.push({
      id: `opt:alt:${alt.currentProductId}:${alt.alternativeProductId}`,
      type: 'switch_alternative',
      productId: alt.currentProductId,
      productName: alt.currentProductName,
      alternativeProductId: alt.alternativeProductId,
      currentPackages: currentItem.packagesCount,
      suggestedPackages: alt.alternativePackagesNeeded,
      savings: alt.estimatedSavings,
      preservesGuestCoverage: true,
      explanation: alt.reason,
    });
    projectedTotal = roundMoney(projectedTotal - alt.estimatedSavings);
    touchedProducts.add(alt.currentProductId);
  }

  // Step 3: If STILL over budget, suggest trimming optional non-core items (decorations / other)
  if (targetBudget > 0 && projectedTotal > targetBudget) {
    const optionalItems = products
      .filter(
        (p) =>
          !p.isAlternativeOnly &&
          !touchedProducts.has(p.id) &&
          (p.category === 'decorations' || p.category === 'other') &&
          p.unitPrice !== null &&
          p.priceSource !== 'missing' &&
          p.packagesCount > 0,
      )
      .sort((a, b) => (b.unitPrice ?? 0) * b.packagesCount - (a.unitPrice ?? 0) * a.packagesCount);

    for (const item of optionalItems) {
      if (projectedTotal <= targetBudget) break;
      const savings = roundMoney((item.unitPrice ?? 0) * item.packagesCount);
      if (savings <= 0) continue;
      suggestions.push({
        id: `opt:optional:${item.id}`,
        type: 'trim_optional',
        productId: item.id,
        productName: item.name,
        currentPackages: item.packagesCount,
        suggestedPackages: 0,
        savings,
        preservesGuestCoverage: true,
        explanation: `Pause or simplify optional item "${item.name}" (${item.category}) to save ${formatCurrency(savings, config.currency)} without reducing food or drinks.`,
      });
      projectedTotal = roundMoney(projectedTotal - savings);
      touchedProducts.add(item.id);
    }
  }

  const totalPotentialSavings = roundMoney(currentTotal - projectedTotal);
  const reachesBudget = targetBudget <= 0 || projectedTotal <= targetBudget;
  const remainingGap =
    targetBudget > 0 && projectedTotal > targetBudget
      ? roundMoney(projectedTotal - targetBudget)
      : 0;

  let summary: string;
  if (targetBudget <= 0) {
    summary = 'Set a maximum budget to enable targeted budget optimization.';
  } else if (currentTotal <= targetBudget) {
    summary =
      totalPotentialSavings > 0
        ? `Your current plan (${formatCurrency(currentTotal, config.currency)}) is within your ${formatCurrency(targetBudget, config.currency)} budget, and you can still save ${formatCurrency(totalPotentialSavings, config.currency)} without under-serving guests.`
        : `Your current plan (${formatCurrency(currentTotal, config.currency)}) fits comfortably within your ${formatCurrency(targetBudget, config.currency)} budget.`;
  } else if (reachesBudget) {
    summary = `You are currently ${formatCurrency(currentTotal - targetBudget, config.currency)} over budget. Applying the ${suggestions.length} suggested change${suggestions.length === 1 ? '' : 's'} brings your total down to ${formatCurrency(projectedTotal, config.currency)} while keeping all guests fed.`;
  } else if (suggestions.length > 0) {
    summary = `These adjustments save ${formatCurrency(totalPotentialSavings, config.currency)} (new total: ${formatCurrency(projectedTotal, config.currency)}), leaving a ${formatCurrency(remainingGap, config.currency)} gap. Consider adding lower-cost package alternatives to compare, rather than under-buying food.`;
  } else {
    summary = `You are ${formatCurrency(currentTotal - targetBudget, config.currency)} over budget, and all current food quantities are already at or below guest needs. Add alternative package sizes or stores to compare better unit prices without leaving guests short.`;
  }

  return {
    targetBudget,
    currentTotal,
    projectedTotal,
    totalPotentialSavings,
    reachesBudget,
    remainingGap,
    suggestions,
    summary,
  };
}

export function runFullCalculation(
  config: PartyConfig,
  products: ProductItem[],
  assumptions: ServingAssumptionsConfig = createDefaultAssumptions(),
  overrideTargetBudget?: number,
): FullCalculationResult {
  const budget = calculateBudgetSummary(config, products, assumptions);
  const recommendations = generateQuantityRecommendations(config, products, assumptions);
  const alternatives = generateAlternativeRecommendations(config, products, assumptions);
  const optimization = optimizeBudget(
    config,
    products,
    assumptions,
    overrideTargetBudget,
  );
  return {
    budget,
    recommendations,
    alternatives,
    optimization,
  };
}
