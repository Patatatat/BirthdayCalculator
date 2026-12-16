import {
  ArrowLeftRight,
  Edit3,
  Minus,
  Plus,
  Scale,
  Trash2,
  X,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  CATEGORY_LABELS,
  DEFAULT_PROFILES,
  formatAmountWithUnit,
  formatCurrency,
  inferServingProfile,
  type FullCalculationResult,
  type PackageUnit,
  type PartyConfig,
  type PriceSource,
  type ProductCategory,
  type ProductItem,
  type ServingProfileKey,
} from '../../shared/index.ts';

interface ProductsSectionProps {
  config: PartyConfig;
  products: ProductItem[];
  calculation: FullCalculationResult;
  onAddProduct: (product: Omit<ProductItem, 'id'>) => void;
  onUpdateProduct: (id: string, patch: Partial<ProductItem>) => void;
  onDeleteProduct: (id: string) => void;
  onSwitchAlternative: (
    currentProductId: string,
    alternativeProductId: string,
    recommendedPackages: number,
  ) => void;
}

interface ProductFormState {
  editingId: string | null;
  name: string;
  store: string;
  category: ProductCategory;
  servingProfile: ServingProfileKey;
  unitPriceStr: string;
  priceSource: PriceSource;
  packageSizeStr: string;
  packageUnit: PackageUnit;
  packagesCountStr: string;
  description: string;
  comparisonGroup: string;
  isAlternativeOnly: boolean;
}

const INITIAL_FORM: ProductFormState = {
  editingId: null,
  name: '',
  store: '',
  category: 'food',
  servingProfile: 'pizza',
  unitPriceStr: '',
  priceSource: 'user',
  packageSizeStr: '8',
  packageUnit: 'slices',
  packagesCountStr: '1',
  description: '',
  comparisonGroup: '',
  isAlternativeOnly: false,
};

