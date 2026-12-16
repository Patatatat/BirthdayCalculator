import type {
  CurrencyCode,
  PackageUnit,
  ProductCategory,
  ServingProfileKey,
} from './types.ts';

export type EstablishmentCategory =
  | 'pizza_restaurant'
  | 'convenience_store'
  | 'supermarket'
  | 'bakery'
  | 'local_store';

export type FulfillmentMode = 'pickup' | 'delivery';

export type PriceVerificationStatus =
  | 'verified'
  | 'recently_checked'
  | 'estimated'
  | 'user_provided';

export type PriceDataSourceType =
  | 'official_api'
  | 'authorized_integration'
  | 'public_source'
  | 'manual_user'
  | 'demo_estimate';

export type AdapterHealthStatus =
  | 'live_available'
  | 'configured_external'
  | 'manual_only'
  | 'unavailable';

export interface UserLocation {
  city: string;
  state: string;
  postalCode: string;
  latitude?: number;
  longitude?: number;
  fulfillment: FulfillmentMode;
}

export interface EstablishmentInfo {
  id: string;
  name: string;
  category: EstablishmentCategory;
  country: string;
  supportsPickup: boolean;
  supportsDelivery: boolean;
  adapterStatus: AdapterHealthStatus;
  adapterMessage: string;
  defaultDeliveryFee: number;
  defaultServiceFee: number;
  defaultMinOrder: number;
  defaultTaxIncluded: boolean;
  defaultTaxRate: number;
  defaultTravelCost: number;
}

export interface StoreFeePolicy {
  establishmentId: string;
  branchName?: string;
  deliveryFee: number;
  serviceFee: number;
  minOrderAmount: number;
  storeDiscountAmount: number;
  taxIncluded: boolean;
  taxRate: number; // e.g. 0.16 for 16% IVA when not included
  estimatedTravelCost: number; // optional pickup trip cost
}

export interface StoreProductQuote {
  id: string;
  establishmentId: string;
  establishmentName: string;
  branchName: string;
  city: string;
  postalCode: string;
  productName: string;
  brand: string;
  category: ProductCategory;
  servingProfile: ServingProfileKey;
  packageSize: number;
  packageUnit: PackageUnit;
  /** In-store / pickup price */
  pickupPrice: number | null;
  /** Delivery price (may differ from pickup price) */
  deliveryPrice: number | null;
  currency: CurrencyCode;
  inStock: boolean;
  availableQuantity?: number;
  promotionActive: boolean;
  promotionText?: string;
  /** Effective discount percentage (0-100) if promotion applies to unit price */
  promotionDiscountPercent?: number;
  sourceName: string;
  sourceType: PriceDataSourceType;
  verificationStatus: PriceVerificationStatus;
  lastVerifiedAt: string;
  notes?: string;
}

export interface BundleComponent {
  servingProfile: ServingProfileKey;
  label: string;
  quantity: number;
  unit: PackageUnit;
}

export interface StoreBundleQuote {
  id: string;
  establishmentId: string;
  establishmentName: string;
  branchName: string;
  city: string;
  postalCode: string;
  bundleName: string;
  description: string;
  components: BundleComponent[];
  pickupPrice: number | null;
  deliveryPrice: number | null;
  currency: CurrencyCode;
  promotionActive: boolean;
  promotionText?: string;
  sourceName: string;
  sourceType: PriceDataSourceType;
  verificationStatus: PriceVerificationStatus;
  lastVerifiedAt: string;
}

export interface NormalizedQuoteComparison {
  quote: StoreProductQuote;
  effectiveUnitPrice: number;
  fulfillmentUsed: FulfillmentMode;
  normalizedPackageSize: number;
  normalizedUnit: string;
  pricePerStandardUnit: number;
  standardUnitLabel: string;
  requiredAmount: number;
  packagesNeeded: number;
  totalQuantityProvided: number;
  itemsSubtotal: number;
  meetsGuestNeed: boolean;
  isBestUnitValue: boolean;
  isLowestTotalForNeed: boolean;
  savingsVsMostExpensive: number;
  explanation: string;
}

export interface ProfileComparisonGroup {
  servingProfile: ServingProfileKey;
  profileLabel: string;
  requiredAmount: number;
  unit: string;
  comparisons: NormalizedQuoteComparison[];
  bestValueQuoteId: string | null;
  lowestTotalQuoteId: string | null;
}

export interface BundleEvaluation {
  bundle: StoreBundleQuote;
  establishmentId: string;
  establishmentName: string;
  fulfillmentUsed: FulfillmentMode;
  bundlesNeeded: number;
  bundleTotalCost: number;
  individualBaselineCost: number | null;
  savingsVsIndividual: number | null;
  coversAllBundleProfiles: boolean;
  coverageSummary: string;
  recommendation: string;
}

export interface StoreOrderBreakdown {
  establishmentId: string;
  establishmentName: string;
  branchName: string;
  fulfillment: FulfillmentMode;
  items: Array<{
    servingProfile: ServingProfileKey;
    label: string;
    packagesNeeded: number;
    unitPrice: number;
    lineTotal: number;
    isBundle: boolean;
    verificationStatus: PriceVerificationStatus;
    promotionText?: string;
  }>;
  itemsSubtotal: number;
  discountAmount: number;
  taxAmount: number;
  deliveryFee: number;
  serviceFee: number;
  travelCost: number;
  minOrderAmount: number;
  minOrderMet: boolean;
  minOrderShortfall: number;
  completeTotal: number;
}

export interface ShoppingStrategyPlan {
  strategyId: string;
  title: string;
  mode: 'single_store' | 'multi_store';
  fulfillment: FulfillmentMode;
  storeOrders: StoreOrderBreakdown[];
  coveredProfiles: ServingProfileKey[];
  missingProfiles: ServingProfileKey[];
  itemsSubtotal: number;
  totalFeesAndTravel: number;
  totalTaxes: number;
  totalDiscounts: number;
  completeTotal: number;
  allMinOrdersMet: boolean;
  summary: string;
}

export interface StoreOptimizationResult {
  location: UserLocation;
  targetProfiles: ServingProfileKey[];
  profileComparisons: ProfileComparisonGroup[];
  bundleEvaluations: BundleEvaluation[];
  singleStorePickup: ShoppingStrategyPlan | null;
  singleStoreDelivery: ShoppingStrategyPlan | null;
  multiStorePickup: ShoppingStrategyPlan | null;
  multiStoreDelivery: ShoppingStrategyPlan | null;
  recommendedPlan: ShoppingStrategyPlan | null;
  savingsVsBestSingleStore: number;
  explanation: string;
}
