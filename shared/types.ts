export type CurrencyCode = 'MXN' | 'USD' | 'EUR' | 'CAD' | 'COP' | 'ARS' | 'GBP';

export type EventType =
  | 'birthday'
  | 'casual_gathering'
  | 'family_party'
  | 'kids_party'
  | 'dinner_party'
  | 'office_celebration'
  | 'other';

export type AppetiteLevel = 'light' | 'average' | 'hungry';

export type MealRole = 'main_meal' | 'snacks_only';

export type ProductCategory =
  | 'food'
  | 'snacks'
  | 'drinks'
  | 'desserts'
  | 'disposables'
  | 'decorations'
  | 'other';

export type ServingProfileKey =
  | 'pizza'
  | 'main_food'
  | 'chips_snacks'
  | 'soda_drinks'
  | 'water_juice'
  | 'cake_dessert'
  | 'plates'
  | 'cups'
  | 'napkins'
  | 'custom';

export type PackageUnit =
  | 'slices'
  | 'g'
  | 'kg'
  | 'ml'
  | 'L'
  | 'portions'
  | 'pieces'
  | 'servings';

export type PriceSource = 'user' | 'ai_estimate' | 'missing';

export interface PartyConfig {
  name: string;
  eventType: EventType;
  totalGuests: number;
  useGuestBreakdown: boolean;
  adults: number;
  children: number;
  durationHours: number;
  maxBudget: number;
  currency: CurrencyCode;
  appetite: AppetiteLevel;
  mealRole: MealRole;
  dietaryRestrictions: string[];
  foodPreferences: string;
}

export interface ProductItem {
  id: string;
  name: string;
  store: string;
  category: ProductCategory;
  servingProfile: ServingProfileKey;
  /** Null when priceSource === 'missing' (user hasn't entered a store price yet) */
  unitPrice: number | null;
  priceSource: PriceSource;
  /** Size of a single package in packageUnit (e.g. 8 slices, 400 g, 2.5 L, 25 pieces) */
  packageSize: number;
  packageUnit: PackageUnit;
  /** Number of packages user plans to purchase */
  packagesCount: number;
  description?: string;
  purchased: boolean;
  /** Optional group name for comparing competing options (e.g. "chips", "pizza") */
  comparisonGroup?: string;
  /** If true, product is kept as a comparison alternative and excluded from active cart totals */
  isAlternativeOnly?: boolean;
}

export interface ProfileAssumption {
  key: ServingProfileKey;
  label: string;
  baseUnit: 'slices' | 'g' | 'ml' | 'portions' | 'pieces' | 'servings';
  perAdultBase: number;
  childMultiplier: number;
  /** Additional fraction per hour beyond 3 hours (e.g. 0.15 = +15%/hr) */
  durationSlopePerHour: number;
  /** Reserve buffer multiplier (e.g. 1.15 = +15% spare disposables) */
  reserveMultiplier: number;
  scalesWithAppetite: boolean;
  /** Multiplier applied when mealRole === 'snacks_only' */
  snacksOnlyMultiplier: number;
  /** Default package size & unit when adding a quick item of this type */
  defaultPackageSize: number;
  defaultPackageUnit: PackageUnit;
  defaultCategory: ProductCategory;
}

export interface ServingAssumptionsConfig {
  appetiteMultipliers: Record<AppetiteLevel, number>;
  varietyAdjustmentEnabled: boolean;
  profiles: Record<ServingProfileKey, ProfileAssumption>;
}

export interface ProductCalculation {
  productId: string;
  totalCost: number;
  hasPrice: boolean;
  priceSource: PriceSource;
  normalizedPackageSize: number;
  normalizedUnit: string;
  totalQuantityNormalized: number;
  pricePerStandardUnit: number | null;
  standardUnitLabel: string;
}

export interface CategorySummary {
  category: ProductCategory;
  itemCount: number;
  totalCost: number;
  userPricedCost: number;
  aiEstimatedCost: number;
  missingPriceCount: number;
  shareOfTotal: number;
}

export interface StoreSummary {
  store: string;
  itemCount: number;
  totalCost: number;
  purchasedCount: number;
}

export interface ValidationIssue {
  field: string;
  message: string;
  severity: 'error' | 'warning';
}

export interface BudgetSummary {
  totalGuests: number;
  effectiveAdults: number;
  effectiveChildren: number;
  totalCost: number;
  userPricedTotal: number;
  aiEstimatedTotal: number;
  missingPriceItemsCount: number;
  totalPackages: number;
  costPerGuest: number;
  maxBudget: number;
  remainingBudget: number;
  budgetUsagePercent: number;
  isOverBudget: boolean;
  overBudgetAmount: number;
  byCategory: CategorySummary[];
  byStore: StoreSummary[];
  itemCalculations: Record<string, ProductCalculation>;
  validationIssues: ValidationIssue[];
}

export type QuantityStatus =
  | 'insufficient'
  | 'optimal'
  | 'excessive'
  | 'not_applicable';

export interface QuantityRecommendation {
  productId: string;
  productName: string;
  servingProfile: ServingProfileKey;
  status: QuantityStatus;
  /** Total required amount for the whole serving profile across all guests */
  requiredAmount: number;
  /** Amount provided by THIS product alone */
  selectedAmount: number;
  /** Combined amount provided by all active products sharing this serving profile */
  combinedProfileSelectedAmount: number;
  unit: string;
  /** Recommended packages for this product if it covers its share of the profile */
  recommendedPackages: number;
  selectedPackages: number;
  coveragePercent: number;
  /** Step-by-step transparent math explanation */
  explanationSteps: string[];
  summaryText: string;
}

export interface AlternativeRecommendation {
  id: string;
  currentProductId: string;
  currentProductName: string;
  alternativeProductId: string;
  alternativeProductName: string;
  alternativeStore: string;
  servingProfile: ServingProfileKey;
  currentPackagesNeeded: number;
  alternativePackagesNeeded: number;
  currentTotalCost: number;
  alternativeTotalCost: number;
  estimatedSavings: number;
  currentUnitCostLabel: string;
  alternativeUnitCostLabel: string;
  meetsGuestNeed: boolean;
  reason: string;
}

export type OptimizationActionType =
  | 'reduce_surplus'
  | 'switch_alternative'
  | 'trim_optional';

export interface OptimizationSuggestion {
  id: string;
  type: OptimizationActionType;
  productId: string;
  productName: string;
  alternativeProductId?: string;
  currentPackages: number;
  suggestedPackages: number;
  savings: number;
  preservesGuestCoverage: boolean;
  explanation: string;
}

export interface BudgetOptimizationResult {
  targetBudget: number;
  currentTotal: number;
  projectedTotal: number;
  totalPotentialSavings: number;
  reachesBudget: boolean;
  remainingGap: number;
  suggestions: OptimizationSuggestion[];
  summary: string;
}

export interface FullCalculationResult {
  budget: BudgetSummary;
  recommendations: QuantityRecommendation[];
  alternatives: AlternativeRecommendation[];
  optimization: BudgetOptimizationResult;
}

export interface AssistantAction {
  type:
    | 'update_party_config'
    | 'add_products'
    | 'update_product_quantity'
    | 'apply_optimization';
  label: string;
  description: string;
  payload: Record<string, unknown>;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  mode?: 'llm' | 'local_engine';
  provider?: string;
  actions?: AssistantAction[];
}

export interface SavedParty {
  id: string;
  config: PartyConfig;
  products: ProductItem[];
  assumptions: ServingAssumptionsConfig;
  chatHistory: ChatMessage[];
  createdAt: string;
  updatedAt: string;
}
