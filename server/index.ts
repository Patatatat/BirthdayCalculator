import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  createDefaultAssumptions,
  createDefaultLocation,
  createDefaultPartyConfig,
  getMatchingShoppingProductsForPlace,
  getProfilesServedByPlaceCategory,
  runFullCalculation,
  runStorePriceOptimization,
  type BranchPriceMatch,
  type Coordinates,
  type NearbyPlace,
  type NearbyPlaceCategory,
  type PartyConfig,
  type ProductItem,
  type SavedParty,
  type ServingAssumptionsConfig,
  type ServingProfileKey,
  type StoreBundleQuote,
  type StoreFeePolicy,
  type StoreProductQuote,
  type UserLocation,
} from '../shared/index.ts';
import { getAiProviderStatus, handleAssistantChat } from './ai/assistant.ts';
import {
  computeOptimizedShoppingRoute,
  fetchPlaceDetails,
  geocodeAddress,
  getMapsPlatformStatus,
  searchNearbyEstablishments,
} from './maps/googleMapsService.ts';
import {
  deletePartyById,
  deleteStoreBundleById,
  deleteStoreQuoteById,
  getPartyById,
  listParties,
  listStoreBundles,
  listStoreFeePolicies,
  listStoreQuotes,
  upsertParty,
  upsertStoreBundle,
  upsertStoreFeePolicy,
  upsertStoreQuote,
} from './db.ts';
import {
  listRegisteredEstablishments,
  searchAllStoreAdapters,
} from './stores/registry.ts';
import {
  buildCorsOriginValidator,
  createRateLimiter,
  securityHeadersMiddleware,
} from './middleware/security.ts';

const app = express();
const PORT = Number(process.env.PORT) || 3001;

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(securityHeadersMiddleware);
app.use(
  cors({
    origin: buildCorsOriginValidator(),
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  }),
);
app.use(express.json({ limit: '1mb' }));

// Rate limiting: protect public beta APIs + cost-sensitive AI & Google Maps routes
app.use(
  '/api',
  createRateLimiter({
    windowMs: 60 * 1000,
    max: 120,
    message: 'Too many requests. Please wait a moment before trying again.',
  }),
);
app.use(
  ['/api/ai', '/api/maps'],
  createRateLimiter({
    windowMs: 60 * 1000,
    max: 25,
    message: 'Rate limit reached for AI/Maps lookups. Please try again in a minute.',
  }),
);

// Health & AI / Store Adapter status (never exposes API keys)
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    ai: getAiProviderStatus(),
    establishmentsCount: listRegisteredEstablishments().length,
  });
});

// ============================================================================
// Parties CRUD
// ============================================================================

app.get('/api/parties', (_req: Request, res: Response) => {
  res.json({ parties: listParties() });
});

app.get('/api/parties/:id', (req: Request, res: Response) => {
  const party = getPartyById(String(req.params.id));
  if (!party) {
    res.status(404).json({ error: 'Party not found' });
    return;
  }
  res.json({ party });
});

app.post('/api/parties', (req: Request, res: Response) => {
  const body = req.body as Partial<SavedParty>;
  const now = new Date().toISOString();
  const party: SavedParty = {
    id: body.id?.trim() || `party-${crypto.randomUUID().slice(0, 8)}`,
    config: { ...createDefaultPartyConfig(), ...(body.config ?? {}) },
    products: Array.isArray(body.products) ? body.products : [],
    assumptions: body.assumptions ?? createDefaultAssumptions(),
    chatHistory: Array.isArray(body.chatHistory) ? body.chatHistory : [],
    createdAt: now,
    updatedAt: now,
  };
  res.status(201).json({ party: upsertParty(party) });
});

