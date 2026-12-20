import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { Product } from '../src/models/mongo/Product.js';
import {
  buildFuzzyRegex,
  buildTokenMatchConditions,
  extractQuerySuggestions,
  scoreProductRelevance
} from '../src/services/searchService.js';

const SAMPLE_ITEMS = [
  {
    _id: '507f1f77bcf86cd799439011',
    name: 'Brembo Prime Ceramic Front Brake Pad Set',
    partNumber: '04465-0K240',
    sku: 'PB-BRK-001',
    oemNumber: '04465-0K240',
    brand: 'Brembo',
    category: 'Braking System',
    description: 'Copper-free ceramic brake pads',
    price: 3450,
    stock: 24,
    images: [{ url: 'https://example.com/brake.jpg' }],
    technicalSpecs: [{ key: 'Material', value: 'Ceramic' }],
    compatibleVehicles: [{ make: 'Toyota', model: 'Innova Crysta', yearFrom: 2016, yearTo: 2024 }]
  },
  {
    _id: '507f1f77bcf86cd799439012',
    name: 'Bosch High-Efficiency Spin-On Oil Filter',
    partNumber: '16510-M79F00',
    sku: 'PB-FLT-002',
    oemNumber: '16510-M79F00',
    brand: 'Bosch',
    category: 'Filters & Fluids',
    description: 'Micro-glass oil filter',
    price: 420,
    stock: 60,
    images: [{ url: 'https://example.com/filter.jpg' }],
    technicalSpecs: [{ key: 'Thread', value: '3/4-16' }],
    compatibleVehicles: [{ make: 'Maruti Suzuki', model: 'Baleno', yearFrom: 2017, yearTo: 2025 }]
  }
];

describe('Google-Style Search & Autocomplete Engine', () => {
  const app = createApp();

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('builds multi-token cross-field MongoDB filter conditions', () => {
    const conditions = buildTokenMatchConditions('toyota brake');
    expect(conditions).toHaveLength(2);
    expect(conditions[0].$or.some((clause) => 'compatibleVehicles.make' in clause)).toBe(true);
    expect(conditions[1].$or.some((clause) => 'name' in clause)).toBe(true);
  });

  it('ranks prefix matches higher and supports fuzzy typo tolerance', () => {
    const bremboScore = scoreProductRelevance(SAMPLE_ITEMS[0], 'brem');
    const boschScore = scoreProductRelevance(SAMPLE_ITEMS[1], 'brem');
    expect(bremboScore).toBeGreaterThan(boschScore);

    const fuzzy = buildFuzzyRegex('brmbo');
    expect(fuzzy).toBeTruthy();
    expect(fuzzy.test('Brembo')).toBe(true);

    const typoInnova = buildFuzzyRegex('inova');
    expect(typoInnova.test('Innova Crysta')).toBe(true);
  });

  it('extracts related brand, category, and vehicle query suggestions', () => {
    const suggestions = extractQuerySuggestions(SAMPLE_ITEMS, 'b', 5);
    const labels = suggestions.map((s) => s.label);
    expect(labels).toContain('Brembo');
    expect(labels).toContain('Bosch');
    expect(labels).toContain('Braking System');
  });

  it('returns ranked suggestions and related query suggestions from /api/products/autocomplete even for 1 character', async () => {
    vi.spyOn(Product, 'find').mockReturnValueOnce({
      select: () => ({
        limit: async () => SAMPLE_ITEMS
      })
    });

    const res = await request(app).get('/api/products/autocomplete?q=b');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.suggestions).toHaveLength(2);
    expect(res.body.querySuggestions.length).toBeGreaterThan(0);
    expect(res.body.suggestions[0].vehicleSummary).toBe('Toyota Innova Crysta');
    expect(res.body.suggestions[0].partNumber).toBe('04465-0K240');
  });
});
