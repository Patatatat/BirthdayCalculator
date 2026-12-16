import {
  DEFAULT_PROFILES,
  createDefaultAssumptions,
  formatAmountWithUnit,
  formatCurrency,
  normalizePackageQuantity,
} from './assumptions.ts';
import { roundMoney } from './calculator.ts';
import {
  calculateRecommendedPackages,
  computeProfileDemand,
} from './recommendations.ts';
import type {
  BundleEvaluation,
  EstablishmentInfo,
  FulfillmentMode,
  NormalizedQuoteComparison,
  ProfileComparisonGroup,
  ShoppingStrategyPlan,
  StoreBundleQuote,
  StoreFeePolicy,
  StoreOptimizationResult,
  StoreOrderBreakdown,
  StoreProductQuote,
  UserLocation,
} from './storeTypes.ts';
import type {
  PartyConfig,
  ServingAssumptionsConfig,
  ServingProfileKey,
} from './types.ts';

export const DEFAULT_ESTABLISHMENTS: EstablishmentInfo[] = [
  {
    id: 'dominos-mx',
    name: "Domino's Pizza",
    category: 'pizza_restaurant',
    country: 'MX',
    supportsPickup: true,
    supportsDelivery: true,
    adapterStatus: 'manual_only',
    adapterMessage:
      'Live branch menu requires authorized API configuration or manual branch entry.',
    defaultDeliveryFee: 45,
    defaultServiceFee: 0,
    defaultMinOrder: 150,
    defaultTaxIncluded: true,
    defaultTaxRate: 0.16,
    defaultTravelCost: 0,
  },
  {
    id: 'little-caesars-mx',
    name: 'Little Caesars',
    category: 'pizza_restaurant',
    country: 'MX',
    supportsPickup: true,
    supportsDelivery: true,
    adapterStatus: 'manual_only',
    adapterMessage:
      'Live branch pricing requires authorized integration or manual local entry.',
    defaultDeliveryFee: 49,
    defaultServiceFee: 15,
    defaultMinOrder: 120,
    defaultTaxIncluded: true,
    defaultTaxRate: 0.16,
    defaultTravelCost: 0,
  },
  {
    id: 'pizza-hut-mx',
    name: 'Pizza Hut',
    category: 'pizza_restaurant',
    country: 'MX',
    supportsPickup: true,
    supportsDelivery: true,
    adapterStatus: 'manual_only',
    adapterMessage:
      'Live branch pricing requires authorized integration or manual local entry.',
    defaultDeliveryFee: 45,
    defaultServiceFee: 0,
    defaultMinOrder: 150,
    defaultTaxIncluded: true,
    defaultTaxRate: 0.16,
    defaultTravelCost: 0,
  },
  {
    id: 'oxxo-mx',
    name: 'OXXO',
    category: 'convenience_store',
    country: 'MX',
    supportsPickup: true,
    supportsDelivery: true,
    adapterStatus: 'manual_only',
    adapterMessage:
      'OXXO branch prices vary by store and promo; enter local shelf prices or connect an authorized feed.',
    defaultDeliveryFee: 35,
    defaultServiceFee: 12,
    defaultMinOrder: 80,
    defaultTaxIncluded: true,
    defaultTaxRate: 0.16,
    defaultTravelCost: 0,
  },
  {
    id: 'seven-eleven-mx',
    name: '7-Eleven',
    category: 'convenience_store',
    country: 'MX',
    supportsPickup: true,
    supportsDelivery: true,
    adapterStatus: 'manual_only',
    adapterMessage:
      '7-Eleven prices vary by branch; enter local prices or connect an authorized feed.',
    defaultDeliveryFee: 35,
    defaultServiceFee: 12,
    defaultMinOrder: 80,
    defaultTaxIncluded: true,
    defaultTaxRate: 0.16,
    defaultTravelCost: 0,
  },
  {
    id: 'walmart-mx',
    name: 'Walmart',
    category: 'supermarket',
    country: 'MX',
    supportsPickup: true,
    supportsDelivery: true,
    adapterStatus: 'manual_only',
    adapterMessage:
      'Walmart MX automated retrieval requires an authorized partner API; local branch entry available.',
    defaultDeliveryFee: 49,
    defaultServiceFee: 0,
    defaultMinOrder: 299,
    defaultTaxIncluded: true,
    defaultTaxRate: 0.16,
    defaultTravelCost: 0,
  },
  {
    id: 'soriana-mx',
    name: 'Soriana',
    category: 'supermarket',
    country: 'MX',
    supportsPickup: true,
    supportsDelivery: true,
    adapterStatus: 'manual_only',
    adapterMessage:
      'Soriana branch pricing requires authorized integration or manual local entry.',
    defaultDeliveryFee: 49,
    defaultServiceFee: 0,
    defaultMinOrder: 250,
    defaultTaxIncluded: true,
    defaultTaxRate: 0.16,
    defaultTravelCost: 0,
  },
  {
    id: 'chedraui-mx',
    name: 'Chedraui',
    category: 'supermarket',
    country: 'MX',
    supportsPickup: true,
    supportsDelivery: true,
    adapterStatus: 'manual_only',
    adapterMessage:
      'Chedraui catalog adapter supports configured API endpoints or local branch price entry.',
    defaultDeliveryFee: 49,
    defaultServiceFee: 0,
    defaultMinOrder: 250,
    defaultTaxIncluded: true,
    defaultTaxRate: 0.16,
    defaultTravelCost: 0,
  },
  {
    id: 'bodega-aurrera-mx',
    name: 'Bodega Aurrera',
    category: 'supermarket',
    country: 'MX',
    supportsPickup: true,
    supportsDelivery: true,
    adapterStatus: 'manual_only',
    adapterMessage:
      'Bodega Aurrera automated retrieval requires authorized integration; local branch entry available.',
    defaultDeliveryFee: 39,
    defaultServiceFee: 0,
    defaultMinOrder: 249,
    defaultTaxIncluded: true,
    defaultTaxRate: 0.16,
    defaultTravelCost: 0,
  },
  {
    id: 'local-bakery-mx',
    name: 'Local Bakery / Pastelería',
    category: 'bakery',
    country: 'MX',
    supportsPickup: true,
    supportsDelivery: true,
    adapterStatus: 'manual_only',
    adapterMessage: 'Enter prices directly from your local bakery or pastelería.',
    defaultDeliveryFee: 50,
    defaultServiceFee: 0,
    defaultMinOrder: 0,
    defaultTaxIncluded: true,
    defaultTaxRate: 0.16,
    defaultTravelCost: 0,
  },
];

