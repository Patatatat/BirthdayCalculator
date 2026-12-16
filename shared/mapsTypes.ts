import type {
  AdapterHealthStatus,
  EstablishmentCategory,
  StoreBundleQuote,
  StoreProductQuote,
} from './storeTypes.ts';
import type { ProductCategory, ServingProfileKey } from './types.ts';

export type NearbyPlaceCategory =
  | 'pizza_restaurant'
  | 'convenience_store'
  | 'supermarket'
  | 'bakery'
  | 'beverage_store'
  | 'other_food_retailer';

export type PlacePreferenceStatus = 'neutral' | 'preferred' | 'excluded';

export interface Coordinates {
  lat: number;
  lng: number;
}

export interface NearbyPlace {
  placeId: string;
  name: string;
  address: string;
  location: Coordinates;
  distanceMeters: number;
  placeCategory: NearbyPlaceCategory;
  /** Matched registered establishment adapter ID (e.g. 'oxxo-mx', 'dominos-mx') or null */
  matchedEstablishmentId: string | null;
  matchedEstablishmentName: string | null;
  matchedEstablishmentCategory: EstablishmentCategory | null;
  rating?: number;
  userRatingCount?: number;
  openNow?: boolean;
  openingHoursText?: string[];
  phoneNumber?: string;
  websiteUri?: string;
  googleMapsUri: string;
  /** True when retrieved from Google Places API (New); false when manually added by user */
  source: 'google_places' | 'manual_branch';
  retrievedAt: string;
}

export interface BranchPriceMatch {
  place: NearbyPlace;
  adapterStatus: AdapterHealthStatus;
  adapterMessage: string;
  hasLiveCatalog: boolean;
  quotes: StoreProductQuote[];
  bundles: StoreBundleQuote[];
  matchingProductIds: string[];
  matchingProfiles: ServingProfileKey[];
}

export interface ShoppingRouteStop {
  order: number;
  placeId: string;
  name: string;
  address: string;
  location: Coordinates;
  matchedEstablishmentId: string | null;
  itemsToBuy: string[];
  legDistanceMeters: number;
  legDurationSeconds: number;
}

export interface ShoppingRouteResult {
  origin: Coordinates;
  stops: ShoppingRouteStop[];
  totalDistanceMeters: number;
  totalDurationSeconds: number;
  source: 'google_routes_api' | 'haversine_estimate';
  navigationUrl: string;
  convenienceSummary: string;
}

export interface MapsPlatformStatus {
  browserMapsConfigured: boolean;
  serverPlacesConfigured: boolean;
  browserApiKey: string | null;
  usageCounters: {
    nearbySearch: number;
    textSearch: number;
    placeDetails: number;
    geocode: number;
    routes: number;
    cacheHits: number;
  };
  notice: string;
}

export interface PlaceCategoryMatchRule {
  placeCategory: NearbyPlaceCategory;
  servesProductCategories: ProductCategory[];
  servesProfiles: ServingProfileKey[];
}
