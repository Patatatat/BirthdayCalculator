import {
  DEFAULT_PROFILES,
  createDefaultAssumptions,
  formatAmountWithUnit,
  formatCurrency,
} from './assumptions.ts';
import { resolveGuestCounts } from './calculator.ts';
import {
  calculateRecommendedPackages,
  computeProfileDemand,
  optimizeBudget,
  runFullCalculation,
} from './recommendations.ts';
import type {
  AssistantAction,
  ChatMessage,
  CurrencyCode,
  EventType,
  PartyConfig,
  ProductItem,
  ServingAssumptionsConfig,
  ServingProfileKey,
} from './types.ts';

export interface AssistantRequest {
  message: string;
  config: PartyConfig;
  products: ProductItem[];
  assumptions?: ServingAssumptionsConfig;
  history?: ChatMessage[];
}

export interface AssistantResponse {
  reply: string;
  mode: 'llm' | 'local_engine';
  provider: string;
  actions: AssistantAction[];
}

function makeShortId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID().slice(0, 8);
  }
  return Math.random().toString(36).slice(2, 10);
}

const WORD_NUMBERS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  twelve: 12,
  fifteen: 15,
  twenty: 20,
  uno: 1,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
  seis: 6,
  diez: 10,
};

function parseNumberToken(token: string): number | null {
  const cleaned = token.toLowerCase().replace(/,/g, '').trim();
  if (cleaned in WORD_NUMBERS) return WORD_NUMBERS[cleaned];
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

function detectRequestedProfiles(text: string): Array<{
  profile: ServingProfileKey;
  name: string;
}> {
  const lower = text.toLowerCase();
  const detected: Array<{ profile: ServingProfileKey; name: string }> = [];

  const rules: Array<{ re: RegExp; profile: ServingProfileKey; name: string }> = [
    { re: /\bpizza/, profile: 'pizza', name: 'Pizza Box' },
    {
      re: /\b(tacos?|burgers?|hamburguesas?|hot ?dogs?|sandwiches?|pasta|main dish|comida)/,
      profile: 'main_food',
      name: 'Main Food Dish',
    },
    {
      re: /\b(chips?|papas|botanas?|nachos|snacks?|popcorn|palomitas)/,
      profile: 'chips_snacks',
      name: 'Chips / Snack Bag',
    },
    {
      re: /\b(soda|sodas|refresco|refrescos|cola|soft drinks?)/,
      profile: 'soda_drinks',
      name: 'Large Soda',
    },
    {
      re: /\b(water|agua|juice|jugo|lemonade|limonada|horchata|jamaica)/,
      profile: 'water_juice',
      name: 'Water / Juice Jug',
    },
    {
      re: /\b(cake|pastel|cupcakes?|dessert|postre|brownies?)/,
      profile: 'cake_dessert',
      name: 'Birthday Cake',
    },
    { re: /\b(plates?|platos?)/, profile: 'plates', name: 'Disposable Plates' },
    { re: /\b(cups?|vasos?)/, profile: 'cups', name: 'Disposable Cups' },
    { re: /\b(napkins?|servilletas?)/, profile: 'napkins', name: 'Napkins Pack' },
  ];

  for (const rule of rules) {
    if (rule.re.test(lower)) {
      detected.push({ profile: rule.profile, name: rule.name });
    }
  }
  return detected;
}

function detectCurrency(text: string, fallback: CurrencyCode): CurrencyCode {
  const upper = text.toUpperCase();
  if (/\bMXN\b|\bPESOS?\b/.test(upper)) return 'MXN';
  if (/\bUSD\b|\bDOLLARS?\b/.test(upper)) return 'USD';
  if (/\bEUR\b|\bEUROS?\b|€/.test(upper)) return 'EUR';
  if (/\bCAD\b/.test(upper)) return 'CAD';
  if (/\bGBP\b|£/.test(upper)) return 'GBP';
  return fallback;
}

function detectEventType(text: string, fallback: EventType): EventType {
  const lower = text.toLowerCase();
  if (/birthday|cumplea/.test(lower)) return 'birthday';
  if (/kids|children|niños|infantil/.test(lower)) return 'kids_party';
  if (/family|familiar/.test(lower)) return 'family_party';
  if (/dinner|cena/.test(lower)) return 'dinner_party';
  if (/office|work|oficina/.test(lower)) return 'office_celebration';
  if (/casual|gathering|reuni/.test(lower)) return 'casual_gathering';
  return fallback;
}

/**
 * Deterministic natural-language assistant powered strictly by shared/ calculation logic.
 * Never fabricates store prices or overrides math; runs identically on server and offline client.
 */
export function runLocalAssistant(req: AssistantRequest): AssistantResponse {
  const text = req.message.trim();
  const lower = text.toLowerCase();
  const assumptions = req.assumptions ?? createDefaultAssumptions();
  const currentCalc = runFullCalculation(req.config, req.products, assumptions);
  const actions: AssistantAction[] = [];

  // 1. What-if guest increase ("What if I invite five more people?")
  const moreGuestsMatch = lower.match(
    /(?:invite|add|invitar|agregar)\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|uno|dos|tres|cuatro|cinco|diez)\s+(?:more\s+)?(?:people|guests|friends|personas|invitados)/,
  );
  if (moreGuestsMatch) {
    const delta = parseNumberToken(moreGuestsMatch[1]) ?? 5;
    const { totalGuests, adults, children } = resolveGuestCounts(req.config);
    const newTotal = totalGuests + delta;
    const simulatedConfig: PartyConfig = {
      ...req.config,
      totalGuests: newTotal,
      adults: req.config.useGuestBreakdown ? adults + delta : newTotal,
      children: req.config.useGuestBreakdown ? children : 0,
    };
    const simCalc = runFullCalculation(simulatedConfig, req.products, assumptions);

    const lines: string[] = [
      `### What-If Simulation: +${delta} Guests (${totalGuests} → ${newTotal} guests)`,
      '',
    ];

    if (req.products.filter((p) => !p.isAlternativeOnly).length === 0) {
      lines.push(
        `You haven't added products yet. Updating your party to **${newTotal} guests** will scale all food and drink recommendations automatically.`,
      );
    } else {
      let projectedExtraCost = 0;
      const adjustments: string[] = [];
      for (const rec of simCalc.recommendations) {
        if (rec.status === 'not_applicable') continue;
        const prod = req.products.find((p) => p.id === rec.productId);
        if (!prod) continue;
        if (rec.recommendedPackages > prod.packagesCount) {
          const extraPkgs = rec.recommendedPackages - prod.packagesCount;
          const unitPrice = prod.priceSource !== 'missing' ? (prod.unitPrice ?? 0) : 0;
          const addCost = extraPkgs * unitPrice;
          projectedExtraCost += addCost;
          adjustments.push(
            `- **${prod.name}**: currently ${prod.packagesCount} pkg → recommended **${rec.recommendedPackages} pkgs** (+${extraPkgs}${unitPrice > 0 ? `, +${formatCurrency(addCost, req.config.currency)}` : ', price needed'}).`,
          );
        }
      }

      const projectedTotal = currentCalc.budget.totalCost + projectedExtraCost;
      const projectedPerGuest = newTotal > 0 ? projectedTotal / newTotal : 0;

      if (adjustments.length > 0) {
        lines.push('To keep everyone fed with the extra guests, you would need:');
        lines.push(...adjustments);
      } else {
        lines.push('Your current product quantities already cover the extra guests!');
      }

      lines.push('');
      lines.push(
        `- **Current total (${totalGuests} guests):** ${formatCurrency(currentCalc.budget.totalCost, req.config.currency)} (${formatCurrency(currentCalc.budget.costPerGuest, req.config.currency)}/guest)`,
      );
      lines.push(
        `- **Projected total (${newTotal} guests, adjusted quantities):** ${formatCurrency(projectedTotal, req.config.currency)} (${formatCurrency(projectedPerGuest, req.config.currency)}/guest)`,
      );
      if (req.config.maxBudget > 0) {
        const diff = req.config.maxBudget - projectedTotal;
        lines.push(
          diff >= 0
            ? `- **Budget status:** Still **${formatCurrency(diff, req.config.currency)} under** your ${formatCurrency(req.config.maxBudget, req.config.currency)} budget.`
            : `- **Budget status:** Exceeds your ${formatCurrency(req.config.maxBudget, req.config.currency)} budget by **${formatCurrency(Math.abs(diff), req.config.currency)}**.`,
        );
      }
    }

    actions.push({
      type: 'update_party_config',
      label: `Update guest count to ${newTotal}`,
      description: `Changes total guests from ${totalGuests} to ${newTotal}.`,
      payload: {
        totalGuests: newTotal,
        adults: simulatedConfig.adults,
        children: simulatedConfig.children,
      },
    });

    return {
      reply: lines.join('\n'),
      mode: 'local_engine',
      provider: 'Local Calculation Assistant',
      actions,
    };
  }

  // 2. Budget reduction / savings intents
  const reduceBudgetMatch =
    lower.match(
      /(?:reduce|lower|cut|trim|reducir|bajar).*?budget.*?(?:\$|mxn|usd|eur)?\s*([\d,]+(?:\.\d+)?)/i,
    ) ||
    lower.match(
      /(?:budget|presupuesto)\s+(?:to|of|a|de)\s+(?:\$|mxn|usd|eur)?\s*([\d,]+(?:\.\d+)?)/i,
    );

  const asksForSavings =
    Boolean(reduceBudgetMatch) ||
    /(?:save money|cheaper|reduce cost|too expensive|over budget|replace to save|cut cost|ahorrar|más barato|reemplazar)/.test(
      lower,
    );

  const asksQuantityCheck =
    /(?:too much|enough|sufficient|excessive|how many|how much|demasiad|suficiente|cuánt)/.test(
      lower,
    );

  const guestsMatch = lower.match(
    /(\d+|ten|twelve|fifteen|twenty|five|eight)\s+(?:people|guests|persons|friends|personas|invitados)/,
  );
  const budgetAmountMatch = lower.match(
    /(?:budget|presupuesto)(?:\s+is|\s+of|\s+es|\s+de)?\s*(?:\$|mxn|usd|eur)?\s*([\d,]+(?:\.\d+)?)/i,
  );
  const requestedItems = detectRequestedProfiles(lower);

  // Full natural-language planning request
  if (guestsMatch && requestedItems.length > 0 && !asksQuantityCheck) {
    const guests = parseNumberToken(guestsMatch[1]) ?? req.config.totalGuests;
    const budgetVal = budgetAmountMatch
      ? parseNumberToken(budgetAmountMatch[1]) ?? req.config.maxBudget
      : req.config.maxBudget;
    const currency = detectCurrency(text, req.config.currency);
    const eventType = detectEventType(text, req.config.eventType);
    const durationMatch = lower.match(/(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|horas?)/);
    const durationHours = durationMatch
      ? Number(durationMatch[1])
      : req.config.durationHours;

    const plannedConfig: PartyConfig = {
      ...req.config,
      eventType,
      totalGuests: guests,
      useGuestBreakdown: false,
      adults: guests,
      children: 0,
      durationHours,
      maxBudget: budgetVal,
      currency,
    };

    const profileSet = new Set<ServingProfileKey>(
      requestedItems.map((i) => i.profile),
    );
    const suggestedProducts: ProductItem[] = [];
    const lines: string[] = [
      `### Party Plan for ${guests} Guests (${formatCurrency(budgetVal, currency)} budget)`,
      '',
      `Based on your **${guests} guests** (${durationHours}h, ${plannedConfig.appetite} appetite), here are the calculated quantities accounting for food variety so you don't over-buy:`,
      '',
    ];

    for (const item of requestedItems) {
      const profile = DEFAULT_PROFILES[item.profile];
      const demand = computeProfileDemand(
        item.profile,
        plannedConfig,
        assumptions,
        profileSet,
      );
      const normPkg =
        profile.defaultPackageUnit === 'L' || profile.defaultPackageUnit === 'kg'
          ? profile.defaultPackageSize * 1000
          : profile.defaultPackageSize;
      const pkgs = calculateRecommendedPackages(
        demand.requiredAmount,
        normPkg,
        item.profile,
      );

      lines.push(
        `- **${item.name}** — Recommended: **${pkgs} ${pkgs === 1 ? 'package' : 'packages'}** (${profile.defaultPackageSize} ${profile.defaultPackageUnit} each → ${formatAmountWithUnit(pkgs * normPkg, demand.unit)} total; estimated need: ${formatAmountWithUnit(demand.requiredAmount, demand.unit)}).`,
      );
      lines.push(`  - *Math:* ${demand.explanationSteps.join(' → ')}`);

      suggestedProducts.push({
        id: `ai-${makeShortId()}`,
        name: item.name,
        store: '',
        category: profile.defaultCategory,
        servingProfile: item.profile,
        unitPrice: null,
        priceSource: 'missing',
        packageSize: profile.defaultPackageSize,
        packageUnit: profile.defaultPackageUnit,
        packagesCount: pkgs,
        purchased: false,
        description: `Calculated for ${guests} guests (${formatAmountWithUnit(demand.requiredAmount, demand.unit)} needed)`,
      });
    }

    lines.push('');
    lines.push(
      `> **Missing store prices:** I did not invent store prices for these ${suggestedProducts.length} items. Click **"Apply party setup"** and **"Add recommended items"** below, then enter your actual supermarket/restaurant prices to compute exact totals and check your ${formatCurrency(budgetVal, currency)} budget.`,
    );

    actions.push({
      type: 'update_party_config',
      label: `Apply party setup (${guests} guests, ${formatCurrency(budgetVal, currency)})`,
      description: 'Updates guest count, event type, currency, and maximum budget.',
      payload: {
        totalGuests: guests,
        adults: guests,
        children: 0,
        useGuestBreakdown: false,
        maxBudget: budgetVal,
        currency,
        eventType,
        durationHours,
      },
    });

    actions.push({
      type: 'add_products',
      label: `Add ${suggestedProducts.length} recommended items (prices to fill)`,
      description: 'Adds each item with calculated quantities and blank store prices.',
      payload: { products: suggestedProducts },
    });

    return {
      reply: lines.join('\n'),
      mode: 'local_engine',
      provider: 'Local Calculation Assistant',
      actions,
    };
  }

  // 3. Larger package comparison question
  if (
    /larger|bigger|giant|smaller|bundle|combo|más grande|bolsa grande/.test(
      lower,
    ) &&
    requestedItems.length > 0
  ) {
    const targetProfile = requestedItems[0].profile;
    const matchingActive = req.products.filter(
      (p) => !p.isAlternativeOnly && p.servingProfile === targetProfile,
    );
    const matchingAlts = currentCalc.alternatives.filter(
      (a) => a.servingProfile === targetProfile,
    );

    const lines: string[] = [
      `### Package Size Value Check (${DEFAULT_PROFILES[targetProfile].label})`,
      '',
    ];

    if (matchingAlts.length > 0) {
      for (const alt of matchingAlts) {
        lines.push(`- ${alt.reason}`);
      }
    } else if (matchingActive.length > 0) {
      const item = matchingActive[0];
      const calc = currentCalc.budget.itemCalculations[item.id];
      const rec = currentCalc.recommendations.find((r) => r.productId === item.id);
      if (calc?.hasPrice && calc.pricePerStandardUnit !== null) {
        lines.push(
          `Your current **${item.name}** costs **${formatCurrency(calc.totalCost, req.config.currency)}** total (${formatCurrency(calc.pricePerStandardUnit, req.config.currency)} per ${calc.standardUnitLabel}) for ${formatAmountWithUnit(calc.totalQuantityNormalized, calc.normalizedUnit)}.`,
        );
        lines.push('');
        lines.push('A larger package is cheaper **if and only if**:');
        lines.push(
          `- Its unit price is below **${formatCurrency(calc.pricePerStandardUnit, req.config.currency)}/${calc.standardUnitLabel}**, AND`,
        );
        lines.push(
          `- Buying enough packages to cover **${formatAmountWithUnit(rec?.requiredAmount ?? calc.totalQuantityNormalized, calc.normalizedUnit)}** totals less than **${formatCurrency(calc.totalCost, req.config.currency)}**.`,
        );
      } else {
        lines.push(
          `Enter the actual store price of **${item.name}** first, plus the larger package as a Comparison Option in the Products tab, so I can compare their exact price per serving without guessing store prices.`,
        );
      }
    } else {
      lines.push(
        `Add both package sizes in the **Products & Calculator** tab (mark the second one as "Compare only") with their real store prices to see the exact price-per-serving and total savings.`,
      );
    }

    return {
      reply: lines.join('\n'),
      mode: 'local_engine',
      provider: 'Local Calculation Assistant',
      actions,
    };
  }

  // 4. Specific item quantity check ("Am I buying too much pizza?")
  if (asksQuantityCheck && requestedItems.length > 0) {
    const targetProfiles = new Set(requestedItems.map((r) => r.profile));
    const matchingRecs = currentCalc.recommendations.filter((r) =>
      targetProfiles.has(r.servingProfile),
    );

    if (matchingRecs.length > 0) {
      const lines: string[] = ['### Quantity Assessment', ''];
      for (const rec of matchingRecs) {
        const badge =
          rec.status === 'excessive'
            ? 'Excessive'
            : rec.status === 'insufficient'
              ? 'Insufficient'
              : 'Optimal';
        lines.push(
          `**${rec.productName}** — **${badge}** (${rec.coveragePercent}% of estimated guest need)`,
        );
        lines.push(
          `- Selected: **${rec.selectedPackages} pkg(s)** (${formatAmountWithUnit(rec.selectedAmount, rec.unit)})`,
        );
        lines.push(
          `- Recommended: **${rec.recommendedPackages} pkg(s)** (target: ${formatAmountWithUnit(rec.requiredAmount, rec.unit)})`,
        );
        lines.push(`- *Calculation:* ${rec.explanationSteps.join(' → ')}`);
        lines.push('');

        if (rec.selectedPackages !== rec.recommendedPackages) {
          actions.push({
            type: 'update_product_quantity',
            label: `Set ${rec.productName} to ${rec.recommendedPackages} pkg(s)`,
            description: rec.summaryText,
            payload: {
              productId: rec.productId,
              packagesCount: rec.recommendedPackages,
            },
          });
        }
      }

      return {
        reply: lines.join('\n'),
        mode: 'local_engine',
        provider: 'Local Calculation Assistant',
        actions,
      };
    }
  }

  // 5. Budget optimization / savings check
  if (asksForSavings) {
    const customTarget = reduceBudgetMatch
      ? parseNumberToken(reduceBudgetMatch[1]) ?? req.config.maxBudget
      : req.config.maxBudget;
    const opt = optimizeBudget(req.config, req.products, assumptions, customTarget);

    const lines: string[] = [
      `### Budget Optimization (Target: ${formatCurrency(customTarget, req.config.currency)})`,
      '',
      opt.summary,
      '',
    ];

    if (opt.suggestions.length > 0) {
      for (const s of opt.suggestions) {
        lines.push(`- ${s.explanation}`);
      }
      lines.push('');
      lines.push(
        `- **Current total:** ${formatCurrency(opt.currentTotal, req.config.currency)}`,
      );
      lines.push(
        `- **Projected total after savings:** ${formatCurrency(opt.projectedTotal, req.config.currency)} (saves **${formatCurrency(opt.totalPotentialSavings, req.config.currency)}**)`,
      );

      actions.push({
        type: 'apply_optimization',
        label: `Apply ${opt.suggestions.length} budget optimization${opt.suggestions.length === 1 ? '' : 's'} (-${formatCurrency(opt.totalPotentialSavings, req.config.currency)})`,
        description:
          'Applies surplus reductions and better-value switches while keeping guests fed.',
        payload: {
          targetBudget: customTarget,
          suggestions: opt.suggestions,
        },
      });
    }

    if (reduceBudgetMatch && customTarget !== req.config.maxBudget) {
      actions.push({
        type: 'update_party_config',
        label: `Update max budget to ${formatCurrency(customTarget, req.config.currency)}`,
        description: 'Sets your party budget target to this amount.',
        payload: { maxBudget: customTarget },
      });
    }

    return {
      reply: lines.join('\n'),
      mode: 'local_engine',
      provider: 'Local Calculation Assistant',
      actions,
    };
  }

  // 6. General party snapshot
  const { budget, recommendations, optimization } = currentCalc;
  const activeCount = req.products.filter((p) => !p.isAlternativeOnly).length;
  const lines: string[] = [
    `### Current Party Snapshot — ${req.config.name}`,
    '',
    `- **Guests:** ${budget.totalGuests}${req.config.useGuestBreakdown ? ` (${budget.effectiveAdults} adults, ${budget.effectiveChildren} children)` : ''} · **Duration:** ${req.config.durationHours}h`,
    `- **Estimated Total:** ${formatCurrency(budget.totalCost, req.config.currency)} (${formatCurrency(budget.costPerGuest, req.config.currency)}/guest)`,
    `- **Budget:** ${formatCurrency(budget.maxBudget, req.config.currency)} — ${budget.isOverBudget ? `**Over by ${formatCurrency(budget.overBudgetAmount, req.config.currency)}**` : `**${formatCurrency(budget.remainingBudget, req.config.currency)} remaining**`}`,
  ];

  if (budget.missingPriceItemsCount > 0) {
    lines.push(
      `- **Missing prices:** ${budget.missingPriceItemsCount} item(s) still need store prices entered.`,
    );
  }

  const flagged = recommendations.filter(
    (r) => r.status === 'insufficient' || r.status === 'excessive',
  );
  if (flagged.length > 0) {
    lines.push('');
    lines.push('**Quantity Alerts:**');
    for (const f of flagged) {
      lines.push(`- **${f.productName}**: ${f.summaryText}`);
    }
  }

  if (activeCount === 0) {
    lines.push('');
    lines.push(
      'Try telling me something like: *"I am organizing a birthday party for 10 people. I want pizza, chips, soda and a cake. My budget is $2,000 MXN."* and I will calculate exact quantities for you!',
    );
  } else if (optimization.suggestions.length > 0) {
    lines.push('');
    lines.push(`**Savings Opportunity:** ${optimization.summary}`);
  }

  return {
    reply: lines.join('\n'),
    mode: 'local_engine',
    provider: 'Local Calculation Assistant',
    actions,
  };
}