export function createDefaultLocation(): UserLocation {
  return {
    city: 'Ciudad de México',
    state: 'CDMX',
    postalCode: '',
    fulfillment: 'pickup',
  };
}

export function getEffectiveQuotePrice(
  quote: {
    pickupPrice: number | null;
    deliveryPrice: number | null;
    promotionActive?: boolean;
    promotionDiscountPercent?: number;
  },
  fulfillment: FulfillmentMode,
): number | null {
  const raw =
    fulfillment === 'delivery' ? quote.deliveryPrice : quote.pickupPrice;
  if (raw === null || !Number.isFinite(raw) || raw < 0) return null;
  if (
    quote.promotionActive &&
    quote.promotionDiscountPercent &&
    quote.promotionDiscountPercent > 0 &&
    quote.promotionDiscountPercent < 100
  ) {
    return roundMoney(raw * (1 - quote.promotionDiscountPercent / 100));
  }
  return roundMoney(raw);
}

export function computeStandardUnitPrice(
  effectivePrice: number,
  normalizedSize: number,
  normalizedUnit: string,
): { pricePerStandardUnit: number; standardUnitLabel: string } {
  if (normalizedSize <= 0) {
    return { pricePerStandardUnit: effectivePrice, standardUnitLabel: normalizedUnit };
  }
  if (normalizedUnit === 'g') {
    return {
      pricePerStandardUnit: roundMoney((effectivePrice / normalizedSize) * 100),
      standardUnitLabel: '100g',
    };
  }
  if (normalizedUnit === 'ml') {
    return {
      pricePerStandardUnit: roundMoney((effectivePrice / normalizedSize) * 1000),
      standardUnitLabel: 'L',
    };
  }
  return {
    pricePerStandardUnit: roundMoney(effectivePrice / normalizedSize),
    standardUnitLabel: normalizedUnit.replace(/s$/, ''),
  };
}

/**
 * Normalizes and compares store product quotes per serving profile so products
 * of different sizes (e.g. 170g vs 250g chips) are ALWAYS compared fairly by
 * unit price (per 100g, per L, per slice) AND total cost to feed all guests.
 */
