import {
  Calculator,
  CheckCircle2,
  ClipboardList,
  Download,
  FolderPlus,
  LayoutDashboard,
  MapPin,
  ShoppingBasket,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_ESTABLISHMENTS,
  DEFAULT_PROFILES,
  calculateRecommendedPackages,
  computeProfileDemand,
  createDefaultAssumptions,
  createDefaultLocation,
  createDefaultPartyConfig,
  formatCurrency,
  runFullCalculation,
  runLocalAssistant,
  type AssistantAction,
  type ChatMessage,
  type EstablishmentInfo,
  type MapsPlatformStatus,
  type NearbyPlace,
  type OptimizationSuggestion,
  type PartyConfig,
  type PlacePreferenceStatus,
  type ProductItem,
  type SavedParty,
  type ServingAssumptionsConfig,
  type ServingProfileKey,
  type ShoppingStrategyPlan,
  type StoreBundleQuote,
  type StoreFeePolicy,
  type StoreProductQuote,
  type UserLocation,
} from '../shared/index.ts';
import { AiAssistantSection } from './components/AiAssistantSection.tsx';
import { NearbyStoresSection } from './components/NearbyStoresSection.tsx';
import {
  OverviewSection,
  type NavSection,
} from './components/OverviewSection.tsx';
import { PartyConfigSection } from './components/PartyConfigSection.tsx';
import { ProductsSection } from './components/ProductsSection.tsx';
import { RecommendationsSection } from './components/RecommendationsSection.tsx';
import { ShoppingListSection } from './components/ShoppingListSection.tsx';
import { StoreComparisonSection } from './components/StoreComparisonSection.tsx';
import {
  deletePartyFromServer,
  deleteStoreBundleFromServer,
  deleteStoreQuoteFromServer,
  fetchHealth,
  fetchMapsStatus,
  fetchSavedParties,
  fetchStoreBundles,
  fetchStoreDirectory,
  fetchStoreQuotes,
  savePartyToServer,
  saveStoreBundleToServer,
  saveStoreFeePolicyToServer,
  saveStoreQuoteToServer,
  sendAssistantMessage,
  type HealthStatus,
} from './services/api.ts';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function createFreshParty(name = 'Birthday Celebration'): SavedParty {
  const now = new Date().toISOString();
  return {
    id: generateId('party'),
    config: { ...createDefaultPartyConfig(), name },
    products: [],
    assumptions: createDefaultAssumptions(),
    chatHistory: [],
    createdAt: now,
    updatedAt: now,
  };
}

const LOCAL_STORAGE_KEY = 'party_budget_planner_parties_v1';
const STORE_BOOK_KEY = 'party_budget_planner_store_book_v1';

interface LocalStoreBook {
  location: UserLocation;
  quotes: StoreProductQuote[];
  bundles: StoreBundleQuote[];
  feePolicies: StoreFeePolicy[];
}

function getInitialTabFromUrl(): NavSection {
  const valid: NavSection[] = [
    'overview',
    'config',
    'products',
    'stores',
    'nearby',
    'recommendations',
    'assistant',
    'shopping_list',
  ];
  const param = new URLSearchParams(window.location.search).get('tab') as NavSection | null;
  return param && valid.includes(param) ? param : 'overview';
}

