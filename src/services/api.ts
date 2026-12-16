import type {
  AssistantAction,
  BranchPriceMatch,
  ChatMessage,
  Coordinates,
  EstablishmentInfo,
  MapsPlatformStatus,
  NearbyPlace,
  NearbyPlaceCategory,
  PartyConfig,
  ProductItem,
  SavedParty,
  ServingAssumptionsConfig,
  ShoppingRouteResult,
  StoreBundleQuote,
  StoreFeePolicy,
  StoreProductQuote,
  UserLocation,
} from '../../shared/index.ts';

export interface HealthStatus {
  status: string;
  ai: {
    configured: boolean;
    provider: string;
    model: string;
  };
  establishmentsCount?: number;
}

export interface ChatApiResponse {
  reply: string;
  mode: 'llm' | 'local_engine';
  provider: string;
  actions: AssistantAction[];
}

const API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ||
  '/api';

export const IS_STATIC_ONLY =
  import.meta.env.VITE_STATIC_ONLY === 'true' &&
  !(import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  if (IS_STATIC_ONLY) {
    throw new Error('Static PWA mode');
  }
  const res = await fetch(`${API_BASE}${url}`, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(errBody.error || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export async function fetchHealth(): Promise<HealthStatus> {
  return requestJson<HealthStatus>('/health');
}

export async function fetchSavedParties(): Promise<SavedParty[]> {
  const data = await requestJson<{ parties: SavedParty[] }>('/parties');
  return data.parties;
}

export async function savePartyToServer(party: SavedParty): Promise<SavedParty> {
  const data = await requestJson<{ party: SavedParty }>(
    `/parties/${encodeURIComponent(party.id)}`,
    {
      method: 'PUT',
      body: JSON.stringify(party),
    },
  );
  return data.party;
}

export async function deletePartyFromServer(id: string): Promise<void> {
  await requestJson<{ deleted: boolean }>(`/parties/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function sendAssistantMessage(params: {
  message: string;
  config: PartyConfig;
  products: ProductItem[];
  assumptions: ServingAssumptionsConfig;
  history: ChatMessage[];
}): Promise<ChatApiResponse> {
  return requestJson<ChatApiResponse>('/ai/chat', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function fetchStoreDirectory(): Promise<{
  establishments: EstablishmentInfo[];
  feePolicies: StoreFeePolicy[];
}> {
  return requestJson('/stores');
}

export async function fetchStoreQuotes(postalCode?: string): Promise<StoreProductQuote[]> {
  const q = postalCode ? `?postalCode=${encodeURIComponent(postalCode)}` : '';
  const data = await requestJson<{ quotes: StoreProductQuote[] }>(`/stores/quotes${q}`);
  return data.quotes;
}

export async function saveStoreQuoteToServer(
  quote: StoreProductQuote,
): Promise<StoreProductQuote> {
  const data = await requestJson<{ quote: StoreProductQuote }>('/stores/quotes', {
    method: 'POST',
    body: JSON.stringify(quote),
  });
  return data.quote;
}

export async function deleteStoreQuoteFromServer(id: string): Promise<void> {
  await requestJson(`/stores/quotes/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function fetchStoreBundles(postalCode?: string): Promise<StoreBundleQuote[]> {
  const q = postalCode ? `?postalCode=${encodeURIComponent(postalCode)}` : '';
  const data = await requestJson<{ bundles: StoreBundleQuote[] }>(`/stores/bundles${q}`);
  return data.bundles;
}

export async function saveStoreBundleToServer(
  bundle: StoreBundleQuote,
): Promise<StoreBundleQuote> {
  const data = await requestJson<{ bundle: StoreBundleQuote }>('/stores/bundles', {
    method: 'POST',
    body: JSON.stringify(bundle),
  });
  return data.bundle;
}

export async function deleteStoreBundleFromServer(id: string): Promise<void> {
  await requestJson(`/stores/bundles/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function saveStoreFeePolicyToServer(
  policy: StoreFeePolicy,
): Promise<StoreFeePolicy> {
  const data = await requestJson<{ policy: StoreFeePolicy }>(
    `/stores/fees/${encodeURIComponent(policy.establishmentId)}`,
    {
      method: 'PUT',
      body: JSON.stringify(policy),
    },
  );
  return data.policy;
}

export async function fetchMapsStatus(): Promise<MapsPlatformStatus> {
  return requestJson<MapsPlatformStatus>('/maps/status');
}

export async function geocodeLocationApi(query: string): Promise<{
  formattedAddress: string;
  city: string;
  postalCode: string;
  location: Coordinates;
  source: 'google_geocoding' | 'fallback_city';
}> {
  return requestJson('/maps/geocode', {
    method: 'POST',
    body: JSON.stringify({ query }),
  });
}

export async function searchNearbyPlacesApi(params: {
  location: Coordinates;
  radiusMeters: number;
  categories: NearbyPlaceCategory[];
}): Promise<{
  places: NearbyPlace[];
  source: 'google_places' | 'unavailable';
  message: string;
}> {
  return requestJson('/maps/nearby', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function fetchBranchPricingApi(params: {
  place: NearbyPlace;
  location: UserLocation;
  products: ProductItem[];
}): Promise<BranchPriceMatch> {
  return requestJson<BranchPriceMatch>('/maps/branch-pricing', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function computeShoppingRouteApi(params: {
  origin: Coordinates;
  stops: Array<{ place: NearbyPlace; itemsToBuy: string[] }>;
  savingsVsSingleStore?: number;
  currency?: string;
}): Promise<{ route: ShoppingRouteResult }> {
  return requestJson('/maps/route', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}