export function compareStoreQuotesByProfile(
  config: PartyConfig,
  quotes: StoreProductQuote[],
  targetProfiles: ServingProfileKey[],
  fulfillment: FulfillmentMode,
  assumptions: ServingAssumptionsConfig = createDefaultAssumptions(),
): ProfileComparisonGroup[] {
  const profileSet = new Set<ServingProfileKey>(targetProfiles);
  const groups: ProfileComparisonGroup[] = [];

  for (const profileKey of targetProfiles) {
    const profileDef = assumptions.profiles[profileKey] ?? DEFAULT_PROFILES[profileKey];
    const demand = computeProfileDemand(profileKey, config, assumptions, profileSet);

    const matching = quotes.filter(
      (q) => q.servingProfile === profileKey && q.inStock,
    );

    const evaluated: NormalizedQuoteComparison[] = [];

    for (const quote of matching) {
      const effectiveUnitPrice = getEffectiveQuotePrice(quote, fulfillment);
      if (effectiveUnitPrice === null) continue;

      const norm = normalizePackageQuantity(
        quote.packageSize,
        quote.packageUnit,
        profileDef.baseUnit,
      );
      const { pricePerStandardUnit, standardUnitLabel } = computeStandardUnitPrice(
        effectiveUnitPrice,
        norm.amount,
        norm.unit,
      );

      const packagesNeeded = calculateRecommendedPackages(
        demand.requiredAmount,
        norm.amount,
        profileKey,
      );

      const hasEnoughStock =
        quote.availableQuantity === undefined ||
        quote.availableQuantity >= packagesNeeded;
      const totalQuantityProvided = roundMoney(packagesNeeded * norm.amount);
      const meetsGuestNeed =
        hasEnoughStock && totalQuantityProvided >= demand.requiredAmount * 0.92;

      const itemsSubtotal = roundMoney(packagesNeeded * effectiveUnitPrice);

      evaluated.push({
        quote,
        effectiveUnitPrice,
        fulfillmentUsed: fulfillment,
        normalizedPackageSize: norm.amount,
        normalizedUnit: norm.unit,
        pricePerStandardUnit,
        standardUnitLabel,
        requiredAmount: demand.requiredAmount,
        packagesNeeded,
        totalQuantityProvided,
        itemsSubtotal,
        meetsGuestNeed,
        isBestUnitValue: false,
        isLowestTotalForNeed: false,
        savingsVsMostExpensive: 0,
        explanation: '',
      });
    }

    if (evaluated.length === 0) {
      groups.push({
        servingProfile: profileKey,
        profileLabel: profileDef.label,
        requiredAmount: demand.requiredAmount,
        unit: demand.unit,
        comparisons: [],
        bestValueQuoteId: null,
        lowestTotalQuoteId: null,
      });
      continue;
    }

    const eligible = evaluated.filter((e) => e.meetsGuestNeed);
    const pool = eligible.length > 0 ? eligible : evaluated;

    const minUnitPrice = Math.min(...pool.map((e) => e.pricePerStandardUnit));
    const minTotalCost = Math.min(...pool.map((e) => e.itemsSubtotal));
    const maxTotalCost = Math.max(...pool.map((e) => e.itemsSubtotal));

    let bestValueQuoteId: string | null = null;
    let lowestTotalQuoteId: string | null = null;

    for (const item of evaluated) {
      item.savingsVsMostExpensive = roundMoney(maxTotalCost - item.itemsSubtotal);
      if (item.meetsGuestNeed && item.pricePerStandardUnit === minUnitPrice) {
        item.isBestUnitValue = true;
        if (!bestValueQuoteId) bestValueQuoteId = item.quote.id;
      }
      if (item.meetsGuestNeed && item.itemsSubtotal === minTotalCost) {
        item.isLowestTotalForNeed = true;
        if (!lowestTotalQuoteId) lowestTotalQuoteId = item.quote.id;
      }

      const unitStr = `${formatCurrency(item.pricePerStandardUnit, config.currency)}/${item.standardUnitLabel}`;
      const qtyStr = formatAmountWithUnit(item.totalQuantityProvided, demand.unit);
      item.explanation = `${item.packagesNeeded}× ${item.quote.productName} (${item.quote.packageSize} ${item.quote.packageUnit}) at ${item.quote.establishmentName} = ${formatCurrency(item.itemsSubtotal, config.currency)} (${unitStr}, provides ${qtyStr} for ${formatAmountWithUnit(demand.requiredAmount, demand.unit)} needed).`;
    }

    // Sort best total cost first, then best unit price
    evaluated.sort((a, b) => {
      if (a.meetsGuestNeed !== b.meetsGuestNeed) return a.meetsGuestNeed ? -1 : 1;
      if (a.itemsSubtotal !== b.itemsSubtotal) return a.itemsSubtotal - b.itemsSubtotal;
      return a.pricePerStandardUnit - b.pricePerStandardUnit;
    });

    groups.push({
      servingProfile: profileKey,
      profileLabel: profileDef.label,
      requiredAmount: demand.requiredAmount,
      unit: demand.unit,
      comparisons: evaluated,
      bestValueQuoteId,
      lowestTotalQuoteId,
    });
  }

  return groups;
}

/**
 * Evaluates restaurant/store bundles (e.g. Little Caesars pizza+bread+soda combo,
 * Domino's multi-pizza promo) against purchasing individual items from the same
 * establishment (or best individual quotes overall).
 */
