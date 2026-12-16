import type {
  Coordinates,
  NearbyPlace,
  NearbyPlaceCategory,
  PlacePreferenceStatus,
  ShoppingRouteResult,
  ShoppingRouteStop,
} from './mapsTypes.ts';
import { DEFAULT_ESTABLISHMENTS } from './priceComparison.ts';
import type { EstablishmentCategory } from './storeTypes.ts';
import type { ProductCategory, ProductItem, ServingProfileKey } from './types.ts';

export const NEARBY_CATEGORY_LABELS: Record<NearbyPlaceCategory, string> = {
  pizza_restaurant: 'Pizza Restaurants',
  convenience_store: 'Convenience Stores',
  supermarket: 'Supermarkets',
  bakery: 'Bakeries',
  beverage_store: 'Beverage Stores',
  other_food_retailer: 'Food Retailers',
};

const CHAIN_MATCHERS: Array<{
  establishmentId: string;
  pattern: RegExp;
  placeCategory: NearbyPlaceCategory;
}> = [
  {
    establishmentId: 'dominos-mx',
    pattern: /\bdomino'?s\b/i,
    placeCategory: 'pizza_restaurant',
  },
  {
    establishmentId: 'little-caesars-mx',
    pattern: /\blittle\s*caesars?\b/i,
    placeCategory: 'pizza_restaurant',
  },
  {
    establishmentId: 'pizza-hut-mx',
    pattern: /\bpizza\s*hut\b/i,
    placeCategory: 'pizza_restaurant',
  },
  {
    establishmentId: 'oxxo-mx',
    pattern: /\boxxo\b/i,
    placeCategory: 'convenience_store',
  },
  {
    establishmentId: 'seven-eleven-mx',
    pattern: /\b7[\s-]*eleven\b|\bseven\s*eleven\b/i,
    placeCategory: 'convenience_store',
  },
  {
    establishmentId: 'walmart-mx',
    pattern: /\bwal[\s-]*mart\b/i,
    placeCategory: 'supermarket',
  },
  {
    establishmentId: 'soriana-mx',
    pattern: /\bsoriana\b/i,
    placeCategory: 'supermarket',
  },
  {
    establishmentId: 'chedraui-mx',
    pattern: /\bchedraui\b/i,
    placeCategory: 'supermarket',
  },
  {
    establishmentId: 'bodega-aurrera-mx',
    pattern: /\bbodega\s*aurrer[aá]\b|\baurrer[aá]\b/i,
    placeCategory: 'supermarket',
  },
  {
    establishmentId: 'local-bakery-mx',
    pattern: /\bpasteler[ií]a\b|\bpanader[ií]a\b|\bbakery\b|\besperanza\b|\bel\s*globo\b/i,
    placeCategory: 'bakery',
  },
];

/**
 * Matches a discovered Google Place name (e.g. "OXXO Reforma 222", "Little Caesars Roma")
 * to our registered establishment adapter ID so Google Maps discovery connects cleanly
 * to the independent Price Comparison Engine.
 */
export function matchPlaceToEstablishment(placeName: string): {
  establishmentId: string | null;
  establishmentName: string | null;
  establishmentCategory: EstablishmentCategory | null;
  inferredPlaceCategory: NearbyPlaceCategory | null;
} {
  for (const rule of CHAIN_MATCHERS) {
    if (rule.pattern.test(placeName)) {
      const est = DEFAULT_ESTABLISHMENTS.find((e) => e.id === rule.establishmentId);
      return {
        establishmentId: rule.establishmentId,
        establishmentName: est?.name ?? rule.establishmentId,
        establishmentCategory: est?.category ?? null,
        inferredPlaceCategory: rule.placeCategory,
      };
    }
  }
  return {
    establishmentId: null,
    establishmentName: null,
    establishmentCategory: null,
    inferredPlaceCategory: null,
  };
}

/**
 * Maps a NearbyPlaceCategory to the serving profiles and product categories it typically sells,
 * enabling bidirectional synchronization between the Map and Shopping Planner.
 */
export function getProfilesServedByPlaceCategory(
  category: NearbyPlaceCategory,
): {
  profiles: ServingProfileKey[];
  productCategories: ProductCategory[];
} {
  switch (category) {
    case 'pizza_restaurant':
      return {
        profiles: ['pizza', 'soda_drinks'],
        productCategories: ['food', 'drinks'],
      };
    case 'convenience_store':
      return {
        profiles: ['chips_snacks', 'soda_drinks', 'water_juice', 'cups', 'napkins'],
        productCategories: ['snacks', 'drinks', 'disposables'],
      };
    case 'supermarket':
      return {
        profiles: [
          'pizza',
          'main_food',
          'chips_snacks',
          'soda_drinks',
          'water_juice',
          'cake_dessert',
          'plates',
          'cups',
          'napkins',
        ],
        productCategories: [
          'food',
          'snacks',
          'drinks',
          'desserts',
          'disposables',
          'decorations',
        ],
      };
    case 'bakery':
      return {
        profiles: ['cake_dessert'],
        productCategories: ['desserts'],
      };
    case 'beverage_store':
      return {
        profiles: ['soda_drinks', 'water_juice', 'cups'],
        productCategories: ['drinks', 'disposables'],
      };
    default:
      return {
        profiles: ['main_food', 'chips_snacks', 'soda_drinks'],
        productCategories: ['food', 'snacks', 'drinks'],
      };
  }
}

