import {
  buildGoogleMapsDirectionsUrl,
  computeFallbackShoppingRoute,
  formatDistance,
  formatDuration,
  haversineDistanceMeters,
  matchPlaceToEstablishment,
  type Coordinates,
  type MapsPlatformStatus,
  type NearbyPlace,
  type NearbyPlaceCategory,
  type ShoppingRouteResult,
  type ShoppingRouteStop,
} from '../../shared/index.ts';

interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

// Short-TTL in-memory session cache to prevent redundant billing calls (never persisted to disk)
const CACHE_TTL_MS = 5 * 60 * 1000;
const cache = new Map<string, CacheEntry<unknown>>();

const usageCounters = {
  nearbySearch: 0,
  textSearch: 0,
  placeDetails: 0,
  geocode: 0,
  routes: 0,
  cacheHits: 0,
};

function getCached<T>(key: string): T | null {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    cache.delete(key);
    return null;
  }
  usageCounters.cacheHits += 1;
  return hit.value as T;
}

function setCached<T>(key: string, value: T): void {
  if (cache.size > 200) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, value });
}

function getServerApiKey(): string | null {
  const key = process.env.GOOGLE_MAPS_SERVER_API_KEY?.trim();
  return key ? key : null;
}

function getBrowserApiKey(): string | null {
  const key = process.env.GOOGLE_MAPS_BROWSER_API_KEY?.trim();
  return key ? key : null;
}

export function getMapsPlatformStatus(): MapsPlatformStatus {
  const serverKey = getServerApiKey();
  const browserKey = getBrowserApiKey();
  let notice: string;
  if (serverKey && browserKey) {
    notice = 'Google Maps Platform (Maps JS, Places API New, Geocoding & Routes API) is active.';
  } else if (serverKey) {
    notice =
      'Google Places & Routes server API is active. Set GOOGLE_MAPS_BROWSER_API_KEY to enable interactive Google Map tiles (fallback radar map active).';
  } else {
    notice =
      'Google Maps API keys not configured (set GOOGLE_MAPS_SERVER_API_KEY and GOOGLE_MAPS_BROWSER_API_KEY in .env). Running in graceful fallback mode with manual branch discovery and local route estimation.';
  }

  return {
    browserMapsConfigured: Boolean(browserKey),
    serverPlacesConfigured: Boolean(serverKey),
    browserApiKey: browserKey,
    usageCounters: { ...usageCounters },
    notice,
  };
}

// Built-in Mexican city coordinates fallback when Geocoding API key is not configured
const MX_CITY_FALLBACKS: Array<{
  pattern: RegExp;
  label: string;
  city: string;
  postalCode: string;
  coords: Coordinates;
}> = [
  { pattern: /cdmx|ciudad de m[eé]xico|mexico city|^0[1-9]\d{3}$|^1[0-6]\d{3}$/i, label: 'Ciudad de México, CDMX', city: 'Ciudad de México', postalCode: '06600', coords: { lat: 19.4326, lng: -99.1332 } },
  { pattern: /guadalajara|zapopan|^44\d{3}$|^45\d{3}$/i, label: 'Guadalajara, Jalisco', city: 'Guadalajara', postalCode: '44100', coords: { lat: 20.6597, lng: -103.3496 } },
  { pattern: /monterrey|san pedro|^64\d{3}$|^66\d{3}$/i, label: 'Monterrey, Nuevo León', city: 'Monterrey', postalCode: '64000', coords: { lat: 25.6866, lng: -100.3161 } },
  { pattern: /puebla|^72\d{3}$/i, label: 'Puebla, Puebla', city: 'Puebla', postalCode: '72000', coords: { lat: 19.0414, lng: -98.2063 } },
  { pattern: /quer[eé]taro|^76\d{3}$/i, label: 'Santiago de Querétaro, Qro.', city: 'Querétaro', postalCode: '76000', coords: { lat: 20.5888, lng: -100.3899 } },
  { pattern: /m[eé]rida|^97\d{3}$/i, label: 'Mérida, Yucatán', city: 'Mérida', postalCode: '97000', coords: { lat: 20.9674, lng: -89.5926 } },
  { pattern: /tijuana|^22\d{3}$/i, label: 'Tijuana, Baja California', city: 'Tijuana', postalCode: '22000', coords: { lat: 32.5149, lng: -117.0382 } },
  { pattern: /canc[uú]n|^775\d{2}$/i, label: 'Cancún, Quintana Roo', city: 'Cancún', postalCode: '77500', coords: { lat: 21.1619, lng: -86.8515 } },
  { pattern: /le[oó]n|^37\d{3}$/i, label: 'León, Guanajuato', city: 'León', postalCode: '37000', coords: { lat: 21.125, lng: -101.686 } },
  { pattern: /toluca|^50\d{3}$/i, label: 'Toluca, Estado de México', city: 'Toluca', postalCode: '50000', coords: { lat: 19.2826, lng: -99.6557 } },
];

