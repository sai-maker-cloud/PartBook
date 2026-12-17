import mongoose from 'mongoose';

const stockHistorySchema = new mongoose.Schema(
  {
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
      index: true
    },
    sku: { type: String, required: true, trim: true },
    partName: { type: String, required: true, trim: true },
    changeType: {
      type: String,
      enum: [
        'initial',
        'order_deduction',
        'restock',
        'cancellation_rollback',
        'manual_adjustment'
      ],
      required: true
    },
    quantityDelta: { type: Number, required: true },
    previousStock: { type: Number, required: true },
    newStock: { type: Number, required: true },
    referenceType: {
      type: String,
      enum: ['order', 'admin', 'system'],
      required: true
    },
    referenceId: { type: String, required: true },
    note: { type: String, default: '' },
    performedBy: { type: String, required: true }
  },
  { timestamps: true }
);

stockHistorySchema.index({ productId: 1, createdAt: -1 });

export const StockHistory = mongoose.model('StockHistory', stockHistorySchema);
