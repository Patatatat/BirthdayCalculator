import { ChevronDown, ChevronUp, RotateCcw, Sliders } from 'lucide-react';
import { useState } from 'react';
import {
  CURRENCY_META,
  createDefaultAssumptions,
  type AppetiteLevel,
  type CurrencyCode,
  type EventType,
  type MealRole,
  type PartyConfig,
  type ServingAssumptionsConfig,
  type ServingProfileKey,
} from '../../shared/index.ts';

interface PartyConfigSectionProps {
  config: PartyConfig;
  assumptions: ServingAssumptionsConfig;
  onChangeConfig: (next: PartyConfig) => void;
  onChangeAssumptions: (next: ServingAssumptionsConfig) => void;
}

const EVENT_TYPES: Array<{ value: EventType; label: string }> = [
  { value: 'birthday', label: 'Birthday Party' },
  { value: 'casual_gathering', label: 'Casual Gathering' },
  { value: 'family_party', label: 'Family Party' },
  { value: 'kids_party', label: 'Kids Party' },
  { value: 'dinner_party', label: 'Dinner Party' },
  { value: 'office_celebration', label: 'Office Celebration' },
  { value: 'other', label: 'Other Event' },
];

const DIETARY_OPTIONS = [
  'Vegetarian',
  'Vegan',
  'Gluten-free',
  'Dairy-free',
  'Nut-free',
  'Sugar-free',
  'No pork',
];

const EDITABLE_PROFILES: ServingProfileKey[] = [
  'pizza',
  'main_food',
  'chips_snacks',
  'soda_drinks',
  'water_juice',
  'cake_dessert',
  'plates',
  'cups',
  'napkins',
];

