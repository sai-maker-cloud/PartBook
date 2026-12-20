import mongoose from 'mongoose';

const partRequestSchema = new mongoose.Schema(
  {
    requestNumber: { type: String, required: true, unique: true },
    userId: { type: Number, required: true, index: true },
    userName: { type: String, required: true, trim: true },
    userEmail: { type: String, required: true, trim: true },
    partName: { type: String, required: true, trim: true },
    vehicleMake: { type: String, required: true, trim: true },
    vehicleModel: { type: String, required: true, trim: true },
    vehicleYear: { type: String, required: true, trim: true },
    chassisNumber: { type: String, trim: true, uppercase: true, default: '' },
    requiredQuantity: { type: Number, required: true, min: 1 },
    description: { type: String, required: true, trim: true },
    referenceImage: {
      url: { type: String, default: '' },
      publicId: { type: String, default: '' }
    },
    status: {
      type: String,
      enum: ['Pending', 'Reviewing', 'Sourced & Listed', 'Unavailable'],
      default: 'Pending',
      index: true
    },
    linkedProductId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      default: null
    },
    adminNotes: { type: String, default: '' },
    notifiedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

partRequestSchema.index({ userId: 1, createdAt: -1 });

export const PartRequest = mongoose.model('PartRequest', partRequestSchema);
