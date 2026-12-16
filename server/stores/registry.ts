import {
  DEFAULT_ESTABLISHMENTS,
  type EstablishmentInfo,
  type ServingProfileKey,
  type StoreBundleQuote,
  type StoreProductQuote,
  type UserLocation,
} from '../../shared/index.ts';
import { createChedrauiMxAdapter } from './adapters/chedrauiMxAdapter.ts';
import { createDominosMxAdapter } from './adapters/dominosMxAdapter.ts';
import { createRetailerAdapter } from './adapters/genericRetailerAdapter.ts';
import type { AdapterSearchResult, StoreAdapter } from './types.ts';

const ENV_KEY_MAP: Record<string, string> = {
  'little-caesars-mx': 'LITTLE_CAESARS_MX',
  'pizza-hut-mx': 'PIZZA_HUT_MX',
  'oxxo-mx': 'OXXO_MX',
  'seven-eleven-mx': 'SEVEN_ELEVEN_MX',
  'walmart-mx': 'WALMART_MX',
  'soriana-mx': 'SORIANA_MX',
  'bodega-aurrera-mx': 'BODEGA_AURRERA_MX',
  'local-bakery-mx': 'LOCAL_BAKERY_MX',
};

const adapters = new Map<string, StoreAdapter>();

function initDefaultAdapters() {
  if (adapters.size > 0) return;

  // Priority 1 dedicated adapters (1 restaurant + 1 supermarket)
  const dominos = createDominosMxAdapter();
  const chedraui = createChedrauiMxAdapter();
  adapters.set(dominos.info.id, dominos);
  adapters.set(chedraui.info.id, chedraui);

  // Remaining Mexican establishments via modular adapter factory
  for (const est of DEFAULT_ESTABLISHMENTS) {
    if (adapters.has(est.id)) continue;
    const envKey = ENV_KEY_MAP[est.id] ?? est.id.toUpperCase().replace(/[^A-Z0-9]/g, '_');
    adapters.set(est.id, createRetailerAdapter(est, envKey));
  }
}

export function registerStoreAdapter(adapter: StoreAdapter): void {
  initDefaultAdapters();
  adapters.set(adapter.info.id, adapter);
}

export function listRegisteredEstablishments(): EstablishmentInfo[] {
  initDefaultAdapters();
  return Array.from(adapters.values()).map((a) => a.info);
}

/**
 * Queries all selected retailer adapters concurrently with strict fault isolation
 * (Promise.allSettled): if any retailer adapter fails or times out, all others still succeed.
 */
export async function searchAllStoreAdapters(params: {
  query?: string;
  servingProfile?: ServingProfileKey;
  location: UserLocation;
  establishmentIds?: string[];
}): Promise<{
  results: AdapterSearchResult[];
  quotes: StoreProductQuote[];
  bundles: StoreBundleQuote[];
}> {
  initDefaultAdapters();
  const selected = params.establishmentIds?.length
    ? params.establishmentIds
        .map((id) => adapters.get(id))
        .filter((a): a is StoreAdapter => Boolean(a))
    : Array.from(adapters.values());

  const settled = await Promise.allSettled(
    selected.map((adapter) =>
      adapter.search({
        query: params.query,
        servingProfile: params.servingProfile,
        location: params.location,
      }),
    ),
  );

  const results: AdapterSearchResult[] = [];
  const quotes: StoreProductQuote[] = [];
  const bundles: StoreBundleQuote[] = [];

  settled.forEach((outcome, idx) => {
    const adapter = selected[idx];
    if (outcome.status === 'fulfilled') {
      results.push(outcome.value);
      quotes.push(...outcome.value.quotes);
      bundles.push(...outcome.value.bundles);
    } else {
      results.push({
        establishmentId: adapter.info.id,
        establishmentName: adapter.info.name,
        status: 'unavailable',
        message: `Adapter error: ${outcome.reason instanceof Error ? outcome.reason.message : 'unavailable'}`,
        quotes: [],
        bundles: [],
        retrievedAt: new Date().toISOString(),
      });
    }
  });

  return { results, quotes, bundles };
}
