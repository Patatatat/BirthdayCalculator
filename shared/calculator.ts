import {
  DEFAULT_PROFILES,
  normalizePackageQuantity,
} from './assumptions.ts';
import type {
  BudgetSummary,
  CategorySummary,
  PartyConfig,
  ProductCalculation,
  ProductCategory,
  ProductItem,
  ServingAssumptionsConfig,
  StoreSummary,
  ValidationIssue,
} from './types.ts';

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function resolveGuestCounts(config: PartyConfig): {
  totalGuests: number;
  adults: number;
  children: number;
} {
  if (config.useGuestBreakdown) {
    const adults = Math.max(0, Math.floor(Number(config.adults) || 0));
    const children = Math.max(0, Math.floor(Number(config.children) || 0));
    const sum = adults + children;
    if (sum > 0) {
      return { totalGuests: sum, adults, children };
    }
  }
  const total = Math.max(1, Math.floor(Number(config.totalGuests) || 1));
  return { totalGuests: total, adults: total, children: 0 };
}

export function validateInputs(
  config: PartyConfig,
  products: ProductItem[],
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (!Number.isFinite(config.totalGuests) || config.totalGuests < 1) {
    issues.push({
      field: 'totalGuests',
      message: 'Number of guests must be at least 1.',
      severity: 'error',
    });
  }

  if (config.useGuestBreakdown) {
    const sum = (Number(config.adults) || 0) + (Number(config.children) || 0);
    if (sum < 1) {
      issues.push({
        field: 'adults',
        message: 'Adults + children must equal at least 1 guest.',
        severity: 'error',
      });
    }
  }

  if (!Number.isFinite(config.durationHours) || config.durationHours <= 0) {
    issues.push({
      field: 'durationHours',
      message: 'Event duration must be greater than 0 hours.',
      severity: 'error',
    });
  }

  if (!Number.isFinite(config.maxBudget) || config.maxBudget < 0) {
    issues.push({
      field: 'maxBudget',
      message: 'Maximum budget cannot be negative.',
      severity: 'error',
    });
  }

  for (const item of products) {
    if (!item.name.trim()) {
      issues.push({
        field: `product:${item.id}:name`,
        message: 'A product is missing its name.',
        severity: 'warning',
      });
    }
    if (item.unitPrice !== null && (!Number.isFinite(item.unitPrice) || item.unitPrice < 0)) {
      issues.push({
        field: `product:${item.id}:unitPrice`,
        message: `${item.name || 'Product'} has an invalid negative price.`,
        severity: 'error',
      });
    }
    if (!Number.isFinite(item.packagesCount) || item.packagesCount < 0) {
      issues.push({
        field: `product:${item.id}:packagesCount`,
        message: `${item.name || 'Product'} package quantity cannot be negative.`,
        severity: 'error',
      });
    }
    if (!Number.isFinite(item.packageSize) || item.packageSize <= 0) {
      issues.push({
        field: `product:${item.id}:packageSize`,
        message: `${item.name || 'Product'} package size must be greater than 0.`,
        severity: 'error',
      });
    }
  }

  return issues;
}

export function computeProductCalculation(
  item: ProductItem,
  assumptions?: ServingAssumptionsConfig,
): ProductCalculation {
  const profile =
    assumptions?.profiles[item.servingProfile] ??
    DEFAULT_PROFILES[item.servingProfile] ??
    DEFAULT_PROFILES.custom;

  const hasPrice =
    item.priceSource !== 'missing' &&
    item.unitPrice !== null &&
    Number.isFinite(item.unitPrice) &&
    item.unitPrice >= 0;

  const safePackages = Math.max(0, Math.floor(Number(item.packagesCount) || 0));
  const safeUnitPrice = hasPrice ? Number(item.unitPrice) : 0;
  const totalCost = hasPrice ? roundMoney(safeUnitPrice * safePackages) : 0;

  const normalized = normalizePackageQuantity(
    item.packageSize,
    item.packageUnit,
    profile.baseUnit,
  );
  const totalQuantityNormalized = roundMoney(normalized.amount * safePackages);

  let pricePerStandardUnit: number | null = null;
  let standardUnitLabel = normalized.unit;

  if (hasPrice && normalized.amount > 0) {
    if (normalized.unit === 'ml') {
      pricePerStandardUnit = roundMoney((safeUnitPrice / normalized.amount) * 1000);
      standardUnitLabel = 'L';
    } else if (normalized.unit === 'g') {
      pricePerStandardUnit = roundMoney((safeUnitPrice / normalized.amount) * 100);
      standardUnitLabel = '100g';
    } else {
      pricePerStandardUnit = roundMoney(safeUnitPrice / normalized.amount);
      standardUnitLabel = normalized.unit.replace(/s$/, '');
    }
  }

  return {
    productId: item.id,
    totalCost,
    hasPrice,
    priceSource: hasPrice ? item.priceSource : 'missing',
    normalizedPackageSize: normalized.amount,
    normalizedUnit: normalized.unit,
    totalQuantityNormalized,
    pricePerStandardUnit,
    standardUnitLabel,
  };
}