/**
 * Finds which products from the user's shopping list can be purchased at a given nearby place.
 */
export function getMatchingShoppingProductsForPlace(
  place: NearbyPlace,
  products: ProductItem[],
): ProductItem[] {
  const active = products.filter((p) => !p.isAlternativeOnly);
  const served = getProfilesServedByPlaceCategory(place.placeCategory);
  return active.filter(
    (item) =>
      served.profiles.includes(item.servingProfile) ||
      served.productCategories.includes(item.category),
  );
}

/**
 * Finds which nearby (non-excluded) establishments can supply a given product from the shopping list.
 */
export function findNearbyPlacesForProduct(
  product: ProductItem,
  places: NearbyPlace[],
  preferences: Record<string, PlacePreferenceStatus> = {},
): NearbyPlace[] {
  return places
    .filter((place) => {
      if (preferences[place.placeId] === 'excluded') return false;
      const served = getProfilesServedByPlaceCategory(place.placeCategory);
      return (
        served.profiles.includes(product.servingProfile) ||
        served.productCategories.includes(product.category)
      );
    })
    .sort((a, b) => {
      const prefA = preferences[a.placeId] === 'preferred' ? 0 : 1;
      const prefB = preferences[b.placeId] === 'preferred' ? 0 : 1;
      if (prefA !== prefB) return prefA - prefB;
      return a.distanceMeters - b.distanceMeters;
    });
}

/**
 * Computes great-circle Haversine distance in meters between two WGS84 coordinates.
 */
export function haversineDistanceMeters(a: Coordinates, b: Coordinates): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return Math.round(2 * R * Math.asin(Math.min(1, Math.sqrt(h))));
}

export function formatDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return '—';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '—';
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins < 60) return `${mins} min`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
}

/**
 * Builds an official Google Maps Directions URL supporting single or multi-stop routes.
 */
export function buildGoogleMapsDirectionsUrl(
  origin: Coordinates | null,
  stops: Array<{ location: Coordinates; name?: string }>,
): string {
  if (stops.length === 0) return 'https://www.google.com/maps';
  const last = stops[stops.length - 1];
  const params = new URLSearchParams({
    api: '1',
    destination: `${last.location.lat},${last.location.lng}`,
    travelmode: 'driving',
  });
  if (origin) {
    params.set('origin', `${origin.lat},${origin.lng}`);
  }
  if (stops.length > 1) {
    const waypoints = stops
      .slice(0, -1)
      .map((s) => `${s.location.lat},${s.location.lng}`)
      .join('|');
    params.set('waypoints', waypoints);
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

/**
 * Deterministic fallback multi-stop shopping route optimizer using nearest-neighbor ordering
 * and urban road-factor distance/time estimation (used when Google Routes API is unavailable).
 */
export function computeFallbackShoppingRoute(
  origin: Coordinates,
  stopsInput: Array<{
    place: NearbyPlace;
    itemsToBuy: string[];
  }>,
  savingsVsSingleStore = 0,
  currency = 'MXN',
): ShoppingRouteResult {
  const remaining = [...stopsInput];
  const ordered: ShoppingRouteStop[] = [];
  let cursor = origin;
  let totalDistanceMeters = 0;
  let totalDurationSeconds = 0;

  // Urban road detour factor (~1.32x straight-line) and avg city speed (~24 km/h = 6.67 m/s)
  const ROAD_FACTOR = 1.32;
  const URBAN_SPEED_MPS = 6.67;

  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const d = haversineDistanceMeters(cursor, remaining[i].place.location);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    const chosen = remaining.splice(bestIdx, 1)[0];
    const legDistanceMeters = Math.round(bestDist * ROAD_FACTOR);
    const legDurationSeconds = Math.max(
      120,
      Math.round(legDistanceMeters / URBAN_SPEED_MPS),
    );
    totalDistanceMeters += legDistanceMeters;
    totalDurationSeconds += legDurationSeconds;

    ordered.push({
      order: ordered.length + 1,
      placeId: chosen.place.placeId,
      name: chosen.place.name,
      address: chosen.place.address,
      location: chosen.place.location,
      matchedEstablishmentId: chosen.place.matchedEstablishmentId,
      itemsToBuy: chosen.itemsToBuy,
      legDistanceMeters,
      legDurationSeconds,
    });
    cursor = chosen.place.location;
  }

  const navigationUrl = buildGoogleMapsDirectionsUrl(
    origin,
    ordered.map((s) => ({ location: s.location, name: s.name })),
  );

  let convenienceSummary: string;
  if (ordered.length <= 1) {
    convenienceSummary =
      'Single-stop trip — minimal travel time and highest convenience.';
  } else if (savingsVsSingleStore > 0) {
    convenienceSummary = `${ordered.length}-stop route (~${formatDistance(totalDistanceMeters)}, ~${formatDuration(totalDurationSeconds)} driving) saves ~$${savingsVsSingleStore.toFixed(2)} ${currency} vs. buying everything at one store.`;
  } else {
    convenienceSummary = `${ordered.length}-stop route (~${formatDistance(totalDistanceMeters)}, ~${formatDuration(totalDurationSeconds)} driving). If the price difference is small, a single supermarket stop may be more convenient.`;
  }

  return {
    origin,
    stops: ordered,
    totalDistanceMeters,
    totalDurationSeconds,
    source: 'haversine_estimate',
    navigationUrl,
    convenienceSummary,
  };
}
