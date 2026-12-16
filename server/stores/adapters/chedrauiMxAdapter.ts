import {
  DEFAULT_ESTABLISHMENTS,
  inferServingProfile,
  type AdapterHealthStatus,
  type PackageUnit,
  type ProductCategory,
  type StoreProductQuote,
} from '../../../shared/index.ts';
import { listStoreBundles, listStoreQuotes } from '../../db.ts';
import type { AdapterSearchParams, AdapterSearchResult, StoreAdapter } from '../types.ts';

/**
 * Parses common Mexican supermarket weight/volume descriptors in product names
 * (e.g., "400 g", "2.5 L", "600 ml", "1 kg", "25 pzas") so package sizes are normalized.
 */
export function parsePackageSizeFromText(text: string): {
  size: number;
  unit: PackageUnit;
} {
  const lower = text.toLowerCase();
  const kg = lower.match(/(\d+(?:\.\d+)?)\s*kg\b/);
  if (kg) return { size: Number(kg[1]), unit: 'kg' };

  const grams = lower.match(/(\d+(?:\.\d+)?)\s*(?:g|gr|grs)\b/);
  if (grams) return { size: Number(grams[1]), unit: 'g' };

  const liters = lower.match(/(\d+(?:\.\d+)?)\s*(?:l|lt|lts|litros?)\b/);
  if (liters) return { size: Number(liters[1]), unit: 'L' };

  const ml = lower.match(/(\d+(?:\.\d+)?)\s*ml\b/);
  if (ml) return { size: Number(ml[1]), unit: 'ml' };

  const pcs = lower.match(/(\d+)\s*(?:pzas?|piezas?|pcs?|vasos?|platos?|servilletas?)\b/);
  if (pcs) return { size: Number(pcs[1]), unit: 'pieces' };

  return { size: 1, unit: 'servings' };
}

/**
 * Priority 1 Supermarket Adapter: Chedraui MX.
 * Supports an authorized VTEX-compatible JSON catalog endpoint configured via
 * CHEDRAUI_API_URL (and optional CHEDRAUI_API_KEY). Never bypasses CAPTCHAs or WAFs;
 * gracefully falls back to user-recorded local branch quotes stored in SQLite.
 */
export function createChedrauiMxAdapter(): StoreAdapter {
  const baseInfo = DEFAULT_ESTABLISHMENTS.find((e) => e.id === 'chedraui-mx')!;

  function getStatus(): { status: AdapterHealthStatus; message: string } {
    const apiUrl = process.env.CHEDRAUI_API_URL?.trim();
    if (apiUrl) {
      return {
        status: 'configured_external',
        message: 'Authorized Chedraui catalog API configured.',
      };
    }
    return {
      status: 'manual_only',
      message:
        'Live Chedraui API not configured (set CHEDRAUI_API_URL). Using your verified local branch quotes.',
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

      const apiUrl = process.env.CHEDRAUI_API_URL?.trim();
      if (!apiUrl) {
        return {
          establishmentId: baseInfo.id,
          establishmentName: baseInfo.name,
          status: 'manual_only',
          message:
            'Automated Chedraui retrieval is not configured. Showing local branch quotes; add manual branch prices anytime.',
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
        if (process.env.CHEDRAUI_API_KEY?.trim()) {
          headers.Authorization = `Bearer ${process.env.CHEDRAUI_API_KEY.trim()}`;
        }

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        const res = await fetch(url, { headers, signal: controller.signal });
        clearTimeout(timer);

        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }

        const payload = (await res.json()) as {
          products?: Array<{
            id?: string;
            name?: string;
            brand?: string;
            category?: ProductCategory;
            price?: number;
            deliveryPrice?: number;
            inStock?: boolean;
            branchName?: string;
            promotionText?: string;
          }>;
        };

        const liveQuotes: StoreProductQuote[] = (payload.products ?? [])
          .filter((p) => p.name && typeof p.price === 'number')
          .map((p, idx) => {
            const parsed = parsePackageSizeFromText(p.name!);
            const category = p.category ?? 'snacks';
            return {
              id: `chedraui-live-${p.id ?? idx}`,
              establishmentId: baseInfo.id,
              establishmentName: baseInfo.name,
              branchName:
                p.branchName ||
                `Chedraui ${params.location.city || 'Local'} (CP ${params.location.postalCode || 'N/A'})`,
              city: params.location.city,
              postalCode: params.location.postalCode,
              productName: p.name!,
              brand: p.brand || '',
              category,
              servingProfile:
                params.servingProfile ?? inferServingProfile(p.name!, category),
              packageSize: parsed.size,
              packageUnit: parsed.unit,
              pickupPrice: p.price!,
              deliveryPrice: p.deliveryPrice ?? p.price!,
              currency: 'MXN',
              inStock: p.inStock ?? true,
              promotionActive: Boolean(p.promotionText),
              promotionText: p.promotionText,
              sourceName: 'Chedraui Authorized Catalog API',
              sourceType: 'authorized_integration',
              verificationStatus: 'verified',
              lastVerifiedAt: now,
            };
          });

        return {
          establishmentId: baseInfo.id,
          establishmentName: baseInfo.name,
          status: 'live_available',
          message: `Retrieved ${liveQuotes.length} verified product(s) from Chedraui API.`,
          quotes: [...liveQuotes, ...localQuotes],
          bundles: localBundles,
          retrievedAt: now,
        };
      } catch (err) {
        return {
          establishmentId: baseInfo.id,
          establishmentName: baseInfo.name,
          status: 'unavailable',
          message: `Chedraui live API unavailable (${err instanceof Error ? err.message : 'network error'}). Showing local branch quotes only.`,
          quotes: localQuotes,
          bundles: localBundles,
          retrievedAt: now,
        };
      }
    },
  };
}