app.put('/api/parties/:id', (req: Request, res: Response) => {
  const id = String(req.params.id);
  const body = req.body as Partial<SavedParty>;
  const existing = getPartyById(id);
  const now = new Date().toISOString();

  const party: SavedParty = {
    id,
    config: {
      ...(existing?.config ?? createDefaultPartyConfig()),
      ...(body.config ?? {}),
    },
    products: Array.isArray(body.products)
      ? body.products
      : (existing?.products ?? []),
    assumptions:
      body.assumptions ?? existing?.assumptions ?? createDefaultAssumptions(),
    chatHistory: Array.isArray(body.chatHistory)
      ? body.chatHistory
      : (existing?.chatHistory ?? []),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  res.json({ party: upsertParty(party) });
});

app.delete('/api/parties/:id', (req: Request, res: Response) => {
  const id = String(req.params.id);
  if (!deletePartyById(id)) {
    res.status(404).json({ error: 'Party not found' });
    return;
  }
  res.json({ deleted: true, id });
});

// ============================================================================
// Deterministic Party Budget Calculation
// ============================================================================

app.post('/api/calculate', (req: Request, res: Response) => {
  const body = req.body as {
    config?: PartyConfig;
    products?: ProductItem[];
    assumptions?: ServingAssumptionsConfig;
    overrideTargetBudget?: number;
  };
  if (!body?.config || !Array.isArray(body?.products)) {
    res.status(400).json({
      error: 'Request must include "config" and "products" array.',
    });
    return;
  }
  res.json(
    runFullCalculation(
      body.config,
      body.products,
      body.assumptions ?? createDefaultAssumptions(),
      body.overrideTargetBudget,
    ),
  );
});

// ============================================================================
// Section 7: Real-World Store Price Comparison Engine & Modular Adapters
// ============================================================================

app.get('/api/stores', (_req: Request, res: Response) => {
  res.json({
    establishments: listRegisteredEstablishments(),
    feePolicies: listStoreFeePolicies(),
  });
});

app.get('/api/stores/quotes', (req: Request, res: Response) => {
  const quotes = listStoreQuotes({
    establishmentId: req.query.establishmentId
      ? String(req.query.establishmentId)
      : undefined,
    postalCode: req.query.postalCode ? String(req.query.postalCode) : undefined,
    servingProfile: req.query.servingProfile
      ? String(req.query.servingProfile)
      : undefined,
  });
  res.json({ quotes });
});

app.post('/api/stores/quotes', (req: Request, res: Response) => {
  const body = req.body as Partial<StoreProductQuote>;
  if (!body.establishmentId || !body.productName || !body.servingProfile) {
    res.status(400).json({
      error:
        'Quote requires "establishmentId", "productName", and "servingProfile".',
    });
    return;
  }
  const quote: StoreProductQuote = {
    id: body.id?.trim() || `quote-${crypto.randomUUID().slice(0, 8)}`,
    establishmentId: body.establishmentId,
    establishmentName: body.establishmentName || body.establishmentId,
    branchName: body.branchName || '',
    city: body.city || '',
    postalCode: body.postalCode || '',
    productName: body.productName.trim(),
    brand: body.brand || '',
    category: body.category || 'food',
    servingProfile: body.servingProfile,
    packageSize: Math.max(0.01, Number(body.packageSize) || 1),
    packageUnit: body.packageUnit || 'pieces',
    pickupPrice:
      body.pickupPrice === null || body.pickupPrice === undefined
        ? null
        : Math.max(0, Number(body.pickupPrice)),
    deliveryPrice:
      body.deliveryPrice === null || body.deliveryPrice === undefined
        ? null
        : Math.max(0, Number(body.deliveryPrice)),
    currency: body.currency || 'MXN',
    inStock: body.inStock !== false,
    availableQuantity: body.availableQuantity,
    promotionActive: Boolean(body.promotionActive),
    promotionText: body.promotionText,
    promotionDiscountPercent: body.promotionDiscountPercent,
    sourceName: body.sourceName || 'Manual user entry',
    sourceType: body.sourceType || 'manual_user',
    verificationStatus: body.verificationStatus || 'user_provided',
    lastVerifiedAt: body.lastVerifiedAt || new Date().toISOString(),
    notes: body.notes,
  };
  res.status(201).json({ quote: upsertStoreQuote(quote) });
});

app.delete('/api/stores/quotes/:id', (req: Request, res: Response) => {
  const id = String(req.params.id);
  if (!deleteStoreQuoteById(id)) {
    res.status(404).json({ error: 'Quote not found' });
    return;
  }
  res.json({ deleted: true, id });
});

app.get('/api/stores/bundles', (req: Request, res: Response) => {
  const bundles = listStoreBundles({
    establishmentId: req.query.establishmentId
      ? String(req.query.establishmentId)
      : undefined,
    postalCode: req.query.postalCode ? String(req.query.postalCode) : undefined,
  });
  res.json({ bundles });
});

app.post('/api/stores/bundles', (req: Request, res: Response) => {
  const body = req.body as Partial<StoreBundleQuote>;
  if (
    !body.establishmentId ||
    !body.bundleName ||
    !Array.isArray(body.components) ||
    body.components.length === 0
  ) {
    res.status(400).json({
      error:
        'Bundle requires "establishmentId", "bundleName", and a non-empty "components" array.',
    });
    return;
  }
  const bundle: StoreBundleQuote = {
    id: body.id?.trim() || `bundle-${crypto.randomUUID().slice(0, 8)}`,
    establishmentId: body.establishmentId,
    establishmentName: body.establishmentName || body.establishmentId,
    branchName: body.branchName || '',
    city: body.city || '',
    postalCode: body.postalCode || '',
    bundleName: body.bundleName.trim(),
    description: body.description || '',
    components: body.components,
    pickupPrice:
      body.pickupPrice === null || body.pickupPrice === undefined
        ? null
        : Math.max(0, Number(body.pickupPrice)),
    deliveryPrice:
      body.deliveryPrice === null || body.deliveryPrice === undefined
        ? null
        : Math.max(0, Number(body.deliveryPrice)),
    currency: body.currency || 'MXN',
    promotionActive: Boolean(body.promotionActive),
    promotionText: body.promotionText,
    sourceName: body.sourceName || 'Manual user entry',
    sourceType: body.sourceType || 'manual_user',
    verificationStatus: body.verificationStatus || 'user_provided',
    lastVerifiedAt: body.lastVerifiedAt || new Date().toISOString(),
  };
  res.status(201).json({ bundle: upsertStoreBundle(bundle) });
});

app.delete('/api/stores/bundles/:id', (req: Request, res: Response) => {
  const id = String(req.params.id);
  if (!deleteStoreBundleById(id)) {
    res.status(404).json({ error: 'Bundle not found' });
    return;
  }
  res.json({ deleted: true, id });
});

app.put('/api/stores/fees/:establishmentId', (req: Request, res: Response) => {
  const establishmentId = String(req.params.establishmentId);
  const body = req.body as Partial<StoreFeePolicy>;
  const policy: StoreFeePolicy = {
    establishmentId,
    branchName: body.branchName,
    deliveryFee: Math.max(0, Number(body.deliveryFee) || 0),
    serviceFee: Math.max(0, Number(body.serviceFee) || 0),
    minOrderAmount: Math.max(0, Number(body.minOrderAmount) || 0),
    storeDiscountAmount: Math.max(0, Number(body.storeDiscountAmount) || 0),
    taxIncluded: body.taxIncluded !== false,
    taxRate: Math.max(0, Number(body.taxRate) || 0.16),
    estimatedTravelCost: Math.max(0, Number(body.estimatedTravelCost) || 0),
  };
  res.json({ policy: upsertStoreFeePolicy(policy) });
});

app.post('/api/stores/search', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = req.body as {
      query?: string;
      servingProfile?: ServingProfileKey;
      location?: UserLocation;
      establishmentIds?: string[];
    };
    const result = await searchAllStoreAdapters({
      query: body.query,
      servingProfile: body.servingProfile,
      location: body.location ?? createDefaultLocation(),
      establishmentIds: body.establishmentIds,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

app.post('/api/stores/optimize', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = req.body as {
      config?: PartyConfig;
      location?: UserLocation;
      targetProfiles?: ServingProfileKey[];
      quotes?: StoreProductQuote[];
      bundles?: StoreBundleQuote[];
      feePolicies?: StoreFeePolicy[];
      assumptions?: ServingAssumptionsConfig;
    };

    const location = body.location ?? createDefaultLocation();
    const targetProfiles: ServingProfileKey[] =
      Array.isArray(body.targetProfiles) && body.targetProfiles.length > 0
        ? body.targetProfiles
        : ['pizza', 'chips_snacks', 'soda_drinks', 'cake_dessert'];

    // Merge adapter quotes (live + saved SQLite) with any request-provided quotes
    const adapterData = await searchAllStoreAdapters({ location });
    const mergedQuotes = [...adapterData.quotes, ...(body.quotes ?? [])];
    const dedupQuotes = Array.from(
      new Map(mergedQuotes.map((q) => [q.id, q])).values(),
    );

    const mergedBundles = [...adapterData.bundles, ...(body.bundles ?? [])];
    const dedupBundles = Array.from(
      new Map(mergedBundles.map((b) => [b.id, b])).values(),
    );

    const feePolicies =
      body.feePolicies && body.feePolicies.length > 0
        ? body.feePolicies
        : listStoreFeePolicies();

    const optimization = runStorePriceOptimization({
      config: body.config ?? createDefaultPartyConfig(),
      location,
      targetProfiles,
      quotes: dedupQuotes,
      bundles: dedupBundles,
      feePolicies,
      establishments: listRegisteredEstablishments(),
      assumptions: body.assumptions ?? createDefaultAssumptions(),
    });

    res.json({
      optimization,
      adapterStatuses: adapterData.results.map((r) => ({
        establishmentId: r.establishmentId,
        establishmentName: r.establishmentName,
        status: r.status,
        message: r.message,
      })),
    });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// Section 8: Google Maps Platform & Nearby Establishment Discovery
// ============================================================================

app.get('/api/maps/status', (_req: Request, res: Response) => {
  res.json(getMapsPlatformStatus());
});

app.post('/api/maps/geocode', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const query = String((req.body as { query?: string })?.query ?? '').trim();
    if (!query) {
      res.status(400).json({ error: 'A city, postal code, or address query is required.' });
      return;
    }
    const result = await geocodeAddress(query);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

app.post('/api/maps/nearby', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = req.body as {
      location?: Coordinates;
      radiusMeters?: number;
      categories?: NearbyPlaceCategory[];
    };
    if (
      !body?.location ||
      !Number.isFinite(body.location.lat) ||
      !Number.isFinite(body.location.lng)
    ) {
      res.status(400).json({ error: 'Valid coordinates { lat, lng } are required.' });
      return;
    }
    const result = await searchNearbyEstablishments({
      location: body.location,
      radiusMeters: body.radiusMeters ?? 2500,
      categories: body.categories,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

app.get('/api/maps/places/:placeId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await fetchPlaceDetails(String(req.params.placeId));
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// Connects a selected Google Map establishment to the independent Price Comparison Engine
app.post('/api/maps/branch-pricing', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = req.body as {
      place?: NearbyPlace;
      location?: UserLocation;
      products?: ProductItem[];
    };
    if (!body?.place) {
      res.status(400).json({ error: 'A selected "place" object is required.' });
      return;
    }

    const place = body.place;
    const loc = body.location ?? createDefaultLocation();
    const shoppingProducts = Array.isArray(body.products) ? body.products : [];
    const matchingProducts = getMatchingShoppingProductsForPlace(place, shoppingProducts);
    const servedProfiles = getProfilesServedByPlaceCategory(place.placeCategory).profiles;

    if (!place.matchedEstablishmentId) {
      const response: BranchPriceMatch = {
        place,
        adapterStatus: 'manual_only',
        adapterMessage:
          'This local business does not have an automated price feed. Google Maps provides discovery only — enter real branch prices manually to compare.',
        hasLiveCatalog: false,
        quotes: [],
        bundles: [],
        matchingProductIds: matchingProducts.map((p) => p.id),
        matchingProfiles: servedProfiles,
      };
      res.json(response);
      return;
    }

    const adapterSearch = await searchAllStoreAdapters({
      location: loc,
      establishmentIds: [place.matchedEstablishmentId],
    });
    const statusObj = adapterSearch.results[0];

    const response: BranchPriceMatch = {
      place,
      adapterStatus: statusObj?.status ?? 'manual_only',
      adapterMessage:
        statusObj?.message ??
        'No automated catalog configured; showing saved local branch quotes only.',
      hasLiveCatalog: statusObj?.status === 'live_available',
      quotes: adapterSearch.quotes,
      bundles: adapterSearch.bundles,
      matchingProductIds: matchingProducts.map((p) => p.id),
      matchingProfiles: servedProfiles,
    };
    res.json(response);
  } catch (err) {
    next(err);
  }
});

app.post('/api/maps/route', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = req.body as {
      origin?: Coordinates;
      stops?: Array<{ place: NearbyPlace; itemsToBuy: string[] }>;
      savingsVsSingleStore?: number;
      currency?: string;
    };
    if (!body?.origin || !Array.isArray(body?.stops)) {
      res.status(400).json({ error: '"origin" and "stops" are required.' });
      return;
    }
    const route = await computeOptimizedShoppingRoute({
      origin: body.origin,
      stops: body.stops,
      savingsVsSingleStore: body.savingsVsSingleStore,
      currency: body.currency,
    });
    res.json({ route });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// AI Shopping Assistant
// ============================================================================

app.post('/api/ai/chat', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = req.body as {
      message?: string;
      config?: PartyConfig;
      products?: ProductItem[];
      assumptions?: ServingAssumptionsConfig;
      history?: SavedParty['chatHistory'];
    };

    if (!body?.message || typeof body.message !== 'string' || !body.message.trim()) {
      res.status(400).json({ error: 'A non-empty "message" string is required.' });
      return;
    }

    const response = await handleAssistantChat({
      message: body.message.trim(),
      config: body.config ?? createDefaultPartyConfig(),
      products: Array.isArray(body.products) ? body.products : [],
      assumptions: body.assumptions ?? createDefaultAssumptions(),
      history: Array.isArray(body.history) ? body.history : [],
    });

    res.json(response);
  } catch (err) {
    next(err);
  }
});

// Clean JSON 404 for unknown API paths
app.all('/api/{*splat}', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Serve production frontend build when present
const distDir = path.resolve(process.cwd(), 'dist');
if (process.env.NODE_ENV === 'production' && fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (_req: Request, res: Response) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[Server Error]', err);
  res.status(500).json({
    error: 'Internal server error',
    detail: process.env.NODE_ENV === 'production' ? undefined : err.message,
  });
});

app.listen(PORT, () => {
  const ai = getAiProviderStatus();
  console.log(
    `[Party Budget Planner] API listening on http://localhost:${PORT} (AI mode: ${ai.provider}, stores: ${listRegisteredEstablishments().length})`,
  );
});
