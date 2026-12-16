import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ListChecks,
  MapPin,
  PackagePlus,
  Sparkles,
  Store,
  TrendingDown,
  Users,
  Wallet,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  formatCurrency,
  type FullCalculationResult,
  type PartyConfig,
  type ProductItem,
} from '../../shared/index.ts';

export type NavSection =
  | 'overview'
  | 'config'
  | 'products'
  | 'stores'
  | 'nearby'
  | 'recommendations'
  | 'assistant'
  | 'shopping_list';

interface OverviewSectionProps {
  config: PartyConfig;
  products: ProductItem[];
  calculation: FullCalculationResult;
  onNavigate: (section: NavSection) => void;
  onAddBlankStarterPack: () => void;
}

export function OverviewSection({
  config,
  products,
  calculation,
  onNavigate,
  onAddBlankStarterPack,
}: OverviewSectionProps) {
  const { budget, recommendations, alternatives, optimization } = calculation;
  const activeProducts = products.filter((p) => !p.isAlternativeOnly);

  const insufficientCount = recommendations.filter(
    (r) => r.status === 'insufficient',
  ).length;
  const excessiveCount = recommendations.filter(
    (r) => r.status === 'excessive',
  ).length;
  const optimalCount = recommendations.filter(
    (r) => r.status === 'optimal',
  ).length;

  const progressPct = Math.min(100, Math.max(0, budget.budgetUsagePercent));
  const progressTone = budget.isOverBudget
    ? 'danger'
    : progressPct >= 85
      ? 'warn'
      : '';

  return (
    <>
      {/* Joyful Wavy Sky Hero Band (Dribbble-inspired visual language) */}
      <section className="hero-band">
        {/* Sparse subtle celebration margin doodles (never near numbers/tables) */}
        <svg
          className="hero-doodle"
          style={{ right: 26, top: 18, width: 72, height: 72 }}
          viewBox="0 0 72 72"
          fill="none"
          aria-hidden="true"
        >
          <ellipse cx="36" cy="28" rx="16" ry="20" stroke="#289DE0" strokeWidth="2.2" />
          <path d="M36 48 C34 55, 40 60, 35 68" stroke="#289DE0" strokeWidth="2" strokeLinecap="round" />
          <path d="M12 18 L15 12 L18 18 L24 21 L18 24 L15 30 L12 24 L6 21 Z" stroke="#F2BF27" strokeWidth="1.8" />
        </svg>
        <svg
          className="hero-doodle"
          style={{ right: 120, bottom: 38, width: 52, height: 52 }}
          viewBox="0 0 52 52"
          fill="none"
          aria-hidden="true"
        >
          <circle cx="26" cy="26" r="14" stroke="#239175" strokeWidth="2" strokeDasharray="4 4" />
          <circle cx="26" cy="26" r="5" stroke="#E0463E" strokeWidth="2" />
        </svg>

        <div className="hero-content">
          <div>
            <span className="eyebrow">SMART PARTY PLANNING · PUBLIC BETA</span>
            <h1 className="hero-title">
              {config.name ? (
                <>
                  Plan{' '}
                  <span className="accent-sky">{config.name}</span>
                </>
              ) : (
                <>
                  Let The Party{' '}
                  <span className="accent-sky">Planning Begin!</span>
                </>
              )}
            </h1>
            <p className="hero-sub">
              <strong>{budget.totalGuests} guests</strong>
              {config.useGuestBreakdown
                ? ` (${budget.effectiveAdults} adults, ${budget.effectiveChildren} children)`
                : ''}{' '}
              · {config.durationHours}h event ·{' '}
              {config.mealRole === 'main_meal' ? 'Main meal' : 'Snacks & drinks'} ·{' '}
              {config.appetite} appetite. Calculate exact portions, compare real
              local store prices, and stay happily within budget.
            </p>

            {/* Signature Dual-Accent Pill CTAs */}
            <div className="hero-actions">
              <button
                id="overview-go-products"
                type="button"
                className="btn btn-primary btn-pill-cta"
                onClick={() => onNavigate('products')}
              >
                <span>Manage Products</span>
                <span className="btn-icon-circle coral">
                  <PackagePlus size={14} />
                </span>
              </button>
              <button
                id="overview-go-assistant"
                type="button"
                className="btn btn-teal btn-pill-cta"
                onClick={() => onNavigate('assistant')}
              >
                <span>AI Party Assistant</span>
                <span className="btn-icon-circle light">
                  <Sparkles size={14} />
                </span>
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => onNavigate('stores')}
              >
                <Store size={15} />
                Compare MX Stores
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => onNavigate('nearby')}
              >
                <MapPin size={15} />
                Nearby Map
              </button>
            </div>
          </div>
        </div>

        {/* Soft organic wave transition into crisp page content */}
        <svg
          className="hero-wave-svg"
          viewBox="0 0 1200 40"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d="M0,20 C240,44 420,0 660,22 C900,44 1060,6 1200,20 L1200,40 L0,40 Z"
            fill="#F5FAFE"
          />
        </svg>
      </section>

      {/* Over-Budget & Missing Price Banners */}
      {budget.isOverBudget && (
        <div className="alert alert-danger" role="alert">
          <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <div style={{ flex: 1 }}>
            <strong>
              Budget exceeded by{' '}
              {formatCurrency(budget.overBudgetAmount, config.currency)}.
            </strong>{' '}
            {optimization.summary}
          </div>
          <button
            id="overview-optimize-cta"
            className="btn btn-sm btn-secondary"
            onClick={() => onNavigate('recommendations')}
          >
            View Savings
            <ArrowRight size={14} />
          </button>
        </div>
      )}

      {budget.missingPriceItemsCount > 0 && (
        <div className="alert alert-warn">
          <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <div style={{ flex: 1 }}>
            <strong>
              {budget.missingPriceItemsCount} product
              {budget.missingPriceItemsCount === 1 ? '' : 's'} still need a store
              price.
            </strong>{' '}
            Totals below only include items with entered prices (never fabricated
            store prices).
          </div>
          <button
            className="btn btn-sm btn-secondary"
            onClick={() => onNavigate('products')}
          >
            Enter Prices
          </button>
        </div>
      )}

      {/* Pastel-Tinted KPI Grid (High-Contrast Charcoal Numbers) */}
      <div className="grid-4">
        <div className="kpi-card tint-sky">
          <div className="kpi-label">
            <span>Estimated Total</span>
            <span className="badge badge-info">Calculated</span>
          </div>
          <div className="kpi-value">
            {formatCurrency(budget.totalCost, config.currency)}
          </div>
          <div className="kpi-foot">
            {budget.userPricedTotal > 0 && (
              <span>
                Actual: {formatCurrency(budget.userPricedTotal, config.currency)}
              </span>
            )}
            {budget.aiEstimatedTotal > 0 && (
              <span>
                {' '}
                · Est.:{' '}
                {formatCurrency(budget.aiEstimatedTotal, config.currency)}
              </span>
            )}
            {budget.totalCost === 0 && (
              <span>Add product prices to calculate total</span>
            )}
          </div>
        </div>

        <div
          className={`kpi-card ${budget.isOverBudget ? 'tint-blush' : 'tint-mint'}`}
        >
          <div className="kpi-label">
            <span>{budget.isOverBudget ? 'Over Budget' : 'Remaining Budget'}</span>
            <Wallet size={15} />
          </div>
          <div
            className={`kpi-value ${budget.isOverBudget ? 'danger' : 'ok'}`}
          >
            {budget.isOverBudget ? '-' : ''}
            {formatCurrency(Math.abs(budget.remainingBudget), config.currency)}
          </div>
          <div className="kpi-foot">
            Of {formatCurrency(budget.maxBudget, config.currency)} max (
            {budget.budgetUsagePercent}%)
          </div>
        </div>

        <div className="kpi-card tint-butter">
          <div className="kpi-label">
            <span>Cost per Guest</span>
            <Users size={15} />
          </div>
          <div className="kpi-value">
            {formatCurrency(budget.costPerGuest, config.currency)}
          </div>
          <div className="kpi-foot">
            {budget.totalGuests} guests · {budget.totalPackages} total packages
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>Quantity Check</span>
            <ListChecks size={15} />
          </div>
          <div className="kpi-value">
            {activeProducts.length === 0
              ? '—'
              : `${optimalCount}/${recommendations.length}`}
          </div>
          <div className="kpi-foot">
            {activeProducts.length === 0
              ? 'No items planned yet'
              : insufficientCount > 0 || excessiveCount > 0
                ? `${insufficientCount} short · ${excessiveCount} surplus`
                : 'All food & drinks well-sized'}
          </div>
        </div>
      </div>

      {/* Budget Progress Bar */}
      <div className="card">
        <div className="card-header" style={{ marginBottom: 10 }}>
          <div>
            <span className="eyebrow">LIVE BUDGET TRACKER</span>
            <h2 className="card-title" style={{ marginTop: 2 }}>
              Budget Utilization
            </h2>
            <p className="card-description">
              Updates immediately whenever you change guest counts, prices, or
              package quantities.
            </p>
          </div>
          <span
            className={`badge ${
              budget.isOverBudget
                ? 'badge-danger'
                : progressPct >= 85
                  ? 'badge-warn'
                  : 'badge-ok'
            }`}
          >
            {budget.isOverBudget
              ? `Over by ${formatCurrency(budget.overBudgetAmount, config.currency)}`
              : `${budget.budgetUsagePercent}% used`}
          </span>
        </div>
        <div className="progress-track">
          <div
            className={`progress-fill ${progressTone}`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            marginTop: 8,
            fontSize: 12.5,
            color: 'var(--ink-secondary)',
            flexWrap: 'wrap',
            gap: 8,
          }}
        >
          <span className="mono">$0</span>
          <span>
            User prices:{' '}
            <strong className="mono">
              {formatCurrency(budget.userPricedTotal, config.currency)}
            </strong>
            {budget.aiEstimatedTotal > 0
              ? ` · Estimates: ${formatCurrency(budget.aiEstimatedTotal, config.currency)}`
              : ''}
          </span>
          <span className="mono">
            Max: {formatCurrency(budget.maxBudget, config.currency)}
          </span>
        </div>
      </div>

      {/* Empty State Onboarding OR Detailed Breakdown */}
      {activeProducts.length === 0 ? (
        <div className="card card-butter empty-state">
          <span className="eyebrow">GET STARTED IN SECONDS</span>
          <h3>Ready to plan your celebration?</h3>
          <p style={{ maxWidth: 540 }}>
            Start by describing your event to the AI Assistant, adding products
            manually, comparing local Mexican store prices, or loading a starter
            set with quantities calculated for {budget.totalGuests} guests
            (prices left blank for your real stores).
          </p>
          <div
            style={{
              display: 'flex',
              gap: 10,
              flexWrap: 'wrap',
              justifyContent: 'center',
              marginTop: 8,
            }}
          >
            <button
              id="overview-starter-pack-btn"
              className="btn btn-primary btn-pill-cta"
              onClick={onAddBlankStarterPack}
            >
              <span>Add Starter Items (Prices Blank)</span>
              <span className="btn-icon-circle coral">
                <PackagePlus size={14} />
              </span>
            </button>
            <button
              className="btn btn-teal btn-pill-cta"
              onClick={() => onNavigate('assistant')}
            >
              <span>Describe Party to AI</span>
              <span className="btn-icon-circle light">
                <Sparkles size={14} />
              </span>
            </button>
            <button
              className="btn btn-secondary"
              onClick={() => onNavigate('config')}
            >
              Configure Guests &amp; Budget
            </button>
          </div>
        </div>
      ) : (
        <div className="grid-2">
          <div className="card">
            <div className="card-header">
              <div>
                <span className="eyebrow">EXPENSE MIX</span>
                <h2 className="card-title" style={{ marginTop: 2 }}>
                  Spending by Category
                </h2>
              </div>
            </div>
            {budget.byCategory.map((cat) => (
              <div className="bar-row" key={cat.category}>
                <div className="bar-row-head">
                  <span>
                    <strong>{CATEGORY_LABELS[cat.category]}</strong>{' '}
                    <span style={{ color: 'var(--ink-muted)', fontSize: 12 }}>
                      ({cat.itemCount} {cat.itemCount === 1 ? 'item' : 'items'}
                      {cat.missingPriceCount > 0
                        ? `, ${cat.missingPriceCount} unpriced`
                        : ''}
                      )
                    </span>
                  </span>
                  <span className="mono">
                    {formatCurrency(cat.totalCost, config.currency)} (
                    {cat.shareOfTotal}%)
                  </span>
                </div>
                <div className="progress-track" style={{ height: 8 }}>
                  <div
                    className="progress-fill"
                    style={{
                      width: `${Math.min(100, cat.shareOfTotal)}%`,
                      background: 'var(--accent-primary)',
                    }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="card card-mint">
            <div className="card-header">
              <div>
                <span className="eyebrow">SMART SAVINGS</span>
                <h2 className="card-title" style={{ marginTop: 2 }}>
                  Savings &amp; Store Breakdown
                </h2>
              </div>
            </div>

            {optimization.totalPotentialSavings > 0 ? (
              <div className="alert alert-ok" style={{ marginBottom: 14 }}>
                <TrendingDown size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                <div style={{ flex: 1 }}>
                  <strong>
                    Save up to{' '}
                    {formatCurrency(
                      optimization.totalPotentialSavings,
                      config.currency,
                    )}
                  </strong>{' '}
                  across {optimization.suggestions.length} recommendation
                  {optimization.suggestions.length === 1 ? '' : 's'} without
                  under-serving guests.
                  {alternatives.length > 0 &&
                    ` Includes ${alternatives.length} better-value swap${alternatives.length === 1 ? '' : 's'}.`}
                </div>
                <button
                  className="btn btn-sm btn-secondary"
                  onClick={() => onNavigate('recommendations')}
                >
                  Review
                </button>
              </div>
            ) : (
              <div className="alert alert-info" style={{ marginBottom: 14 }}>
                <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  No excess quantities detected. Use{' '}
                  <strong>Store Prices MX</strong> to compare real local
                  establishments and bundles.
                </div>
              </div>
            )}

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Establishment / Store</th>
                    <th className="num-col">Items</th>
                    <th className="num-col">Subtotal</th>
                  </tr>
                </thead>
                <tbody>
                  {budget.byStore.map((s) => (
                    <tr key={s.store}>
                      <td>{s.store}</td>
                      <td className="num-col">{s.itemCount}</td>
                      <td className="num-col">
                        {formatCurrency(s.totalCost, config.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
