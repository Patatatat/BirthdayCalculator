import {
  DEFAULT_ESTABLISHMENTS,
  type AdapterHealthStatus,
  type StoreBundleQuote,
  type StoreProductQuote,
} from '../../../shared/index.ts';
import { listStoreBundles, listStoreQuotes } from '../../db.ts';
import type { AdapterSearchParams, AdapterSearchResult, StoreAdapter } from '../types.ts';

/**
 * Priority 1 Pizza Restaurant Adapter: Domino's Pizza Mexico.
 * Supports an authorized branch menu & promo bundle API via DOMINOS_MX_API_URL
 * (and optional DOMINOS_MX_API_KEY). Never fabricates live menu prices or bypasses
 * website protections; merges user-recorded local branch quotes and bundles from SQLite.
 */
export function createDominosMxAdapter(): StoreAdapter {
  const baseInfo = DEFAULT_ESTABLISHMENTS.find((e) => e.id === 'dominos-mx')!;

  function getStatus(): { status: AdapterHealthStatus; message: string } {
    if (process.env.DOMINOS_MX_API_URL?.trim()) {
      return {
        status: 'configured_external',
        message: "Authorized Domino's MX menu API configured.",
      };
    }
    return {
      status: 'manual_only',
      message:
        "Live Domino's MX API not configured (set DOMINOS_MX_API_URL). Using your local branch quotes & combos.",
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

      const apiUrl = process.env.DOMINOS_MX_API_URL?.trim();
      if (!apiUrl) {
        return {
          establishmentId: baseInfo.id,
          establishmentName: baseInfo.name,
          status: 'manual_only',
          message:
            "Automated Domino's MX retrieval is not configured. Showing local branch menu quotes & bundles.",
          quotes: localQuotes,
          bundles: localBundles,
          retrievedAt: now,
        };
      }

      try {
        const url = new URL(apiUrl);
        if (params.location.postalCode) {
          url.searchParams.set('postalCode', params.location.postalCode);
        }
        if (params.location.city) {
          url.searchParams.set('city', params.location.city);
        }

        const headers: Record<string, string> = { Accept: 'application/json' };
        if (process.env.DOMINOS_MX_API_KEY?.trim()) {
          headers.Authorization = `Bearer ${process.env.DOMINOS_MX_API_KEY.trim()}`;
        }

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        const res = await fetch(url, { headers, signal: controller.signal });
        clearTimeout(timer);

        if (!res.ok) throw new Error(`HTTP ${res.status}`);

        const payload = (await res.json()) as {
          branchName?: string;
          items?: Array<{
            id?: string;
            name: string;
            slices?: number;
            pickupPrice?: number;
            deliveryPrice?: number;
            promotionText?: string;
          }>;
          bundles?: StoreBundleQuote[];
        };

        const branchName =
          payload.branchName ||
          `Domino's ${params.location.city || 'Local'} (CP ${params.location.postalCode || 'N/A'})`;

        const liveQuotes: StoreProductQuote[] = (payload.items ?? []).map(
          (item, idx) => ({
            id: `dominos-live-${item.id ?? idx}`,
            establishmentId: baseInfo.id,
            establishmentName: baseInfo.name,
            branchName,
            city: params.location.city,
            postalCode: params.location.postalCode,
            productName: item.name,
            brand: "Domino's Pizza",
            category: 'food',
            servingProfile: 'pizza',
            packageSize: item.slices ?? 8,
            packageUnit: 'slices',
            pickupPrice: item.pickupPrice ?? null,
            deliveryPrice: item.deliveryPrice ?? item.pickupPrice ?? null,
            currency: 'MXN',
            inStock: true,
            promotionActive: Boolean(item.promotionText),
            promotionText: item.promotionText,
            sourceName: "Domino's MX Authorized API",
            sourceType: 'authorized_integration',
            verificationStatus: 'verified',
            lastVerifiedAt: now,
          }),
        );

        const liveBundles: StoreBundleQuote[] = (payload.bundles ?? []).map(
          (b, idx) => ({
            ...b,
            id: b.id || `dominos-bundle-live-${idx}`,
            establishmentId: baseInfo.id,
            establishmentName: baseInfo.name,
            branchName: b.branchName || branchName,
            sourceName: "Domino's MX Authorized API",
            sourceType: 'authorized_integration',
            verificationStatus: 'verified',
            lastVerifiedAt: now,
          }),
        );

        return {
          establishmentId: baseInfo.id,
          establishmentName: baseInfo.name,
          status: 'live_available',
          message: `Retrieved ${liveQuotes.length} item(s) and ${liveBundles.length} bundle(s) from Domino's MX API.`,
          quotes: [...liveQuotes, ...localQuotes],
          bundles: [...liveBundles, ...localBundles],
          retrievedAt: now,
        };
      } catch (err) {
        return {
          establishmentId: baseInfo.id,
          establishmentName: baseInfo.name,
          status: 'unavailable',
          message: `Domino's live API unavailable (${err instanceof Error ? err.message : 'network error'}). Showing local branch quotes & bundles.`,
          quotes: localQuotes,
          bundles: localBundles,
          retrievedAt: now,
        };
      }
    },
  };
}
