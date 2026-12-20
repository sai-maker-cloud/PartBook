import { DEFAULT_CATEGORY_TAX_RATES } from '../config/constants.js';
import { CategoryTaxRate } from '../models/mysql/index.js';

export function round2(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export async function getCategoryTaxRateMap() {
  const map = { ...DEFAULT_CATEGORY_TAX_RATES };
  try {
    const rows = await CategoryTaxRate.findAll();
    for (const row of rows) {
      map[row.category] = Number(row.gstPercentage);
    }
  } catch {
    // Fallback cleanly to defaults if table query unavailable in unit tests
  }
  return map;
}

export function calculateOrderTotals(itemsWithProducts, categoryRateMap = DEFAULT_CATEGORY_TAX_RATES) {
  let subtotal = 0;
  let taxTotal = 0;

  const calculatedItems = itemsWithProducts.map(({ product, quantity }) => {
    const qty = Number(quantity);
    const unitPrice = round2(product.price);
    const taxRate =
      product.taxRate !== null && product.taxRate !== undefined
        ? Number(product.taxRate)
        : Number(categoryRateMap[product.category] ?? 18);

    const itemSubtotal = round2(unitPrice * qty);
    const taxAmount = round2((itemSubtotal * taxRate) / 100);
    const lineTotal = round2(itemSubtotal + taxAmount);

    subtotal = round2(subtotal + itemSubtotal);
    taxTotal = round2(taxTotal + taxAmount);

    const resolvedPartNumber = product.partNumber || product.oemNumber || product.sku;

    return {
      productMongoId: String(product._id),
      sku: product.sku,
      partName: product.name,
      oemNumber: product.oemNumber || resolvedPartNumber || '',
      category: product.category,
      quantity: qty,
      unitPrice,
      taxRate,
      taxAmount,
      lineTotal,
      metadataSnapshot: {
        brand: product.brand,
        partNumber: resolvedPartNumber,
        oemNumber: product.oemNumber || resolvedPartNumber,
        technicalSpecs: product.technicalSpecs || [],
        compatibleVehicles: product.compatibleVehicles || [],
        primaryImage: product.images?.[0]?.url || ''
      }
    };
  });

  const shippingFee = 0;
  const grandTotal = round2(subtotal + taxTotal);

  return {
    items: calculatedItems,
    subtotal,
    taxTotal,
    shippingFee,
    grandTotal
  };
}
