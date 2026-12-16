import { describe, expect, it } from 'vitest';
import { runLocalAssistant } from '../server/ai/assistant.ts';
import {
  createDefaultPartyConfig,
  type ProductItem,
} from '../shared/index.ts';

describe('AI Shopping Assistant (Deterministic Local Engine)', () => {
  it('parses a natural-language birthday party request without fabricating store prices', () => {
    const res = runLocalAssistant({
      message:
        'I am organizing a birthday party for 10 people. I want pizza, chips, soda and a cake. My budget is $2,000 MXN.',
      config: createDefaultPartyConfig(),
      products: [],
    });

    expect(res.mode).toBe('local_engine');
    expect(res.reply).toContain('10 Guests');
    expect(res.reply).toContain('Missing store prices');
    const configAction = res.actions.find((a) => a.type === 'update_party_config');
    const addAction = res.actions.find((a) => a.type === 'add_products');
    expect(configAction?.payload.totalGuests).toBe(10);
    expect(configAction?.payload.maxBudget).toBe(2000);
    expect(configAction?.payload.currency).toBe('MXN');

    const suggested = (addAction?.payload.products ?? []) as ProductItem[];
    expect(suggested.length).toBe(4);
    // Crucial rule: NEVER fabricate store prices
    expect(suggested.every((p) => p.unitPrice === null && p.priceSource === 'missing')).toBe(
      true,
    );
  });

  it('simulates inviting 5 more people using actual product prices', () => {
    const config = { ...createDefaultPartyConfig(), totalGuests: 10, maxBudget: 2000 };
    const products: ProductItem[] = [
      {
        id: 'p1',
        name: 'Pizza Box',
        store: 'Local Pizzeria',
        category: 'food',
        servingProfile: 'pizza',
        unitPrice: 180,
        priceSource: 'user',
        packageSize: 8,
        packageUnit: 'slices',
        packagesCount: 4,
        purchased: false,
      },
    ];

    const res = runLocalAssistant({
      message: 'What if I invite five more people?',
      config,
      products,
    });

    expect(res.reply).toContain('10 → 15 guests');
    expect(res.actions.some((a) => a.type === 'update_party_config' && a.payload.totalGuests === 15)).toBe(true);
  });

  it('evaluates "Am I buying too much pizza?" and suggests adjusting to recommended quantity', () => {
    const config = { ...createDefaultPartyConfig(), totalGuests: 10, maxBudget: 2000 };
    const products: ProductItem[] = [
      {
        id: 'p1',
        name: 'Pizza Box',
        store: 'Local Pizzeria',
        category: 'food',
        servingProfile: 'pizza',
        unitPrice: 180,
        priceSource: 'user',
        packageSize: 8,
        packageUnit: 'slices',
        packagesCount: 6,
        purchased: false,
      },
    ];

    const res = runLocalAssistant({
      message: 'Am I buying too much pizza?',
      config,
      products,
    });

    expect(res.reply).toContain('Excessive');
    expect(res.actions.some((a) => a.type === 'update_product_quantity' && a.payload.packagesCount === 4)).toBe(true);
  });

  it('evaluates reducing budget to $1,500 and proposes surplus cuts', () => {
    const config = { ...createDefaultPartyConfig(), totalGuests: 10, maxBudget: 2000 };
    const products: ProductItem[] = [
      {
        id: 'p1',
        name: 'Pizza Box',
        store: 'Local Pizzeria',
        category: 'food',
        servingProfile: 'pizza',
        unitPrice: 200,
        priceSource: 'user',
        packageSize: 8,
        packageUnit: 'slices',
        packagesCount: 7, // $1,400 (excessive)
        purchased: false,
      },
      {
        id: 'p2',
        name: 'Cake',
        store: 'Bakery',
        category: 'desserts',
        servingProfile: 'cake_dessert',
        unitPrice: 400,
        priceSource: 'user',
        packageSize: 12,
        packageUnit: 'portions',
        packagesCount: 1,
        purchased: false,
      },
    ];

    const res = runLocalAssistant({
      message: 'Can I reduce the budget to $1,500?',
      config,
      products,
    });

    expect(res.reply).toContain('Budget Optimization');
    expect(res.actions.some((a) => a.type === 'apply_optimization')).toBe(true);
  });
});