export function evaluateStoreBundles(
  config: PartyConfig,
  quotes: StoreProductQuote[],
  bundles: StoreBundleQuote[],
  targetProfiles: ServingProfileKey[],
  fulfillment: FulfillmentMode,
  assumptions: ServingAssumptionsConfig = createDefaultAssumptions(),
): BundleEvaluation[] {
  const profileSet = new Set<ServingProfileKey>(targetProfiles);
  const comparisons = compareStoreQuotesByProfile(
    config,
    quotes,
    targetProfiles,
    fulfillment,
    assumptions,
  );
  const compMap = new Map(comparisons.map((g) => [g.servingProfile, g]));
  const evaluations: BundleEvaluation[] = [];

  for (const bundle of bundles) {
    const bundleUnitPrice = getEffectiveQuotePrice(bundle, fulfillment);
    if (bundleUnitPrice === null) continue;

    // Only consider bundle components that overlap with the party's needed profiles
    const relevantComponents = bundle.components.filter((c) =>
      profileSet.has(c.servingProfile),
    );
    if (relevantComponents.length === 0) continue;

    // Aggregate normalized quantities per profile inside 1 bundle
    const perBundleByProfile = new Map<ServingProfileKey, number>();
    for (const comp of relevantComponents) {
      const def =
        assumptions.profiles[comp.servingProfile] ??
        DEFAULT_PROFILES[comp.servingProfile];
      const norm = normalizePackageQuantity(comp.quantity, comp.unit, def.baseUnit);
      perBundleByProfile.set(
        comp.servingProfile,
        (perBundleByProfile.get(comp.servingProfile) ?? 0) + norm.amount,
      );
    }

    // Determine bundles needed so primary food profile (usually pizza) is satisfied
    let maxRatio = 1;
    for (const [pKey, amtPerBundle] of perBundleByProfile.entries()) {
      const grp = compMap.get(pKey);
      if (!grp || amtPerBundle <= 0) continue;
      const needed = calculateRecommendedPackages(grp.requiredAmount, amtPerBundle, pKey);
      if (needed > maxRatio) maxRatio = needed;
    }

    const bundlesNeeded = Math.max(1, maxRatio);
    const bundleTotalCost = roundMoney(bundlesNeeded * bundleUnitPrice);

    // Compute baseline cost of buying the covered profiles individually
    // Prefer same establishment's individual quotes; fall back to lowest available individual quote
    let baselineTotal = 0;
    let hasAllBaselines = true;
    const coverageParts: string[] = [];

    for (const [pKey, amtPerBundle] of perBundleByProfile.entries()) {
      const grp = compMap.get(pKey);
      if (!grp) continue;
      const provided = roundMoney(bundlesNeeded * amtPerBundle);
      const pct = grp.requiredAmount > 0 ? Math.round((provided / grp.requiredAmount) * 100) : 100;
      coverageParts.push(
        `${DEFAULT_PROFILES[pKey].label.split(' ')[0]}: ${formatAmountWithUnit(provided, grp.unit)} (${pct}%)`,
      );

      const sameStore = grp.comparisons.find(
        (c) => c.quote.establishmentId === bundle.establishmentId && c.meetsGuestNeed,
      );
      const bestAny = grp.comparisons.find((c) => c.meetsGuestNeed);
      const ref = sameStore ?? bestAny;
      if (ref) {
        baselineTotal = roundMoney(baselineTotal + ref.itemsSubtotal);
      } else {
        hasAllBaselines = false;
      }
    }

    const individualBaselineCost = hasAllBaselines ? baselineTotal : null;
    const savingsVsIndividual =
      individualBaselineCost !== null
        ? roundMoney(individualBaselineCost - bundleTotalCost)
        : null;

    let recommendation: string;
    if (savingsVsIndividual !== null && savingsVsIndividual > 0) {
      recommendation = `Better deal than buying individually: ${bundlesNeeded}× "${bundle.bundleName}" saves ${formatCurrency(savingsVsIndividual, config.currency)} (${formatCurrency(bundleTotalCost, config.currency)} vs ${formatCurrency(individualBaselineCost!, config.currency)} individually).`;
    } else if (savingsVsIndividual !== null && savingsVsIndividual < 0) {
      recommendation = `Buying individual items is cheaper by ${formatCurrency(Math.abs(savingsVsIndividual), config.currency)} than ${bundlesNeeded}× "${bundle.bundleName}".`;
    } else {
      recommendation = `${bundlesNeeded}× "${bundle.bundleName}" costs ${formatCurrency(bundleTotalCost, config.currency)} total. Add individual product quotes to compare savings.`;
    }

    evaluations.push({
      bundle,
      establishmentId: bundle.establishmentId,
      establishmentName: bundle.establishmentName,
      fulfillmentUsed: fulfillment,
      bundlesNeeded,
      bundleTotalCost,
      individualBaselineCost,
      savingsVsIndividual,
      coversAllBundleProfiles: true,
      coverageSummary: coverageParts.join(' · '),
      recommendation,
    });
  }

  return evaluations.sort(
    (a, b) => (b.savingsVsIndividual ?? -Infinity) - (a.savingsVsIndividual ?? -Infinity),
  );
}

