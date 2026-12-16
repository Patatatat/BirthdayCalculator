import {
  Check,
  Copy,
  Download,
  Minus,
  Plus,
  Printer,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import {
  CATEGORY_LABELS,
  formatCurrency,
  type FullCalculationResult,
  type PartyConfig,
  type ProductItem,
} from '../../shared/index.ts';

interface ShoppingListSectionProps {
  config: PartyConfig;
  products: ProductItem[];
  calculation: FullCalculationResult;
  onUpdateProduct: (id: string, patch: Partial<ProductItem>) => void;
  onDeleteProduct: (id: string) => void;
}

export function ShoppingListSection({
  config,
  products,
  calculation,
  onUpdateProduct,
  onDeleteProduct,
}: ShoppingListSectionProps) {
  const [groupBy, setGroupBy] = useState<'store' | 'category'>('store');
  const [copied, setCopied] = useState(false);

  const activeProducts = products.filter((p) => !p.isAlternativeOnly);
  const recMap = new Map(
    calculation.recommendations.map((r) => [r.productId, r]),
  );

  const purchasedCount = activeProducts.filter((p) => p.purchased).length;
  const purchasedTotal = activeProducts.reduce((sum, item) => {
    if (!item.purchased) return sum;
    const calc = calculation.budget.itemCalculations[item.id];
    return sum + (calc?.totalCost ?? 0);
  }, 0);
  const progressPct =
    activeProducts.length > 0
      ? Math.round((purchasedCount / activeProducts.length) * 100)
      : 0;

  // Group items by Store or Category
  const grouped = new Map<string, ProductItem[]>();
  for (const item of activeProducts) {
    const key =
      groupBy === 'store'
        ? item.store.trim() || 'Unspecified Store'
        : CATEGORY_LABELS[item.category];
    const list = grouped.get(key) ?? [];
    list.push(item);
    grouped.set(key, list);
  }

  function buildShareableText(): string {
    const lines: string[] = [
      `PARTY SHOPPING LIST — ${config.name}`,
      `Guests: ${calculation.budget.totalGuests} | Budget: ${formatCurrency(config.maxBudget, config.currency)} | Estimated Total: ${formatCurrency(calculation.budget.totalCost, config.currency)}`,
      '',
    ];

    for (const [group, items] of grouped.entries()) {
      lines.push(`[ ${group} ]`);
      for (const item of items) {
        const calc = calculation.budget.itemCalculations[item.id];
        const rec = recMap.get(item.id);
        const status = item.purchased ? '[x]' : '[ ]';
        const priceStr = calc?.hasPrice
          ? `${formatCurrency(item.unitPrice ?? 0, config.currency)} ea = ${formatCurrency(calc.totalCost, config.currency)}${item.priceSource === 'ai_estimate' ? ' (AI Est.)' : ''}`
          : 'Price needed';
        const recStr =
          rec && rec.status !== 'not_applicable'
            ? ` (rec: ${rec.recommendedPackages})`
            : '';
        lines.push(
          `  ${status} ${item.name} — ${item.packagesCount} pkg${recStr} × ${item.packageSize} ${item.packageUnit} | ${priceStr}`,
        );
      }
      lines.push('');
    }
    return lines.join('\n');
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(buildShareableText());
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Fallback textarea copy
      const el = document.createElement('textarea');
      el.value = buildShareableText();
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    }
  }

  function handleExportCsv() {
    const headers = [
      'Status',
      'Product',
      'Store',
      'Category',
      'Package Size',
      'Recommended Qty',
      'Selected Qty',
      'Unit Price',
      'Price Source',
      'Total Price',
      'Currency',
    ];
    const rows = activeProducts.map((item) => {
      const calc = calculation.budget.itemCalculations[item.id];
      const rec = recMap.get(item.id);
      return [
        item.purchased ? 'Purchased' : 'Pending',
        item.name,
        item.store || 'Unspecified',
        CATEGORY_LABELS[item.category],
        `${item.packageSize} ${item.packageUnit}`,
        rec && rec.status !== 'not_applicable' ? String(rec.recommendedPackages) : 'Manual',
        String(item.packagesCount),
        calc?.hasPrice ? String(item.unitPrice ?? 0) : '',
        item.priceSource,
        calc?.hasPrice ? String(calc.totalCost) : '',
        config.currency,
      ]
        .map((v) => `"${v.replace(/"/g, '""')}"`)
        .join(',');
    });

    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(config.name || 'party').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-shopping-list.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Shopping List</h1>
          <p className="page-subtitle">
            {config.name} · {calculation.budget.totalGuests} guests · Total:{' '}
            <strong className="mono">
              {formatCurrency(calculation.budget.totalCost, config.currency)}
            </strong>{' '}
            ({formatCurrency(calculation.budget.costPerGuest, config.currency)}
            /guest)
          </p>
        </div>

        <div className="no-print" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <div className="segmented" role="group" aria-label="Group shopping list">
            <button
              type="button"
              className={groupBy === 'store' ? 'active' : ''}
              onClick={() => setGroupBy('store')}
            >
              By Store
            </button>
            <button
              type="button"
              className={groupBy === 'category' ? 'active' : ''}
              onClick={() => setGroupBy('category')}
            >
              By Category
            </button>
          </div>
          <button
            id="list-copy-btn"
            type="button"
            className="btn btn-secondary"
            onClick={handleCopy}
          >
            {copied ? <Check size={15} /> : <Copy size={15} />}
            {copied ? 'Copied!' : 'Copy Shareable Text'}
          </button>
          <button
            id="list-export-csv-btn"
            type="button"
            className="btn btn-secondary"
            onClick={handleExportCsv}
          >
            <Download size={15} />
            Export CSV
          </button>
          <button
            id="list-print-btn"
            type="button"
            className="btn btn-primary"
            onClick={() => window.print()}
          >
            <Printer size={15} />
            Print List
          </button>
        </div>
      </div>

      {/* Purchase Progress Card */}
      <div className="card">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            marginBottom: 8,
            flexWrap: 'wrap',
          }}
        >
          <div>
            <strong>
              Shopping Progress: {purchasedCount} of {activeProducts.length}{' '}
              items purchased ({progressPct}%)
            </strong>
          </div>
          <div className="mono" style={{ fontSize: 13.5 }}>
            Spent so far:{' '}
            <strong>{formatCurrency(purchasedTotal, config.currency)}</strong> ·
            Remaining to buy:{' '}
            <strong>
              {formatCurrency(
                Math.max(0, calculation.budget.totalCost - purchasedTotal),
                config.currency,
              )}
            </strong>
          </div>
        </div>
        <div className="progress-track">
          <div className="progress-fill" style={{ width: `${progressPct}%` }} />
        </div>
      </div>

      {activeProducts.length === 0 ? (
        <div className="card empty-state">
          <h3>Your shopping list is empty</h3>
          <p>
            Add products in the <strong>Products &amp; Calculator</strong> tab
            or generate a plan with the <strong>AI Assistant</strong>.
          </p>
        </div>
      ) : (
        Array.from(grouped.entries()).map(([groupName, items]) => {
          const groupTotal = items.reduce(
            (sum, i) => sum + (calculation.budget.itemCalculations[i.id]?.totalCost ?? 0),
            0,
          );
          return (
            <div className="card" key={groupName}>
              <div className="card-header" style={{ marginBottom: 10 }}>
                <h2 className="card-title">{groupName}</h2>
                <span className="mono" style={{ fontWeight: 700 }}>
                  Subtotal: {formatCurrency(groupTotal, config.currency)}
                </span>
              </div>

              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th style={{ width: 38 }}>Done</th>
                      <th>Product</th>
                      <th>{groupBy === 'store' ? 'Category' : 'Store'}</th>
                      <th className="num-col">Rec. Qty</th>
                      <th>Selected Qty</th>
                      <th className="num-col">Unit Price</th>
                      <th className="num-col">Total</th>
                      <th className="no-print" style={{ width: 42 }} />
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((item) => {
                      const calc = calculation.budget.itemCalculations[item.id];
                      const rec = recMap.get(item.id);
                      return (
                        <tr
                          key={item.id}
                          className={item.purchased ? 'purchased-row' : ''}
                        >
                          <td>
                            <input
                              type="checkbox"
                              aria-label={`Mark ${item.name} as purchased`}
                              checked={item.purchased}
                              onChange={(e) =>
                                onUpdateProduct(item.id, {
                                  purchased: e.target.checked,
                                })
                              }
                              style={{ width: 17, height: 17, cursor: 'pointer' }}
                            />
                          </td>
                          <td className="item-title-cell">
                            <div style={{ fontWeight: 600 }}>{item.name}</div>
                            <div
                              style={{
                                fontSize: 12,
                                color: 'var(--ink-muted)',
                              }}
                            >
                              {item.packageSize} {item.packageUnit} per pkg
                              {item.description ? ` · ${item.description}` : ''}
                            </div>
                          </td>
                          <td>
                            {groupBy === 'store'
                              ? CATEGORY_LABELS[item.category]
                              : item.store || 'Unspecified'}
                          </td>
                          <td className="num-col">
                            {rec && rec.status !== 'not_applicable'
                              ? rec.recommendedPackages
                              : '—'}
                          </td>
                          <td>
                            <div className="qty-stepper">
                              <button
                                type="button"
                                className="no-print"
                                aria-label={`Decrease ${item.name} quantity`}
                                onClick={() =>
                                  onUpdateProduct(item.id, {
                                    packagesCount: Math.max(
                                      0,
                                      item.packagesCount - 1,
                                    ),
                                  })
                                }
                              >
                                <Minus size={12} />
                              </button>
                              <span>{item.packagesCount}</span>
                              <button
                                type="button"
                                className="no-print"
                                aria-label={`Increase ${item.name} quantity`}
                                onClick={() =>
                                  onUpdateProduct(item.id, {
                                    packagesCount: item.packagesCount + 1,
                                  })
                                }
                              >
                                <Plus size={12} />
                              </button>
                            </div>
                          </td>
                          <td className="num-col">
                            {calc?.hasPrice ? (
                              <>
                                {formatCurrency(
                                  item.unitPrice ?? 0,
                                  config.currency,
                                )}
                                {item.priceSource === 'ai_estimate' && (
                                  <div
                                    style={{
                                      fontSize: 10.5,
                                      color: 'var(--status-warn)',
                                    }}
                                  >
                                    AI Est.
                                  </div>
                                )}
                              </>
                            ) : (
                              <span className="badge badge-warn">Needed</span>
                            )}
                          </td>
                          <td className="num-col" style={{ fontWeight: 700 }}>
                            {calc?.hasPrice
                              ? formatCurrency(calc.totalCost, config.currency)
                              : '—'}
                          </td>
                          <td className="no-print">
                            <button
                              type="button"
                              className="btn btn-icon btn-danger-ghost"
                              title="Remove from list"
                              onClick={() => onDeleteProduct(item.id)}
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
          );
        })
      )}
    </>
  );
}
