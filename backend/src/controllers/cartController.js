import { CartItem } from '../models/mysql/index.js';
import { Product } from '../models/mongo/Product.js';
import { calculateOrderTotals, getCategoryTaxRateMap } from '../services/taxService.js';
import {
  applyProductLanguage,
  ensureProductTranslations,
  normalizeLanguage
} from '../services/translationService.js';

async function buildHydratedCart(userId, rawLang = 'en') {
  const rows = await CartItem.findAll({
    where: { userId },
    order: [['createdAt', 'ASC']]
  });

  if (rows.length === 0) {
    return {
      items: [],
      subtotal: 0,
      taxTotal: 0,
      shippingFee: 0,
      grandTotal: 0,
      hasStockIssues: false
    };
  }

  const productIds = rows.map((r) => r.productMongoId);
  const products = await Product.find({ _id: { $in: productIds } });
  const productMap = new Map(products.map((p) => [String(p._id), p]));
  const taxRateMap = await getCategoryTaxRateMap();

  const validPairs = [];
  const warnings = [];

  for (const row of rows) {
    const product = productMap.get(row.productMongoId);
    if (!product || !product.isActive) {
      warnings.push({
        cartItemId: Number(row.id),
        productId: row.productMongoId,
        message: 'Part is no longer available and was excluded'
      });
      continue;
    }
    validPairs.push({ row, product });
  }

  const totals = calculateOrderTotals(
    validPairs.map(({ row, product }) => ({ product, quantity: row.quantity })),
    taxRateMap
  );

  const resolvedLang = normalizeLanguage(rawLang);
  await ensureProductTranslations(
    validPairs.map((pair) => pair.product),
    resolvedLang
  );

  let hasStockIssues = false;
  const items = validPairs.map(({ row, product }, idx) => {
    const calc = totals.items[idx];
    const stockAvailable = product.stock;
    const exceedsStock = row.quantity > stockAvailable || stockAvailable <= 0;
    if (exceedsStock) hasStockIssues = true;

    const rawObj = typeof product.toObject === 'function' ? product.toObject() : { ...product };
    const localized = applyProductLanguage(rawObj, resolvedLang);

    return {
      cartItemId: Number(row.id),
      productId: String(product._id),
      partNumber: product.partNumber || product.oemNumber || product.sku,
      sku: product.sku,
      partName: localized.name,
      partTranslations: localized.translations,
      brand: product.brand,
      category: product.category,
      oemNumber: product.oemNumber,
      image: product.images?.[0]?.url || '',
      quantity: row.quantity,
      stockAvailable,
      exceedsStock,
      unitPrice: calc.unitPrice,
      taxRate: calc.taxRate,
      taxAmount: calc.taxAmount,
      lineTotal: calc.lineTotal
    };
  });

  return {
    items,
    subtotal: totals.subtotal,
    taxTotal: totals.taxTotal,
    shippingFee: totals.shippingFee,
    grandTotal: totals.grandTotal,
    hasStockIssues,
    warnings
  };
}

export async function getCart(req, res, next) {
  try {
    const cart = await buildHydratedCart(req.user.id, req.query.lang);
    return res.json({ success: true, cart });
  } catch (err) {
    next(err);
  }
}

export async function addToCart(req, res, next) {
  try {
    const { productId, quantity } = req.body;
    const product = await Product.findById(productId);

    if (!product || !product.isActive) {
      return res.status(404).json({ success: false, message: 'Part not found or inactive' });
    }

    if (product.stock <= 0) {
      return res.status(409).json({ success: false, message: 'This part is currently out of stock' });
    }

    const existing = await CartItem.findOne({
      where: { userId: req.user.id, productMongoId: productId }
    });

    const targetQty = (existing ? existing.quantity : 0) + quantity;
    if (targetQty > product.stock) {
      return res.status(409).json({
        success: false,
        message: `Only ${product.stock} unit(s) available in stock for ${product.name}`
      });
    }

    if (existing) {
      await existing.update({ quantity: targetQty });
    } else {
      await CartItem.create({
        userId: req.user.id,
        productMongoId: productId,
        quantity
      });
    }

    const cart = await buildHydratedCart(req.user.id, req.query.lang);
    return res.json({ success: true, message: 'Added to cart', cart });
  } catch (err) {
    next(err);
  }
}

export async function updateCartItem(req, res, next) {
  try {
    const { productId } = req.params;
    const { quantity } = req.body;

    const existing = await CartItem.findOne({
      where: { userId: req.user.id, productMongoId: productId }
    });

    if (!existing) {
      return res.status(404).json({ success: false, message: 'Cart item not found' });
    }

    if (quantity <= 0) {
      await existing.destroy();
      const cart = await buildHydratedCart(req.user.id, req.query.lang);
      return res.json({ success: true, message: 'Item removed from cart', cart });
    }

    const product = await Product.findById(productId);
    if (!product || !product.isActive) {
      return res.status(404).json({ success: false, message: 'Part is no longer available' });
    }

    if (quantity > product.stock) {
      return res.status(409).json({
        success: false,
        message: `Only ${product.stock} unit(s) available in stock`
      });
    }

    await existing.update({ quantity });
    const cart = await buildHydratedCart(req.user.id, req.query.lang);
    return res.json({ success: true, message: 'Cart updated', cart });
  } catch (err) {
    next(err);
  }
}

export async function removeCartItem(req, res, next) {
  try {
    await CartItem.destroy({
      where: { userId: req.user.id, productMongoId: req.params.productId }
    });
    const cart = await buildHydratedCart(req.user.id, req.query.lang);
    return res.json({ success: true, message: 'Item removed', cart });
  } catch (err) {
    next(err);
  }
}

export async function clearCart(req, res, next) {
  try {
    await CartItem.destroy({ where: { userId: req.user.id } });
    return res.json({
      success: true,
      cart: { items: [], subtotal: 0, taxTotal: 0, shippingFee: 0, grandTotal: 0, hasStockIssues: false }
    });
  } catch (err) {
    next(err);
  }
}