export async function geocodeAddress(query: string): Promise<{
  formattedAddress: string;
  city: string;
  postalCode: string;
  location: Coordinates;
  source: 'google_geocoding' | 'fallback_city';
}> {
  const cleaned = query.trim();
  const cacheKey = `geo:${cleaned.toLowerCase()}`;
  const cached = getCached<{
    formattedAddress: string;
    city: string;
    postalCode: string;
    location: Coordinates;
    source: 'google_geocoding' | 'fallback_city';
  }>(cacheKey);
  if (cached) return cached;

  const serverKey = getServerApiKey();
  if (serverKey && cleaned) {
    try {
      usageCounters.geocode += 1;
      const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
      url.searchParams.set('address', cleaned);
      url.searchParams.set('region', 'mx');
      url.searchParams.set('key', serverKey);

      const res = await fetch(url);
      if (res.ok) {
        const data = (await res.json()) as {
          status: string;
          results?: Array<{
            formatted_address: string;
            geometry: { location: { lat: number; lng: number } };
            address_components: Array<{ long_name: string; types: string[] }>;
          }>;
        };
        const first = data.results?.[0];
        if (data.status === 'OK' && first) {
          const cityComp = first.address_components.find(
            (c) =>
              c.types.includes('locality') ||
              c.types.includes('administrative_area_level_1'),
          );
          const cpComp = first.address_components.find((c) =>
            c.types.includes('postal_code'),
          );
          const out = {
            formattedAddress: first.formatted_address,
            city: cityComp?.long_name || cleaned,
            postalCode: cpComp?.long_name || '',
            location: first.geometry.location,
            source: 'google_geocoding' as const,
          };
          setCached(cacheKey, out);
          return out;
        }
      }
    } catch (err) {
      console.warn('[Google Maps] Geocoding failed, using city fallback:', err);
    }
  }

  const matched =
    MX_CITY_FALLBACKS.find((c) => c.pattern.test(cleaned)) ??
    MX_CITY_FALLBACKS[0];
  const cpMatch = cleaned.match(/\b(\d{5})\b/);
  const fallbackResult = {
    formattedAddress: matched.label,
    city: matched.city,
    postalCode: cpMatch ? cpMatch[1] : matched.postalCode,
    location: matched.coords,
    source: 'fallback_city' as const,
  };
  setCached(cacheKey, fallbackResult);
  return fallbackResult;
}

const CATEGORY_TO_GOOGLE_TYPES: Record<NearbyPlaceCategory, string[]> = {
  pizza_restaurant: ['pizza_restaurant'],
  convenience_store: ['convenience_store'],
  supermarket: ['supermarket', 'grocery_store'],
  bakery: ['bakery'],
  beverage_store: ['liquor_store'],
  other_food_retailer: ['food_store', 'market'],
};

function classifyGooglePlaceTypes(
  types: string[] | undefined,
  placeName: string,
): NearbyPlaceCategory {
  const matched = matchPlaceToEstablishment(placeName);
  if (matched.inferredPlaceCategory) return matched.inferredPlaceCategory;

  const set = new Set(types ?? []);
  if (set.has('pizza_restaurant')) return 'pizza_restaurant';
  if (set.has('convenience_store')) return 'convenience_store';
  if (set.has('supermarket') || set.has('grocery_store')) return 'supermarket';
  if (set.has('bakery')) return 'bakery';
  if (set.has('liquor_store')) return 'beverage_store';
  return 'other_food_retailer';
}

