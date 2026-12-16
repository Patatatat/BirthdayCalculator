import { describe, expect, it } from 'vitest';
import {
  buildGoogleMapsDirectionsUrl,
  computeFallbackShoppingRoute,
  findNearbyPlacesForProduct,
  getMatchingShoppingProductsForPlace,
  haversineDistanceMeters,
  matchPlaceToEstablishment,
  type NearbyPlace,
  type ProductItem,
} from '../shared/index.ts';

function makePlace(overrides: Partial<NearbyPlace>): NearbyPlace {
  return {
    placeId: 'place-1',
    name: 'OXXO Reforma 222',
    address: 'Av. Paseo de la Reforma 222, CDMX',
    location: { lat: 19.4284, lng: -99.1618 },
    distanceMeters: 450,
    placeCategory: 'convenience_store',
    matchedEstablishmentId: 'oxxo-mx',
    matchedEstablishmentName: 'OXXO',
    matchedEstablishmentCategory: 'convenience_store',
    googleMapsUri: 'https://www.google.com/maps',
    source: 'google_places',
    retrievedAt: '2026-12-15T00:00:00.000Z',
    ...overrides,
  };
}

describe('Google Maps Establishment Matching & Shopping Sync', () => {
  it('matches Mexican retail and pizza chains accurately to price comparison adapters', () => {
    expect(matchPlaceToEstablishment('OXXO Insurgentes Sur').establishmentId).toBe(
      'oxxo-mx',
    );
    expect(matchPlaceToEstablishment("Domino's Pizza Roma Norte").establishmentId).toBe(
      'dominos-mx',
    );
    expect(matchPlaceToEstablishment('Little Caesars Buenavista').establishmentId).toBe(
      'little-caesars-mx',
    );
    expect(matchPlaceToEstablishment('Walmart Express Condesa').establishmentId).toBe(
      'walmart-mx',
    );
    expect(matchPlaceToEstablishment('Bodega Aurrera Express').establishmentId).toBe(
      'bodega-aurrera-mx',
    );
    expect(matchPlaceToEstablishment('Chedraui Selecto Polanco').establishmentId).toBe(
      'chedraui-mx',
    );
    expect(matchPlaceToEstablishment('Pastelería La Esperanza').establishmentId).toBe(
      'local-bakery-mx',
    );
    expect(matchPlaceToEstablishment('Random Hardware Store').establishmentId).toBeNull();
  });

  it('synchronizes shopping list products with nearby stores while respecting preferred and excluded rules', () => {
    const pizzaProduct: ProductItem = {
      id: 'p-pizza',
      name: 'Pizza Box',
      store: '',
      category: 'food',
      servingProfile: 'pizza',
      unitPrice: null,
      priceSource: 'missing',
      packageSize: 8,
      packageUnit: 'slices',
      packagesCount: 3,
      purchased: false,
    };
    const chipsProduct: ProductItem = {
      id: 'p-chips',
      name: 'Chips Bag',
      store: '',
      category: 'snacks',
      servingProfile: 'chips_snacks',
      unitPrice: null,
      priceSource: 'missing',
      packageSize: 300,
      packageUnit: 'g',
      packagesCount: 2,
      purchased: false,
    };

    const lc = makePlace({
      placeId: 'lc-1',
      name: 'Little Caesars',
      placeCategory: 'pizza_restaurant',
      matchedEstablishmentId: 'little-caesars-mx',
      distanceMeters: 900,
    });
    const dominos = makePlace({
      placeId: 'dom-1',
      name: "Domino's Pizza",
      placeCategory: 'pizza_restaurant',
      matchedEstablishmentId: 'dominos-mx',
      distanceMeters: 300,
    });
    const oxxo = makePlace({
      placeId: 'ox-1',
      name: 'OXXO',
      placeCategory: 'convenience_store',
      matchedEstablishmentId: 'oxxo-mx',
      distanceMeters: 200,
    });

    // Exclude Domino's and prefer Little Caesars
    const pizzaPlaces = findNearbyPlacesForProduct(
      pizzaProduct,
      [lc, dominos, oxxo],
      { 'dom-1': 'excluded', 'lc-1': 'preferred' },
    );
    expect(pizzaPlaces.map((p) => p.placeId)).toEqual(['lc-1']);

    // OXXO matches chips, not pizza
    const oxxoMatches = getMatchingShoppingProductsForPlace(oxxo, [
      pizzaProduct,
      chipsProduct,
    ]);
    expect(oxxoMatches.map((p) => p.id)).toEqual(['p-chips']);
  });

  it('orders multi-stop shopping routes by nearest neighbor and builds valid Google Maps direction URLs', () => {
    const origin = { lat: 19.427, lng: -99.167 }; // Angel de la Independencia
    const near = makePlace({
      placeId: 'stop-near',
      name: 'OXXO Near',
      location: { lat: 19.428, lng: -99.165 },
    });
    const far = makePlace({
      placeId: 'stop-far',
      name: 'Walmart Far',
      location: { lat: 19.445, lng: -99.152 },
    });
    const mid = makePlace({
      placeId: 'stop-mid',
      name: 'Little Caesars Mid',
      location: { lat: 19.434, lng: -99.16 },
    });

    expect(haversineDistanceMeters(origin, near.location)).toBeLessThan(400);

    const route = computeFallbackShoppingRoute(
      origin,
      [
        { place: far, itemsToBuy: ['Soda', 'Chips'] },
        { place: near, itemsToBuy: ['Ice'] },
        { place: mid, itemsToBuy: ['Pizza'] },
      ],
      140,
      'MXN',
    );

    // Nearest-neighbor order should visit Near -> Mid -> Far
    expect(route.stops.map((s) => s.placeId)).toEqual([
      'stop-near',
      'stop-mid',
      'stop-far',
    ]);
    expect(route.totalDistanceMeters).toBeGreaterThan(1500);
    expect(route.totalDurationSeconds).toBeGreaterThan(300);
    expect(route.navigationUrl).toContain('https://www.google.com/maps/dir/?api=1');
    expect(route.navigationUrl).toContain('waypoints=');

    const singleUrl = buildGoogleMapsDirectionsUrl(origin, [
      { location: near.location },
    ]);
    expect(singleUrl).toContain('destination=19.428%2C-99.165');
  });
});
