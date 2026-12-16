import {
  AlertCircle,
  CheckCircle2,
  Compass,
  Package,
  Plus,
  ShoppingCart,
  Sliders,
  Store,
  Tag,
  Trash2,
  Truck,
} from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import {
  DEFAULT_ESTABLISHMENTS,
  DEFAULT_PROFILES,
  formatAmountWithUnit,
  formatCurrency,
  runStorePriceOptimization,
  type EstablishmentInfo,
  type FulfillmentMode,
  type PackageUnit,
  type PartyConfig,
  type PriceVerificationStatus,
  type ProductItem,
  type ServingAssumptionsConfig,
  type ServingProfileKey,
  type ShoppingStrategyPlan,
  type StoreBundleQuote,
  type StoreFeePolicy,
  type StoreProductQuote,
  type UserLocation,
} from '../../shared/index.ts';

interface StoreComparisonSectionProps {
  config: PartyConfig;
  products: ProductItem[];
  assumptions: ServingAssumptionsConfig;
  location: UserLocation;
  establishments: EstablishmentInfo[];
  quotes: StoreProductQuote[];
  bundles: StoreBundleQuote[];
  feePolicies: StoreFeePolicy[];
  onChangeLocation: (next: UserLocation) => void;
  onAddQuote: (quote: StoreProductQuote) => void;
  onDeleteQuote: (id: string) => void;
  onAddBundle: (bundle: StoreBundleQuote) => void;
  onDeleteBundle: (id: string) => void;
  onSaveFeePolicy: (policy: StoreFeePolicy) => void;
  onLoadDemoScenario: () => void;
  onApplyStrategyToParty: (plan: ShoppingStrategyPlan) => void;
}

const VERIFICATION_BADGES: Record<
  PriceVerificationStatus,
  { label: string; className: string }
> = {
  verified: { label: 'Verified price', className: 'badge-ok' },
  recently_checked: { label: 'Recently checked', className: 'badge-info' },
  estimated: { label: 'Estimated (Unverified)', className: 'badge-estimate' },
  user_provided: { label: 'User-provided', className: 'badge-neutral' },
};

const COMPARE_PROFILES: ServingProfileKey[] = [
  'pizza',
  'chips_snacks',
  'soda_drinks',
  'cake_dessert',
  'water_juice',
  'plates',
  'cups',
];

const PACKAGE_UNITS: PackageUnit[] = [
  'slices',
  'g',
  'kg',
  'ml',
  'L',
  'portions',
  'pieces',
  'servings',
];

