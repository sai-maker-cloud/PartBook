import mongoose from 'mongoose';

const stockHistorySchema = new mongoose.Schema(
  {
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
      index: true
    },
    partNumber: { type: String, trim: true, default: '' },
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
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret) => {
        ret.partNumber = ret.partNumber || ret.sku || '';
        return ret;
      }
    },
    toObject: {
      transform: (_doc, ret) => {
        ret.partNumber = ret.partNumber || ret.sku || '';
        return ret;
      }
    }
  }
);

stockHistorySchema.pre('validate', function (next) {
  if (!this.partNumber && this.sku) {
    this.partNumber = this.sku;
  }
  if (!this.sku && this.partNumber) {
    this.sku = this.partNumber;
  }
  next();
});

stockHistorySchema.index({ productId: 1, createdAt: -1 });

export const StockHistory = mongoose.model('StockHistory', stockHistorySchema);
