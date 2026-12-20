import { Product } from '../models/mongo/Product.js';
import { StockHistory } from '../models/mongo/StockHistory.js';
import { env } from '../config/env.js';

export class InsufficientStockError extends Error {
  constructor(message) {
    super(message);
    this.name = 'InsufficientStockError';
    this.statusCode = 409;
  }
}

export async function deductOrderStock(orderItems, orderNumber) {
  const deducted = [];
  const lowStockProducts = [];
  const remainingStockBySku = {};

  try {
    for (const item of orderItems) {
      const updated = await Product.findOneAndUpdate(
        {
          _id: item.productMongoId,
          isActive: true,
          stock: { $gte: item.quantity }
        },
        {
          $inc: { stock: -item.quantity }
        },
        { new: true }
      );

      if (!updated) {
        throw new InsufficientStockError(
          `Insufficient stock for ${item.partName} (Part No: ${item.partNumber || item.oemNumber || item.sku})`
        );
      }

      const previousStock = updated.stock + item.quantity;
      const partNumber = updated.partNumber || updated.oemNumber || updated.sku;
      deducted.push({
        productId: updated._id,
        partNumber,
        sku: updated.sku,
        partName: updated.name,
        quantity: item.quantity,
        previousStock,
        newStock: updated.stock
      });

      remainingStockBySku[updated.sku] = updated.stock;

      const threshold = updated.lowStockThreshold || env.commerce.defaultLowStockThreshold;
      if (updated.stock < threshold) {
        lowStockProducts.push(updated);
      }
    }

    // Record stock history entries after full batch succeeds
    await StockHistory.insertMany(
      deducted.map((entry) => ({
        productId: entry.productId,
        partNumber: entry.partNumber,
        sku: entry.sku,
        partName: entry.partName,
        changeType: 'order_deduction',
        quantityDelta: -entry.quantity,
        previousStock: entry.previousStock,
        newStock: entry.newStock,
        referenceType: 'order',
        referenceId: orderNumber,
        note: `Deducted for confirmed order ${orderNumber}`,
        performedBy: 'system'
      }))
    );

    return { deducted, lowStockProducts, remainingStockBySku };
  } catch (err) {
    // Compensate previously deducted items on partial failure
    for (const prev of deducted) {
      await Product.updateOne(
        { _id: prev.productId },
        { $inc: { stock: prev.quantity } }
      );
    }
    throw err;
  }
}

export async function rollbackOrderStock(orderItems, orderNumber, performedBy = 'system') {
  const restored = [];

  for (const item of orderItems) {
    const updated = await Product.findOneAndUpdate(
      { _id: item.productMongoId },
      { $inc: { stock: item.quantity } },
      { new: true }
    );

    if (updated) {
      const previousStock = updated.stock - item.quantity;
      restored.push({
        productId: updated._id,
        partNumber: updated.partNumber || updated.oemNumber || updated.sku,
        sku: updated.sku,
        partName: updated.name,
        changeType: 'cancellation_rollback',
        quantityDelta: item.quantity,
        previousStock,
        newStock: updated.stock,
        referenceType: 'order',
        referenceId: orderNumber,
        note: `Stock restored on cancellation of order ${orderNumber}`,
        performedBy
      });
    }
  }

  if (restored.length > 0) {
    await StockHistory.insertMany(restored);
  }
  return restored;
}

export async function restockProduct({ productId, addQuantity, adminId, note = '' }) {
  const qty = Number(addQuantity);
  if (!Number.isInteger(qty) || qty <= 0) {
    throw new Error('Restock quantity must be a positive integer');
  }

  const updated = await Product.findOneAndUpdate(
    { _id: productId },
    {
      $inc: { stock: qty },
      $set: { updatedByAdminId: Number(adminId) }
    },
    { new: true }
  );

  if (!updated) {
    return null;
  }

  const previousStock = updated.stock - qty;

  await StockHistory.create({
    productId: updated._id,
    partNumber: updated.partNumber || updated.oemNumber || updated.sku,
    sku: updated.sku,
    partName: updated.name,
    changeType: 'restock',
    quantityDelta: qty,
    previousStock,
    newStock: updated.stock,
    referenceType: 'admin',
    referenceId: String(adminId),
    note: note || `Admin restock (+${qty} units)`,
    performedBy: `admin:${adminId}`
  });

  return { product: updated, previousStock, newStock: updated.stock };
}
