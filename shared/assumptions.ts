import type {
  CurrencyCode,
  PackageUnit,
  PartyConfig,
  ProductCategory,
  ProfileAssumption,
  ServingAssumptionsConfig,
  ServingProfileKey,
} from './types.ts';

export const CURRENCY_META: Record<
  CurrencyCode,
  { symbol: string; label: string; locale: string }
> = {
  MXN: { symbol: '$', label: 'MXN (Mexican Peso)', locale: 'es-MX' },
  USD: { symbol: '$', label: 'USD (US Dollar)', locale: 'en-US' },
  EUR: { symbol: '€', label: 'EUR (Euro)', locale: 'es-ES' },
  CAD: { symbol: 'CA$', label: 'CAD (Canadian Dollar)', locale: 'en-CA' },
  COP: { symbol: '$', label: 'COP (Colombian Peso)', locale: 'es-CO' },
  ARS: { symbol: '$', label: 'ARS (Argentine Peso)', locale: 'es-AR' },
  GBP: { symbol: '£', label: 'GBP (British Pound)', locale: 'en-GB' },
};

export const CATEGORY_LABELS: Record<ProductCategory, string> = {
  food: 'Main Food',
  snacks: 'Snacks',
  drinks: 'Drinks',
  desserts: 'Desserts & Cake',
  disposables: 'Disposables',
  decorations: 'Decorations',
  other: 'Other',
};

export const DEFAULT_PROFILES: Record<ServingProfileKey, ProfileAssumption> = {
  pizza: {
    key: 'pizza',
    label: 'Pizza (slices)',
    baseUnit: 'slices',
    perAdultBase: 3,
    childMultiplier: 0.65,
    durationSlopePerHour: 0.12,
    reserveMultiplier: 1.0,
    scalesWithAppetite: true,
    snacksOnlyMultiplier: 0.65,
    defaultPackageSize: 8,
    defaultPackageUnit: 'slices',
    defaultCategory: 'food',
  },
  main_food: {
    key: 'main_food',
    label: 'Main Dish (portions)',
    baseUnit: 'portions',
    perAdultBase: 1.5,
    childMultiplier: 0.65,
    durationSlopePerHour: 0.1,
    reserveMultiplier: 1.05,
    scalesWithAppetite: true,
    snacksOnlyMultiplier: 0.6,
    defaultPackageSize: 4,
    defaultPackageUnit: 'portions',
    defaultCategory: 'food',
  },
  chips_snacks: {
    key: 'chips_snacks',
    label: 'Chips & Savory Snacks (g)',
    baseUnit: 'g',
    perAdultBase: 65,
    childMultiplier: 0.75,
    durationSlopePerHour: 0.15,
    reserveMultiplier: 1.0,
    scalesWithAppetite: true,
    snacksOnlyMultiplier: 1.35,
    defaultPackageSize: 300,
    defaultPackageUnit: 'g',
    defaultCategory: 'snacks',
  },
  soda_drinks: {
    key: 'soda_drinks',
    label: 'Soda & Soft Drinks (ml)',
    baseUnit: 'ml',
    perAdultBase: 600,
    childMultiplier: 0.65,
    durationSlopePerHour: 0.22,
    reserveMultiplier: 1.05,
    scalesWithAppetite: false,
    snacksOnlyMultiplier: 0.9,
    defaultPackageSize: 2.5,
    defaultPackageUnit: 'L',
    defaultCategory: 'drinks',
  },
  water_juice: {
    key: 'water_juice',
    label: 'Water & Juice (ml)',
    baseUnit: 'ml',
    perAdultBase: 500,
    childMultiplier: 0.8,
    durationSlopePerHour: 0.2,
    reserveMultiplier: 1.05,
    scalesWithAppetite: false,
    snacksOnlyMultiplier: 0.95,
    defaultPackageSize: 2,
    defaultPackageUnit: 'L',
    defaultCategory: 'drinks',
  },
  cake_dessert: {
    key: 'cake_dessert',
    label: 'Cake & Desserts (portions)',
    baseUnit: 'portions',
    perAdultBase: 1,
    childMultiplier: 1,
    durationSlopePerHour: 0,
    reserveMultiplier: 1.1,
    scalesWithAppetite: false,
    snacksOnlyMultiplier: 1.0,
    defaultPackageSize: 12,
    defaultPackageUnit: 'portions',
    defaultCategory: 'desserts',
  },
  plates: {
    key: 'plates',
    label: 'Disposable Plates (pieces)',
    baseUnit: 'pieces',
    perAdultBase: 1.5,
    childMultiplier: 1,
    durationSlopePerHour: 0.08,
    reserveMultiplier: 1.15,
    scalesWithAppetite: false,
    snacksOnlyMultiplier: 0.85,
    defaultPackageSize: 25,
    defaultPackageUnit: 'pieces',
    defaultCategory: 'disposables',
  },
  cups: {
    key: 'cups',
    label: 'Disposable Cups (pieces)',
    baseUnit: 'pieces',
    perAdultBase: 2,
    childMultiplier: 1,
    durationSlopePerHour: 0.12,
    reserveMultiplier: 1.15,
    scalesWithAppetite: false,
    snacksOnlyMultiplier: 1.0,
    defaultPackageSize: 25,
    defaultPackageUnit: 'pieces',
    defaultCategory: 'disposables',
  },
  napkins: {
    key: 'napkins',
    label: 'Napkins (pieces)',
    baseUnit: 'pieces',
    perAdultBase: 4,
    childMultiplier: 1.25,
    durationSlopePerHour: 0.1,
    reserveMultiplier: 1.2,
    scalesWithAppetite: false,
    snacksOnlyMultiplier: 0.9,
    defaultPackageSize: 100,
    defaultPackageUnit: 'pieces',
    defaultCategory: 'disposables',
  },
  custom: {
    key: 'custom',
    label: 'Custom Item (servings)',
    baseUnit: 'servings',
    perAdultBase: 1,
    childMultiplier: 0.75,
    durationSlopePerHour: 0.05,
    reserveMultiplier: 1.0,
    scalesWithAppetite: true,
    snacksOnlyMultiplier: 1.0,
    defaultPackageSize: 1,
    defaultPackageUnit: 'servings',
    defaultCategory: 'other',
  },
};