function resolveFeePolicy(
  establishmentId: string,
  feePolicies: StoreFeePolicy[],
  establishments: EstablishmentInfo[],
): StoreFeePolicy {
  const custom = feePolicies.find((f) => f.establishmentId === establishmentId);
  if (custom) return custom;
  const info = establishments.find((e) => e.id === establishmentId);
  return {
    establishmentId,
    deliveryFee: info?.defaultDeliveryFee ?? 0,
    serviceFee: info?.defaultServiceFee ?? 0,
    minOrderAmount: info?.defaultMinOrder ?? 0,
    storeDiscountAmount: 0,
    taxIncluded: info?.defaultTaxIncluded ?? true,
    taxRate: info?.defaultTaxRate ?? 0.16,
    estimatedTravelCost: info?.defaultTravelCost ?? 0,
  };
}

export function buildStoreOrderBreakdown(
  establishmentId: string,
  establishmentName: string,
  branchName: string,
  fulfillment: FulfillmentMode,
  items: StoreOrderBreakdown['items'],
  policy: StoreFeePolicy,
): StoreOrderBreakdown {
  const itemsSubtotal = roundMoney(
    items.reduce((sum, item) => sum + item.lineTotal, 0),
  );
  const discountAmount = roundMoney(
    Math.min(itemsSubtotal, Math.max(0, policy.storeDiscountAmount || 0)),
  );
  const taxableBase = roundMoney(Math.max(0, itemsSubtotal - discountAmount));
  const taxAmount = policy.taxIncluded
    ? 0
    : roundMoney(taxableBase * Math.max(0, policy.taxRate || 0));

  const deliveryFee =
    fulfillment === 'delivery' ? roundMoney(Math.max(0, policy.deliveryFee || 0)) : 0;
  const serviceFee =
    fulfillment === 'delivery' ? roundMoney(Math.max(0, policy.serviceFee || 0)) : 0;
  const travelCost =
    fulfillment === 'pickup'
      ? roundMoney(Math.max(0, policy.estimatedTravelCost || 0))
      : 0;

  const minOrderAmount =
    fulfillment === 'delivery' ? roundMoney(Math.max(0, policy.minOrderAmount || 0)) : 0;
  const minOrderMet = minOrderAmount <= 0 || itemsSubtotal >= minOrderAmount;
  const minOrderShortfall = minOrderMet
    ? 0
    : roundMoney(minOrderAmount - itemsSubtotal);

  const completeTotal = roundMoney(
    taxableBase + taxAmount + deliveryFee + serviceFee + travelCost,
  );

  return {
    establishmentId,
    establishmentName,
    branchName,
    fulfillment,
    items,
    itemsSubtotal,
    discountAmount,
    taxAmount,
    deliveryFee,
    serviceFee,
    travelCost,
    minOrderAmount,
    minOrderMet,
    minOrderShortfall,
    completeTotal,
  };
}

