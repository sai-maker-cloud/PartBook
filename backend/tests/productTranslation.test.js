import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { CategoryTaxRate } from '../src/models/mysql/index.js';
import { Product } from '../src/models/mongo/Product.js';
import {
  applyProductLanguage,
  computeProductTranslationHash,
  detectSourceLanguage,
  normalizeLanguage,
  translateText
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

  it('detects English, Hindi, and Marathi accurately including mixed brand names', () => {
    expect(detectSourceLanguage('SAI PARADO ALLOYS WHEELS HERO SPLENDOUR ALL MODEL')).toBe('en');
    expect(
      detectSourceLanguage(
        'असली Sai Prado NKS अलॉय व्हील्स के साथ अपनी Hero Splendor के लुक और रोड स्टेबिलिटी को अपग्रेड करें। पैकेज में शामिल: 2 का सेट।'
      )
    ).toBe('hi');
    expect(
      detectSourceLanguage(
        'तुमच्या Hero Splendor साठी अस्सल अलॉय व्हील्स आणि मजबूत बनावट आहे. यामध्ये २ चाके मिळतात किंवा ट्यूबलेस वापरू शकता.'
      )
    ).toBe('mr');
  });

  it('translates multiline bulleted Hindi product description to English and Marathi while preserving lines', async () => {
    const mixedProduct = {
      _id: '6b2935b588752a19178d7cc1',
      name: 'Unique Mixed Title Hero Alloy Wheel',
      partNumber: 'TEST-MIX-001',
      sku: 'TEST-MIX-001',
      oemNumber: 'TEST-MIX-001',
      brand: 'Sai Prado',
      category: 'Wheels & Alloys',
      description:
        'अपनी बाइक के लिए मजबूत अलॉय व्हील्स।\r\n• कम्पैटिबिलिटी: Hero Splendor में फिट बैठते हैं।\r\n• पैकेज में शामिल: 2 व्हील्स का सेट।',
      price: 9500,
      taxRate: 0,
      stock: 2,
      lowStockThreshold: 5,
      isActive: true,
      technicalSpecs: [],
      compatibleVehicles: [],
      images: [],
      translations: {}
    };
    mixedProduct.toObject = () => ({ ...mixedProduct });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const parsed = new URL(String(url));
      const q = parsed.searchParams.get('q') || '';
      const sl = parsed.searchParams.get('sl');
      const tl = parsed.searchParams.get('tl');
      const dict = {
        'hi->en': {
          'अपनी बाइक के लिए मजबूत अलॉय व्हील्स।': 'Strong alloy wheels for your bike.',
          'कम्पैटिबिलिटी: Hero Splendor में फिट बैठते हैं।': 'Compatibility: Fits Hero Splendor.',
          'पैकेज में शामिल: 2 व्हील्स का सेट।': 'Package Includes: Set of 2 wheels.'
        },
        'hi->mr': {
          'अपनी बाइक के लिए मजबूत अलॉय व्हील्स।': 'तुमच्या बाईकसाठी मजबूत अलॉय व्हील्स.',
          'कम्पैटिबिलिटी: Hero Splendor में फिट बैठते हैं।': 'सुसंगतता: Hero Splendor मध्ये फिट बसतात.',
          'पैकेज में शामिल: 2 व्हील्स का सेट।': 'पॅकेजमध्ये समाविष्ट: २ व्हील्सचा संच.'
        },
        'en->mr': {
          'Unique Mixed Title Hero Alloy Wheel': 'युनिक मिक्स्ड टायटल हिरो अलॉय व्हील'
        }
      };
      const out = dict[`${sl}->${tl}`]?.[q] || q;
      return { ok: true, json: async () => [out] };
    });

    vi.spyOn(Product, 'findById').mockResolvedValue(mixedProduct);
    vi.spyOn(Product, 'updateOne').mockResolvedValue({ modifiedCount: 1 });
    vi.spyOn(CategoryTaxRate, 'findAll').mockResolvedValue([
      { category: 'Wheels & Alloys', gstPercentage: 0 }
    ]);

    const enRes = await request(app).get('/api/products/6b2935b588752a19178d7cc1?lang=en');
    expect(enRes.status).toBe(200);
    expect(enRes.body.product.name).toBe('Unique Mixed Title Hero Alloy Wheel');
    expect(enRes.body.product.description).toBe(
      'Strong alloy wheels for your bike.\n• Compatibility: Fits Hero Splendor.\n• Package Includes: Set of 2 wheels.'
    );
    expect(enRes.body.product.translations.en.description).toContain('Strong alloy wheels');

    const mrRes = await request(app).get('/api/products/6b2935b588752a19178d7cc1?lang=mr');
    expect(mrRes.status).toBe(200);
    expect(mrRes.body.product.name).toBe('युनिक मिक्स्ड टायटल हिरो अलॉय व्हील');
    expect(mrRes.body.product.description).toBe(
      'तुमच्या बाईकसाठी मजबूत अलॉय व्हील्स.\n• सुसंगतता: Hero Splendor मध्ये फिट बसतात.\n• पॅकेजमध्ये समाविष्ट: २ व्हील्सचा संच.'
    );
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
        json: async () => [translated]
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

    const callsBeforeSecond = fetchSpy.mock.calls.length;
    const secondRes = await request(app).get('/api/products/6b2935b588752a19178d7bb1?lang=hi');
    expect(secondRes.status).toBe(200);
    expect(secondRes.body.product.description).toBe('शांत ब्रेकिंग के लिए अनोखा सिरेमिक ब्रेक पैड।');
    expect(fetchSpy.mock.calls.length).toBe(callsBeforeSecond);
  });

  it('invalidates cached translation when source description changes and uses MyMemory fallback on 429', async () => {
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
      if (s.includes('clients5.google.com')) {
        return { ok: false, status: 429 };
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

  it('does not overwrite cached English translation with raw Hindi source text', () => {
    const base = {
      name: 'Alloy Wheel Set',
      description: 'यह असली अलॉय व्हील सेट है जो रोज़मर्रा के लिए बने हैं।',
      technicalSpecs: [],
      translations: {
        en: {
          name: 'Alloy Wheel Set',
          description: 'Genuine alloy wheel set built for daily riding.',
          technicalSpecs: []
        },
        mr: {
          name: 'अलॉय व्हील संच',
          description: 'रोजच्या वापरासाठी अस्सल अलॉय व्हील संच.',
          technicalSpecs: []
        }
      }
    };

    const enDto = applyProductLanguage(base, 'en');
    expect(enDto.description).toBe('Genuine alloy wheel set built for daily riding.');
    expect(enDto.translations.en.description).toBe('Genuine alloy wheel set built for daily riding.');

    const mrDto = applyProductLanguage(base, 'mr');
    expect(mrDto.description).toBe('रोजच्या वापरासाठी अस्सल अलॉय व्हील संच.');
  });

  it('skips translation API when source language already matches target language', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const res = await translateText('Simple brake kit for daily commuting', 'en');
    expect(res).toEqual({ text: 'Simple brake kit for daily commuting', ok: true });
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
