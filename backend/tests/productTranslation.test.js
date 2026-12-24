import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { CategoryTaxRate } from '../src/models/mysql/index.js';
import { Product } from '../src/models/mongo/Product.js';
import {
  applyProductLanguage,
  computeProductTranslationHash,
  normalizeLanguage
} from '../src/services/translationService.js';

describe('Product Dynamic Translation & Localization', () => {
  const app = createApp();

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('normalizes storefront language codes cleanly', () => {
    expect(normalizeLanguage('hi')).toBe('hi');
    expect(normalizeLanguage('hi-IN')).toBe('hi');
    expect(normalizeLanguage('mr')).toBe('mr');
    expect(normalizeLanguage('MR_IN')).toBe('mr');
    expect(normalizeLanguage('fr')).toBe('en');
    expect(normalizeLanguage(undefined)).toBe('en');
  });

  it('translates product name, description, and descriptive technicalSpecs for ?lang=hi and caches in MongoDB', async () => {
    const productDoc = {
      _id: '6b2935b588752a19178d7bb1',
      name: 'Unique Brembo Ceramic Front Brake Pad Test One',
      partNumber: 'TEST-BRK-101',
      sku: 'TEST-BRK-101',
      oemNumber: 'TEST-BRK-101',
      brand: 'Brembo',
      category: 'Braking System',
      description: 'Unique asbestos-free ceramic brake pad engineered for quiet braking.',
      price: 2999,
      taxRate: 28,
      stock: 12,
      lowStockThreshold: 5,
      isActive: true,
      technicalSpecs: [
        { key: 'Material', value: 'Ceramic Composite' },
        { key: 'Dimensions', value: '140 x 62 mm' }
      ],
      compatibleVehicles: [{ make: 'Hyundai', model: 'Creta', yearFrom: 2020, yearTo: 2025 }],
      images: [],
      translations: {}
    };
    productDoc.toObject = () => ({ ...productDoc });

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const parsed = new URL(String(url));
      const q = parsed.searchParams.get('q') || '';
      const tl = parsed.searchParams.get('tl');
      const mockHi = {
        'Unique Brembo Ceramic Front Brake Pad Test One': 'अनोखा ब्रेम्बो सिरेमिक फ्रंट ब्रेक पैड टेस्ट वन',
        'Unique asbestos-free ceramic brake pad engineered for quiet braking.': 'शांत ब्रेकिंग के लिए अनोखा सिरेमिक ब्रेक पैड।',
        Material: 'सामग्री',
        'Ceramic Composite': 'सिरेमिक मिश्रण',
        Dimensions: 'आयाम'
      };
      const translated = (tl === 'hi' && mockHi[q]) || q;
      return {
        ok: true,
        json: async () => [[[translated]]]
      };
    });

    vi.spyOn(Product, 'findById').mockResolvedValue(productDoc);
    const updateOneSpy = vi.spyOn(Product, 'updateOne').mockResolvedValue({ modifiedCount: 1 });
    vi.spyOn(CategoryTaxRate, 'findAll').mockResolvedValue([
      { category: 'Braking System', gstPercentage: 28 }
    ]);

    const firstRes = await request(app).get('/api/products/6b2935b588752a19178d7bb1?lang=hi');
    expect(firstRes.status).toBe(200);
    expect(firstRes.body.product.name).toBe('अनोखा ब्रेम्बो सिरेमिक फ्रंट ब्रेक पैड टेस्ट वन');
    expect(firstRes.body.product.description).toBe('शांत ब्रेकिंग के लिए अनोखा सिरेमिक ब्रेक पैड।');
    expect(firstRes.body.product.technicalSpecs).toEqual([
      { key: 'सामग्री', value: 'सिरेमिक मिश्रण' },
      { key: 'आयाम', value: '140 x 62 mm' }
    ]);
    expect(firstRes.body.product.translations.en.description).toBe(
      'Unique asbestos-free ceramic brake pad engineered for quiet braking.'
    );
    expect(updateOneSpy).toHaveBeenCalledTimes(1);

    // Second request uses MongoDB cached translation on productDoc.translations.hi without calling fetch again
    const callsBeforeSecond = fetchSpy.mock.calls.length;
    const secondRes = await request(app).get('/api/products/6b2935b588752a19178d7bb1?lang=hi');
    expect(secondRes.status).toBe(200);
    expect(secondRes.body.product.description).toBe('शांत ब्रेकिंग के लिए अनोखा सिरेमिक ब्रेक पैड।');
    expect(fetchSpy.mock.calls.length).toBe(callsBeforeSecond);
  });

  it('invalidates cached translation when source description changes and uses MyMemory fallback when Google fails', async () => {
    const oldDoc = {
      name: 'Unique Clutch Plate Sample Alpha',
      description: 'Old factory clutch plate description sample alpha.',
      technicalSpecs: []
    };
    const oldHash = computeProductTranslationHash(oldDoc);

    const updatedDoc = {
      _id: '6b2935b588752a19178d7bb2',
      name: 'Unique Clutch Plate Sample Alpha',
      partNumber: 'TEST-CLT-202',
      sku: 'TEST-CLT-202',
      oemNumber: 'TEST-CLT-202',
      brand: 'Valeo',
      category: 'Clutch & Transmission',
      description: 'Updated high-torque organic clutch disc assembly unique text.',
      price: 4100,
      taxRate: 28,
      stock: 5,
      lowStockThreshold: 5,
      isActive: true,
      technicalSpecs: [],
      compatibleVehicles: [],
      images: [],
      translations: {
        mr: {
          name: 'जुन्या नावाचे भाषांतर',
          description: 'जुने वर्णन',
          technicalSpecs: [],
          sourceHash: oldHash
        }
      }
    };
    updatedDoc.toObject = () => ({ ...updatedDoc });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const s = String(url);
      if (s.includes('translate.googleapis.com')) {
        return { ok: false, status: 503 };
      }
      const parsed = new URL(s);
      const q = parsed.searchParams.get('q') || '';
      const map = {
        'Unique Clutch Plate Sample Alpha': 'युनिक क्लच प्लेट सॅम्पल अल्फा',
        'Updated high-torque organic clutch disc assembly unique text.': 'अपडेटेड उच्च-टॉर्क सेंद्रिय क्लच डिस्क असेंब्ली.'
      };
      return {
        ok: true,
        json: async () => ({
          responseStatus: 200,
          responseData: { translatedText: map[q] || q }
        })
      };
    });

    vi.spyOn(Product, 'findById').mockResolvedValue(updatedDoc);
    vi.spyOn(Product, 'updateOne').mockResolvedValue({ modifiedCount: 1 });
    vi.spyOn(CategoryTaxRate, 'findAll').mockResolvedValue([
      { category: 'Clutch & Transmission', gstPercentage: 28 }
    ]);

    const res = await request(app).get('/api/products/6b2935b588752a19178d7bb2?lang=mr');
    expect(res.status).toBe(200);
    expect(res.body.product.name).toBe('युनिक क्लच प्लेट सॅम्पल अल्फा');
    expect(res.body.product.description).toBe('अपडेटेड उच्च-टॉर्क सेंद्रिय क्लच डिस्क असेंब्ली.');
    expect(res.body.product.translations.en.description).toBe(
      'Updated high-torque organic clutch disc assembly unique text.'
    );
  });

  it('preserves English fallback gracefully via applyProductLanguage without corrupting DTO', () => {
    const base = {
      name: 'LED Headlight Bulb H4',
      description: '6000K super bright LED kit.',
      technicalSpecs: [{ key: 'Power', value: '55W' }],
      translations: {
        hi: {
          name: 'एलईडी हेडलाइट बल्ब H4',
          description: '6000K सुपर ब्राइट एलईडी किट।',
          technicalSpecs: [{ key: 'पावर', value: '55W' }]
        }
      }
    };

    const enDto = applyProductLanguage(base, 'en');
    expect(enDto.name).toBe('LED Headlight Bulb H4');
    expect(enDto.description).toBe('6000K super bright LED kit.');
    expect(enDto.translations.en.description).toBe('6000K super bright LED kit.');
    expect(enDto.translations.hi.description).toBe('6000K सुपर ब्राइट एलईडी किट।');

    const hiDto = applyProductLanguage(base, 'hi');
    expect(hiDto.name).toBe('एलईडी हेडलाइट बल्ब H4');
    expect(hiDto.description).toBe('6000K सुपर ब्राइट एलईडी किट।');
  });
});