export function calculateBudgetSummary(
  config: PartyConfig,
  products: ProductItem[],
  assumptions?: ServingAssumptionsConfig,
): BudgetSummary {
  const validationIssues = validateInputs(config, products);
  const { totalGuests, adults, children } = resolveGuestCounts(config);
  const maxBudget = Math.max(0, Number(config.maxBudget) || 0);

  const itemCalculations: Record<string, ProductCalculation> = {};
  const categoryMap = new Map<ProductCategory, CategorySummary>();
  const storeMap = new Map<string, StoreSummary>();

  let totalCost = 0;
  let userPricedTotal = 0;
  let aiEstimatedTotal = 0;
  let missingPriceItemsCount = 0;
  let totalPackages = 0;

  for (const item of products) {
    const calc = computeProductCalculation(item, assumptions);
    itemCalculations[item.id] = calc;

    // Comparison-only alternatives do not count toward active shopping totals
    if (item.isAlternativeOnly) continue;

    const safePackages = Math.max(0, Math.floor(Number(item.packagesCount) || 0));
    totalPackages += safePackages;

    if (!calc.hasPrice) {
      missingPriceItemsCount += 1;
    } else {
      totalCost = roundMoney(totalCost + calc.totalCost);
      if (calc.priceSource === 'ai_estimate') {
        aiEstimatedTotal = roundMoney(aiEstimatedTotal + calc.totalCost);
      } else {
        userPricedTotal = roundMoney(userPricedTotal + calc.totalCost);
      }
    }

    // Category breakdown
    const cat = categoryMap.get(item.category) ?? {
      category: item.category,
      itemCount: 0,
      totalCost: 0,
      userPricedCost: 0,
      aiEstimatedCost: 0,
      missingPriceCount: 0,
      shareOfTotal: 0,
    };
    cat.itemCount += 1;
    if (!calc.hasPrice) {
      cat.missingPriceCount += 1;
    } else {
      cat.totalCost = roundMoney(cat.totalCost + calc.totalCost);
      if (calc.priceSource === 'ai_estimate') {
        cat.aiEstimatedCost = roundMoney(cat.aiEstimatedCost + calc.totalCost);
      } else {
        cat.userPricedCost = roundMoney(cat.userPricedCost + calc.totalCost);
      }
    }
    categoryMap.set(item.category, cat);

    // Store breakdown
    const storeName = item.store.trim() || 'Unspecified Store';
    const store = storeMap.get(storeName) ?? {
      store: storeName,
      itemCount: 0,
      totalCost: 0,
      purchasedCount: 0,
    };
    store.itemCount += 1;
    store.totalCost = roundMoney(store.totalCost + calc.totalCost);
    if (item.purchased) store.purchasedCount += 1;
    storeMap.set(storeName, store);
  }

  const byCategory = Array.from(categoryMap.values())
    .map((cat) => ({
      ...cat,
      shareOfTotal: totalCost > 0 ? roundMoney((cat.totalCost / totalCost) * 100) : 0,
    }))
    .sort((a, b) => b.totalCost - a.totalCost);

  const byStore = Array.from(storeMap.values()).sort(
    (a, b) => b.totalCost - a.totalCost,
  );

  const costPerGuest = totalGuests > 0 ? roundMoney(totalCost / totalGuests) : 0;
  const remainingBudget = roundMoney(maxBudget - totalCost);
  const isOverBudget = maxBudget > 0 && totalCost > maxBudget;
  const overBudgetAmount = isOverBudget ? roundMoney(totalCost - maxBudget) : 0;
  const budgetUsagePercent =
    maxBudget > 0 ? roundMoney((totalCost / maxBudget) * 100) : 0;

  return {
    totalGuests,
    effectiveAdults: adults,
    effectiveChildren: children,
    totalCost,
    userPricedTotal,
    aiEstimatedTotal,
    missingPriceItemsCount,
    totalPackages,
    costPerGuest,
    maxBudget,
    remainingBudget,
    budgetUsagePercent,
    isOverBudget,
    overBudgetAmount,
    byCategory,
    byStore,
    itemCalculations,
    validationIssues,
  };
}