function uid(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

export function StoreComparisonSection({
  config,
  products,
  assumptions,
  location,
  establishments,
  quotes,
  bundles,
  feePolicies,
  onChangeLocation,
  onAddQuote,
  onDeleteQuote,
  onAddBundle,
  onDeleteBundle,
  onSaveFeePolicy,
  onLoadDemoScenario,
  onApplyStrategyToParty,
}: StoreComparisonSectionProps) {
  const [entryMode, setEntryMode] = useState<'quote' | 'bundle' | 'fees'>('quote');
  const [geoMessage, setGeoMessage] = useState<string | null>(null);
  const [appliedPlanId, setAppliedPlanId] = useState<string | null>(null);

  // Selected target profiles to optimize across (defaults to active party profiles or core 4)
  const inferredProfiles = useMemo(() => {
    const active = Array.from(
      new Set(
        products
          .filter((p) => !p.isAlternativeOnly && p.servingProfile !== 'custom')
          .map((p) => p.servingProfile),
      ),
    );
    return active.length > 0
      ? active
      : (['pizza', 'chips_snacks', 'soda_drinks', 'cake_dessert'] as ServingProfileKey[]);
  }, [products]);

  const [selectedProfiles, setSelectedProfiles] = useState<ServingProfileKey[]>(
    () => inferredProfiles,
  );

  // Quote Form State
  const [qEstId, setQEstId] = useState('oxxo-mx');
  const [qBranch, setQBranch] = useState('');
  const [qName, setQName] = useState('');
  const [qBrand, setQBrand] = useState('');
  const [qProfile, setQProfile] = useState<ServingProfileKey>('chips_snacks');
  const [qSize, setQSize] = useState('250');
  const [qUnit, setQUnit] = useState<PackageUnit>('g');
  const [qPickupPrice, setQPickupPrice] = useState('');
  const [qDeliveryPrice, setQDeliveryPrice] = useState('');
  const [qPromoText, setQPromoText] = useState('');
  const [qPromoPct, setQPromoPct] = useState('');

  // Bundle Form State
  const [bEstId, setBEstId] = useState('little-caesars-mx');
  const [bBranch, setBBranch] = useState('');
  const [bName, setBName] = useState('');
  const [bPickupPrice, setBPickupPrice] = useState('');
  const [bDeliveryPrice, setBDeliveryPrice] = useState('');
  const [bPizzaSlices, setBPizzaSlices] = useState('16');
  const [bSodaLiters, setBSodaLiters] = useState('2');
  const [bPromoText, setBPromoText] = useState('');

  // Fee editor state
  const [feeEstId, setFeeEstId] = useState('little-caesars-mx');
  const currentFeeEst =
    establishments.find((e) => e.id === feeEstId) ?? DEFAULT_ESTABLISHMENTS[0];
  const existingFee = feePolicies.find((f) => f.establishmentId === feeEstId);

  const [feeDelivery, setFeeDelivery] = useState(
    String(existingFee?.deliveryFee ?? currentFeeEst.defaultDeliveryFee),
  );
  const [feeService, setFeeService] = useState(
    String(existingFee?.serviceFee ?? currentFeeEst.defaultServiceFee),
  );
  const [feeMinOrder, setFeeMinOrder] = useState(
    String(existingFee?.minOrderAmount ?? currentFeeEst.defaultMinOrder),
  );
  const [feeTravel, setFeeTravel] = useState(
    String(existingFee?.estimatedTravelCost ?? currentFeeEst.defaultTravelCost),
  );
  const [feeDiscount, setFeeDiscount] = useState(
    String(existingFee?.storeDiscountAmount ?? 0),
  );
  const [feeTaxIncluded, setFeeTaxIncluded] = useState(
    existingFee?.taxIncluded ?? currentFeeEst.defaultTaxIncluded,
  );

  function loadFeeFormForStore(estId: string) {
    setFeeEstId(estId);
    const est = establishments.find((e) => e.id === estId) ?? DEFAULT_ESTABLISHMENTS[0];
    const pol = feePolicies.find((f) => f.establishmentId === estId);
    setFeeDelivery(String(pol?.deliveryFee ?? est.defaultDeliveryFee));
    setFeeService(String(pol?.serviceFee ?? est.defaultServiceFee));
    setFeeMinOrder(String(pol?.minOrderAmount ?? est.defaultMinOrder));
    setFeeTravel(String(pol?.estimatedTravelCost ?? est.defaultTravelCost));
    setFeeDiscount(String(pol?.storeDiscountAmount ?? 0));
    setFeeTaxIncluded(pol?.taxIncluded ?? est.defaultTaxIncluded);
  }

  function handleRequestGeolocation() {
    if (!navigator.geolocation) {
      setGeoMessage('Geolocation is not supported by this browser. Enter your city and postal code manually.');
      return;
    }
    setGeoMessage('Requesting location permission...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onChangeLocation({
          ...location,
          latitude: Number(pos.coords.latitude.toFixed(4)),
          longitude: Number(pos.coords.longitude.toFixed(4)),
        });
        setGeoMessage(
          `Coordinates captured (${pos.coords.latitude.toFixed(3)}, ${pos.coords.longitude.toFixed(3)}). Confirm your city & 5-digit postal code for branch accuracy.`,
        );
      },
      () => {
        setGeoMessage('Location permission denied. Enter your city and postal code manually.');
      },
      { timeout: 6000 },
    );
  }

  function toggleTargetProfile(key: ServingProfileKey) {
    setSelectedProfiles((prev) => {
      if (prev.includes(key)) {
        return prev.length > 1 ? prev.filter((k) => k !== key) : prev;
      }
      return [...prev, key];
    });
  }

  function handleSubmitQuote(e: FormEvent) {
    e.preventDefault();
    if (!qName.trim()) return;
    const est =
      establishments.find((x) => x.id === qEstId) ?? DEFAULT_ESTABLISHMENTS[0];
    const pickup = qPickupPrice.trim() !== '' ? Math.max(0, Number(qPickupPrice)) : null;
    const delivery =
      qDeliveryPrice.trim() !== '' ? Math.max(0, Number(qDeliveryPrice)) : pickup;
    const def = DEFAULT_PROFILES[qProfile];

    const quote: StoreProductQuote = {
      id: uid('quote'),
      establishmentId: est.id,
      establishmentName: est.name,
      branchName:
        qBranch.trim() ||
        `${est.name} ${location.city || 'Local'}${location.postalCode ? ` (CP ${location.postalCode})` : ''}`,
      city: location.city,
      postalCode: location.postalCode,
      productName: qName.trim(),
      brand: qBrand.trim(),
      category: def.defaultCategory,
      servingProfile: qProfile,
      packageSize: Math.max(0.01, Number(qSize) || 1),
      packageUnit: qUnit,
      pickupPrice: pickup,
      deliveryPrice: delivery,
      currency: config.currency,
      inStock: true,
      promotionActive: Boolean(qPromoText.trim() || Number(qPromoPct) > 0),
      promotionText: qPromoText.trim() || undefined,
      promotionDiscountPercent: Number(qPromoPct) > 0 ? Number(qPromoPct) : undefined,
      sourceName: 'Manual local branch entry',
      sourceType: 'manual_user',
      verificationStatus: 'user_provided',
      lastVerifiedAt: new Date().toISOString(),
    };

    onAddQuote(quote);
    setQName('');
    setQBrand('');
    setQPickupPrice('');
    setQDeliveryPrice('');
    setQPromoText('');
    setQPromoPct('');
  }

  function handleSubmitBundle(e: FormEvent) {
    e.preventDefault();
    if (!bName.trim()) return;
    const est =
      establishments.find((x) => x.id === bEstId) ?? DEFAULT_ESTABLISHMENTS[0];
    const pickup = bPickupPrice.trim() !== '' ? Math.max(0, Number(bPickupPrice)) : null;
    const delivery =
      bDeliveryPrice.trim() !== '' ? Math.max(0, Number(bDeliveryPrice)) : pickup;

    const components: StoreBundleQuote['components'] = [];
    if (Number(bPizzaSlices) > 0) {
      components.push({
        servingProfile: 'pizza',
        label: `${bPizzaSlices} pizza slices`,
        quantity: Number(bPizzaSlices),
        unit: 'slices',
      });
    }
    if (Number(bSodaLiters) > 0) {
      components.push({
        servingProfile: 'soda_drinks',
        label: `${bSodaLiters} L soda`,
        quantity: Number(bSodaLiters),
        unit: 'L',
      });
    }
    if (components.length === 0) return;

    const bundle: StoreBundleQuote = {
      id: uid('bundle'),
      establishmentId: est.id,
      establishmentName: est.name,
      branchName:
        bBranch.trim() ||
        `${est.name} ${location.city || 'Local'}${location.postalCode ? ` (CP ${location.postalCode})` : ''}`,
      city: location.city,
      postalCode: location.postalCode,
      bundleName: bName.trim(),
      description: components.map((c) => c.label).join(' + '),
      components,
      pickupPrice: pickup,
      deliveryPrice: delivery,
      currency: config.currency,
      promotionActive: Boolean(bPromoText.trim()),
      promotionText: bPromoText.trim() || undefined,
      sourceName: 'Manual local branch entry',
      sourceType: 'manual_user',
      verificationStatus: 'user_provided',
      lastVerifiedAt: new Date().toISOString(),
    };

    onAddBundle(bundle);
    setBName('');
    setBPickupPrice('');
    setBDeliveryPrice('');
    setBPromoText('');
  }

  function handleSaveFees(e: FormEvent) {
    e.preventDefault();
    onSaveFeePolicy({
      establishmentId: feeEstId,
      deliveryFee: Math.max(0, Number(feeDelivery) || 0),
      serviceFee: Math.max(0, Number(feeService) || 0),
      minOrderAmount: Math.max(0, Number(feeMinOrder) || 0),
      storeDiscountAmount: Math.max(0, Number(feeDiscount) || 0),
      taxIncluded: feeTaxIncluded,
      taxRate: 0.16,
      estimatedTravelCost: Math.max(0, Number(feeTravel) || 0),
    });
  }

  const optimization = useMemo(
    () =>
      runStorePriceOptimization({
        config,
        location,
        targetProfiles: selectedProfiles,
        quotes,
        bundles,
        feePolicies,
        establishments,
        assumptions,
      }),
    [
      config,
      location,
      selectedProfiles,
      quotes,
      bundles,
      feePolicies,
      establishments,
      assumptions,
    ],
  );

  const strategyCards: Array<{ label: string; plan: ShoppingStrategyPlan | null }> = [
    { label: 'Single Store · Pickup', plan: optimization.singleStorePickup },
    { label: 'Single Store · Delivery', plan: optimization.singleStoreDelivery },
    { label: 'Smart Multi-Store · Pickup', plan: optimization.multiStorePickup },
    { label: 'Smart Multi-Store · Delivery', plan: optimization.multiStoreDelivery },
  ];

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Store Price Comparison Engine</h1>
          <p className="page-subtitle">
            Compare normalized unit prices, restaurant bundles, pickup vs.
            delivery fees, and smart multi-store combinations across Mexican
            retailers and restaurants.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            id="stores-load-demo-btn"
            type="button"
            className="btn btn-secondary"
            onClick={onLoadDemoScenario}
          >
            <Tag size={14} />
            Load Unverified MX Demo Scenario
          </button>
        </div>
      </div>

      {/* Location & Fulfillment Selector */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              <Compass size={16} />
              Location &amp; Fulfillment Preferences
            </h2>
            <p className="card-description">
              Branch pricing, promotions, delivery fees, and stock vary by city
              and postal code. National averages are never shown as verified
              local prices.
            </p>
          </div>
          <button
            id="stores-geolocate-btn"
            type="button"
            className="btn btn-sm btn-secondary"
            onClick={handleRequestGeolocation}
          >
            Use My Location
          </button>
        </div>

        <div className="form-grid">
          <div className="field">
            <label htmlFor="loc-city">City</label>
            <input
              id="loc-city"
              className="input"
              type="text"
              placeholder="e.g. Ciudad de México, Guadalajara, Monterrey"
              value={location.city}
              onChange={(e) =>
                onChangeLocation({ ...location, city: e.target.value })
              }
            />
          </div>
          <div className="field">
            <label htmlFor="loc-cp">Postal Code (Código Postal)</label>
            <input
              id="loc-cp"
              className="input mono"
              type="text"
              maxLength={10}
              placeholder="e.g. 06600"
              value={location.postalCode}
              onChange={(e) =>
                onChangeLocation({ ...location, postalCode: e.target.value })
              }
            />
          </div>
          <div className="field">
            <label>Preferred Fulfillment</label>
            <div className="segmented" role="group" aria-label="Fulfillment mode">
              {(['pickup', 'delivery'] as FulfillmentMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  id={`loc-fulfillment-${m}`}
                  className={location.fulfillment === m ? 'active' : ''}
                  onClick={() => onChangeLocation({ ...location, fulfillment: m })}
                >
                  {m === 'pickup' ? 'Pickup (In-Store)' : 'Delivery'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {geoMessage && (
          <div className="alert alert-info" style={{ marginTop: 12 }}>
            <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{geoMessage}</span>
          </div>
        )}

        <div className="divider" />
        <div>
          <div
            style={{
              fontSize: 12,
              fontWeight: 600,
              color: 'var(--ink-muted)',
              marginBottom: 7,
            }}
          >
            Categories to optimize across stores (quantities scaled for{' '}
            {config.totalGuests} guests):
          </div>
          <div className="chip-group">
            {COMPARE_PROFILES.map((key) => (
              <button
                key={key}
                type="button"
                className={`chip ${selectedProfiles.includes(key) ? 'active' : ''}`}
                onClick={() => toggleTargetProfile(key)}
              >
                {DEFAULT_PROFILES[key].label.split(' (')[0]}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Supported Mexican Establishments & Adapter Status */}
      <div className="card">
        <div className="card-header" style={{ marginBottom: 10 }}>
          <div>
            <h2 className="card-title">
              <Store size={16} />
              Supported Mexican Retailers &amp; Adapter Status ({establishments.length})
            </h2>
            <p className="card-description">
              Modular fault-isolated adapters. When live automated retrieval is
              not configured or unavailable, record real branch prices below —
              never bypassed or fabricated.
            </p>
          </div>
        </div>
        <div className="chip-group">
          {establishments.map((est) => (
            <span
              key={est.id}
              className={`badge ${
                est.adapterStatus === 'live_available'
                  ? 'badge-ok'
                  : est.adapterStatus === 'configured_external'
                    ? 'badge-info'
                    : est.adapterStatus === 'unavailable'
                      ? 'badge-danger'
                      : 'badge-neutral'
              }`}
              title={est.adapterMessage}
            >
              {est.name} ·{' '}
              {est.adapterStatus === 'live_available'
                ? 'Live API'
                : est.adapterStatus === 'configured_external'
                  ? 'API Ready'
                  : est.adapterStatus === 'unavailable'
                    ? 'Unavailable'
                    : 'Local Branch Book'}
            </span>
          ))}
        </div>
      </div>

      {/* Add Local Branch Quote / Bundle / Store Fees */}
      <div className="card">
        <div className="card-header">
          <div className="segmented" role="tablist">
            <button
              type="button"
              className={entryMode === 'quote' ? 'active' : ''}
              onClick={() => setEntryMode('quote')}
            >
              <Plus size={13} style={{ display: 'inline', marginRight: 4 }} />
              Add Store Product Quote
            </button>
            <button
              type="button"
              className={entryMode === 'bundle' ? 'active' : ''}
              onClick={() => setEntryMode('bundle')}
            >
              <Package size={13} style={{ display: 'inline', marginRight: 4 }} />
              Add Restaurant Bundle / Combo
            </button>
            <button
              type="button"
              className={entryMode === 'fees' ? 'active' : ''}
              onClick={() => setEntryMode('fees')}
            >
              <Sliders size={13} style={{ display: 'inline', marginRight: 4 }} />
              Store Delivery, Service &amp; Travel Fees
            </button>
          </div>
        </div>

        {entryMode === 'quote' && (
          <form onSubmit={handleSubmitQuote}>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="sq-est">Establishment</label>
                <select
                  id="sq-est"
                  className="select"
                  value={qEstId}
                  onChange={(e) => setQEstId(e.target.value)}
                >
                  {establishments.map((est) => (
                    <option key={est.id} value={est.id}>
                      {est.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="sq-branch">Branch / Location</label>
                <input
                  id="sq-branch"
                  className="input"
                  placeholder="e.g. Sucursal Reforma"
                  value={qBranch}
                  onChange={(e) => setQBranch(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="sq-name">Product Name *</label>
                <input
                  id="sq-name"
                  className="input"
                  required
                  placeholder="e.g. Papas Clásicas, Hot-N-Ready"
                  value={qName}
                  onChange={(e) => setQName(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="sq-brand">Brand</label>
                <input
                  id="sq-brand"
                  className="input"
                  placeholder="e.g. Sabritas, Coca-Cola"
                  value={qBrand}
                  onChange={(e) => setQBrand(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="sq-prof">Category Profile</label>
                <select
                  id="sq-prof"
                  className="select"
                  value={qProfile}
                  onChange={(e) => {
                    const key = e.target.value as ServingProfileKey;
                    setQProfile(key);
                    setQSize(String(DEFAULT_PROFILES[key].defaultPackageSize));
                    setQUnit(DEFAULT_PROFILES[key].defaultPackageUnit);
                  }}
                >
                  {COMPARE_PROFILES.map((k) => (
                    <option key={k} value={k}>
                      {DEFAULT_PROFILES[k].label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="sq-size">Package Size &amp; Unit</label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    id="sq-size"
                    className="input mono"
                    type="number"
                    min={0.01}
                    step="any"
                    value={qSize}
                    onChange={(e) => setQSize(e.target.value)}
                  />
                  <select
                    className="select"
                    style={{ width: 105 }}
                    value={qUnit}
                    onChange={(e) => setQUnit(e.target.value as PackageUnit)}
                  >
                    {PACKAGE_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="field">
                <label htmlFor="sq-pickup">In-Store / Pickup Price ({config.currency})</label>
                <input
                  id="sq-pickup"
                  className="input mono"
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  placeholder="e.g. 85"
                  value={qPickupPrice}
                  onChange={(e) => setQPickupPrice(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="sq-delivery">Delivery Price ({config.currency})</label>
                <input
                  id="sq-delivery"
                  className="input mono"
                  type="number"
                  min={0}
                  step="0.01"
                  placeholder="Same as pickup if blank"
                  value={qDeliveryPrice}
                  onChange={(e) => setQDeliveryPrice(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="sq-promo">Active Promotion (optional)</label>
                <input
                  id="sq-promo"
                  className="input"
                  placeholder="e.g. 2x$150, Martes de promo"
                  value={qPromoText}
                  onChange={(e) => setQPromoText(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="sq-pct">Promo Discount % (optional)</label>
                <input
                  id="sq-pct"
                  className="input mono"
                  type="number"
                  min={0}
                  max={90}
                  placeholder="0"
                  value={qPromoPct}
                  onChange={(e) => setQPromoPct(e.target.value)}
                />
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}>
              <button id="sq-submit-btn" type="submit" className="btn btn-primary">
                <Plus size={14} /> Save Branch Quote
              </button>
            </div>
          </form>
        )}

        {entryMode === 'bundle' && (
          <form onSubmit={handleSubmitBundle}>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="sb-est">Restaurant / Store</label>
                <select
                  id="sb-est"
                  className="select"
                  value={bEstId}
                  onChange={(e) => setBEstId(e.target.value)}
                >
                  {establishments.map((est) => (
                    <option key={est.id} value={est.id}>
                      {est.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="sb-branch">Branch</label>
                <input
                  id="sb-branch"
                  className="input"
                  placeholder="e.g. Sucursal Insurgentes"
                  value={bBranch}
                  onChange={(e) => setBBranch(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="sb-name">Bundle / Combo Name *</label>
                <input
                  id="sb-name"
                  className="input"
                  required
                  placeholder="e.g. Combo Familiar 2 Pizzas + Refresco 2L"
                  value={bName}
                  onChange={(e) => setBName(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="sb-slices">Included Pizza Slices</label>
                <input
                  id="sb-slices"
                  className="input mono"
                  type="number"
                  min={0}
                  value={bPizzaSlices}
                  onChange={(e) => setBPizzaSlices(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="sb-soda">Included Soda (Liters)</label>
                <input
                  id="sb-soda"
                  className="input mono"
                  type="number"
                  min={0}
                  step="0.5"
                  value={bSodaLiters}
                  onChange={(e) => setBSodaLiters(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="sb-pickup">Pickup Price ({config.currency}) *</label>
                <input
                  id="sb-pickup"
                  className="input mono"
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  placeholder="e.g. 249"
                  value={bPickupPrice}
                  onChange={(e) => setBPickupPrice(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="sb-delivery">Delivery Price ({config.currency})</label>
                <input
                  id="sb-delivery"
                  className="input mono"
                  type="number"
                  min={0}
                  step="0.01"
                  placeholder="Same as pickup if blank"
                  value={bDeliveryPrice}
                  onChange={(e) => setBDeliveryPrice(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="sb-promo">Promotion Note</label>
                <input
                  id="sb-promo"
                  className="input"
                  placeholder="e.g. Incluye Crazy Bread"
                  value={bPromoText}
                  onChange={(e) => setBPromoText(e.target.value)}
                />
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}>
              <button id="sb-submit-btn" type="submit" className="btn btn-primary">
                <Plus size={14} /> Save Bundle
              </button>
            </div>
          </form>
        )}

        {entryMode === 'fees' && (
          <form onSubmit={handleSaveFees}>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="sf-est">Establishment</label>
                <select
                  id="sf-est"
                  className="select"
                  value={feeEstId}
                  onChange={(e) => loadFeeFormForStore(e.target.value)}
                >
                  {establishments.map((est) => (
                    <option key={est.id} value={est.id}>
                      {est.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="sf-deliv">Delivery Fee ({config.currency})</label>
                <input
                  id="sf-deliv"
                  className="input mono"
                  type="number"
                  min={0}
                  value={feeDelivery}
                  onChange={(e) => setFeeDelivery(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="sf-serv">Service / App Fee ({config.currency})</label>
                <input
                  id="sf-serv"
                  className="input mono"
                  type="number"
                  min={0}
                  value={feeService}
                  onChange={(e) => setFeeService(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="sf-min">Minimum Delivery Order</label>
                <input
                  id="sf-min"
                  className="input mono"
                  type="number"
                  min={0}
                  value={feeMinOrder}
                  onChange={(e) => setFeeMinOrder(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="sf-travel">Pickup Travel / Gas Cost</label>
                <input
                  id="sf-travel"
                  className="input mono"
                  type="number"
                  min={0}
                  value={feeTravel}
                  onChange={(e) => setFeeTravel(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="sf-disc">Store Discount ({config.currency})</label>
                <input
                  id="sf-disc"
                  className="input mono"
                  type="number"
                  min={0}
                  value={feeDiscount}
                  onChange={(e) => setFeeDiscount(e.target.value)}
                />
              </div>
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginTop: 14,
                flexWrap: 'wrap',
                gap: 10,
              }}
            >
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13.5 }}>
                <input
                  type="checkbox"
                  checked={feeTaxIncluded}
                  onChange={(e) => setFeeTaxIncluded(e.target.checked)}
                />
                Prices already include IVA / tax (standard in Mexico)
              </label>
              <button type="submit" className="btn btn-primary">
                Save Fee Policy
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Smart Multi-Store vs Single-Store & Pickup vs Delivery Comparison */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              <Truck size={17} />
              Complete Shopping Cost &amp; Smart Store Combination Optimizer
            </h2>
            <p className="card-description">{optimization.explanation}</p>
          </div>
          {optimization.recommendedPlan && (
            <button
              id="stores-apply-winning-btn"
              type="button"
              className="btn btn-primary"
              onClick={() => {
                onApplyStrategyToParty(optimization.recommendedPlan!);
                setAppliedPlanId(optimization.recommendedPlan!.strategyId);
              }}
            >
              {appliedPlanId === optimization.recommendedPlan.strategyId ? (
                <>
                  <CheckCircle2 size={15} /> Imported to Party Plan
                </>
              ) : (
                <>
                  <ShoppingCart size={15} /> Import Winning Plan
                </>
              )}
            </button>
          )}
        </div>

        {!optimization.recommendedPlan ? (
          <div className="empty-state" style={{ padding: '24px 12px' }}>
            <p>
              Add branch quotes above (or click <strong>Load Unverified MX Demo Scenario</strong>) to compare Single Store vs. Smart Multi-Store and Pickup vs. Delivery complete costs.
            </p>
          </div>
        ) : (
          <div className="grid-2">
            {strategyCards.map(({ label, plan }) => {
              if (!plan) return null;
              const isWinner =
                optimization.recommendedPlan?.strategyId === plan.strategyId;
              return (
                <div
                  key={label}
                  className="rec-item"
                  style={
                    isWinner
                      ? {
                          borderColor: 'var(--status-ok)',
                          background: 'var(--status-ok-soft)',
                        }
                      : undefined
                  }
                >
                  <div className="rec-header">
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong>{label}</strong>
                        {isWinner && <span className="badge badge-ok">Best Value</span>}
                        {!plan.allMinOrdersMet && (
                          <span className="badge badge-danger">Min order unmet</span>
                        )}
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)', marginTop: 3 }}>
                        Covers {plan.coveredProfiles.length}/{selectedProfiles.length} categories ·{' '}
                        {plan.storeOrders.length} store{plan.storeOrders.length === 1 ? '' : 's'}
                      </div>
                    </div>
                    <div className="mono" style={{ fontSize: 18, fontWeight: 700 }}>
                      {formatCurrency(plan.completeTotal, config.currency)}
                    </div>
                  </div>

                  <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }} className="mono">
                    Items: {formatCurrency(plan.itemsSubtotal, config.currency)}
                    {plan.totalFeesAndTravel > 0
                      ? ` + Fees/Travel: ${formatCurrency(plan.totalFeesAndTravel, config.currency)}`
                      : ''}
                    {plan.totalTaxes > 0
                      ? ` + Tax: ${formatCurrency(plan.totalTaxes, config.currency)}`
                      : ''}
                    {plan.totalDiscounts > 0
                      ? ` - Disc: ${formatCurrency(plan.totalDiscounts, config.currency)}`
                      : ''}
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {plan.storeOrders.map((ord) => (
                      <div
                        key={ord.establishmentId}
                        style={{
                          background: 'var(--bg-surface)',
                          border: '1px solid var(--border-subtle)',
                          borderRadius: 8,
                          padding: '8px 10px',
                          fontSize: 12.5,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                          <span>
                            {ord.establishmentName}{' '}
                            <span style={{ fontWeight: 400, color: 'var(--ink-muted)' }}>
                              ({ord.branchName})
                            </span>
                          </span>
                          <span className="mono">
                            {formatCurrency(ord.completeTotal, config.currency)}
                          </span>
                        </div>
                        <ul style={{ margin: '4px 0 0 16px', padding: 0 }}>
                          {ord.items.map((it, idx) => (
                            <li key={idx}>
                              {it.packagesNeeded}× {it.label} —{' '}
                              <span className="mono">
                                {formatCurrency(it.lineTotal, config.currency)}
                              </span>
                            </li>
                          ))}
                        </ul>
                        {!ord.minOrderMet && (
                          <div style={{ color: 'var(--status-danger)', marginTop: 4 }}>
                            Delivery minimum ({formatCurrency(ord.minOrderAmount, config.currency)}) short by{' '}
                            {formatCurrency(ord.minOrderShortfall, config.currency)}.
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Restaurant Bundles vs Individual Items */}
      {optimization.bundleEvaluations.length > 0 && (
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">
                <Package size={16} />
                Restaurant Bundle &amp; Combo Evaluation ({optimization.bundleEvaluations.length})
              </h2>
              <p className="card-description">
                Compares meal combos against buying individual pizzas &amp; drinks for {config.totalGuests} guests.
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {optimization.bundleEvaluations.map((ev) => {
              const badge = VERIFICATION_BADGES[ev.bundle.verificationStatus];
              return (
                <div className="rec-item" key={ev.bundle.id}>
                  <div className="rec-header">
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong>
                          {ev.establishmentName}: {ev.bundle.bundleName}
                        </strong>
                        <span className={`badge ${badge.className}`}>{badge.label}</span>
                        {ev.savingsVsIndividual !== null && ev.savingsVsIndividual > 0 && (
                          <span className="badge badge-ok">
                            Saves {formatCurrency(ev.savingsVsIndividual, config.currency)} vs individual
                          </span>
                        )}
                      </div>
                      <p style={{ fontSize: 13, color: 'var(--ink-secondary)', marginTop: 4 }}>
                        {ev.recommendation}
                      </p>
                      <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 3 }}>
                        Covers: {ev.coverageSummary} · Branch: {ev.bundle.branchName} · Checked:{' '}
                        {new Date(ev.bundle.lastVerifiedAt).toLocaleDateString()}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-icon btn-danger-ghost"
                      title="Delete bundle"
                      onClick={() => onDeleteBundle(ev.bundle.id)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Normalized Product-by-Product Comparison Tables */}
      {optimization.profileComparisons
        .filter((g) => g.comparisons.length > 0)
        .map((grp) => (
          <div className="card" key={grp.servingProfile}>
            <div className="card-header">
              <div>
                <h2 className="card-title">{grp.profileLabel} — Normalized Value Comparison</h2>
                <p className="card-description">
                  Estimated party need: <strong>{formatAmountWithUnit(grp.requiredAmount, grp.unit)}</strong> ({location.fulfillment} prices). Normalized so different package sizes are compared fairly.
                </p>
              </div>
            </div>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Establishment &amp; Branch</th>
                    <th>Product &amp; Size</th>
                    <th className="num-col">Unit Price</th>
                    <th className="num-col">Normalized Price</th>
                    <th className="num-col">Pkgs for Guests</th>
                    <th className="num-col">Total for Need</th>
                    <th>Verification</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {grp.comparisons.map((c) => {
                    const badge = VERIFICATION_BADGES[c.quote.verificationStatus];
                    return (
                      <tr key={c.quote.id}>
                        <td>
                          <strong>{c.quote.establishmentName}</strong>
                          <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                            {c.quote.branchName}
                          </div>
                        </td>
                        <td>
                          <div>
                            <strong>{c.quote.productName}</strong>{' '}
                            {c.quote.brand && (
                              <span style={{ color: 'var(--ink-muted)' }}>
                                ({c.quote.brand})
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                            {c.quote.packageSize} {c.quote.packageUnit}
                            {c.quote.promotionActive && c.quote.promotionText
                              ? ` · Promo: ${c.quote.promotionText}`
                              : ''}
                          </div>
                        </td>
                        <td className="num-col">
                          {formatCurrency(c.effectiveUnitPrice, config.currency)}
                        </td>
                        <td className="num-col">
                          <strong>
                            {formatCurrency(c.pricePerStandardUnit, config.currency)}/
                            {c.standardUnitLabel}
                          </strong>
                          {c.isBestUnitValue && (
                            <div>
                              <span className="badge badge-ok" style={{ fontSize: 10.5 }}>
                                Best unit value
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="num-col">
                          {c.packagesNeeded} pkg ({formatAmountWithUnit(c.totalQuantityProvided, grp.unit)})
                        </td>
                        <td className="num-col" style={{ fontWeight: 700 }}>
                          {formatCurrency(c.itemsSubtotal, config.currency)}
                          {c.isLowestTotalForNeed && (
                            <div>
                              <span className="badge badge-info" style={{ fontSize: 10.5 }}>
                                Lowest total
                              </span>
                            </div>
                          )}
                        </td>
                        <td>
                          <span className={`badge ${badge.className}`}>{badge.label}</span>
                          <div style={{ fontSize: 11, color: 'var(--ink-muted)', marginTop: 2 }}>
                            {new Date(c.quote.lastVerifiedAt).toLocaleDateString()}
                          </div>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-icon btn-danger-ghost"
                            title="Delete quote"
                            onClick={() => onDeleteQuote(c.quote.id)}
                          >
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ))}
    </>
  );
}