export function PartyConfigSection({
  config,
  assumptions,
  onChangeConfig,
  onChangeAssumptions,
}: PartyConfigSectionProps) {
  const [showAssumptions, setShowAssumptions] = useState(false);

  function patch(partial: Partial<PartyConfig>) {
    onChangeConfig({ ...config, ...partial });
  }

  function toggleDietary(tag: string) {
    const exists = config.dietaryRestrictions.includes(tag);
    const next = exists
      ? config.dietaryRestrictions.filter((t) => t !== tag)
      : [...config.dietaryRestrictions, tag];
    patch({ dietaryRestrictions: next });
  }

  function updateProfileField(
    key: ServingProfileKey,
    field: 'perAdultBase' | 'childMultiplier' | 'reserveMultiplier',
    rawValue: string,
  ) {
    const val = Number(rawValue);
    if (!Number.isFinite(val) || val < 0) return;
    onChangeAssumptions({
      ...assumptions,
      profiles: {
        ...assumptions.profiles,
        [key]: {
          ...assumptions.profiles[key],
          [field]: val,
        },
      },
    });
  }

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Party Configuration</h1>
          <p className="page-subtitle">
            Define your guests, budget, and preferences. All quantity
            recommendations recalculate immediately.
          </p>
        </div>
      </div>

      {/* Core Event Details */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Event & Budget Basics</h2>
            <p className="card-description">
              Required details used by the quantity calculator and budget
              optimizer.
            </p>
          </div>
        </div>

        <div className="form-grid">
          <div className="field">
            <label htmlFor="cfg-party-name">Event Name</label>
            <input
              id="cfg-party-name"
              className="input"
              type="text"
              value={config.name}
              placeholder="e.g. Sofia's 25th Birthday"
              onChange={(e) => patch({ name: e.target.value })}
            />
          </div>

          <div className="field">
            <label htmlFor="cfg-event-type">Event Type</label>
            <select
              id="cfg-event-type"
              className="select"
              value={config.eventType}
              onChange={(e) =>
                patch({ eventType: e.target.value as EventType })
              }
            >
              {EVENT_TYPES.map((ev) => (
                <option key={ev.value} value={ev.value}>
                  {ev.label}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="cfg-duration">Estimated Duration (hours)</label>
            <input
              id="cfg-duration"
              className="input mono"
              type="number"
              min={0.5}
              max={16}
              step={0.5}
              value={config.durationHours}
              onChange={(e) =>
                patch({
                  durationHours: Math.max(0.5, Number(e.target.value) || 1),
                })
              }
            />
          </div>

          <div className="field">
            <label htmlFor="cfg-currency">Currency</label>
            <select
              id="cfg-currency"
              className="select"
              value={config.currency}
              onChange={(e) =>
                patch({ currency: e.target.value as CurrencyCode })
              }
            >
              {(Object.keys(CURRENCY_META) as CurrencyCode[]).map((code) => (
                <option key={code} value={code}>
                  {CURRENCY_META[code].label}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="cfg-max-budget">
              Maximum Budget ({config.currency})
            </label>
            <input
              id="cfg-max-budget"
              className="input mono"
              type="number"
              min={0}
              step={50}
              value={config.maxBudget}
              onChange={(e) =>
                patch({ maxBudget: Math.max(0, Number(e.target.value) || 0) })
              }
            />
          </div>
        </div>

        <div className="divider" />

        {/* Guest Counter + Optional Adults/Children Breakdown */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
            marginBottom: 14,
          }}
        >
          <div>
            <h3 style={{ fontSize: 15 }}>Guest Count</h3>
            <p className="card-description">
              Children typically consume smaller food & drink portions while
              still needing a full cake slice and plates/cups.
            </p>
          </div>
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              cursor: 'pointer',
              fontSize: 13.5,
              fontWeight: 600,
            }}
          >
            <input
              id="cfg-use-breakdown"
              type="checkbox"
              checked={config.useGuestBreakdown}
              onChange={(e) => {
                const enabled = e.target.checked;
                if (enabled) {
                  const adults = Math.max(1, Math.round(config.totalGuests * 0.7));
                  const children = Math.max(0, config.totalGuests - adults);
                  patch({ useGuestBreakdown: true, adults, children });
                } else {
                  patch({
                    useGuestBreakdown: false,
                    totalGuests: Math.max(1, config.adults + config.children),
                  });
                }
              }}
            />
            Break down by adults & children
          </label>
        </div>

        {!config.useGuestBreakdown ? (
          <div className="form-grid" style={{ maxWidth: 280 }}>
            <div className="field">
              <label htmlFor="cfg-total-guests">Total Guests</label>
              <input
                id="cfg-total-guests"
                className="input mono"
                type="number"
                min={1}
                max={500}
                value={config.totalGuests}
                onChange={(e) => {
                  const total = Math.max(1, Math.floor(Number(e.target.value) || 1));
                  patch({ totalGuests: total, adults: total, children: 0 });
                }}
              />
            </div>
          </div>
        ) : (
          <div className="form-grid" style={{ maxWidth: 520 }}>
            <div className="field">
              <label htmlFor="cfg-adults">Adults</label>
              <input
                id="cfg-adults"
                className="input mono"
                type="number"
                min={0}
                max={500}
                value={config.adults}
                onChange={(e) => {
                  const adults = Math.max(0, Math.floor(Number(e.target.value) || 0));
                  const total = Math.max(1, adults + config.children);
                  patch({ adults, totalGuests: total });
                }}
              />
            </div>
            <div className="field">
              <label htmlFor="cfg-children">Children</label>
              <input
                id="cfg-children"
                className="input mono"
                type="number"
                min={0}
                max={500}
                value={config.children}
                onChange={(e) => {
                  const children = Math.max(0, Math.floor(Number(e.target.value) || 0));
                  const total = Math.max(1, config.adults + children);
                  patch({ children, totalGuests: total });
                }}
              />
            </div>
            <div className="field">
              <label>Combined Guests</label>
              <div
                className="input mono"
                style={{
                  background: 'var(--bg-surface-subtle)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                {config.adults + config.children}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Optional Preferences */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Food Style & Preferences</h2>
            <p className="card-description">
              Fine-tunes serving estimates and guides the AI shopping assistant.
            </p>
          </div>
        </div>

        <div className="grid-2" style={{ marginBottom: 18 }}>
          <div className="field">
            <label>Guest Appetite</label>
            <div className="segmented" role="group" aria-label="Guest appetite">
              {(['light', 'average', 'hungry'] as AppetiteLevel[]).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  id={`cfg-appetite-${lvl}`}
                  className={config.appetite === lvl ? 'active' : ''}
                  onClick={() => patch({ appetite: lvl })}
                >
                  {lvl === 'light'
                    ? 'Light (0.8×)'
                    : lvl === 'average'
                      ? 'Average (1.0×)'
                      : 'Hungry (1.25×)'}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label>Food Role at Event</label>
            <div className="segmented" role="group" aria-label="Food role">
              {(
                [
                  { value: 'main_meal', label: 'Main Meal' },
                  { value: 'snacks_only', label: 'Snacks & Light Bites' },
                ] as Array<{ value: MealRole; label: string }>
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  id={`cfg-meal-role-${opt.value}`}
                  className={config.mealRole === opt.value ? 'active' : ''}
                  onClick={() => patch({ mealRole: opt.value })}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="field" style={{ marginBottom: 16 }}>
          <label>Dietary Restrictions</label>
          <div className="chip-group">
            {DIETARY_OPTIONS.map((tag) => (
              <button
                key={tag}
                type="button"
                className={`chip ${config.dietaryRestrictions.includes(tag) ? 'active' : ''}`}
                onClick={() => toggleDietary(tag)}
              >
                {tag}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <label htmlFor="cfg-food-prefs">Food Preferences & Notes</label>
          <textarea
            id="cfg-food-prefs"
            className="textarea"
            rows={2}
            placeholder="e.g. Kids prefer pepperoni and cheese pizza, want sparkling water as a low-sugar option..."
            value={config.foodPreferences}
            onChange={(e) => patch({ foodPreferences: e.target.value })}
          />
        </div>
      </div>

      {/* Configurable Serving Assumptions */}
      <div className="card">
        <div
          className="card-header"
          style={{ marginBottom: showAssumptions ? 16 : 0 }}
        >
          <div>
            <h2 className="card-title">
              <Sliders size={16} />
              Configurable Serving Assumptions
            </h2>
            <p className="card-description">
              Transparent per-guest formulas behind every quantity
              recommendation. Adjust any value to match your crowd.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {showAssumptions && (
              <button
                type="button"
                className="btn btn-sm btn-secondary"
                onClick={() => onChangeAssumptions(createDefaultAssumptions())}
              >
                <RotateCcw size={13} />
                Reset Defaults
              </button>
            )}
            <button
              id="cfg-toggle-assumptions"
              type="button"
              className="btn btn-sm btn-secondary"
              onClick={() => setShowAssumptions((v) => !v)}
            >
              {showAssumptions ? (
                <>
                  Hide Formulas <ChevronUp size={14} />
                </>
              ) : (
                <>
                  Customize Formulas <ChevronDown size={14} />
                </>
              )}
            </button>
          </div>
        </div>

        {showAssumptions && (
          <>
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 13.5,
                marginBottom: 14,
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={assumptions.varietyAdjustmentEnabled}
                onChange={(e) =>
                  onChangeAssumptions({
                    ...assumptions,
                    varietyAdjustmentEnabled: e.target.checked,
                  })
                }
              />
              <span>
                <strong>Variety adjustment enabled</strong> — trims per-item
                estimates when multiple food or beverage categories are served
                together so you don&apos;t over-buy.
              </span>
            </label>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Profile</th>
                    <th>Base / Adult</th>
                    <th>Child Ratio</th>
                    <th>Reserve Multiplier</th>
                  </tr>
                </thead>
                <tbody>
                  {EDITABLE_PROFILES.map((key) => {
                    const p = assumptions.profiles[key];
                    return (
                      <tr key={key}>
                        <td>
                          <strong>{p.label}</strong>
                        </td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <input
                              className="input input-inline"
                              type="number"
                              step={p.baseUnit === 'ml' || p.baseUnit === 'g' ? 10 : 0.25}
                              min={0.1}
                              value={p.perAdultBase}
                              onChange={(e) =>
                                updateProfileField(key, 'perAdultBase', e.target.value)
                              }
                            />
                            <span style={{ color: 'var(--ink-muted)', fontSize: 12 }}>
                              {p.baseUnit}
                            </span>
                          </div>
                        </td>
                        <td>
                          <input
                            className="input input-inline"
                            type="number"
                            step={0.05}
                            min={0.1}
                            max={1.5}
                            value={p.childMultiplier}
                            onChange={(e) =>
                              updateProfileField(key, 'childMultiplier', e.target.value)
                            }
                          />
                        </td>
                        <td>
                          <input
                            className="input input-inline"
                            type="number"
                            step={0.05}
                            min={1}
                            max={2}
                            value={p.reserveMultiplier}
                            onChange={(e) =>
                              updateProfileField(key, 'reserveMultiplier', e.target.value)
                            }
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </>
  );
}