/**
 * Calls Google Places API (New) searchNearby with minimal FieldMask to discover
 * real establishments around the user's selected location & radius.
 * Never invents fake business listings when no API key is configured.
 */
export async function searchNearbyEstablishments(params: {
  location: Coordinates;
  radiusMeters: number;
  categories?: NearbyPlaceCategory[];
}): Promise<{
  places: NearbyPlace[];
  source: 'google_places' | 'unavailable';
  message: string;
}> {
  const radius = Math.min(20000, Math.max(300, Math.round(params.radiusMeters || 2500)));
  const cats =
    params.categories && params.categories.length > 0
      ? params.categories
      : ([
          'pizza_restaurant',
          'convenience_store',
          'supermarket',
          'bakery',
          'beverage_store',
        ] as NearbyPlaceCategory[]);

  const serverKey = getServerApiKey();
  if (!serverKey) {
    return {
      places: [],
      source: 'unavailable',
      message:
        'Google Places API (New) key is not configured (set GOOGLE_MAPS_SERVER_API_KEY in .env). Add local branches manually below or load sample pins to test the map & route workflow.',
    };
  }

  const cacheKey = `nearby:${params.location.lat.toFixed(3)},${params.location.lng.toFixed(3)}:${radius}:${cats.slice().sort().join(',')}`;
  const cached = getCached<{
    places: NearbyPlace[];
    source: 'google_places' | 'unavailable';
    message: string;
  }>(cacheKey);
  if (cached) return cached;

  const includedTypes = Array.from(
    new Set(cats.flatMap((c) => CATEGORY_TO_GOOGLE_TYPES[c] ?? [])),
  );

  try {
    usageCounters.nearbySearch += 1;
    const res = await fetch(
      'https://places.googleapis.com/v1/places:searchNearby',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': serverKey,
          'X-Goog-FieldMask':
            'places.id,places.displayName,places.formattedAddress,places.location,places.types,places.rating,places.userRatingCount,places.regularOpeningHours,places.nationalPhoneNumber,places.websiteUri,places.googleMapsUri',
        },
        body: JSON.stringify({
          includedTypes,
          maxResultCount: 20,
          rankPreference: 'DISTANCE',
          locationRestriction: {
            circle: {
              center: {
                latitude: params.location.lat,
                longitude: params.location.lng,
              },
              radius,
            },
          },
          languageCode: 'es',
        }),
      },
    );

    if (!res.ok) {
      throw new Error(`Google Places API HTTP ${res.status}`);
    }

    const data = (await res.json()) as {
      places?: Array<{
        id: string;
        displayName?: { text?: string };
        formattedAddress?: string;
        location?: { latitude: number; longitude: number };
        types?: string[];
        rating?: number;
        userRatingCount?: number;
        regularOpeningHours?: {
          openNow?: boolean;
          weekdayDescriptions?: string[];
        };
        nationalPhoneNumber?: string;
        websiteUri?: string;
        googleMapsUri?: string;
      }>;
    };

    const now = new Date().toISOString();
    const places: NearbyPlace[] = (data.places ?? [])
      .filter((p) => p.id && p.location)
      .map((p) => {
        const name = p.displayName?.text || 'Unnamed Establishment';
        const coords: Coordinates = {
          lat: p.location!.latitude,
          lng: p.location!.longitude,
        };
        const matched = matchPlaceToEstablishment(name);
        return {
          placeId: p.id,
          name,
          address: p.formattedAddress || '',
          location: coords,
          distanceMeters: haversineDistanceMeters(params.location, coords),
          placeCategory: classifyGooglePlaceTypes(p.types, name),
          matchedEstablishmentId: matched.establishmentId,
          matchedEstablishmentName: matched.establishmentName,
          matchedEstablishmentCategory: matched.establishmentCategory,
          rating: p.rating,
          userRatingCount: p.userRatingCount,
          openNow: p.regularOpeningHours?.openNow,
          openingHoursText: p.regularOpeningHours?.weekdayDescriptions,
          phoneNumber: p.nationalPhoneNumber,
          websiteUri: p.websiteUri,
          googleMapsUri:
            p.googleMapsUri ||
            buildGoogleMapsDirectionsUrl(params.location, [{ location: coords }]),
          source: 'google_places' as const,
          retrievedAt: now,
        };
      })
      .sort((a, b) => a.distanceMeters - b.distanceMeters);

    const out = {
      places,
      source: 'google_places' as const,
      message: `Found ${places.length} nearby establishment(s) within ${formatDistance(radius)} via Google Places API (New).`,
    };
    setCached(cacheKey, out);
    return out;
  } catch (err) {
    return {
      places: [],
      source: 'unavailable',
      message: `Google Places API (New) unavailable (${err instanceof Error ? err.message : 'network error'}). App remains functional using local branch entry.`,
    };
  }
}

