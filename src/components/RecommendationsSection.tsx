import {
  ArrowLeftRight,
  Calculator,
  Check,
  ChevronDown,
  ChevronUp,
  Scale,
  TrendingDown,
} from 'lucide-react';
import { useState } from 'react';
import {
  formatAmountWithUnit,
  formatCurrency,
  optimizeBudget,
  type FullCalculationResult,
  type OptimizationSuggestion,
  type PartyConfig,
  type ProductItem,
  type ServingAssumptionsConfig,
} from '../../shared/index.ts';

interface RecommendationsSectionProps {
  config: PartyConfig;
  products: ProductItem[];
  assumptions: ServingAssumptionsConfig;
  calculation: FullCalculationResult;
  onUpdateQuantity: (productId: string, packagesCount: number) => void;
  onSwitchAlternative: (
    currentProductId: string,
    alternativeProductId: string,
    recommendedPackages: number,
  ) => void;
  onApplyOptimizations: (suggestions: OptimizationSuggestion[]) => void;
}

export function RecommendationsSection({
  config,
  products,
  assumptions,
  calculation,
  onUpdateQuantity,
  onSwitchAlternative,
  onApplyOptimizations,
}: RecommendationsSectionProps) {
  const [expandedMath, setExpandedMath] = useState<Record<string, boolean>>({});
  const [simBudgetStr, setSimBudgetStr] = useState<string>('');

  const customTarget =
    simBudgetStr.trim() !== '' && Number.isFinite(Number(simBudgetStr))
      ? Math.max(0, Number(simBudgetStr))
      : undefined;

  const activeOptimization =
    customTarget !== undefined
      ? optimizeBudget(config, products, assumptions, customTarget)
      : calculation.optimization;

  function toggleMath(id: string) {
    setExpandedMath((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Quantity Recommendations & Optimization</h1>
          <p className="page-subtitle">
            Every recommendation is mathematically calculated from your guest
            count, event duration, appetite, and food variety — never arbitrary
            guesses.
          </p>
        </div>
      </div>

      {/* Budget Optimization Card */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              <TrendingDown size={17} />
              Budget Optimizer
            </h2>
            <p className="card-description">
              Prioritizes feeding all {calculation.budget.totalGuests} guests
              first — trims excessive quantities and switches to better-value
              packages before touching essentials.
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <label
              htmlFor="opt-target-budget"
              style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}
            >
              Simulate target ({config.currency}):
            </label>
            <input
              id="opt-target-budget"
              className="input input-inline"
              style={{ width: 112 }}
              type="number"
              min={0}
              step={50}
              placeholder={String(config.maxBudget)}
              value={simBudgetStr}
              onChange={(e) => setSimBudgetStr(e.target.value)}
            />
          </div>
        </div>

        <div
          className={`alert ${
            activeOptimization.reachesBudget ? 'alert-ok' : 'alert-warn'
          }`}
          style={{ marginBottom: 14 }}
        >
          <div style={{ flex: 1 }}>
            <strong>{activeOptimization.summary}</strong>
          </div>
          {activeOptimization.suggestions.length > 0 && (
            <button
              id="opt-apply-all-btn"
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => onApplyOptimizations(activeOptimization.suggestions)}
            >
              <Check size={14} />
              Apply All (-
              {formatCurrency(
                activeOptimization.totalPotentialSavings,
                config.currency,
              )}
              )
            </button>
          )}
        </div>

        {activeOptimization.suggestions.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {activeOptimization.suggestions.map((s) => (
              <div className="rec-item" key={s.id}>
                <div className="rec-header">
                  <div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        flexWrap: 'wrap',
                      }}
                    >
                      <strong>{s.productName}</strong>
                      <span className="badge badge-ok">
                        Save {formatCurrency(s.savings, config.currency)}
                      </span>
                      <span className="badge badge-info">
                        {s.type === 'reduce_surplus'
                          ? 'Trim surplus'
                          : s.type === 'switch_alternative'
                            ? 'Better-value swap'
                            : 'Optional extra'}
                      </span>
                    </div>
                    <p
                      style={{
                        fontSize: 13.5,
                        color: 'var(--ink-secondary)',
                        marginTop: 4,
                      }}
                    >
                      {s.explanation}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    onClick={() => onApplyOptimizations([s])}
                  >
                    Apply
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Better-Value Product Alternatives */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              <Scale size={17} />
              Better-Value Alternatives ({calculation.alternatives.length})
            </h2>
            <p className="card-description">
              Compares package sizes and stores by total cost to feed your full
              guest list — never recommends a cheaper item that leaves guests
              hungry.
            </p>
          </div>
        </div>

        {calculation.alternatives.length === 0 ? (
          <p style={{ fontSize: 13.5, color: 'var(--ink-secondary)' }}>
            No cheaper alternatives detected yet. Add competing package sizes
            (e.g., giant chips bag vs. small bags, or 2.5L soda vs. cans) in the{' '}
            <strong>Products &amp; Calculator</strong> tab to compare value per
            serving automatically.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {calculation.alternatives.map((alt) => (
              <div className="rec-item" key={alt.id}>
                <div className="rec-header">
                  <div style={{ flex: 1 }}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        flexWrap: 'wrap',
                      }}
                    >
                      <strong>
                        {alt.currentProductName} → {alt.alternativeProductName}
                      </strong>
                      <span className="badge badge-ok">
                        Save{' '}
                        {formatCurrency(alt.estimatedSavings, config.currency)}
                      </span>
                      <span className="badge badge-neutral mono">
                        {alt.alternativeUnitCostLabel} vs{' '}
                        {alt.currentUnitCostLabel}
                      </span>
                    </div>
                    <p
                      style={{
                        fontSize: 13.5,
                        color: 'var(--ink-secondary)',
                        marginTop: 5,
                      }}
                    >
                      {alt.reason}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() =>
                      onSwitchAlternative(
                        alt.currentProductId,
                        alt.alternativeProductId,
                        alt.alternativePackagesNeeded,
                      )
                    }
                  >
                    <ArrowLeftRight size={14} />
                    Switch ({alt.alternativePackagesNeeded} pkgs)
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Item-by-Item Quantity Recommendations */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              <Calculator size={17} />
              Explainable Quantity Assessment (
              {calculation.recommendations.length})
            </h2>
            <p className="card-description">
              Click &quot;Show math&quot; on any item to inspect every factor
              behind the recommendation.
            </p>
          </div>
        </div>

        {calculation.recommendations.length === 0 ? (
          <p style={{ fontSize: 13.5, color: 'var(--ink-secondary)' }}>
            Add products to your plan to evaluate whether your planned
            quantities are insufficient, right-sized, or excessive.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {calculation.recommendations.map((rec) => {
              const isExpanded = Boolean(expandedMath[rec.productId]);
              const badgeClass =
                rec.status === 'optimal'
                  ? 'badge-ok'
                  : rec.status === 'insufficient'
                    ? 'badge-danger'
                    : rec.status === 'excessive'
                      ? 'badge-warn'
                      : 'badge-neutral';
              const statusLabel =
                rec.status === 'optimal'
                  ? 'Optimal'
                  : rec.status === 'insufficient'
                    ? 'Insufficient'
                    : rec.status === 'excessive'
                      ? 'Excessive'
                      : 'Manual';
              const barPct = Math.min(100, Math.max(0, rec.coveragePercent));
              const barTone =
                rec.status === 'insufficient'
                  ? 'danger'
                  : rec.status === 'excessive'
                    ? 'warn'
                    : '';

              return (
                <div className="rec-item" key={rec.productId}>
                  <div className="rec-header">
                    <div>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          flexWrap: 'wrap',
                        }}
                      >
                        <strong>{rec.productName}</strong>
                        <span className={`badge ${badgeClass}`}>
                          {statusLabel} ({rec.coveragePercent}%)
                        </span>
                      </div>
                      <p
                        style={{
                          fontSize: 13.5,
                          color: 'var(--ink-secondary)',
                          marginTop: 4,
                        }}
                      >
                        {rec.summaryText}
                      </p>
                    </div>

                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {rec.status !== 'not_applicable' &&
                        rec.selectedPackages !== rec.recommendedPackages && (
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            onClick={() =>
                              onUpdateQuantity(
                                rec.productId,
                                rec.recommendedPackages,
                              )
                            }
                          >
                            Set to {rec.recommendedPackages} pkg
                            {rec.recommendedPackages === 1 ? '' : 's'}
                          </button>
                        )}
                      <button
                        type="button"
                        className="btn btn-sm btn-secondary"
                        onClick={() => toggleMath(rec.productId)}
                      >
                        {isExpanded ? (
                          <>
                            Hide Math <ChevronUp size={14} />
                          </>
                        ) : (
                          <>
                            Show Math <ChevronDown size={14} />
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {rec.status !== 'not_applicable' && (
                    <div>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontSize: 12,
                          color: 'var(--ink-muted)',
                          marginBottom: 4,
                        }}
                        className="mono"
                      >
                        <span>
                          Selected: {rec.selectedPackages} pkg (
                          {formatAmountWithUnit(rec.selectedAmount, rec.unit)})
                        </span>
                        <span>
                          Estimated Need:{' '}
                          {formatAmountWithUnit(rec.requiredAmount, rec.unit)} ·
                          Recommended: {rec.recommendedPackages} pkg
                        </span>
                      </div>
                      <div className="progress-track" style={{ height: 7 }}>
                        <div
                          className={`progress-fill ${barTone}`}
                          style={{ width: `${barPct}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {isExpanded && (
                    <div className="math-steps">
                      <strong style={{ color: 'var(--ink-primary)' }}>
                        Calculation Breakdown
                      </strong>
                      <ul style={{ margin: 0, padding: 0 }}>
                        {rec.explanationSteps.map((step, i) => (
                          <li key={i}>{step}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}