const QUICK_TEMPLATES: Array<{
  label: string;
  name: string;
  category: ProductCategory;
  servingProfile: ServingProfileKey;
  packageSize: number;
  packageUnit: PackageUnit;
  comparisonGroup: string;
}> = [
  {
    label: '+ Pizza Box (8 slices)',
    name: 'Pizza Box',
    category: 'food',
    servingProfile: 'pizza',
    packageSize: 8,
    packageUnit: 'slices',
    comparisonGroup: 'pizza',
  },
  {
    label: '+ Giant Chips Bag (400g)',
    name: 'Giant Chips Bag',
    category: 'snacks',
    servingProfile: 'chips_snacks',
    packageSize: 400,
    packageUnit: 'g',
    comparisonGroup: 'chips',
  },
  {
    label: '+ Large Soda (2.5 L)',
    name: 'Large Soda',
    category: 'drinks',
    servingProfile: 'soda_drinks',
    packageSize: 2.5,
    packageUnit: 'L',
    comparisonGroup: 'soda',
  },
  {
    label: '+ Birthday Cake (12 slices)',
    name: 'Birthday Cake',
    category: 'desserts',
    servingProfile: 'cake_dessert',
    packageSize: 12,
    packageUnit: 'portions',
    comparisonGroup: 'cake',
  },
  {
    label: '+ Disposable Plates (25 pcs)',
    name: 'Disposable Plates',
    category: 'disposables',
    servingProfile: 'plates',
    packageSize: 25,
    packageUnit: 'pieces',
    comparisonGroup: 'plates',
  },
  {
    label: '+ Disposable Cups (25 pcs)',
    name: 'Disposable Cups',
    category: 'disposables',
    servingProfile: 'cups',
    packageSize: 25,
    packageUnit: 'pieces',
    comparisonGroup: 'cups',
  },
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

export function ProductsSection({
  config,
  products,
  calculation,
  onAddProduct,
  onUpdateProduct,
  onDeleteProduct,
  onSwitchAlternative,
}: ProductsSectionProps) {
  const [form, setForm] = useState<ProductFormState>(INITIAL_FORM);
  const [formError, setFormError] = useState<string | null>(null);

  const activeProducts = products.filter((p) => !p.isAlternativeOnly);
  const comparisonProducts = products.filter((p) => p.isAlternativeOnly);

  const recByProductId = new Map(
    calculation.recommendations.map((r) => [r.productId, r]),
  );

  function applyQuickTemplate(tpl: (typeof QUICK_TEMPLATES)[number]) {
    setForm({
      ...INITIAL_FORM,
      name: tpl.name,
      category: tpl.category,
      servingProfile: tpl.servingProfile,
      packageSizeStr: String(tpl.packageSize),
      packageUnit: tpl.packageUnit,
      comparisonGroup: tpl.comparisonGroup,
      unitPriceStr: '',
      priceSource: 'user',
    });
    setFormError(null);
  }

  function startEdit(item: ProductItem) {
    setForm({
      editingId: item.id,
      name: item.name,
      store: item.store,
      category: item.category,
      servingProfile: item.servingProfile,
      unitPriceStr: item.unitPrice !== null ? String(item.unitPrice) : '',
      priceSource: item.priceSource,
      packageSizeStr: String(item.packageSize),
      packageUnit: item.packageUnit,
      packagesCountStr: String(item.packagesCount),
      description: item.description ?? '',
      comparisonGroup: item.comparisonGroup ?? '',
      isAlternativeOnly: Boolean(item.isAlternativeOnly),
    });
    setFormError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function startCompareOption(baseItem: ProductItem) {
    setForm({
      ...INITIAL_FORM,
      name: `${baseItem.name} (Alt Size / Store)`,
      store: '',
      category: baseItem.category,
      servingProfile: baseItem.servingProfile,
      packageSizeStr: String(baseItem.packageSize),
      packageUnit: baseItem.packageUnit,
      packagesCountStr: '1',
      comparisonGroup: baseItem.comparisonGroup || baseItem.servingProfile,
      isAlternativeOnly: true,
    });
    setFormError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmedName = form.name.trim();
    if (!trimmedName) {
      setFormError('Please enter a product name.');
      return;
    }

    const pkgSize = Number(form.packageSizeStr);
    if (!Number.isFinite(pkgSize) || pkgSize <= 0) {
      setFormError('Package size must be greater than 0.');
      return;
    }

    const pkgCount = Math.max(0, Math.floor(Number(form.packagesCountStr) || 0));
    const trimmedPrice = form.unitPriceStr.trim();

    let unitPrice: number | null = null;
    let priceSource: PriceSource = form.priceSource;

    if (trimmedPrice === '') {
      unitPrice = null;
      priceSource = 'missing';
    } else {
      const parsedPrice = Number(trimmedPrice);
      if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
        setFormError('Unit price must be a non-negative number.');
        return;
      }
      unitPrice = parsedPrice;
      priceSource = form.priceSource === 'ai_estimate' ? 'ai_estimate' : 'user';
    }

    const payload: Omit<ProductItem, 'id'> = {
      name: trimmedName,
      store: form.store.trim(),
      category: form.category,
      servingProfile: form.servingProfile,
      unitPrice,
      priceSource,
      packageSize: pkgSize,
      packageUnit: form.packageUnit,
      packagesCount: pkgCount,
      description: form.description.trim() || undefined,
      purchased: false,
      comparisonGroup: form.comparisonGroup.trim() || undefined,
      isAlternativeOnly: form.isAlternativeOnly,
    };

    if (form.editingId) {
      const existing = products.find((p) => p.id === form.editingId);
      onUpdateProduct(form.editingId, {
        ...payload,
        purchased: existing?.purchased ?? false,
      });
    } else {
      onAddProduct(payload);
    }

    setForm(INITIAL_FORM);
    setFormError(null);
  }

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Products & Price Calculator</h1>
          <p className="page-subtitle">
            Enter products with your real store prices. Changing any quantity
            recalculates your entire party budget immediately.
          </p>
        </div>
      </div>

      {/* Add / Edit Product Form */}
      <form className="card" onSubmit={handleSubmit}>
        <div className="card-header">
          <div>
            <h2 className="card-title">
              {form.editingId
                ? `Editing: ${form.name}`
                : form.isAlternativeOnly
                  ? 'Add Comparison Option (Alternative Size / Store)'
                  : 'Add Product to Plan'}
            </h2>
            <p className="card-description">
              Leave price blank if you haven&apos;t checked the store yet — it
              will be tagged &quot;Price needed&quot; rather than guessed.
            </p>
          </div>
          {form.editingId && (
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => setForm(INITIAL_FORM)}
            >
              <X size={14} /> Cancel Edit
            </button>
          )}
        </div>

        {/* Quick-fill structural templates (no fake prices!) */}
        {!form.editingId && (
          <div style={{ marginBottom: 14 }}>
            <div
              style={{
                fontSize: 12,
                fontWeight: 600,
                color: 'var(--ink-muted)',
                marginBottom: 6,
              }}
            >
              Quick size presets (no fake store prices):
            </div>
            <div className="chip-group">
              {QUICK_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.label}
                  type="button"
                  className="chip"
                  onClick={() => applyQuickTemplate(tpl)}
                >
                  {tpl.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {formError && (
          <div className="alert alert-danger" style={{ marginBottom: 14 }}>
            {formError}
          </div>
        )}

        <div className="form-grid">
          <div className="field">
            <label htmlFor="prod-name">Product Name *</label>
            <input
              id="prod-name"
              className="input"
              type="text"
              placeholder="e.g. Giant chips bag"
              value={form.name}
              onChange={(e) => {
                const name = e.target.value;
                const inferred = inferServingProfile(name, form.category);
                setForm((prev) => ({
                  ...prev,
                  name,
                  servingProfile: prev.editingId ? prev.servingProfile : inferred,
                }));
              }}
            />
          </div>

          <div className="field">
            <label htmlFor="prod-store">Store / Establishment</label>
            <input
              id="prod-store"
              className="input"
              type="text"
              placeholder="e.g. Local Pizzeria"
              value={form.store}
              onChange={(e) => setForm({ ...form, store: e.target.value })}
            />
          </div>

          <div className="field">
            <label htmlFor="prod-category">Category</label>
            <select
              id="prod-category"
              className="select"
              value={form.category}
              onChange={(e) => {
                const category = e.target.value as ProductCategory;
                setForm((prev) => ({
                  ...prev,
                  category,
                  servingProfile: inferServingProfile(prev.name, category),
                }));
              }}
            >
              {(Object.keys(CATEGORY_LABELS) as ProductCategory[]).map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="prod-profile">Quantity Recommendation Profile</label>
            <select
              id="prod-profile"
              className="select"
              value={form.servingProfile}
              onChange={(e) => {
                const servingProfile = e.target.value as ServingProfileKey;
                const def = DEFAULT_PROFILES[servingProfile];
                setForm((prev) => ({
                  ...prev,
                  servingProfile,
                  packageUnit: prev.editingId
                    ? prev.packageUnit
                    : def.defaultPackageUnit,
                  packageSizeStr: prev.editingId
                    ? prev.packageSizeStr
                    : String(def.defaultPackageSize),
                }));
              }}
            >
              {(Object.keys(DEFAULT_PROFILES) as ServingProfileKey[]).map((k) => (
                <option key={k} value={k}>
                  {DEFAULT_PROFILES[k].label}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="prod-price">Unit Price ({config.currency})</label>
            <input
              id="prod-price"
              className="input mono"
              type="number"
              min={0}
              step="0.01"
              placeholder="Optional"
              value={form.unitPriceStr}
              onChange={(e) =>
                setForm({ ...form, unitPriceStr: e.target.value })
              }
            />
          </div>

          <div className="field">
            <label htmlFor="prod-price-source">Price Provenance</label>
            <select
              id="prod-price-source"
              className="select"
              value={form.unitPriceStr.trim() === '' ? 'missing' : form.priceSource}
              onChange={(e) =>
                setForm({ ...form, priceSource: e.target.value as PriceSource })
              }
            >
              <option value="user">Actual Store Price (Entered)</option>
              <option value="ai_estimate">Estimate (Not Verified Store Price)</option>
              <option value="missing">Price Needed (Blank)</option>
            </select>
          </div>

          <div className="field">
            <label htmlFor="prod-pkg-size">Package Size *</label>
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                id="prod-pkg-size"
                className="input mono"
                type="number"
                min={0.01}
                step="any"
                value={form.packageSizeStr}
                onChange={(e) =>
                  setForm({ ...form, packageSizeStr: e.target.value })
                }
              />
              <select
                id="prod-pkg-unit"
                className="select"
                style={{ width: 115, flexShrink: 0 }}
                value={form.packageUnit}
                onChange={(e) =>
                  setForm({ ...form, packageUnit: e.target.value as PackageUnit })
                }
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
            <label htmlFor="prod-pkg-count">Packages to Buy</label>
            <input
              id="prod-pkg-count"
              className="input mono"
              type="number"
              min={0}
              step={1}
              disabled={form.isAlternativeOnly}
              value={form.packagesCountStr}
              onChange={(e) =>
                setForm({ ...form, packagesCountStr: e.target.value })
              }
            />
          </div>
        </div>

        <div
          className="form-grid"
          style={{ marginTop: 12, alignItems: 'end' }}
        >
          <div className="field">
            <label htmlFor="prod-desc">Optional Description / Notes</label>
            <input
              id="prod-desc"
              className="input"
              type="text"
              placeholder="e.g. Combo deal, vegan"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>

          <div className="field">
            <label htmlFor="prod-group">Comparison Group (optional)</label>
            <input
              id="prod-group"
              className="input"
              type="text"
              placeholder="e.g. chips, pizza, soda"
              value={form.comparisonGroup}
              onChange={(e) =>
                setForm({ ...form, comparisonGroup: e.target.value })
              }
            />
          </div>

          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              height: 40,
              cursor: 'pointer',
              fontSize: 13.5,
            }}
          >
            <input
              id="prod-alt-only"
              type="checkbox"
              checked={form.isAlternativeOnly}
              onChange={(e) =>
                setForm({ ...form, isAlternativeOnly: e.target.checked })
              }
            />
            <span>Compare only (exclude from total)</span>
          </label>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            marginTop: 16,
            gap: 8,
          }}
        >
          <button id="prod-submit-btn" type="submit" className="btn btn-primary">
            <Plus size={15} />
            {form.editingId
              ? 'Save Product Changes'
              : form.isAlternativeOnly
                ? 'Add Comparison Option'
                : 'Add Product'}
          </button>
        </div>
      </form>

      {/* Active Products Table */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              Planned Products ({activeProducts.length})
            </h2>
            <p className="card-description">
              Formula: Total = Unit price × Packages. Adjust quantities inline
              with − / +.
            </p>
          </div>
          <div className="mono" style={{ fontWeight: 700, fontSize: 15 }}>
            Total: {formatCurrency(calculation.budget.totalCost, config.currency)}
          </div>
        </div>

        {activeProducts.length === 0 ? (
          <div className="empty-state" style={{ padding: '24px 12px' }}>
            <p>
              No products added yet. Use the form above (or quick presets) to
              add your first item.
            </p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Product & Store</th>
                  <th>Package</th>
                  <th>Unit Price</th>
                  <th>Packages</th>
                  <th className="num-col">Total</th>
                  <th>Quantity Fit</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {activeProducts.map((item) => {
                  const calc = calculation.budget.itemCalculations[item.id];
                  const rec = recByProductId.get(item.id);
                  return (
                    <tr key={item.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{item.name}</div>
                        <div
                          style={{
                            fontSize: 12,
                            color: 'var(--ink-muted)',
                            display: 'flex',
                            gap: 6,
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            marginTop: 2,
                          }}
                        >
                          <span>{item.store || 'No store set'}</span>
                          <span>·</span>
                          <span>{CATEGORY_LABELS[item.category]}</span>
                          {item.description && (
                            <>
                              <span>·</span>
                              <span>{item.description}</span>
                            </>
                          )}
                        </div>
                      </td>

                      <td>
                        <div className="mono" style={{ fontSize: 13 }}>
                          {item.packageSize} {item.packageUnit}
                        </div>
                        {calc?.pricePerStandardUnit !== null && (
                          <div
                            style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}
                            className="mono"
                          >
                            {formatCurrency(
                              calc.pricePerStandardUnit,
                              config.currency,
                            )}
                            /{calc.standardUnitLabel}
                          </div>
                        )}
                      </td>

                      <td>
                        {calc?.hasPrice ? (
                          <div>
                            <div className="mono" style={{ fontWeight: 600 }}>
                              {formatCurrency(item.unitPrice ?? 0, config.currency)}
                            </div>
                            <span
                              className={`badge ${
                                item.priceSource === 'ai_estimate'
                                  ? 'badge-estimate'
                                  : 'badge-neutral'
                              }`}
                              style={{ marginTop: 3, fontSize: 10.5 }}
                            >
                              {item.priceSource === 'ai_estimate'
                                ? 'Estimate'
                                : 'Actual'}
                            </span>
                          </div>
                        ) : (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <input
                              aria-label={`Enter price for ${item.name}`}
                              className="input input-inline"
                              type="number"
                              min={0}
                              step="0.01"
                              placeholder="Price..."
                              onBlur={(e) => {
                                const val = e.target.value.trim();
                                if (val !== '') {
                                  const num = Number(val);
                                  if (Number.isFinite(num) && num >= 0) {
                                    onUpdateProduct(item.id, {
                                      unitPrice: num,
                                      priceSource: 'user',
                                    });
                                  }
                                }
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  (e.target as HTMLInputElement).blur();
                                }
                              }}
                            />
                            <span className="badge badge-warn">Needed</span>
                          </div>
                        )}
                      </td>

                      <td>
                        <div className="qty-stepper">
                          <button
                            type="button"
                            aria-label={`Decrease ${item.name} quantity`}
                            onClick={() =>
                              onUpdateProduct(item.id, {
                                packagesCount: Math.max(0, item.packagesCount - 1),
                              })
                            }
                          >
                            <Minus size={13} />
                          </button>
                          <span>{item.packagesCount}</span>
                          <button
                            type="button"
                            aria-label={`Increase ${item.name} quantity`}
                            onClick={() =>
                              onUpdateProduct(item.id, {
                                packagesCount: item.packagesCount + 1,
                              })
                            }
                          >
                            <Plus size={13} />
                          </button>
                        </div>
                        {calc && (
                          <div
                            style={{
                              fontSize: 11.5,
                              color: 'var(--ink-muted)',
                              marginTop: 3,
                            }}
                          >
                            Total:{' '}
                            {formatAmountWithUnit(
                              calc.totalQuantityNormalized,
                              calc.normalizedUnit,
                            )}
                          </div>
                        )}
                      </td>

                      <td className="num-col" style={{ fontWeight: 700 }}>
                        {calc?.hasPrice
                          ? formatCurrency(calc.totalCost, config.currency)
                          : '—'}
                      </td>

                      <td>
                        {rec && rec.status !== 'not_applicable' ? (
                          <div>
                            <span
                              className={`badge ${
                                rec.status === 'optimal'
                                  ? 'badge-ok'
                                  : rec.status === 'insufficient'
                                    ? 'badge-danger'
                                    : 'badge-warn'
                              }`}
                            >
                              {rec.status === 'optimal'
                                ? `Good (${rec.coveragePercent}%)`
                                : rec.status === 'insufficient'
                                  ? `Short (${rec.coveragePercent}%)`
                                  : `Surplus (${rec.coveragePercent}%)`}
                            </span>
                            {rec.selectedPackages !== rec.recommendedPackages && (
                              <div style={{ marginTop: 4 }}>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-ghost"
                                  style={{ padding: '2px 6px', fontSize: 11.5 }}
                                  onClick={() =>
                                    onUpdateProduct(item.id, {
                                      packagesCount: rec.recommendedPackages,
                                    })
                                  }
                                >
                                  Use rec: {rec.recommendedPackages}
                                </button>
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="badge badge-neutral">Manual</span>
                        )}
                      </td>

                      <td>
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'flex-end',
                            gap: 4,
                          }}
                        >
                          <button
                            type="button"
                            title="Add competing option to compare price per serving"
                            className="btn btn-icon btn-ghost"
                            onClick={() => startCompareOption(item)}
                          >
                            <Scale size={14} />
                          </button>
                          <button
                            type="button"
                            title="Edit product"
                            className="btn btn-icon btn-ghost"
                            onClick={() => startEdit(item)}
                          >
                            <Edit3 size={14} />
                          </button>
                          <button
                            type="button"
                            title="Remove product"
                            className="btn btn-icon btn-danger-ghost"
                            onClick={() => onDeleteProduct(item.id)}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Product Comparator Shelf (Comparison-Only Options) */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              <Scale size={16} />
              Product Comparison Shelf ({comparisonProducts.length})
            </h2>
            <p className="card-description">
              Add alternative package sizes or stores (e.g., giant chips bag vs.
              small bags, or pizza combo vs. single boxes) to compare unit value
              without double-counting your budget.
            </p>
          </div>
        </div>

        {comparisonProducts.length === 0 ? (
          <p style={{ fontSize: 13.5, color: 'var(--ink-secondary)' }}>
            No comparison options yet. Click the scale icon (<Scale size={13} />
            ) on any product above or check &quot;Compare only&quot; in the form
            to compare a competing size or store price.
          </p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Alternative Option</th>
                  <th>Package Size</th>
                  <th className="num-col">Unit Price</th>
                  <th className="num-col">Price / Std Unit</th>
                  <th>Verdict</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {comparisonProducts.map((alt) => {
                  const calc = calculation.budget.itemCalculations[alt.id];
                  const winningAlt = calculation.alternatives.find(
                    (a) => a.alternativeProductId === alt.id,
                  );
                  return (
                    <tr key={alt.id}>
                      <td>
                        <strong>{alt.name}</strong>
                        <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                          {alt.store || 'No store set'} ·{' '}
                          {DEFAULT_PROFILES[alt.servingProfile].label}
                        </div>
                      </td>
                      <td className="mono">
                        {alt.packageSize} {alt.packageUnit}
                      </td>
                      <td className="num-col">
                        {calc?.hasPrice
                          ? formatCurrency(alt.unitPrice ?? 0, config.currency)
                          : 'Price needed'}
                      </td>
                      <td className="num-col">
                        {calc?.pricePerStandardUnit !== null
                          ? `${formatCurrency(calc.pricePerStandardUnit, config.currency)}/${calc.standardUnitLabel}`
                          : '—'}
                      </td>
                      <td>
                        {winningAlt ? (
                          <span className="badge badge-ok">
                            Saves{' '}
                            {formatCurrency(
                              winningAlt.estimatedSavings,
                              config.currency,
                            )}{' '}
                            ({winningAlt.alternativePackagesNeeded} pkgs)
                          </span>
                        ) : (
                          <span className="badge badge-neutral">
                            Not cheaper for full guest need
                          </span>
                        )}
                      </td>
                      <td>
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'flex-end',
                            gap: 4,
                          }}
                        >
                          {winningAlt && (
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              onClick={() =>
                                onSwitchAlternative(
                                  winningAlt.currentProductId,
                                  alt.id,
                                  winningAlt.alternativePackagesNeeded,
                                )
                              }
                            >
                              <ArrowLeftRight size={13} />
                              Switch
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-icon btn-ghost"
                            onClick={() => startEdit(alt)}
                          >
                            <Edit3 size={14} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-icon btn-danger-ghost"
                            onClick={() => onDeleteProduct(alt.id)}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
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