function buildStrategyForFulfillment(
  config: PartyConfig,
  quotes: StoreProductQuote[],
  bundles: StoreBundleQuote[],
  targetProfiles: ServingProfileKey[],
  fulfillment: FulfillmentMode,
  feePolicies: StoreFeePolicy[],
  establishments: EstablishmentInfo[],
  assumptions: ServingAssumptionsConfig,
): {
  singleStore: ShoppingStrategyPlan | null;
  multiStore: ShoppingStrategyPlan | null;
} {
  if (targetProfiles.length === 0) {
    return { singleStore: null, multiStore: null };
  }

  const profileGroups = compareStoreQuotesByProfile(
    config,
    quotes,
    targetProfiles,
    fulfillment,
    assumptions,
  );
  const bundleEvals = evaluateStoreBundles(
    config,
    quotes,
    bundles,
    targetProfiles,
    fulfillment,
    assumptions,
  );

  // Collect all establishments that have at least one valid quote or bundle for this fulfillment
  const storeIds = new Set<string>();
  const storeMeta = new Map<string, { name: string; branch: string }>();

  for (const grp of profileGroups) {
    for (const c of grp.comparisons) {
      storeIds.add(c.quote.establishmentId);
      storeMeta.set(c.quote.establishmentId, {
        name: c.quote.establishmentName,
        branch: c.quote.branchName || c.quote.city || 'Local Branch',
      });
    }
  }
  for (const b of bundleEvals) {
    storeIds.add(b.establishmentId);
    storeMeta.set(b.establishmentId, {
      name: b.establishmentName,
      branch: b.bundle.branchName || b.bundle.city || 'Local Branch',
    });
  }

  if (storeIds.size === 0) {
    return { singleStore: null, multiStore: null };
  }

  // Helper: best items for a given store covering a subset of profiles (checks bundles too!)
  function pickBestForStore(
    estId: string,
    profilesToCover: ServingProfileKey[],
  ): {
    covered: ServingProfileKey[];
    items: StoreOrderBreakdown['items'];
  } {
    const remaining = new Set<ServingProfileKey>(profilesToCover);
    const items: StoreOrderBreakdown['items'] = [];
    const covered: ServingProfileKey[] = [];

    // Check if a bundle at this store beats buying those same profiles individually
    const storeBundles = bundleEvals
      .filter((b) => b.establishmentId === estId)
      .sort((a, b) => (b.savingsVsIndividual ?? 0) - (a.savingsVsIndividual ?? 0));

    for (const bEval of storeBundles) {
      const bundleProfiles = Array.from(
        new Set(bEval.bundle.components.map((c) => c.servingProfile)),
      ).filter((p) => remaining.has(p));

      if (bundleProfiles.length === 0) continue;

      // Sum individual cost at THIS store for those exact profiles
      let indivAtStore = 0;
      let allIndivExist = true;
      for (const p of bundleProfiles) {
        const grp = profileGroups.find((g) => g.servingProfile === p);
        const bestAtStore = grp?.comparisons.find(
          (c) => c.quote.establishmentId === estId && c.meetsGuestNeed,
        );
        if (bestAtStore) indivAtStore += bestAtStore.itemsSubtotal;
        else allIndivExist = false;
      }

      if (!allIndivExist || bEval.bundleTotalCost < indivAtStore) {
        items.push({
          servingProfile: bundleProfiles[0],
          label: `${bEval.bundle.bundleName} (Bundle)`,
          packagesNeeded: bEval.bundlesNeeded,
          unitPrice: roundMoney(bEval.bundleTotalCost / bEval.bundlesNeeded),
          lineTotal: bEval.bundleTotalCost,
          isBundle: true,
          verificationStatus: bEval.bundle.verificationStatus,
          promotionText: bEval.bundle.promotionText,
        });
        for (const p of bundleProfiles) {
          remaining.delete(p);
          covered.push(p);
        }
      }
    }

    // Cover remaining profiles with best individual quote at this store
    for (const p of Array.from(remaining)) {
      const grp = profileGroups.find((g) => g.servingProfile === p);
      const bestAtStore = grp?.comparisons.find(
        (c) => c.quote.establishmentId === estId && c.meetsGuestNeed,
      );
      if (bestAtStore) {
        items.push({
          servingProfile: p,
          label: `${bestAtStore.quote.productName}${bestAtStore.quote.brand ? ` (${bestAtStore.quote.brand})` : ''}`,
          packagesNeeded: bestAtStore.packagesNeeded,
          unitPrice: bestAtStore.effectiveUnitPrice,
          lineTotal: bestAtStore.itemsSubtotal,
          isBundle: false,
          verificationStatus: bestAtStore.quote.verificationStatus,
          promotionText: bestAtStore.quote.promotionActive
            ? bestAtStore.quote.promotionText
            : undefined,
        });
        remaining.delete(p);
        covered.push(p);
      }
    }

    return { covered, items };
  }

  // 1. Evaluate Single-Store Candidates (prioritize max coverage, then lowest complete total)
  let bestSingle: ShoppingStrategyPlan | null = null;
  for (const estId of storeIds) {
    const picked = pickBestForStore(estId, targetProfiles);
    if (picked.covered.length === 0) continue;
    const meta = storeMeta.get(estId)!;
    const policy = resolveFeePolicy(estId, feePolicies, establishments);
    const order = buildStoreOrderBreakdown(
      estId,
      meta.name,
      meta.branch,
      fulfillment,
      picked.items,
      policy,
    );
    const missing = targetProfiles.filter((p) => !picked.covered.includes(p));
    const plan: ShoppingStrategyPlan = {
      strategyId: `single:${fulfillment}:${estId}`,
      title: `Single Store (${fulfillment === 'pickup' ? 'Pickup' : 'Delivery'}): ${meta.name}`,
      mode: 'single_store',
      fulfillment,
      storeOrders: [order],
      coveredProfiles: picked.covered,
      missingProfiles: missing,
      itemsSubtotal: order.itemsSubtotal,
      totalFeesAndTravel: roundMoney(
        order.deliveryFee + order.serviceFee + order.travelCost,
      ),
      totalTaxes: order.taxAmount,
      totalDiscounts: order.discountAmount,
      completeTotal: order.completeTotal,
      allMinOrdersMet: order.minOrderMet,
      summary:
        missing.length === 0
          ? `Buy all ${picked.covered.length} categories at ${meta.name} (${fulfillment}) for ${formatCurrency(order.completeTotal, config.currency)} complete total.`
          : `${meta.name} covers ${picked.covered.length}/${targetProfiles.length} categories (${formatCurrency(order.completeTotal, config.currency)}).`,
    };

    if (
      !bestSingle ||
      plan.coveredProfiles.length > bestSingle.coveredProfiles.length ||
      (plan.coveredProfiles.length === bestSingle.coveredProfiles.length &&
        plan.completeTotal < bestSingle.completeTotal)
    ) {
      bestSingle = plan;
    }
  }

  // 2. Smart Multi-Store Combination Optimizer
  // Start by assigning each profile to its cheapest store (including beneficial bundles),
  // then test consolidating stores when removing an extra store's delivery/service/travel fee
  // produces an even lower complete shopping total!
  const assignment = new Map<ServingProfileKey, string>();
  for (const grp of profileGroups) {
    const best = grp.comparisons.find((c) => c.meetsGuestNeed);
    if (best) {
      assignment.set(grp.servingProfile, best.quote.establishmentId);
    }
  }

  // Also check if any bundle covers multiple profiles cheaper than their split individual picks
  for (const bEval of bundleEvals) {
    const bProfiles = Array.from(
      new Set(bEval.bundle.components.map((c) => c.servingProfile)),
    ).filter((p) => targetProfiles.includes(p));
    if (bProfiles.length === 0) continue;

    let currentSum = 0;
    let allAssigned = true;
    for (const p of bProfiles) {
      const grp = profileGroups.find((g) => g.servingProfile === p);
      const assignedEst = assignment.get(p);
      const match = grp?.comparisons.find(
        (c) => c.quote.establishmentId === assignedEst && c.meetsGuestNeed,
      );
      if (match) currentSum += match.itemsSubtotal;
      else allAssigned = false;
    }

    if (!allAssigned || bEval.bundleTotalCost < currentSum) {
      for (const p of bProfiles) {
        assignment.set(p, bEval.establishmentId);
      }
    }
  }

  function evaluateAssignment(
    map: Map<ServingProfileKey, string>,
  ): ShoppingStrategyPlan | null {
    const byStore = new Map<string, ServingProfileKey[]>();
    for (const [profile, estId] of map.entries()) {
      const arr = byStore.get(estId) ?? [];
      arr.push(profile);
      byStore.set(estId, arr);
    }

    const orders: StoreOrderBreakdown[] = [];
    const covered: ServingProfileKey[] = [];

    for (const [estId, profs] of byStore.entries()) {
      const picked = pickBestForStore(estId, profs);
      if (picked.items.length === 0) continue;
      const meta = storeMeta.get(estId)!;
      const policy = resolveFeePolicy(estId, feePolicies, establishments);
      orders.push(
        buildStoreOrderBreakdown(
          estId,
          meta.name,
          meta.branch,
          fulfillment,
          picked.items,
          policy,
        ),
      );
      covered.push(...picked.covered);
    }

    if (orders.length === 0) return null;

    const itemsSubtotal = roundMoney(orders.reduce((s, o) => s + o.itemsSubtotal, 0));
    const totalFeesAndTravel = roundMoney(
      orders.reduce((s, o) => s + o.deliveryFee + o.serviceFee + o.travelCost, 0),
    );
    const totalTaxes = roundMoney(orders.reduce((s, o) => s + o.taxAmount, 0));
    const totalDiscounts = roundMoney(orders.reduce((s, o) => s + o.discountAmount, 0));
    const completeTotal = roundMoney(orders.reduce((s, o) => s + o.completeTotal, 0));
    const allMinOrdersMet = orders.every((o) => o.minOrderMet);
    const missing = targetProfiles.filter((p) => !covered.includes(p));
    const storeNames = orders.map((o) => o.establishmentName).join(' + ');

    return {
      strategyId: `multi:${fulfillment}:${orders.map((o) => o.establishmentId).sort().join('+')}`,
      title: `Smart Multi-Store (${fulfillment === 'pickup' ? 'Pickup' : 'Delivery'}): ${storeNames}`,
      mode: orders.length > 1 ? 'multi_store' : 'single_store',
      fulfillment,
      storeOrders: orders,
      coveredProfiles: covered,
      missingProfiles: missing,
      itemsSubtotal,
      totalFeesAndTravel,
      totalTaxes,
      totalDiscounts,
      completeTotal,
      allMinOrdersMet,
      summary: `${orders.length} store${orders.length === 1 ? '' : 's'} (${storeNames}) covering ${covered.length}/${targetProfiles.length} categories for ${formatCurrency(completeTotal, config.currency)} complete total${totalFeesAndTravel > 0 ? ` (includes ${formatCurrency(totalFeesAndTravel, config.currency)} fees/travel)` : ''}.`,
    };
  }

  let bestMulti = evaluateAssignment(assignment);

  // Fee-aware consolidation pass: check if moving all items from a small order into
  // another participating store lowers completeTotal (because delivery/service/travel fees drop!)
  if (bestMulti && bestMulti.storeOrders.length > 1) {
    let improved = true;
    let workingMap = new Map(assignment);

    while (improved) {
      improved = false;
      const participating = Array.from(new Set(workingMap.values()));
      for (const sourceEst of participating) {
        const sourceProfiles = Array.from(workingMap.entries())
          .filter(([, e]) => e === sourceEst)
          .map(([p]) => p);

        for (const targetEst of participating) {
          if (targetEst === sourceEst) continue;
          // Check if targetEst can cover all of sourceProfiles
          const canCoverAll = sourceProfiles.every((p) => {
            const grp = profileGroups.find((g) => g.servingProfile === p);
            return Boolean(
              grp?.comparisons.find(
                (c) => c.quote.establishmentId === targetEst && c.meetsGuestNeed,
              ),
            );
          });
          if (!canCoverAll) continue;

          const trial = new Map(workingMap);
          for (const p of sourceProfiles) trial.set(p, targetEst);
          const candidate = evaluateAssignment(trial);
          if (
            candidate &&
            bestMulti &&
            candidate.coveredProfiles.length >= bestMulti.coveredProfiles.length &&
            candidate.completeTotal < bestMulti.completeTotal
          ) {
            bestMulti = candidate;
            workingMap = trial;
            improved = true;
            break;
          }
        }
        if (improved) break;
      }
    }
  }

  return { singleStore: bestSingle, multiStore: bestMulti };
}