export function createDefaultAssumptions(): ServingAssumptionsConfig {
  return {
    appetiteMultipliers: {
      light: 0.8,
      average: 1.0,
      hungry: 1.25,
    },
    varietyAdjustmentEnabled: true,
    profiles: structuredClone(DEFAULT_PROFILES),
  };
}

export function createDefaultPartyConfig(): PartyConfig {
  return {
    name: 'Birthday Celebration',
    eventType: 'birthday',
    totalGuests: 12,
    useGuestBreakdown: false,
    adults: 8,
    children: 4,
    durationHours: 3,
    maxBudget: 2000,
    currency: 'MXN',
    appetite: 'average',
    mealRole: 'main_meal',
    dietaryRestrictions: [],
    foodPreferences: '',
  };
}

/**
 * Converts a package size in packageUnit into the profile's canonical base unit
 * so apples-to-apples quantity and unit-price comparisons work cleanly.
 */
export function normalizePackageQuantity(
  packageSize: number,
  packageUnit: PackageUnit,
  targetBaseUnit: ProfileAssumption['baseUnit'],
): { amount: number; unit: string } {
  const safeSize = Number.isFinite(packageSize) && packageSize > 0 ? packageSize : 1;

  if (targetBaseUnit === 'ml') {
    if (packageUnit === 'L') return { amount: safeSize * 1000, unit: 'ml' };
    if (packageUnit === 'ml') return { amount: safeSize, unit: 'ml' };
    if (packageUnit === 'servings' || packageUnit === 'portions') {
      return { amount: safeSize * 250, unit: 'ml' };
    }
  }

  if (targetBaseUnit === 'g') {
    if (packageUnit === 'kg') return { amount: safeSize * 1000, unit: 'g' };
    if (packageUnit === 'g') return { amount: safeSize, unit: 'g' };
    if (packageUnit === 'servings' || packageUnit === 'portions') {
      return { amount: safeSize * 50, unit: 'g' };
    }
  }

  if (
    targetBaseUnit === 'slices' ||
    targetBaseUnit === 'portions' ||
    targetBaseUnit === 'pieces' ||
    targetBaseUnit === 'servings'
  ) {
    return { amount: safeSize, unit: targetBaseUnit };
  }

  return { amount: safeSize, unit: packageUnit };
}

/**
 * Infers the most likely serving profile from a product's name and category.
 */
export function inferServingProfile(
  name: string,
  category: ProductCategory,
): ServingProfileKey {
  const lower = name.toLowerCase();
  if (/pizza/.test(lower)) return 'pizza';
  if (/chip|papas|doritos|nachos|palomitas|popcorn|botana|pretzel|snack|cacahuate|nuts/.test(lower)) {
    return 'chips_snacks';
  }
  if (/soda|refresco|coca|pepsi|sprite|fanta|cola|ginger ale/.test(lower)) {
    return 'soda_drinks';
  }
  if (/water|agua|juice|jugo|lemonade|limonada|horchata|jamaica|iced tea/.test(lower)) {
    return 'water_juice';
  }
  if (/cake|pastel|cupcake|brownie|ice cream|helado|postre|dessert|pie|gelatina/.test(lower)) {
    return 'cake_dessert';
  }
  if (/plate|plato/.test(lower)) return 'plates';
  if (/cup|vaso/.test(lower)) return 'cups';
  if (/napkin|servilleta/.test(lower)) return 'napkins';

  switch (category) {
    case 'food':
      return 'main_food';
    case 'snacks':
      return 'chips_snacks';
    case 'drinks':
      return 'soda_drinks';
    case 'desserts':
      return 'cake_dessert';
    case 'disposables':
      return 'plates';
    default:
      return 'custom';
  }
}

export function formatCurrency(amount: number, currency: CurrencyCode): string {
  const meta = CURRENCY_META[currency] ?? CURRENCY_META.MXN;
  const formatted = new Intl.NumberFormat(meta.locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0);
  return `${meta.symbol}${formatted} ${currency}`;
}

export function formatAmountWithUnit(amount: number, unit: string): string {
  if (unit === 'ml' && amount >= 1000) {
    const liters = amount / 1000;
    return `${Number(liters.toFixed(2))} L`;
  }
  if (unit === 'g' && amount >= 1000) {
    const kg = amount / 1000;
    return `${Number(kg.toFixed(2))} kg`;
  }
  const rounded = Number.isInteger(amount) ? amount : Number(amount.toFixed(1));
  return `${rounded} ${unit}`;
}
