import {
  Ban,
  Clock,
  Compass,
  ExternalLink,
  MapPin,
  Navigation,
  Phone,
  Plus,
  Route,
  Search,
  Star,
  Store,
  Tag,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  NEARBY_CATEGORY_LABELS,
  buildGoogleMapsDirectionsUrl,
  computeFallbackShoppingRoute,
  findNearbyPlacesForProduct,
  formatCurrency,
  formatDistance,
  formatDuration,
  getMatchingShoppingProductsForPlace,
  haversineDistanceMeters,
  matchPlaceToEstablishment,
  type BranchPriceMatch,
  type Coordinates,
  type MapsPlatformStatus,
  type NearbyPlace,
  type NearbyPlaceCategory,
  type PartyConfig,
  type PlacePreferenceStatus,
  type ProductItem,
  type ShoppingRouteResult,
  type StoreBundleQuote,
  type StoreProductQuote,
  type UserLocation,
} from '../../shared/index.ts';
import {
  computeShoppingRouteApi,
  fetchBranchPricingApi,
  geocodeLocationApi,
  searchNearbyPlacesApi,
} from '../services/api.ts';

interface NearbyStoresSectionProps {
  config: PartyConfig;
  products: ProductItem[];
  location: UserLocation;
  quotes: StoreProductQuote[];
  bundles: StoreBundleQuote[];
  mapsStatus: MapsPlatformStatus | null;
  places: NearbyPlace[];
  preferences: Record<string, PlacePreferenceStatus>;
  onChangeLocation: (next: UserLocation) => void;
  onChangePlaces: (next: NearbyPlace[]) => void;
  onChangePreference: (placeId: string, pref: PlacePreferenceStatus) => void;
  onQuickAddBranchQuote: (quote: StoreProductQuote) => void;
  onNavigateToStores: () => void;
}

const ALL_CATEGORIES: NearbyPlaceCategory[] = [
  'pizza_restaurant',
  'convenience_store',
  'supermarket',
  'bakery',
  'beverage_store',
  'other_food_retailer',
];

const CATEGORY_COLORS: Record<NearbyPlaceCategory, string> = {
  pizza_restaurant: '#c84b31',
  convenience_store: '#b36b09',
  supermarket: '#1e7a52',
  bakery: '#9b4d74',
  beverage_store: '#285a8a',
  other_food_retailer: '#4e5962',
};

interface GoogleMapsGlobal {
  maps?: {
    Map: new (el: HTMLElement, opts: Record<string, unknown>) => unknown;
    Marker: new (opts: Record<string, unknown>) => {
      addListener: (event: string, cb: () => void) => void;
      setMap: (map: unknown) => void;
    };
    Circle: new (opts: Record<string, unknown>) => { setMap: (map: unknown) => void };
  };
}