/**
 * Runs the complete Real-World Store Price Comparison & Smart Multi-Store Optimizer
 * for both Pickup and Delivery, comparing single-store vs multi-store strategies.
 */
export function runStorePriceOptimization(params: {
  config: PartyConfig;
  location: UserLocation;
  targetProfiles: ServingProfileKey[];
  quotes: StoreProductQuote[];
  bundles: StoreBundleQuote[];
  feePolicies?: StoreFeePolicy[];
  establishments?: EstablishmentInfo[];
  assumptions?: ServingAssumptionsConfig;
}): StoreOptimizationResult {
  const {
    config,
    location,
    targetProfiles,
    quotes,
    bundles,
    feePolicies = [],
    establishments = DEFAULT_ESTABLISHMENTS,
    assumptions = createDefaultAssumptions(),
  } = params;

  const profileComparisons = compareStoreQuotesByProfile(
    config,
    quotes,
    targetProfiles,
    location.fulfillment,
    assumptions,
  );
  const bundleEvaluations = evaluateStoreBundles(
    config,
    quotes,
    bundles,
    targetProfiles,
    location.fulfillment,
    assumptions,
  );

  const pickupStrategies = buildStrategyForFulfillment(
    config,
    quotes,
    bundles,
    targetProfiles,
    'pickup',
    feePolicies,
    establishments,
    assumptions,
  );
  const deliveryStrategies = buildStrategyForFulfillment(
    config,
    quotes,
    bundles,
    targetProfiles,
    'delivery',
    feePolicies,
    establishments,
    assumptions,
  );

  const candidates = [
    pickupStrategies.singleStore,
    pickupStrategies.multiStore,
    deliveryStrategies.singleStore,
    deliveryStrategies.multiStore,
  ].filter((p): p is ShoppingStrategyPlan => p !== null);

  // Pick overall winning plan matching user's preferred fulfillment first, or highest coverage + lowest total
  const preferredCandidates = candidates.filter(
    (c) => c.fulfillment === location.fulfillment,
  );
  const pool = preferredCandidates.length > 0 ? preferredCandidates : candidates;

  pool.sort((a, b) => {
    if (a.coveredProfiles.length !== b.coveredProfiles.length) {
      return b.coveredProfiles.length - a.coveredProfiles.length;
    }
    if (a.allMinOrdersMet !== b.allMinOrdersMet) {
      return a.allMinOrdersMet ? -1 : 1;
    }
    return a.completeTotal - b.completeTotal;
  });

  const recommendedPlan = pool[0] ?? null;

  const matchingSingle =
    location.fulfillment === 'pickup'
      ? pickupStrategies.singleStore
      : deliveryStrategies.singleStore;

  const savingsVsBestSingleStore =
    recommendedPlan &&
    matchingSingle &&
    recommendedPlan.coveredProfiles.length >= matchingSingle.coveredProfiles.length
      ? roundMoney(
          Math.max(0, matchingSingle.completeTotal - recommendedPlan.completeTotal),
        )
      : 0;

  let explanation: string;
  if (!recommendedPlan) {
    explanation =
      'Add local branch quotes (or connect an authorized store feed) for your needed categories to compare pickup, delivery, bundles, and multi-store combinations.';
  } else if (savingsVsBestSingleStore > 0) {
    explanation = `${recommendedPlan.title} is the most economical plan at ${formatCurrency(recommendedPlan.completeTotal, config.currency)} complete total — saving ${formatCurrency(savingsVsBestSingleStore, config.currency)} compared to buying everything at a single store (${matchingSingle!.storeOrders[0].establishmentName}), even after fees/travel.`;
  } else {
    explanation = `${recommendedPlan.title} offers the best complete value at ${formatCurrency(recommendedPlan.completeTotal, config.currency)} covering ${recommendedPlan.coveredProfiles.length}/${targetProfiles.length} needed categories.`;
  }

  return {
    location,
    targetProfiles,
    profileComparisons,
    bundleEvaluations,
    singleStorePickup: pickupStrategies.singleStore,
    singleStoreDelivery: deliveryStrategies.singleStore,
    multiStorePickup: pickupStrategies.multiStore,
    multiStoreDelivery: deliveryStrategies.multiStore,
    recommendedPlan,
    savingsVsBestSingleStore,
    explanation,
  };
}