export async function fetchPlaceDetails(
  placeId: string,
): Promise<{ details: Partial<NearbyPlace> | null; message: string }> {
  const serverKey = getServerApiKey();
  if (!serverKey) {
    return {
      details: null,
      message: 'Google Places API (New) server key is not configured.',
    };
  }

  const cacheKey = `details:${placeId}`;
  const cached = getCached<{ details: Partial<NearbyPlace> | null; message: string }>(
    cacheKey,
  );
  if (cached) return cached;

  try {
    usageCounters.placeDetails += 1;
    const res = await fetch(
      `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`,
      {
        headers: {
          'X-Goog-Api-Key': serverKey,
          'X-Goog-FieldMask':
            'id,displayName,formattedAddress,rating,userRatingCount,regularOpeningHours,nationalPhoneNumber,websiteUri,googleMapsUri',
        },
      },
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const p = (await res.json()) as {
      displayName?: { text?: string };
      formattedAddress?: string;
      rating?: number;
      userRatingCount?: number;
      regularOpeningHours?: {
        openNow?: boolean;
        weekdayDescriptions?: string[];
      };
      nationalPhoneNumber?: string;
      websiteUri?: string;
      googleMapsUri?: string;
    };

    const out = {
      details: {
        name: p.displayName?.text,
        address: p.formattedAddress,
        rating: p.rating,
        userRatingCount: p.userRatingCount,
        openNow: p.regularOpeningHours?.openNow,
        openingHoursText: p.regularOpeningHours?.weekdayDescriptions,
        phoneNumber: p.nationalPhoneNumber,
        websiteUri: p.websiteUri,
        googleMapsUri: p.googleMapsUri,
      },
      message: 'Place details loaded from Google Places API (New).',
    };
    setCached(cacheKey, out);
    return out;
  } catch (err) {
    return {
      details: null,
      message: `Place Details unavailable (${err instanceof Error ? err.message : 'error'}).`,
    };
  }
}

/**
 * Computes an optimized multi-stop shopping route using Google Routes API
 * (optimizeWaypointOrder: true) when configured, falling back gracefully to
 * deterministic nearest-neighbor Haversine routing when offline/unconfigured.
 */
export async function computeOptimizedShoppingRoute(params: {
  origin: Coordinates;
  stops: Array<{ place: NearbyPlace; itemsToBuy: string[] }>;
  savingsVsSingleStore?: number;
  currency?: string;
}): Promise<ShoppingRouteResult> {
  if (params.stops.length === 0) {
    return {
      origin: params.origin,
      stops: [],
      totalDistanceMeters: 0,
      totalDurationSeconds: 0,
      source: 'haversine_estimate',
      navigationUrl: 'https://www.google.com/maps',
      convenienceSummary: 'Select at least one nearby establishment to build a shopping route.',
    };
  }

  const serverKey = getServerApiKey();
  if (!serverKey) {
    return computeFallbackShoppingRoute(
      params.origin,
      params.stops,
      params.savingsVsSingleStore ?? 0,
      params.currency ?? 'MXN',
    );
  }

  const cacheKey = `route:${params.origin.lat.toFixed(3)},${params.origin.lng.toFixed(3)}:${params.stops.map((s) => s.place.placeId).join('|')}`;
  const cached = getCached<ShoppingRouteResult>(cacheKey);
  if (cached) return cached;

  try {
    usageCounters.routes += 1;
    const destinationStop = params.stops[params.stops.length - 1];
    const intermediates = params.stops.slice(0, -1);

    const res = await fetch(
      'https://routes.googleapis.com/directions/v2:computeRoutes',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': serverKey,
          'X-Goog-FieldMask':
            'routes.distanceMeters,routes.duration,routes.legs.distanceMeters,routes.legs.duration,routes.optimizedIntermediateWaypointIndex',
        },
        body: JSON.stringify({
          origin: {
            location: {
              latLng: {
                latitude: params.origin.lat,
                longitude: params.origin.lng,
              },
            },
          },
          destination: {
            location: {
              latLng: {
                latitude: destinationStop.place.location.lat,
                longitude: destinationStop.place.location.lng,
              },
            },
          },
          intermediates: intermediates.map((s) => ({
            location: {
              latLng: {
                latitude: s.place.location.lat,
                longitude: s.place.location.lng,
              },
            },
          })),
          travelMode: 'DRIVE',
          optimizeWaypointOrder: intermediates.length > 1,
        }),
      },
    );

    if (!res.ok) throw new Error(`Google Routes API HTTP ${res.status}`);

    const data = (await res.json()) as {
      routes?: Array<{
        distanceMeters?: number;
        duration?: string;
        optimizedIntermediateWaypointIndex?: number[];
        legs?: Array<{ distanceMeters?: number; duration?: string }>;
      }>;
    };

    const route = data.routes?.[0];
    if (!route) throw new Error('No route returned');

    const parseSec = (d?: string) => Number((d || '0s').replace('s', '')) || 0;
    const orderIdx =
      route.optimizedIntermediateWaypointIndex &&
      route.optimizedIntermediateWaypointIndex.length === intermediates.length
        ? route.optimizedIntermediateWaypointIndex
        : intermediates.map((_, idx) => idx);

    const orderedInputs = [
      ...orderIdx.map((i) => intermediates[i]),
      destinationStop,
    ];

    const stops: ShoppingRouteStop[] = orderedInputs.map((entry, idx) => ({
      order: idx + 1,
      placeId: entry.place.placeId,
      name: entry.place.name,
      address: entry.place.address,
      location: entry.place.location,
      matchedEstablishmentId: entry.place.matchedEstablishmentId,
      itemsToBuy: entry.itemsToBuy,
      legDistanceMeters: route.legs?.[idx]?.distanceMeters ?? 0,
      legDurationSeconds: parseSec(route.legs?.[idx]?.duration),
    }));

    const totalDistanceMeters = route.distanceMeters ?? 0;
    const totalDurationSeconds = parseSec(route.duration);
    const navigationUrl = buildGoogleMapsDirectionsUrl(
      params.origin,
      stops.map((s) => ({ location: s.location, name: s.name })),
    );

    const savings = params.savingsVsSingleStore ?? 0;
    const cur = params.currency ?? 'MXN';
    const convenienceSummary =
      stops.length <= 1
        ? `Single-stop trip (${formatDistance(totalDistanceMeters)}, ${formatDuration(totalDurationSeconds)} via Google Routes).`
        : savings > 0
          ? `${stops.length}-stop route (${formatDistance(totalDistanceMeters)}, ${formatDuration(totalDurationSeconds)} via Google Routes) saves ~$${savings.toFixed(2)} ${cur} vs. single-store shopping.`
          : `${stops.length}-stop route (${formatDistance(totalDistanceMeters)}, ${formatDuration(totalDurationSeconds)} via Google Routes). Weigh travel time against single-store convenience.`;

    const out: ShoppingRouteResult = {
      origin: params.origin,
      stops,
      totalDistanceMeters,
      totalDurationSeconds,
      source: 'google_routes_api',
      navigationUrl,
      convenienceSummary,
    };
    setCached(cacheKey, out);
    return out;
  } catch (err) {
    console.warn('[Google Routes] Falling back to Haversine estimator:', err);
    return computeFallbackShoppingRoute(
      params.origin,
      params.stops,
      params.savingsVsSingleStore ?? 0,
      params.currency ?? 'MXN',
    );
  }
}