export default function App() {
  const [section, setSection] = useState<NavSection>(getInitialTabFromUrl);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showInstallModal, setShowInstallModal] = useState(false);
  const [isInstalledPwa, setIsInstalledPwa] = useState(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true
    );
  });

  const [savedParties, setSavedParties] = useState<SavedParty[]>(() => {
    try {
      const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SavedParty[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore corrupted local cache
    }
    return [createFreshParty()];
  });

  const [storeBook, setStoreBook] = useState<LocalStoreBook>(() => {
    try {
      const raw = localStorage.getItem(STORE_BOOK_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<LocalStoreBook>;
        return {
          location: parsed.location ?? createDefaultLocation(),
          quotes: Array.isArray(parsed.quotes) ? parsed.quotes : [],
          bundles: Array.isArray(parsed.bundles) ? parsed.bundles : [],
          feePolicies: Array.isArray(parsed.feePolicies) ? parsed.feePolicies : [],
        };
      }
    } catch {
      // ignore
    }
    return {
      location: createDefaultLocation(),
      quotes: [],
      bundles: [],
      feePolicies: [],
    };
  });

  const [establishments, setEstablishments] = useState<EstablishmentInfo[]>(
    DEFAULT_ESTABLISHMENTS,
  );
  const [mapsStatus, setMapsStatus] = useState<MapsPlatformStatus | null>(null);
  const [nearbyPlaces, setNearbyPlaces] = useState<NearbyPlace[]>([]);
  const [placePreferences, setPlacePreferences] = useState<
    Record<string, PlacePreferenceStatus>
  >({});
  const [activePartyId, setActivePartyId] = useState<string>(
    () => savedParties[0]?.id ?? createFreshParty().id,
  );
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'offline'>('saved');
  const [aiStatus, setAiStatus] = useState<HealthStatus['ai'] | null>(null);
  const [isAiSending, setIsAiSending] = useState(false);

  const activeParty = useMemo(
    () => savedParties.find((p) => p.id === activePartyId) ?? savedParties[0],
    [savedParties, activePartyId],
  );

  const calculation = useMemo(
    () =>
      runFullCalculation(
        activeParty.config,
        activeParty.products,
        activeParty.assumptions,
      ),
    [activeParty.config, activeParty.products, activeParty.assumptions],
  );

  // Capture Android/Chrome PWA install prompt & installed event
  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalledPwa(true);
      setInstallPrompt(null);
      setShowInstallModal(false);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  async function handleInstallClick() {
    if (installPrompt) {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setInstallPrompt(null);
      }
      return;
    }
    setShowInstallModal(true);
  }

  // Reset scroll to top when switching views
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [section]);

  // Persist store book locally
  useEffect(() => {
    try {
      localStorage.setItem(STORE_BOOK_KEY, JSON.stringify(storeBook));
    } catch {
      // ignore
    }
  }, [storeBook]);

  // Hydrate saved parties, AI status, store directory/quotes, and Maps status from backend
  const initializedFromServer = useRef(false);
  useEffect(() => {
    fetchHealth()
      .then((h) => setAiStatus(h.ai))
      .catch(() => setSaveState('offline'));

    fetchMapsStatus()
      .then((ms) => setMapsStatus(ms))
      .catch(() => {});

    fetchSavedParties()
      .then((serverParties) => {
        initializedFromServer.current = true;
        if (serverParties.length > 0) {
          setSavedParties(serverParties);
          setActivePartyId(serverParties[0].id);
        }
      })
      .catch(() => {
        initializedFromServer.current = true;
        setSaveState('offline');
      });

    fetchStoreDirectory()
      .then((dir) => {
        if (dir.establishments.length > 0) setEstablishments(dir.establishments);
        if (dir.feePolicies.length > 0) {
          setStoreBook((prev) => ({ ...prev, feePolicies: dir.feePolicies }));
        }
      })
      .catch(() => {});

    Promise.all([fetchStoreQuotes(), fetchStoreBundles()])
      .then(([quotes, bundles]) => {
        if (quotes.length > 0 || bundles.length > 0) {
          setStoreBook((prev) => ({
            ...prev,
            quotes: quotes.length > 0 ? quotes : prev.quotes,
            bundles: bundles.length > 0 ? bundles : prev.bundles,
          }));
        }
      })
      .catch(() => {});
  }, []);

  // Persist parties locally and debounce sync to SQLite when backend is available
  const saveTimerRef = useRef<number | null>(null);
  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(savedParties));
    } catch {
      // ignore
    }

    if (!initializedFromServer.current) return;

    setSaveState('saving');
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      savePartyToServer(activeParty)
        .then(() => setSaveState('saved'))
        .catch(() => setSaveState('offline'));
    }, 550);

    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, [activeParty, savedParties]);

  function updateActiveParty(updater: (party: SavedParty) => SavedParty) {
    setSavedParties((prev) =>
      prev.map((p) =>
        p.id === activeParty.id
          ? { ...updater(p), updatedAt: new Date().toISOString() }
          : p,
      ),
    );
  }

  function handleChangeConfig(next: PartyConfig) {
    updateActiveParty((p) => ({ ...p, config: next }));
  }

  function handleChangeAssumptions(next: ServingAssumptionsConfig) {
    updateActiveParty((p) => ({ ...p, assumptions: next }));
  }

  function handleAddProduct(product: Omit<ProductItem, 'id'>) {
    const newItem: ProductItem = { ...product, id: generateId('prod') };
    updateActiveParty((p) => ({ ...p, products: [...p.products, newItem] }));
  }

  function handleUpdateProduct(id: string, patch: Partial<ProductItem>) {
    updateActiveParty((p) => ({
      ...p,
      products: p.products.map((item) =>
        item.id === id ? { ...item, ...patch } : item,
      ),
    }));
  }

  function handleDeleteProduct(id: string) {
    updateActiveParty((p) => ({
      ...p,
      products: p.products.filter((item) => item.id !== id),
    }));
  }

  function handleSwitchAlternative(
    currentProductId: string,
    alternativeProductId: string,
    recommendedPackages: number,
  ) {
    updateActiveParty((p) => ({
      ...p,
      products: p.products.map((item) => {
        if (item.id === currentProductId) {
          return { ...item, isAlternativeOnly: true };
        }
        if (item.id === alternativeProductId) {
          return {
            ...item,
            isAlternativeOnly: false,
            packagesCount: recommendedPackages,
          };
        }
        return item;
      }),
    }));
  }

  function handleApplyOptimizations(suggestions: OptimizationSuggestion[]) {
    updateActiveParty((p) => {
      let nextProducts = [...p.products];
      for (const s of suggestions) {
        if (s.type === 'switch_alternative' && s.alternativeProductId) {
          nextProducts = nextProducts.map((item) => {
            if (item.id === s.productId) {
              return { ...item, isAlternativeOnly: true };
            }
            if (item.id === s.alternativeProductId) {
              return {
                ...item,
                isAlternativeOnly: false,
                packagesCount: s.suggestedPackages,
              };
            }
            return item;
          });
        } else {
          nextProducts = nextProducts.map((item) =>
            item.id === s.productId
              ? { ...item, packagesCount: s.suggestedPackages }
              : item,
          );
        }
      }
      return { ...p, products: nextProducts };
    });
  }

  function handleAddBlankStarterPack() {
    const starterProfiles: Array<{
      profile: ServingProfileKey;
      name: string;
      group: string;
    }> = [
      { profile: 'pizza', name: 'Pizza Box', group: 'pizza' },
      { profile: 'chips_snacks', name: 'Giant Chips Bag', group: 'chips' },
      { profile: 'soda_drinks', name: 'Large Soda', group: 'soda' },
      { profile: 'cake_dessert', name: 'Birthday Cake', group: 'cake' },
      { profile: 'plates', name: 'Disposable Plates', group: 'plates' },
      { profile: 'cups', name: 'Disposable Cups', group: 'cups' },
    ];

    const profileSet = new Set(starterProfiles.map((s) => s.profile));
    const newItems: ProductItem[] = starterProfiles.map((s) => {
      const def = DEFAULT_PROFILES[s.profile];
      const demand = computeProfileDemand(
        s.profile,
        activeParty.config,
        activeParty.assumptions,
        profileSet,
      );
      const normPkg =
        def.defaultPackageUnit === 'L' || def.defaultPackageUnit === 'kg'
          ? def.defaultPackageSize * 1000
          : def.defaultPackageSize;
      const pkgs = calculateRecommendedPackages(
        demand.requiredAmount,
        normPkg,
        s.profile,
      );
      return {
        id: generateId('prod'),
        name: s.name,
        store: '',
        category: def.defaultCategory,
        servingProfile: s.profile,
        unitPrice: null,
        priceSource: 'missing',
        packageSize: def.defaultPackageSize,
        packageUnit: def.defaultPackageUnit,
        packagesCount: pkgs,
        purchased: false,
        comparisonGroup: s.group,
        description: 'Enter your local store price',
      };
    });

    updateActiveParty((p) => ({ ...p, products: [...p.products, ...newItems] }));
    setSection('products');
  }

  function handleAddStoreQuote(quote: StoreProductQuote) {
    setStoreBook((prev) => ({ ...prev, quotes: [quote, ...prev.quotes] }));
    saveStoreQuoteToServer(quote).catch(() => {});
  }

  function handleDeleteStoreQuote(id: string) {
    setStoreBook((prev) => ({
      ...prev,
      quotes: prev.quotes.filter((q) => q.id !== id),
    }));
    deleteStoreQuoteFromServer(id).catch(() => {});
  }

  function handleAddStoreBundle(bundle: StoreBundleQuote) {
    setStoreBook((prev) => ({ ...prev, bundles: [bundle, ...prev.bundles] }));
    saveStoreBundleToServer(bundle).catch(() => {});
  }

  function handleDeleteStoreBundle(id: string) {
    setStoreBook((prev) => ({
      ...prev,
      bundles: prev.bundles.filter((b) => b.id !== id),
    }));
    deleteStoreBundleFromServer(id).catch(() => {});
  }

  function handleSaveFeePolicy(policy: StoreFeePolicy) {
    setStoreBook((prev) => ({
      ...prev,
      feePolicies: [
        ...prev.feePolicies.filter(
          (f) => f.establishmentId !== policy.establishmentId,
        ),
        policy,
      ],
    }));
    saveStoreFeePolicyToServer(policy).catch(() => {});
  }

  function handleLoadDemoScenario() {
    const now = new Date().toISOString();
    const city = storeBook.location.city || 'Ciudad de México';
    const cp = storeBook.location.postalCode || '06600';
    const baseDemo = {
      city,
      postalCode: cp,
      currency: activeParty.config.currency,
      inStock: true,
      sourceName: 'Illustrative demo data (NOT a verified live store price)',
      sourceType: 'demo_estimate' as const,
      verificationStatus: 'estimated' as const,
      lastVerifiedAt: now,
    };

    const demoQuotes: StoreProductQuote[] = [
      { ...baseDemo, id: 'demo-oxxo-chips-a', establishmentId: 'oxxo-mx', establishmentName: 'OXXO', branchName: `OXXO ${city} (Demo)`, productName: 'Papas Clásicas 170g', brand: 'Marca A', category: 'snacks', servingProfile: 'chips_snacks', packageSize: 170, packageUnit: 'g', pickupPrice: 70, deliveryPrice: 75, promotionActive: false },
      { ...baseDemo, id: 'demo-oxxo-chips-b', establishmentId: 'oxxo-mx', establishmentName: 'OXXO', branchName: `OXXO ${city} (Demo)`, productName: 'Papas Familiares 250g', brand: 'Marca B', category: 'snacks', servingProfile: 'chips_snacks', packageSize: 250, packageUnit: 'g', pickupPrice: 85, deliveryPrice: 90, promotionActive: false },
      { ...baseDemo, id: 'demo-walmart-chips', establishmentId: 'walmart-mx', establishmentName: 'Walmart', branchName: `Walmart ${city} (Demo)`, productName: 'Papas Fiesta 400g', brand: 'Great Value / Sabritas', category: 'snacks', servingProfile: 'chips_snacks', packageSize: 400, packageUnit: 'g', pickupPrice: 68, deliveryPrice: 68, promotionActive: false },
      { ...baseDemo, id: 'demo-lc-pizza', establishmentId: 'little-caesars-mx', establishmentName: 'Little Caesars', branchName: `Little Caesars ${city} (Demo)`, productName: 'Hot-N-Ready Pepperoni Grande', brand: 'Little Caesars', category: 'food', servingProfile: 'pizza', packageSize: 8, packageUnit: 'slices', pickupPrice: 119, deliveryPrice: 139, promotionActive: false },
      { ...baseDemo, id: 'demo-dominos-pizza', establishmentId: 'dominos-mx', establishmentName: "Domino's Pizza", branchName: `Domino's ${city} (Demo)`, productName: 'Pizza Grande 1 Ingrediente', brand: "Domino's", category: 'food', servingProfile: 'pizza', packageSize: 8, packageUnit: 'slices', pickupPrice: 179, deliveryPrice: 199, promotionActive: false },
      { ...baseDemo, id: 'demo-walmart-pizza', establishmentId: 'walmart-mx', establishmentName: 'Walmart', branchName: `Walmart ${city} (Demo)`, productName: 'Pizza Panadería Grande', brand: 'Walmart Bakery', category: 'food', servingProfile: 'pizza', packageSize: 8, packageUnit: 'slices', pickupPrice: 159, deliveryPrice: 159, promotionActive: false },
      { ...baseDemo, id: 'demo-walmart-soda', establishmentId: 'walmart-mx', establishmentName: 'Walmart', branchName: `Walmart ${city} (Demo)`, productName: 'Refresco 3L', brand: 'Coca-Cola / Pepsi', category: 'drinks', servingProfile: 'soda_drinks', packageSize: 3, packageUnit: 'L', pickupPrice: 44, deliveryPrice: 44, promotionActive: false },
      { ...baseDemo, id: 'demo-oxxo-soda', establishmentId: 'oxxo-mx', establishmentName: 'OXXO', branchName: `OXXO ${city} (Demo)`, productName: 'Refresco 2.5L', brand: 'Coca-Cola', category: 'drinks', servingProfile: 'soda_drinks', packageSize: 2.5, packageUnit: 'L', pickupPrice: 48, deliveryPrice: 52, promotionActive: false },
      { ...baseDemo, id: 'demo-bakery-cake', establishmentId: 'local-bakery-mx', establishmentName: 'Local Bakery / Pastelería', branchName: `Pastelería Local ${city} (Demo)`, productName: 'Pastel Tres Leches (15 porciones)', brand: 'Pastelería Local', category: 'desserts', servingProfile: 'cake_dessert', packageSize: 15, packageUnit: 'portions', pickupPrice: 360, deliveryPrice: 390, promotionActive: false },
      { ...baseDemo, id: 'demo-walmart-cake', establishmentId: 'walmart-mx', establishmentName: 'Walmart', branchName: `Walmart ${city} (Demo)`, productName: 'Pastel Chocolate (12 porciones)', brand: 'Walmart Bakery', category: 'desserts', servingProfile: 'cake_dessert', packageSize: 12, packageUnit: 'portions', pickupPrice: 395, deliveryPrice: 395, promotionActive: false },
    ];

    const demoBundles: StoreBundleQuote[] = [
      {
        ...baseDemo,
        id: 'demo-dominos-bundle',
        establishmentId: 'dominos-mx',
        establishmentName: "Domino's Pizza",
        branchName: `Domino's ${city} (Demo)`,
        bundleName: 'Paquete 2 Pizzas Grandes + Refresco 2L',
        description: '16 slices pizza + 2 L soda',
        components: [
          { servingProfile: 'pizza', label: '2 Pizzas Grandes', quantity: 16, unit: 'slices' },
          { servingProfile: 'soda_drinks', label: 'Refresco 2L', quantity: 2, unit: 'L' },
        ],
        pickupPrice: 329,
        deliveryPrice: 359,
        promotionActive: true,
        promotionText: 'Demo combo familiar',
      },
      {
        ...baseDemo,
        id: 'demo-lc-bundle',
        establishmentId: 'little-caesars-mx',
        establishmentName: 'Little Caesars',
        branchName: `Little Caesars ${city} (Demo)`,
        bundleName: 'Combo 2 Pizzas + Crazy Bread + Refresco 2L',
        description: '16 slices pizza + 2 L soda + bread',
        components: [
          { servingProfile: 'pizza', label: '2 Pizzas Grandes', quantity: 16, unit: 'slices' },
          { servingProfile: 'soda_drinks', label: 'Refresco 2L', quantity: 2, unit: 'L' },
        ],
        pickupPrice: 255,
        deliveryPrice: 295,
        promotionActive: true,
        promotionText: 'Demo combo familiar',
      },
    ];

    setStoreBook((prev) => ({
      ...prev,
      quotes: [
        ...demoQuotes,
        ...prev.quotes.filter((q) => !q.id.startsWith('demo-')),
      ],
      bundles: [
        ...demoBundles,
        ...prev.bundles.filter((b) => !b.id.startsWith('demo-')),
      ],
    }));
  }

  function handleApplyStrategyToParty(plan: ShoppingStrategyPlan) {
    const imported: ProductItem[] = [];
    for (const ord of plan.storeOrders) {
      for (const item of ord.items) {
        const def = DEFAULT_PROFILES[item.servingProfile];
        imported.push({
          id: generateId('prod'),
          name: item.label,
          store: `${ord.establishmentName} (${ord.branchName})`,
          category: def.defaultCategory,
          servingProfile: item.servingProfile,
          unitPrice: item.unitPrice,
          priceSource:
            item.verificationStatus === 'estimated' ? 'ai_estimate' : 'user',
          packageSize: def.defaultPackageSize,
          packageUnit: def.defaultPackageUnit,
          packagesCount: item.packagesNeeded,
          purchased: false,
          description: `Imported from ${plan.mode === 'multi_store' ? 'Smart Multi-Store' : 'Single Store'} (${plan.fulfillment})`,
        });
      }
      const fees = ord.deliveryFee + ord.serviceFee + ord.travelCost;
      if (fees > 0) {
        imported.push({
          id: generateId('prod'),
          name: `${ord.establishmentName} ${ord.fulfillment === 'delivery' ? 'Delivery & Service Fees' : 'Pickup Travel'}`,
          store: ord.establishmentName,
          category: 'other',
          servingProfile: 'custom',
          unitPrice: fees,
          priceSource: 'user',
          packageSize: 1,
          packageUnit: 'servings',
          packagesCount: 1,
          purchased: false,
          description: 'Complete shopping cost fee line',
        });
      }
    }

    updateActiveParty((p) => ({ ...p, products: [...p.products, ...imported] }));
  }

  async function handleSendAiMessage(message: string) {
    const userMsg: ChatMessage = {
      id: generateId('msg'),
      role: 'user',
      content: message,
      timestamp: new Date().toISOString(),
    };

    const updatedHistory = [...activeParty.chatHistory, userMsg];
    updateActiveParty((p) => ({ ...p, chatHistory: updatedHistory }));
    setIsAiSending(true);

    try {
      const res = await sendAssistantMessage({
        message,
        config: activeParty.config,
        products: activeParty.products,
        assumptions: activeParty.assumptions,
        history: updatedHistory,
      });

      const assistantMsg: ChatMessage = {
        id: generateId('msg'),
        role: 'assistant',
        content: res.reply,
        timestamp: new Date().toISOString(),
        mode: res.mode,
        provider: res.provider,
        actions: res.actions,
      };
      updateActiveParty((p) => ({
        ...p,
        chatHistory: [...p.chatHistory, assistantMsg],
      }));
    } catch {
      const localRes = runLocalAssistant({
        message,
        config: activeParty.config,
        products: activeParty.products,
        assumptions: activeParty.assumptions,
        history: updatedHistory,
      });
      const fallbackMsg: ChatMessage = {
        id: generateId('msg'),
        role: 'assistant',
        content: localRes.reply,
        timestamp: new Date().toISOString(),
        mode: 'local_engine',
        provider: 'Local Calculation Engine',
        actions: localRes.actions,
      };
      updateActiveParty((p) => ({
        ...p,
        chatHistory: [...p.chatHistory, fallbackMsg],
      }));
    } finally {
      setIsAiSending(false);
    }
  }

  function handleExecuteAssistantAction(action: AssistantAction) {
    if (action.type === 'update_party_config') {
      const patch = action.payload as Partial<PartyConfig>;
      handleChangeConfig({ ...activeParty.config, ...patch });
    } else if (action.type === 'add_products') {
      const items = (action.payload.products as ProductItem[]) ?? [];
      updateActiveParty((p) => ({
        ...p,
        products: [
          ...p.products,
          ...items.map((item) => ({ ...item, id: generateId('prod') })),
        ],
      }));
    } else if (action.type === 'update_product_quantity') {
      const { productId, packagesCount } = action.payload as {
        productId: string;
        packagesCount: number;
      };
      handleUpdateProduct(productId, { packagesCount });
    } else if (action.type === 'apply_optimization') {
      const suggestions =
        (action.payload.suggestions as OptimizationSuggestion[]) ?? [];
      handleApplyOptimizations(suggestions);
    }
  }

  function handleCreateNewParty() {
    const count = savedParties.length + 1;
    const fresh = createFreshParty(`Party Plan #${count}`);
    setSavedParties((prev) => [fresh, ...prev]);
    setActivePartyId(fresh.id);
    setSection('config');
  }

  function handleDeleteActiveParty() {
    if (savedParties.length <= 1) return;
    const id = activeParty.id;
    const remaining = savedParties.filter((p) => p.id !== id);
    setSavedParties(remaining);
    setActivePartyId(remaining[0].id);
    deletePartyFromServer(id).catch(() => {});
  }

  const flaggedRecsCount = calculation.recommendations.filter(
    (r) => r.status === 'insufficient' || r.status === 'excessive',
  ).length;
  const activeProductCount = activeParty.products.filter(
    (p) => !p.isAlternativeOnly,
  ).length;

  const navItems: Array<{
    id: NavSection;
    label: string;
    shortLabel: string;
    icon: React.ReactNode;
    pill?: string;
    pillWarn?: boolean;
  }> = [
    { id: 'overview', label: 'Overview', shortLabel: 'Home', icon: <LayoutDashboard size={16} /> },
    { id: 'config', label: 'Setup', shortLabel: 'Setup', icon: <SlidersHorizontal size={16} />, pill: `${calculation.budget.totalGuests}` },
    { id: 'products', label: 'Products', shortLabel: 'Products', icon: <ShoppingBasket size={16} />, pill: activeProductCount > 0 ? String(activeProductCount) : undefined },
    { id: 'stores', label: 'Stores MX', shortLabel: 'Stores', icon: <Store size={16} />, pill: storeBook.quotes.length > 0 ? String(storeBook.quotes.length) : undefined },
    { id: 'nearby', label: 'Nearby Map', shortLabel: 'Map', icon: <MapPin size={16} /> },
    { id: 'recommendations', label: 'Recs', shortLabel: 'Recs', icon: <Calculator size={16} />, pill: flaggedRecsCount > 0 ? String(flaggedRecsCount) : undefined, pillWarn: flaggedRecsCount > 0 },
    { id: 'assistant', label: 'AI Helper', shortLabel: 'AI', icon: <Sparkles size={16} /> },
    { id: 'shopping_list', label: 'List', shortLabel: 'List', icon: <ClipboardList size={16} /> },
  ];

  const mobileTabs: NavSection[] = [
    'overview',
    'products',
    'stores',
    'nearby',
    'assistant',
    'shopping_list',
  ];

  return (
    <div className="app-layout">
      {/* Tier 1: Sunny Golden Public Beta & Utility Strip */}
      <div className="beta-strip no-print">
        <div className="beta-strip-inner">
          <div className="beta-strip-left">
            <span className="beta-pill">Public Beta</span>
            <span className="beta-strip-text">
              Smart party quantities, real MX store price comparisons &amp; budget optimization
            </span>
          </div>

          <div className="beta-strip-right">
            <select
              aria-label="Switch saved party"
              className="party-select-pill"
              value={activeParty.id}
              onChange={(e) => setActivePartyId(e.target.value)}
            >
              {savedParties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.config.name || 'Untitled Party'}
                </option>
              ))}
            </select>

            <button
              id="sidebar-new-party-btn"
              type="button"
              className="strip-btn"
              onClick={handleCreateNewParty}
            >
              <FolderPlus size={13} /> New
            </button>

            {savedParties.length > 1 && (
              <button
                type="button"
                className="strip-btn"
                title="Delete current party plan"
                onClick={handleDeleteActiveParty}
              >
                <Trash2 size={13} />
              </button>
            )}

            {!isInstalledPwa && (
              <button
                id="pwa-install-btn"
                type="button"
                className="strip-btn install"
                onClick={() => void handleInstallClick()}
              >
                <Download size={13} /> Install App
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Tier 2: Floating Rounded White Navbar */}
      <header className="nav-wrapper no-print">
        <div className="floating-nav">
          <button
            type="button"
            className="brand-lockup"
            onClick={() => setSection('overview')}
          >
            <img
              src={`${import.meta.env.BASE_URL}icons/icon-192.png`}
              alt="Party Budget Planner"
              className="brand-icon-img"
            />
            <div>
              <div className="brand-wordmark">
                Party <span>Budget</span>
              </div>
              <div className="brand-save-state">
                <CheckCircle2 size={11} />
                {saveState === 'saving'
                  ? 'Saving...'
                  : saveState === 'offline'
                    ? 'Saved on device'
                    : 'Synced'}
              </div>
            </div>
          </button>

          <nav className="top-nav-links" aria-label="Main Navigation">
            {navItems.map((item) => (
              <button
                key={item.id}
                id={`nav-${item.id}`}
                type="button"
                className={`top-nav-btn ${section === item.id ? 'active' : ''}`}
                onClick={() => setSection(item.id)}
              >
                {item.icon}
                <span>{item.label}</span>
                {item.pill && (
                  <span className={`nav-count ${item.pillWarn ? 'warn' : ''}`}>
                    {item.pill}
                  </span>
                )}
              </button>
            ))}
          </nav>

          {/* Compact Live Budget Readout Pill */}
          <div className="live-budget-pill" aria-label="Live budget summary">
            <div className="live-budget-item">
              <span className="live-budget-label">Total</span>
              <span className="live-budget-val">
                {formatCurrency(calculation.budget.totalCost, activeParty.config.currency)}
              </span>
            </div>
            <div className="live-budget-item">
              <span className="live-budget-label">
                {calculation.budget.isOverBudget ? 'Over' : 'Left'}
              </span>
              <span
                className={`live-budget-val ${
                  calculation.budget.isOverBudget ? 'danger' : 'ok'
                }`}
              >
                {calculation.budget.isOverBudget ? '-' : ''}
                {formatCurrency(
                  Math.abs(calculation.budget.remainingBudget),
                  activeParty.config.currency,
                )}
              </span>
            </div>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="content-container">
        {section === 'overview' && (
          <OverviewSection
            config={activeParty.config}
            products={activeParty.products}
            calculation={calculation}
            onNavigate={setSection}
            onAddBlankStarterPack={handleAddBlankStarterPack}
          />
        )}

        {section === 'config' && (
          <PartyConfigSection
            config={activeParty.config}
            assumptions={activeParty.assumptions}
            onChangeConfig={handleChangeConfig}
            onChangeAssumptions={handleChangeAssumptions}
          />
        )}

        {section === 'products' && (
          <ProductsSection
            config={activeParty.config}
            products={activeParty.products}
            calculation={calculation}
            onAddProduct={handleAddProduct}
            onUpdateProduct={handleUpdateProduct}
            onDeleteProduct={handleDeleteProduct}
            onSwitchAlternative={handleSwitchAlternative}
          />
        )}

        {section === 'stores' && (
          <StoreComparisonSection
            config={activeParty.config}
            products={activeParty.products}
            assumptions={activeParty.assumptions}
            location={storeBook.location}
            establishments={establishments}
            quotes={storeBook.quotes}
            bundles={storeBook.bundles}
            feePolicies={storeBook.feePolicies}
            onChangeLocation={(loc) =>
              setStoreBook((prev) => ({ ...prev, location: loc }))
            }
            onAddQuote={handleAddStoreQuote}
            onDeleteQuote={handleDeleteStoreQuote}
            onAddBundle={handleAddStoreBundle}
            onDeleteBundle={handleDeleteStoreBundle}
            onSaveFeePolicy={handleSaveFeePolicy}
            onLoadDemoScenario={handleLoadDemoScenario}
            onApplyStrategyToParty={handleApplyStrategyToParty}
          />
        )}

        {section === 'nearby' && (
          <NearbyStoresSection
            config={activeParty.config}
            products={activeParty.products}
            location={storeBook.location}
            quotes={storeBook.quotes}
            bundles={storeBook.bundles}
            mapsStatus={mapsStatus}
            places={nearbyPlaces}
            preferences={placePreferences}
            onChangeLocation={(loc) =>
              setStoreBook((prev) => ({ ...prev, location: loc }))
            }
            onChangePlaces={setNearbyPlaces}
            onChangePreference={(placeId, pref) =>
              setPlacePreferences((prev) => ({ ...prev, [placeId]: pref }))
            }
            onQuickAddBranchQuote={handleAddStoreQuote}
            onNavigateToStores={() => setSection('stores')}
          />
        )}

        {section === 'recommendations' && (
          <RecommendationsSection
            config={activeParty.config}
            products={activeParty.products}
            assumptions={activeParty.assumptions}
            calculation={calculation}
            onUpdateQuantity={(id, count) =>
              handleUpdateProduct(id, { packagesCount: count })
            }
            onSwitchAlternative={handleSwitchAlternative}
            onApplyOptimizations={handleApplyOptimizations}
          />
        )}

        {section === 'assistant' && (
          <AiAssistantSection
            messages={activeParty.chatHistory}
            aiStatus={aiStatus}
            isSending={isAiSending}
            onSendMessage={handleSendAiMessage}
            onExecuteAction={handleExecuteAssistantAction}
            onClearChat={() =>
              updateActiveParty((p) => ({ ...p, chatHistory: [] }))
            }
          />
        )}

        {section === 'shopping_list' && (
          <ShoppingListSection
            config={activeParty.config}
            products={activeParty.products}
            calculation={calculation}
            onUpdateProduct={handleUpdateProduct}
            onDeleteProduct={handleDeleteProduct}
          />
        )}
      </main>

      {/* Friendly Sky-Tinted Footer */}
      <footer className="app-footer no-print">
        <div className="app-footer-inner">
          <div>
            <strong>Party Budget Planner</strong> · Public Beta — Transparent
            quantity math &amp; real local store price comparisons. Location
            access is always optional.
          </div>
          <div
            style={{
              display: 'flex',
              gap: 10,
              alignItems: 'center',
              flexWrap: 'wrap',
            }}
          >
            <button
              type="button"
              className="btn btn-sm btn-secondary"
              onClick={() => setSection('config')}
            >
              Party Setup
            </button>
            <button
              type="button"
              className="btn btn-sm btn-secondary"
              onClick={() => setSection('recommendations')}
            >
              Recommendations
            </button>
            {!isInstalledPwa && (
              <button
                type="button"
                className="btn btn-sm btn-teal"
                onClick={() => void handleInstallClick()}
              >
                <Smartphone size={13} /> Install on Phone
              </button>
            )}
          </div>
        </div>
      </footer>

      {/* Native-feeling Mobile Bottom Navigation Bar */}
      <nav className="mobile-bottom-nav no-print" aria-label="Mobile Navigation">
        {mobileTabs.map((id) => {
          const item = navItems.find((n) => n.id === id)!;
          return (
            <button
              key={id}
              type="button"
              className={`mobile-tab-btn ${section === id ? 'active' : ''}`}
              onClick={() => setSection(id)}
            >
              {item.icon}
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* PWA Install Instructions Modal (iOS Safari + Desktop Fallback) */}
      {showInstallModal && (
        <div
          className="modal-overlay no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-modal-title"
          onClick={() => setShowInstallModal(false)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <span className="eyebrow">INSTALL AS MOBILE APP (PWA)</span>
              <button
                type="button"
                className="btn btn-icon btn-ghost"
                onClick={() => setShowInstallModal(false)}
                aria-label="Close install instructions"
              >
                <X size={16} />
              </button>
            </div>
            <h2 id="install-modal-title" style={{ fontSize: 20 }}>
              Add <span className="accent-sky">Party Budget</span> to Your Home Screen
            </h2>
            <p style={{ fontSize: 13.5, color: 'var(--ink-secondary)' }}>
              Enjoy full-screen standalone access, instant startup, and offline
              calculations right from your phone&apos;s home screen — no app
              store download needed.
            </p>
            <div className="rec-item" style={{ background: 'var(--tint-sky)' }}>
              <strong>iPhone / iPad (Safari):</strong>
              <span style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>
                1. Tap the <strong>Share</strong> icon at the bottom of Safari.
                <br />
                2. Scroll down and tap <strong>Add to Home Screen</strong>.
                <br />
                3. Tap <strong>Add</strong> to install.
              </span>
            </div>
            <div className="rec-item" style={{ background: 'var(--tint-mint)' }}>
              <strong>Android (Chrome / Edge):</strong>
              <span style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>
                1. Tap the browser menu (<strong>⋮</strong>) in the top right.
                <br />
                2. Tap <strong>Install app</strong> or{' '}
                <strong>Add to Home screen</strong>.
              </span>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setShowInstallModal(false)}
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