function loadGoogleMapsScript(apiKey: string): Promise<boolean> {
  return new Promise((resolve) => {
    const win = window as unknown as { google?: GoogleMapsGlobal };
    if (win.google?.maps?.Map) {
      resolve(true);
      return;
    }
    const existing = document.querySelector('script[data-google-maps-sdk="true"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(true));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&v=weekly`;
    script.async = true;
    script.defer = true;
    script.dataset.googleMapsSdk = 'true';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
}

export function NearbyStoresSection({
  config,
  products,
  location,
  quotes,
  bundles,
  mapsStatus,
  places,
  preferences,
  onChangeLocation,
  onChangePlaces,
  onChangePreference,
  onQuickAddBranchQuote,
  onNavigateToStores,
}: NearbyStoresSectionProps) {
  const center: Coordinates = useMemo(
    () => ({
      lat: location.latitude ?? 19.4326,
      lng: location.longitude ?? -99.1332,
    }),
    [location.latitude, location.longitude],
  );

  const [searchText, setSearchText] = useState(
    `${location.city}${location.postalCode ? ' ' + location.postalCode : ''}`.trim(),
  );
  const [radiusMeters, setRadiusMeters] = useState(2500);
  const [selectedCategories, setSelectedCategories] = useState<NearbyPlaceCategory[]>([
    'pizza_restaurant',
    'convenience_store',
    'supermarket',
    'bakery',
    'beverage_store',
  ]);
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(
    places[0]?.placeId ?? null,
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [routeIds, setRouteIds] = useState<string[]>([]);
  const [routeResult, setRouteResult] = useState<ShoppingRouteResult | null>(null);
  const [mapsJsReady, setMapsJsReady] = useState(false);

  // Manual branch form
  const [showAddBranch, setShowAddBranch] = useState(false);
  const [mbName, setMbName] = useState('');
  const [mbAddress, setMbAddress] = useState('');
  const [mbCategory, setMbCategory] = useState<NearbyPlaceCategory>('supermarket');
  const [mbDistKm, setMbDistKm] = useState('0.8');

  // Quick branch price form
  const [qpName, setQpName] = useState('');
  const [qpPrice, setQpPrice] = useState('');
  const [qpSize, setQpSize] = useState('1');

  const mapContainerRef = useRef<HTMLDivElement | null>(null);

  const visiblePlaces = useMemo(() => {
    return places
      .filter(
        (p) =>
          selectedCategories.includes(p.placeCategory) &&
          p.distanceMeters <= radiusMeters + 50,
      )
      .sort((a, b) => {
        const prefRank = (id: string) =>
          preferences[id] === 'preferred'
            ? 0
            : preferences[id] === 'excluded'
              ? 2
              : 1;
        const diff = prefRank(a.placeId) - prefRank(b.placeId);
        return diff !== 0 ? diff : a.distanceMeters - b.distanceMeters;
      });
  }, [places, selectedCategories, radiusMeters, preferences]);

  const selectedPlace = useMemo(
    () =>
      visiblePlaces.find((p) => p.placeId === selectedPlaceId) ??
      visiblePlaces[0] ??
      null,
    [visiblePlaces, selectedPlaceId],
  );

  // Load Google Maps JavaScript SDK ONLY when browser key is configured
  useEffect(() => {
    if (!mapsStatus?.browserMapsConfigured || !mapsStatus.browserApiKey) return;
    let active = true;
    loadGoogleMapsScript(mapsStatus.browserApiKey).then((ok) => {
      if (active) setMapsJsReady(ok);
    });
    return () => {
      active = false;
    };
  }, [mapsStatus?.browserMapsConfigured, mapsStatus?.browserApiKey]);

  // Render interactive Google Map when SDK is loaded
  useEffect(() => {
    if (!mapsJsReady || !mapContainerRef.current) return;
    const win = window as unknown as { google?: GoogleMapsGlobal };
    const gMaps = win.google?.maps;
    if (!gMaps) return;

    const map = new gMaps.Map(mapContainerRef.current, {
      center,
      zoom: radiusMeters <= 1500 ? 15 : radiusMeters <= 4000 ? 14 : 13,
      mapTypeControl: false,
      streetViewControl: false,
    });

    const circle = new gMaps.Circle({
      map,
      center,
      radius: radiusMeters,
      fillColor: '#c84b31',
      fillOpacity: 0.08,
      strokeColor: '#c84b31',
      strokeOpacity: 0.45,
      strokeWeight: 1.5,
    });

    const markers = visiblePlaces.map((place) => {
      const marker = new gMaps.Marker({
        map,
        position: place.location,
        title: `${place.name} (${formatDistance(place.distanceMeters)})`,
      });
      marker.addListener('click', () => setSelectedPlaceId(place.placeId));
      return marker;
    });

    return () => {
      circle.setMap(null);
      markers.forEach((m) => m.setMap(null));
    };
  }, [mapsJsReady, center, radiusMeters, visiblePlaces]);

  const [serverBranchPricing, setServerBranchPricing] =
    useState<BranchPriceMatch | null>(null);

  const branchPricing = useMemo<BranchPriceMatch | null>(() => {
    if (!selectedPlace) return null;
    const matchingProducts = getMatchingShoppingProductsForPlace(
      selectedPlace,
      products,
    );
    const localQuotes = selectedPlace.matchedEstablishmentId
      ? quotes.filter(
          (q) => q.establishmentId === selectedPlace.matchedEstablishmentId,
        )
      : [];
    const localBundles = selectedPlace.matchedEstablishmentId
      ? bundles.filter(
          (b) => b.establishmentId === selectedPlace.matchedEstablishmentId,
        )
      : [];

    if (
      serverBranchPricing &&
      serverBranchPricing.place.placeId === selectedPlace.placeId
    ) {
      const mergedQuotes = Array.from(
        new Map(
          [...serverBranchPricing.quotes, ...localQuotes].map((q) => [q.id, q]),
        ).values(),
      );
      const mergedBundles = Array.from(
        new Map(
          [...serverBranchPricing.bundles, ...localBundles].map((b) => [b.id, b]),
        ).values(),
      );
      return {
        ...serverBranchPricing,
        quotes: mergedQuotes,
        bundles: mergedBundles,
      };
    }

    return {
      place: selectedPlace,
      adapterStatus: 'manual_only',
      adapterMessage: selectedPlace.matchedEstablishmentId
        ? `Matched to ${selectedPlace.matchedEstablishmentName}. Showing ${localQuotes.length} local quote(s) & ${localBundles.length} bundle(s).`
        : 'Local independent business. Enter real branch prices manually to compare.',
      hasLiveCatalog: false,
      quotes: localQuotes,
      bundles: localBundles,
      matchingProductIds: matchingProducts.map((p) => p.id),
      matchingProfiles: [],
    };
  }, [selectedPlace, products, quotes, bundles, serverBranchPricing]);

  // Enrich selected establishment from backend adapter asynchronously
  useEffect(() => {
    if (!selectedPlace) return;
    let cancelled = false;
    fetchBranchPricingApi({ place: selectedPlace, location, products })
      .then((res) => {
        if (!cancelled) setServerBranchPricing(res);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [selectedPlace, location, products]);

  async function runNearbyDiscovery(coords: Coordinates, radius = radiusMeters) {
    setIsSearching(true);
    setStatusMessage('Discovering nearby establishments...');
    try {
      const res = await searchNearbyPlacesApi({
        location: coords,
        radiusMeters: radius,
        categories: selectedCategories,
      });
      if (res.places.length > 0) {
        onChangePlaces(res.places);
        setSelectedPlaceId(res.places[0].placeId);
      }
      setStatusMessage(res.message);
    } catch {
      setStatusMessage(
        'Nearby discovery API unreachable. You can add local branches manually or load sample map pins.',
      );
    } finally {
      setIsSearching(false);
    }
  }

  async function handleGeocodeSearch(e: FormEvent) {
    e.preventDefault();
    if (!searchText.trim()) return;
    setIsSearching(true);
    try {
      const geo = await geocodeLocationApi(searchText.trim());
      onChangeLocation({
        ...location,
        city: geo.city,
        postalCode: geo.postalCode || location.postalCode,
        latitude: geo.location.lat,
        longitude: geo.location.lng,
      });
      setStatusMessage(
        `Centered on ${geo.formattedAddress} (${geo.source === 'google_geocoding' ? 'Google Geocoding' : 'City Lookup'}).`,
      );
      await runNearbyDiscovery(geo.location, radiusMeters);
    } catch {
      setStatusMessage('Could not resolve address. Using current coordinates.');
      setIsSearching(false);
    }
  }

  function handleUseMyLocation() {
    if (!navigator.geolocation) {
      setStatusMessage(
        'Browser geolocation unavailable. Enter a city, postal code, or address manually.',
      );
      return;
    }
    setStatusMessage('Requesting device location (optional)...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = {
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
        };
        onChangeLocation({
          ...location,
          latitude: coords.lat,
          longitude: coords.lng,
        });
        void runNearbyDiscovery(coords, radiusMeters);
      },
      () => {
        setStatusMessage(
          'Location permission declined. You can still search by city, postal code, or address.',
        );
      },
      { timeout: 6000 },
    );
  }

  function handleLoadSamplePins() {
    const now = new Date().toISOString();
    const mk = (
      id: string,
      name: string,
      address: string,
      dLat: number,
      dLng: number,
      cat: NearbyPlaceCategory,
      rating: number,
      hours: string,
    ): NearbyPlace => {
      const loc = {
        lat: Number((center.lat + dLat).toFixed(5)),
        lng: Number((center.lng + dLng).toFixed(5)),
      };
      const matched = matchPlaceToEstablishment(name);
      return {
        placeId: id,
        name,
        address,
        location: loc,
        distanceMeters: haversineDistanceMeters(center, loc),
        placeCategory: cat,
        matchedEstablishmentId: matched.establishmentId,
        matchedEstablishmentName: matched.establishmentName,
        matchedEstablishmentCategory: matched.establishmentCategory,
        rating,
        userRatingCount: 180,
        openNow: true,
        openingHoursText: [hours],
        googleMapsUri: buildGoogleMapsDirectionsUrl(center, [{ location: loc }]),
        source: 'manual_branch',
        retrievedAt: now,
      };
    };

    const city = location.city || 'Ciudad de México';
    const sample: NearbyPlace[] = [
      mk('pin-oxxo', `OXXO Centro ${city}`, `Av. Principal 120, ${city}`, 0.0025, 0.002, 'convenience_store', 4.1, 'Open 24 hours'),
      mk('pin-lc', `Little Caesars ${city}`, `Av. Insurgentes 410, ${city}`, 0.006, -0.004, 'pizza_restaurant', 4.3, '11:00 AM – 10:00 PM'),
      mk('pin-dom', `Domino's Pizza ${city}`, `Calle Reforma 88, ${city}`, -0.0045, 0.0055, 'pizza_restaurant', 4.2, '11:00 AM – 11:00 PM'),
      mk('pin-wm', `Walmart Supercenter ${city}`, `Blvd. Norte 500, ${city}`, 0.011, 0.007, 'supermarket', 4.4, '7:00 AM – 11:00 PM'),
      mk('pin-ched', `Chedraui Selecto ${city}`, `Av. Universidad 245, ${city}`, -0.009, -0.008, 'supermarket', 4.5, '7:00 AM – 10:00 PM'),
      mk('pin-bak', `Pastelería La Esperanza ${city}`, `Calle Juárez 32, ${city}`, -0.003, -0.0045, 'bakery', 4.6, '7:00 AM – 9:30 PM'),
    ];
    onChangePlaces(sample);
    setSelectedPlaceId(sample[0].placeId);
    setRouteIds(['pin-lc', 'pin-oxxo', 'pin-wm']);
    setStatusMessage(
      'Loaded illustrative nearby branch pins around your selected coordinates (no product prices fabricated — click any pin to check or record real prices).',
    );
  }

  function handleAddManualBranch(e: FormEvent) {
    e.preventDefault();
    if (!mbName.trim()) return;
    const distKm = Math.max(0.1, Number(mbDistKm) || 0.8);
    // Offset slightly based on angle so pin renders cleanly on the proximity radar
    const angle = (places.length * 1.15) % (Math.PI * 2);
    const dLat = (distKm / 111) * Math.cos(angle);
    const dLng = (distKm / 104) * Math.sin(angle);
    const loc = {
      lat: Number((center.lat + dLat).toFixed(5)),
      lng: Number((center.lng + dLng).toFixed(5)),
    };
    const matched = matchPlaceToEstablishment(mbName.trim());
    const newPlace: NearbyPlace = {
      placeId: `manual-${Math.random().toString(36).slice(2, 8)}`,
      name: mbName.trim(),
      address: mbAddress.trim() || `${location.city || 'Local'} ${location.postalCode || ''}`.trim(),
      location: loc,
      distanceMeters: Math.round(distKm * 1000),
      placeCategory: mbCategory,
      matchedEstablishmentId: matched.establishmentId,
      matchedEstablishmentName: matched.establishmentName,
      matchedEstablishmentCategory: matched.establishmentCategory,
      googleMapsUri: buildGoogleMapsDirectionsUrl(center, [{ location: loc }]),
      source: 'manual_branch',
      retrievedAt: new Date().toISOString(),
    };
    onChangePlaces([newPlace, ...places]);
    setSelectedPlaceId(newPlace.placeId);
    setMbName('');
    setMbAddress('');
    setShowAddBranch(false);
  }

  function toggleRouteStop(placeId: string) {
    setRouteIds((prev) =>
      prev.includes(placeId) ? prev.filter((id) => id !== placeId) : [...prev, placeId],
    );
  }

  async function handleComputeRoute() {
    const selectedStops = visiblePlaces
      .filter((p) => routeIds.includes(p.placeId) && preferences[p.placeId] !== 'excluded')
      .map((place) => ({
        place,
        itemsToBuy: getMatchingShoppingProductsForPlace(place, products).map((i) => i.name),
      }));

    if (selectedStops.length === 0) {
      setStatusMessage('Select at least one non-excluded establishment to build a shopping route.');
      return;
    }

    try {
      const res = await computeShoppingRouteApi({
        origin: center,
        stops: selectedStops,
        currency: config.currency,
      });
      setRouteResult(res.route);
    } catch {
      setRouteResult(
        computeFallbackShoppingRoute(center, selectedStops, 0, config.currency),
      );
    }
  }

  function handleQuickQuoteSubmit(e: FormEvent) {
    e.preventDefault();
    if (!selectedPlace || !qpName.trim() || qpPrice.trim() === '') return;
    const price = Math.max(0, Number(qpPrice) || 0);
    const defaultProfile =
      selectedPlace.placeCategory === 'pizza_restaurant'
        ? 'pizza'
        : selectedPlace.placeCategory === 'bakery'
          ? 'cake_dessert'
          : 'chips_snacks';
    const quote: StoreProductQuote = {
      id: `quote-${Math.random().toString(36).slice(2, 8)}`,
      establishmentId: selectedPlace.matchedEstablishmentId || `custom-${selectedPlace.placeId}`,
      establishmentName: selectedPlace.matchedEstablishmentName || selectedPlace.name,
      branchName: selectedPlace.name,
      city: location.city,
      postalCode: location.postalCode,
      productName: qpName.trim(),
      brand: '',
      category:
        defaultProfile === 'pizza'
          ? 'food'
          : defaultProfile === 'cake_dessert'
            ? 'desserts'
            : 'snacks',
      servingProfile: defaultProfile,
      packageSize: Math.max(1, Number(qpSize) || 1),
      packageUnit:
        defaultProfile === 'pizza'
          ? 'slices'
          : defaultProfile === 'cake_dessert'
            ? 'portions'
            : 'g',
      pickupPrice: price,
      deliveryPrice: price,
      currency: config.currency,
      inStock: true,
      promotionActive: false,
      sourceName: `Manual check at ${selectedPlace.name}`,
      sourceType: 'manual_user',
      verificationStatus: 'user_provided',
      lastVerifiedAt: new Date().toISOString(),
    };
    onQuickAddBranchQuote(quote);
    setQpName('');
    setQpPrice('');
  }

  // Project lat/lng onto SVG proximity radar (fallback interactive map)
  function projectToRadar(loc: Coordinates): { x: number; y: number } {
    const metersPerLat = 111320;
    const metersPerLng = 111320 * Math.cos((center.lat * Math.PI) / 180);
    const dx = (loc.lng - center.lng) * metersPerLng;
    const dy = (loc.lat - center.lat) * metersPerLat;
    const scale = 128 / Math.max(radiusMeters, 500);
    const x = Math.max(18, Math.min(302, 160 + dx * scale));
    const y = Math.max(18, Math.min(302, 160 - dy * scale));
    return { x, y };
  }

  const activeProducts = products.filter((p) => !p.isAlternativeOnly);

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Nearby Stores &amp; Map Discovery</h1>
          <p className="page-subtitle">
            Discover nearby Mexican retailers and restaurants, link branches to
            real price comparisons, and plan an efficient shopping route.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setShowAddBranch((v) => !v)}
          >
            <Plus size={14} /> Add Local Branch
          </button>
          <button
            id="nearby-sample-pins-btn"
            type="button"
            className="btn btn-secondary"
            onClick={handleLoadSamplePins}
          >
            <MapPin size={14} /> Load Sample Nearby Pins
          </button>
        </div>
      </div>

      {/* Google Maps Platform Status Banner */}
      <div
        className={`alert ${mapsStatus?.serverPlacesConfigured ? 'alert-ok' : 'alert-info'}`}
      >
        <Compass size={17} style={{ flexShrink: 0, marginTop: 2 }} />
        <div style={{ flex: 1 }}>
          <strong>
            {mapsStatus?.serverPlacesConfigured
              ? 'Google Maps Platform Active'
              : 'Graceful Fallback Mode (Google Maps API Keys Optional)'}
          </strong>{' '}
          —{' '}
          {mapsStatus?.notice ??
            'Google Maps provides establishment discovery, NOT product pricing. All product prices come from independent verified feeds or manual branch entries.'}
          {mapsStatus && (
            <div style={{ fontSize: 12, marginTop: 3, opacity: 0.85 }} className="mono">
              Session API calls — Places: {mapsStatus.usageCounters.nearbySearch} ·
              Geocode: {mapsStatus.usageCounters.geocode} · Routes:{' '}
              {mapsStatus.usageCounters.routes} · Cache hits:{' '}
              {mapsStatus.usageCounters.cacheHits}
            </div>
          )}
        </div>
      </div>

      {/* Location Search, Radius & Category Filters */}
      <div className="card">
        <form onSubmit={handleGeocodeSearch} className="form-grid" style={{ alignItems: 'end' }}>
          <div className="field" style={{ gridColumn: 'span 2' }}>
            <label htmlFor="nearby-search-input">
              City, Postal Code (CP), or Street Address
            </label>
            <input
              id="nearby-search-input"
              className="input"
              placeholder="e.g. Ciudad de México 06600, Guadalajara, Monterrey..."
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="nearby-radius">
              Search Radius: <strong className="mono">{formatDistance(radiusMeters)}</strong>
            </label>
            <input
              id="nearby-radius"
              type="range"
              min={500}
              max={10000}
              step={500}
              value={radiusMeters}
              onChange={(e) => setRadiusMeters(Number(e.target.value))}
            />
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              id="nearby-search-btn"
              type="submit"
              className="btn btn-primary"
              disabled={isSearching}
              style={{ flex: 1 }}
            >
              <Search size={14} /> {isSearching ? 'Searching...' : 'Search'}
            </button>
            <button
              id="nearby-geolocate-btn"
              type="button"
              className="btn btn-secondary"
              onClick={handleUseMyLocation}
              title="Use current device location (optional)"
            >
              <Navigation size={14} />
            </button>
          </div>
        </form>

        <div className="divider" />

        <div className="chip-group">
          {ALL_CATEGORIES.map((cat) => {
            const active = selectedCategories.includes(cat);
            return (
              <button
                key={cat}
                type="button"
                className={`chip ${active ? 'active' : ''}`}
                onClick={() =>
                  setSelectedCategories((prev) =>
                    prev.includes(cat)
                      ? prev.length > 1
                        ? prev.filter((c) => c !== cat)
                        : prev
                      : [...prev, cat],
                  )
                }
              >
                {NEARBY_CATEGORY_LABELS[cat]}
              </button>
            );
          })}
        </div>

        {statusMessage && (
          <p style={{ fontSize: 12.5, color: 'var(--ink-secondary)', marginTop: 10 }}>
            {statusMessage}
          </p>
        )}

        {showAddBranch && (
          <form
            onSubmit={handleAddManualBranch}
            className="form-grid"
            style={{
              marginTop: 14,
              paddingTop: 14,
              borderTop: '1px solid var(--border-subtle)',
              alignItems: 'end',
            }}
          >
            <div className="field">
              <label htmlFor="mb-name">Branch Name *</label>
              <input
                id="mb-name"
                className="input"
                required
                placeholder="e.g. OXXO Reforma, Little Caesars Sur"
                value={mbName}
                onChange={(e) => setMbName(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="mb-addr">Address</label>
              <input
                id="mb-addr"
                className="input"
                placeholder="Street & neighborhood"
                value={mbAddress}
                onChange={(e) => setMbAddress(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="mb-cat">Type</label>
              <select
                id="mb-cat"
                className="select"
                value={mbCategory}
                onChange={(e) => setMbCategory(e.target.value as NearbyPlaceCategory)}
              >
                {ALL_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {NEARBY_CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="mb-dist">Approx Distance (km)</label>
              <input
                id="mb-dist"
                className="input mono"
                type="number"
                min={0.1}
                step={0.1}
                value={mbDistKm}
                onChange={(e) => setMbDistKm(e.target.value)}
              />
            </div>
            <button type="submit" className="btn btn-primary">
              Add Branch Pin
            </button>
          </form>
        )}
      </div>

      {/* Main Split: Interactive Map + Selected Branch Inspector */}
      <div className="grid-2">
        {/* Interactive Map Card */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="card-header" style={{ marginBottom: 0 }}>
            <div>
              <h2 className="card-title">
                <MapPin size={16} />
                {mapsJsReady ? 'Interactive Google Map' : 'Nearby Establishments Radar Map'}
              </h2>
              <p className="card-description">
                Center: {location.city || 'Selected Point'} ({center.lat.toFixed(3)},{' '}
                {center.lng.toFixed(3)}) · {visiblePlaces.length} establishment
                {visiblePlaces.length === 1 ? '' : 's'} shown
              </p>
            </div>
          </div>

          {mapsJsReady ? (
            <div
              ref={mapContainerRef}
              style={{
                width: '100%',
                height: 340,
                borderRadius: 10,
                border: '1px solid var(--border-subtle)',
              }}
            />
          ) : (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                background: 'var(--bg-surface-subtle)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 10,
                padding: 12,
              }}
            >
              <svg
                viewBox="0 0 320 320"
                style={{ width: '100%', maxWidth: 320, height: 'auto' }}
                role="img"
                aria-label="Interactive proximity radar map of nearby stores"
              >
                <circle cx="160" cy="160" r="128" fill="#ffffff" stroke="#d3cbbd" strokeWidth="1.2" />
                <circle cx="160" cy="160" r="85" fill="none" stroke="#e6e1d8" strokeDasharray="4 4" />
                <circle cx="160" cy="160" r="42" fill="none" stroke="#e6e1d8" strokeDasharray="4 4" />
                <line x1="160" y1="24" x2="160" y2="296" stroke="#ece7de" />
                <line x1="24" y1="160" x2="296" y2="160" stroke="#ece7de" />
                <text x="160" y="18" textAnchor="middle" fontSize="10" fill="#727e87">N</text>
                <text x="306" y="164" textAnchor="middle" fontSize="10" fill="#727e87">E</text>
                <text x="160" y="314" textAnchor="middle" fontSize="10" fill="#727e87">S</text>
                <text x="14" y="164" textAnchor="middle" fontSize="10" fill="#727e87">W</text>

                {/* Active route polyline */}
                {routeResult && routeResult.stops.length > 0 && (
                  <polyline
                    fill="none"
                    stroke="#285a8a"
                    strokeWidth="2.2"
                    strokeDasharray="5 3"
                    points={[
                      '160,160',
                      ...routeResult.stops.map((s) => {
                        const pt = projectToRadar(s.location);
                        return `${pt.x},${pt.y}`;
                      }),
                    ].join(' ')}
                  />
                )}

                {/* User Origin Pin */}
                <circle cx="160" cy="160" r="6" fill="#1a2126" stroke="#fff" strokeWidth="2" />

                {/* Nearby Establishment Pins */}
                {visiblePlaces.map((place) => {
                  const pt = projectToRadar(place.location);
                  const isSel = selectedPlace?.placeId === place.placeId;
                  const isExcl = preferences[place.placeId] === 'excluded';
                  const color = isExcl
                    ? '#9ea9b2'
                    : CATEGORY_COLORS[place.placeCategory];
                  return (
                    <g
                      key={place.placeId}
                      style={{ cursor: 'pointer' }}
                      onClick={() => setSelectedPlaceId(place.placeId)}
                    >
                      {isSel && (
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r="13"
                          fill={color}
                          fillOpacity="0.22"
                        />
                      )}
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={isSel ? 8 : 6.5}
                        fill={color}
                        stroke="#ffffff"
                        strokeWidth="2"
                      />
                      <title>
                        {place.name} ({formatDistance(place.distanceMeters)})
                      </title>
                    </g>
                  );
                })}
              </svg>
              <div
                style={{
                  fontSize: 11.5,
                  color: 'var(--ink-muted)',
                  marginTop: 6,
                  textAlign: 'center',
                }}
              >
                Click any pin to inspect branch details &amp; price comparisons · Outer ring ={' '}
                {formatDistance(radiusMeters)}
              </div>
            </div>
          )}
        </div>

        {/* Selected Establishment Detail & Price Comparison Connection */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {!selectedPlace ? (
            <div className="empty-state" style={{ margin: 'auto' }}>
              <Store size={24} color="var(--ink-muted)" />
              <h3>Select an establishment</h3>
              <p style={{ fontSize: 13.5 }}>
                Search nearby places, add a local branch, or load sample pins to
                connect branches to the Price Comparison Engine.
              </p>
            </div>
          ) : (
            <>
              <div className="rec-header">
                <div>
                  <h2 className="card-title">{selectedPlace.name}</h2>
                  <p style={{ fontSize: 13, color: 'var(--ink-secondary)', marginTop: 3 }}>
                    {selectedPlace.address}
                  </p>
                </div>
                <span className="badge badge-info mono">
                  {formatDistance(selectedPlace.distanceMeters)}
                </span>
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <span className="badge badge-neutral">
                  {NEARBY_CATEGORY_LABELS[selectedPlace.placeCategory]}
                </span>
                {selectedPlace.rating !== undefined && (
                  <span className="badge badge-warn">
                    <Star size={11} /> {selectedPlace.rating.toFixed(1)} (
                    {selectedPlace.userRatingCount ?? 0})
                  </span>
                )}
                {selectedPlace.openNow !== undefined && (
                  <span
                    className={`badge ${selectedPlace.openNow ? 'badge-ok' : 'badge-danger'}`}
                  >
                    <Clock size={11} /> {selectedPlace.openNow ? 'Open now' : 'Closed'}
                  </span>
                )}
                {selectedPlace.phoneNumber && (
                  <span className="badge badge-neutral">
                    <Phone size={11} /> {selectedPlace.phoneNumber}
                  </span>
                )}
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`btn btn-sm ${
                    preferences[selectedPlace.placeId] === 'preferred'
                      ? 'btn-primary'
                      : 'btn-secondary'
                  }`}
                  onClick={() =>
                    onChangePreference(
                      selectedPlace.placeId,
                      preferences[selectedPlace.placeId] === 'preferred'
                        ? 'neutral'
                        : 'preferred',
                    )
                  }
                >
                  <Star size={13} />
                  {preferences[selectedPlace.placeId] === 'preferred'
                    ? 'Preferred Store'
                    : 'Mark Preferred'}
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${
                    preferences[selectedPlace.placeId] === 'excluded'
                      ? 'btn-danger-ghost'
                      : 'btn-secondary'
                  }`}
                  onClick={() =>
                    onChangePreference(
                      selectedPlace.placeId,
                      preferences[selectedPlace.placeId] === 'excluded'
                        ? 'neutral'
                        : 'excluded',
                    )
                  }
                >
                  <Ban size={13} />
                  {preferences[selectedPlace.placeId] === 'excluded'
                    ? 'Excluded'
                    : 'Exclude Store'}
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${
                    routeIds.includes(selectedPlace.placeId)
                      ? 'btn-primary'
                      : 'btn-secondary'
                  }`}
                  onClick={() => toggleRouteStop(selectedPlace.placeId)}
                >
                  <Route size={13} />
                  {routeIds.includes(selectedPlace.placeId)
                    ? 'In Route'
                    : 'Add to Route'}
                </button>
                <a
                  href={selectedPlace.googleMapsUri}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-sm btn-secondary"
                  style={{ textDecoration: 'none' }}
                >
                  <ExternalLink size={13} /> Directions
                </a>
              </div>

              <div className="divider" style={{ margin: '4px 0' }} />

              {/* Price Comparison Integration Panel */}
              <div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: 6,
                  }}
                >
                  <strong style={{ fontSize: 13.5 }}>
                    Price Comparison Integration
                  </strong>
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={onNavigateToStores}
                  >
                    Open Full Comparator →
                  </button>
                </div>
                <p style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                  {branchPricing?.adapterMessage ??
                    'Google Maps provides discovery only — product prices come from independent verified feeds or your branch entries.'}
                </p>

                {branchPricing && branchPricing.quotes.length > 0 && (
                  <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {branchPricing.quotes.slice(0, 4).map((q) => (
                      <div
                        key={q.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '6px 9px',
                          borderRadius: 7,
                          background: 'var(--bg-surface-subtle)',
                          fontSize: 12.5,
                        }}
                      >
                        <div>
                          <strong>{q.productName}</strong> ({q.packageSize} {q.packageUnit})
                          <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                            {q.verificationStatus} · Checked{' '}
                            {new Date(q.lastVerifiedAt).toLocaleDateString()}
                          </div>
                        </div>
                        <span className="mono" style={{ fontWeight: 700 }}>
                          {q.pickupPrice !== null
                            ? formatCurrency(q.pickupPrice, config.currency)
                            : '—'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Record real branch price directly from selected pin */}
                <form
                  onSubmit={handleQuickQuoteSubmit}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1.5fr 0.8fr 0.8fr auto',
                    gap: 6,
                    marginTop: 10,
                  }}
                >
                  <input
                    className="input"
                    style={{ padding: '6px 8px', fontSize: 12.5 }}
                    placeholder="Record real branch item..."
                    value={qpName}
                    onChange={(e) => setQpName(e.target.value)}
                  />
                  <input
                    className="input mono"
                    style={{ padding: '6px 8px', fontSize: 12.5 }}
                    type="number"
                    min={1}
                    placeholder="Size"
                    value={qpSize}
                    onChange={(e) => setQpSize(e.target.value)}
                  />
                  <input
                    className="input mono"
                    style={{ padding: '6px 8px', fontSize: 12.5 }}
                    type="number"
                    min={0}
                    step="0.01"
                    placeholder="Price"
                    value={qpPrice}
                    onChange={(e) => setQpPrice(e.target.value)}
                  />
                  <button type="submit" className="btn btn-sm btn-primary">
                    <Tag size={12} /> Save
                  </button>
                </form>
              </div>

              {/* Matching Shopping List Products */}
              {activeProducts.length > 0 && (
                <div>
                  <strong style={{ fontSize: 13 }}>
                    Matching Items from Your Shopping List:
                  </strong>
                  <div className="chip-group" style={{ marginTop: 6 }}>
                    {getMatchingShoppingProductsForPlace(selectedPlace, products).map(
                      (p) => (
                        <span key={p.id} className="badge badge-ok">
                          {p.name} ({p.packagesCount} pkg)
                        </span>
                      ),
                    )}
                    {getMatchingShoppingProductsForPlace(selectedPlace, products)
                      .length === 0 && (
                      <span style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                        None of your current shopping list items match this store type.
                      </span>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Shopping Planner → Nearby Store Sync Summary */}
      {activeProducts.length > 0 && visiblePlaces.length > 0 && (
        <div className="card">
          <div className="card-header" style={{ marginBottom: 10 }}>
            <div>
              <h2 className="card-title">
                Shopping List ↔ Nearby Stores Synchronization
              </h2>
              <p className="card-description">
                Shows closest non-excluded establishments that sell each item in
                your party plan (preferred stores ranked first).
              </p>
            </div>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Planned Item</th>
                  <th>Qty</th>
                  <th>Closest Nearby Matches</th>
                </tr>
              </thead>
              <tbody>
                {activeProducts.map((item) => {
                  const matches = findNearbyPlacesForProduct(
                    item,
                    visiblePlaces,
                    preferences,
                  ).slice(0, 3);
                  return (
                    <tr key={item.id}>
                      <td>
                        <strong>{item.name}</strong>
                      </td>
                      <td className="mono">{item.packagesCount} pkg</td>
                      <td>
                        <div className="chip-group">
                          {matches.length > 0 ? (
                            matches.map((m) => (
                              <button
                                key={m.placeId}
                                type="button"
                                className="chip"
                                onClick={() => setSelectedPlaceId(m.placeId)}
                              >
                                {preferences[m.placeId] === 'preferred' ? '★ ' : ''}
                                {m.name} ({formatDistance(m.distanceMeters)})
                              </button>
                            ))
                          ) : (
                            <span style={{ color: 'var(--ink-muted)', fontSize: 12.5 }}>
                              No nearby match within {formatDistance(radiusMeters)}
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Multi-Stop Shopping Route Optimizer */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              <Route size={17} />
              Shopping Route Optimizer ({routeIds.length} stop
              {routeIds.length === 1 ? '' : 's'} selected)
            </h2>
            <p className="card-description">
              Uses Google Routes API when configured (or Haversine city driving
              estimate fallback) to order stops and weigh convenience vs.
              single-store shopping.
            </p>
          </div>
          <button
            id="nearby-calc-route-btn"
            type="button"
            className="btn btn-primary"
            disabled={routeIds.length === 0}
            onClick={() => void handleComputeRoute()}
          >
            <Route size={14} /> Calculate Optimal Route
          </button>
        </div>

        {routeResult && routeResult.stops.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="alert alert-ok">
              <div style={{ flex: 1 }}>
                <strong>{routeResult.convenienceSummary}</strong>
                <div style={{ fontSize: 12, marginTop: 3 }}>
                  Source:{' '}
                  {routeResult.source === 'google_routes_api'
                    ? 'Google Routes API'
                    : 'Local Haversine Estimate'}{' '}
                  · Total: {formatDistance(routeResult.totalDistanceMeters)} ·{' '}
                  {formatDuration(routeResult.totalDurationSeconds)}
                </div>
              </div>
              <a
                href={routeResult.navigationUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-sm btn-primary"
                style={{ textDecoration: 'none' }}
              >
                <ExternalLink size={13} /> Open Route in Google Maps
              </a>
            </div>

            <div className="grid-3">
              {routeResult.stops.map((stop) => (
                <div className="rec-item" key={stop.placeId}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <strong>
                      Stop {stop.order}: {stop.name}
                    </strong>
                    <span className="badge badge-neutral mono">
                      {formatDistance(stop.legDistanceMeters)} ·{' '}
                      {formatDuration(stop.legDurationSeconds)}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                    {stop.address}
                  </div>
                  {stop.itemsToBuy.length > 0 && (
                    <div style={{ fontSize: 12 }}>
                      <strong>Items:</strong> {stop.itemsToBuy.join(', ')}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p style={{ fontSize: 13.5, color: 'var(--ink-secondary)' }}>
            Toggle &quot;Add to Route&quot; on nearby establishments below, then
            click <strong>Calculate Optimal Route</strong>.
          </p>
        )}
      </div>

      {/* Full Nearby Businesses List */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              Nearby Establishments List ({visiblePlaces.length})
            </h2>
            <p className="card-description">
              Click any store to inspect prices, toggle preferred/excluded
              status, or add it to your shopping route.
            </p>
          </div>
        </div>

        {visiblePlaces.length === 0 ? (
          <div className="empty-state" style={{ padding: '20px 12px' }}>
            <p>
              No nearby establishments loaded yet. Search your city/postal code,
              add a local branch manually, or click{' '}
              <strong>Load Sample Nearby Pins</strong>.
            </p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Establishment</th>
                  <th>Category</th>
                  <th className="num-col">Distance</th>
                  <th>Price Link</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {visiblePlaces.map((place) => {
                  const pref = preferences[place.placeId] ?? 'neutral';
                  const inRoute = routeIds.includes(place.placeId);
                  const quoteCount = place.matchedEstablishmentId
                    ? quotes.filter(
                        (q) => q.establishmentId === place.matchedEstablishmentId,
                      ).length
                    : 0;
                  return (
                    <tr
                      key={place.placeId}
                      style={{
                        cursor: 'pointer',
                        background:
                          selectedPlace?.placeId === place.placeId
                            ? 'var(--accent-primary-soft)'
                            : undefined,
                        opacity: pref === 'excluded' ? 0.55 : 1,
                      }}
                      onClick={() => setSelectedPlaceId(place.placeId)}
                    >
                      <td>
                        <strong>
                          {pref === 'preferred' ? '★ ' : ''}
                          {place.name}
                        </strong>
                        <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                          {place.address}
                        </div>
                      </td>
                      <td>{NEARBY_CATEGORY_LABELS[place.placeCategory]}</td>
                      <td className="num-col">
                        {formatDistance(place.distanceMeters)}
                      </td>
                      <td>
                        {place.matchedEstablishmentId ? (
                          <span className="badge badge-ok">
                            {place.matchedEstablishmentName}
                            {quoteCount > 0 ? ` (${quoteCount} quotes)` : ''}
                          </span>
                        ) : (
                          <span className="badge badge-neutral">Manual prices</span>
                        )}
                      </td>
                      <td>
                        {place.rating ? `★ ${place.rating.toFixed(1)}` : '—'}
                        {place.openNow !== undefined && (
                          <span style={{ marginLeft: 6, fontSize: 12 }}>
                            {place.openNow ? 'Open' : 'Closed'}
                          </span>
                        )}
                      </td>
                      <td
                        style={{ textAlign: 'right', whiteSpace: 'nowrap' }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          className={`btn btn-sm ${inRoute ? 'btn-primary' : 'btn-secondary'}`}
                          style={{ marginRight: 4 }}
                          onClick={() => toggleRouteStop(place.placeId)}
                        >
                          {inRoute ? 'In Route' : '+ Route'}
                        </button>
                        <a
                          href={place.googleMapsUri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-sm btn-ghost"
                          style={{ textDecoration: 'none' }}
                        >
                          Directions
                        </a>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
