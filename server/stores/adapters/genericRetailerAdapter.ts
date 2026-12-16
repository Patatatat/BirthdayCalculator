import type {
  AdapterHealthStatus,
  EstablishmentInfo,
  StoreProductQuote,
} from '../../../shared/index.ts';
import { listStoreBundles, listStoreQuotes } from '../../db.ts';
import type { AdapterSearchParams, AdapterSearchResult, StoreAdapter } from '../types.ts';

/**
 * Modular adapter factory for additional Mexican retailers & restaurants
 * (Little Caesars, Pizza Hut, OXXO, 7-Eleven, Walmart, Soriana, Bodega Aurrera,
 * Local Bakery, or future custom establishments).
 * Supports optional env-configured authorized endpoint STORE_API_<ENV_KEY>_URL.
 */
export function createRetailerAdapter(
  baseInfo: EstablishmentInfo,
  envKey: string,
): StoreAdapter {
  const urlEnv = `STORE_API_${envKey}_URL`;
  const keyEnv = `STORE_API_${envKey}_KEY`;

  function getStatus(): { status: AdapterHealthStatus; message: string } {
    if (process.env[urlEnv]?.trim()) {
      return {
        status: 'configured_external',
        message: `Authorized ${baseInfo.name} API configured.`,
      };
    }
    return {
      status: 'manual_only',
      message: baseInfo.adapterMessage,
    };
  }

  return {
    get info() {
      const st = getStatus();
      return { ...baseInfo, adapterStatus: st.status, adapterMessage: st.message };
    },
    getStatus,
    async search(params: AdapterSearchParams): Promise<AdapterSearchResult> {
      const now = new Date().toISOString();
      const localQuotes = listStoreQuotes({
        establishmentId: baseInfo.id,
        postalCode: params.location.postalCode || undefined,
        servingProfile: params.servingProfile,
      });
      const localBundles = listStoreBundles({
        establishmentId: baseInfo.id,
        postalCode: params.location.postalCode || undefined,
      });

      const apiUrl = process.env[urlEnv]?.trim();
      if (!apiUrl) {
        return {
          establishmentId: baseInfo.id,
          establishmentName: baseInfo.name,
          status: 'manual_only',
          message: `${baseInfo.name}: automated feed not connected. Using local branch quotes (${localQuotes.length}) & bundles (${localBundles.length}).`,
          quotes: localQuotes,
          bundles: localBundles,
          retrievedAt: now,
        };
      }

      try {
        const url = new URL(apiUrl);
        if (params.query) url.searchParams.set('q', params.query);
        if (params.location.postalCode) {
          url.searchParams.set('postalCode', params.location.postalCode);
        }

        const headers: Record<string, string> = { Accept: 'application/json' };
        if (process.env[keyEnv]?.trim()) {
          headers.Authorization = `Bearer ${process.env[keyEnv]!.trim()}`;
        }

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        const res = await fetch(url, { headers, signal: controller.signal });
        clearTimeout(timer);

        if (!res.ok) throw new Error(`HTTP ${res.status}`);

        const data = (await res.json()) as { quotes?: StoreProductQuote[] };
        const liveQuotes = (data.quotes ?? []).map((q) => ({
          ...q,
          establishmentId: baseInfo.id,
          establishmentName: baseInfo.name,
          verificationStatus: 'verified' as const,
          lastVerifiedAt: now,
        }));

        return {
          establishmentId: baseInfo.id,
          establishmentName: baseInfo.name,
          status: 'live_available',
          message: `Retrieved ${liveQuotes.length} verified quote(s) from ${baseInfo.name}.`,
          quotes: [...liveQuotes, ...localQuotes],
          bundles: localBundles,
          retrievedAt: now,
        };
      } catch (err) {
        return {
          establishmentId: baseInfo.id,
          establishmentName: baseInfo.name,
          status: 'unavailable',
          message: `${baseInfo.name} live feed unavailable (${err instanceof Error ? err.message : 'network error'}). Showing local quotes only.`,
          quotes: localQuotes,
          bundles: localBundles,
          retrievedAt: now,
        };
      }
    },
  };
}
