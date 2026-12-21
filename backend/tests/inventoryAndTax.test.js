import { describe, expect, it, vi, beforeEach } from 'vitest';
import { DEFAULT_CATEGORY_TAX_RATES, PART_CATEGORIES } from '../src/config/constants.js';
import { calculateOrderTotals } from '../src/services/taxService.js';
import { Product } from '../src/models/mongo/Product.js';
import { StockHistory } from '../src/models/mongo/StockHistory.js';
import { deductOrderStock, InsufficientStockError } from '../src/services/inventoryService.js';

describe('Commerce: GST Calculation & Atomic Stock Deduction', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('includes Wheels & Alloys category with 28% default GST rate', () => {
    expect(PART_CATEGORIES).toContain('Wheels & Alloys');
    expect(DEFAULT_CATEGORY_TAX_RATES['Wheels & Alloys']).toBe(28);
    const alloyTotals = calculateOrderTotals([
      {
        product: {
          _id: '507f1f77bcf86cd799439099',
          sku: 'PARADO-SPL',
          name: 'Alloy Wheel Set',
          partNumber: 'PARADO-SPL',
          category: 'Wheels & Alloys',
          brand: 'SAI PARADO',
          price: 1000,
          taxRate: null
        },
        quantity: 1
      }
    ]);
    expect(alloyTotals.taxTotal).toBe(280);
    expect(alloyTotals.grandTotal).toBe(1280);
  });

  it('calculates category GST rates, excludes shipping fee, and computes grand total accurately', () => {
    const items = [
      {
        product: {
          _id: '507f1f77bcf86cd799439011',
          sku: 'PB-BRK-001',
          name: 'Front Brake Pad',
          oemNumber: '04465',
          category: 'Braking System',
          brand: 'Brembo',
          price: 1000,
          taxRate: null
        },
        quantity: 2
      },
      {
        product: {
          _id: '507f1f77bcf86cd799439012',
          sku: 'PB-FLT-002',
          name: 'Oil Filter',
          oemNumber: '16510',
          category: 'Filters & Fluids',
          brand: 'Bosch',
          price: 400,
          taxRate: null
        },
        quantity: 1
      }
    ];

    const totals = calculateOrderTotals(items);
    // Braking System = 28% on 2000 => 560; Filters & Fluids = 18% on 400 => 72; no shipping fee
    expect(totals.subtotal).toBe(2400);
    expect(totals.taxTotal).toBe(632);
    expect(totals.shippingFee).toBe(0);
    expect(totals.grandTotal).toBe(3032);

    items[1].quantity = 2;
    const secondTotals = calculateOrderTotals(items);
    expect(secondTotals.subtotal).toBe(2800);
    expect(secondTotals.taxTotal).toBe(704);
    expect(secondTotals.shippingFee).toBe(0);
    expect(secondTotals.grandTotal).toBe(3504);
  });

  it('deducts stock atomically and rolls back previous items if any item lacks stock', async () => {
    const findAndUpdateSpy = vi.spyOn(Product, 'findOneAndUpdate');
    const updateOneSpy = vi.spyOn(Product, 'updateOne').mockResolvedValue({ modifiedCount: 1 });
    vi.spyOn(StockHistory, 'insertMany').mockResolvedValue([]);

    // Item 1 succeeds and drops to low stock (3 < 5); Item 2 fails stock check (null)
    findAndUpdateSpy
      .mockResolvedValueOnce({
        _id: 'prod1',
        sku: 'SKU-1',
        name: 'Part 1',
        stock: 3,
        lowStockThreshold: 5
      })
      .mockResolvedValueOnce(null);

    await expect(
      deductOrderStock(
        [
          { productMongoId: 'prod1', sku: 'SKU-1', partName: 'Part 1', quantity: 2 },
          { productMongoId: 'prod2', sku: 'SKU-2', partName: 'Part 2', quantity: 10 }
        ],
        'PB-TEST-001'
      )
    ).rejects.toThrow(InsufficientStockError);

    // Compensation must restore Item 1's 2 units
    expect(updateOneSpy).toHaveBeenCalledWith(
      { _id: 'prod1' },
      { $inc: { stock: 2 } }
    );
  });

  it('returns lowStockProducts when remaining stock drops below threshold', async () => {
    vi.spyOn(Product, 'findOneAndUpdate').mockResolvedValueOnce({
      _id: 'prod1',
      sku: 'PB-CLG-006',
      name: 'Aluminum Radiator',
      stock: 2,
      lowStockThreshold: 5
    });
    vi.spyOn(StockHistory, 'insertMany').mockResolvedValue([]);

    const result = await deductOrderStock(
      [{ productMongoId: 'prod1', sku: 'PB-CLG-006', partName: 'Aluminum Radiator', quantity: 1 }],
      'PB-TEST-002'
    );

    expect(result.remainingStockBySku['PB-CLG-006']).toBe(2);
    expect(result.lowStockProducts).toHaveLength(1);
    expect(result.lowStockProducts[0].sku).toBe('PB-CLG-006');
  });
});
