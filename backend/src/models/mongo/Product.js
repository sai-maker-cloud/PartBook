import mongoose from 'mongoose';

const productImageSchema = new mongoose.Schema(
  {
    url: { type: String, required: true },
    publicId: { type: String, default: '' },
    source: { type: String, enum: ['camera', 'upload', 'seed'], default: 'upload' },
    isPrimary: { type: Boolean, default: false }
  },
  { _id: false }
);

const technicalSpecSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, trim: true },
    value: { type: String, required: true, trim: true }
  },
  { _id: false }
);

const vehicleCompatibilitySchema = new mongoose.Schema(
  {
    make: { type: String, required: true, trim: true },
    model: { type: String, required: true, trim: true },
    yearFrom: { type: Number, required: true },
    yearTo: { type: Number, required: true },
    engine: { type: String, trim: true, default: '' }
  },
  { _id: false }
);

const localizedTechnicalSpecSchema = new mongoose.Schema(
  {
    key: { type: String, trim: true, default: '' },
    value: { type: String, trim: true, default: '' }
  },
  { _id: false }
);

const localizedProductFieldsSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true, default: '' },
    description: { type: String, trim: true, default: '' },
    technicalSpecs: { type: [localizedTechnicalSpecSchema], default: [] },
    sourceHash: { type: String, default: '' },
    isManual: { type: Boolean, default: false },
    updatedAt: { type: Date, default: null }
  },
  { _id: false }
);

const productTranslationsSchema = new mongoose.Schema(
  {
    en: { type: localizedProductFieldsSchema, default: undefined },
    hi: { type: localizedProductFieldsSchema, default: undefined },
    mr: { type: localizedProductFieldsSchema, default: undefined }
  },
  { _id: false }
);

const productSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, index: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    partNumber: { type: String, uppercase: true, trim: true, index: true },
    sku: { type: String, required: true, unique: true, uppercase: true, trim: true },
    oemNumber: { type: String, uppercase: true, trim: true, default: '', index: true },
    brand: { type: String, required: true, trim: true, index: true },
    category: { type: String, required: true, trim: true, index: true },
    description: { type: String, required: true, trim: true },
    images: { type: [productImageSchema], default: [] },
    price: { type: Number, required: true, min: 0 },
    taxRate: { type: Number, min: 0, max: 100, default: null },
    stock: { type: Number, required: true, min: 0, default: 0, index: true },
    lowStockThreshold: { type: Number, min: 1, default: 5 },
    isActive: { type: Boolean, default: true, index: true },
    technicalSpecs: { type: [technicalSpecSchema], default: [] },
    compatibleVehicles: { type: [vehicleCompatibilitySchema], default: [] },
    translations: {
      type: productTranslationsSchema,
      default: () => ({})
    },
    createdByAdminId: { type: Number, default: null },
    updatedByAdminId: { type: Number, default: null }
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret) => {
        ret.partNumber = ret.partNumber || ret.oemNumber || ret.sku || '';
        return ret;
      }
    },
    toObject: {
      virtuals: true,
      transform: (_doc, ret) => {
        ret.partNumber = ret.partNumber || ret.oemNumber || ret.sku || '';
        return ret;
      }
    }
  }
);

productSchema.pre('validate', function (next) {
  if (!this.partNumber) {
    this.partNumber = (this.oemNumber || this.sku || '').trim().toUpperCase();
  }
  if (!this.sku && this.partNumber) {
    this.sku = this.partNumber;
  }
  if (!this.oemNumber && this.partNumber) {
    this.oemNumber = this.partNumber;
  }
  next();
});

productSchema.virtual('stockStatus').get(function () {
  if (this.stock <= 0) return 'Out of Stock';
  if (this.stock < (this.lowStockThreshold || 5)) return 'Low Stock';
  return 'In Stock';
});

productSchema.index({
  name: 'text',
  partNumber: 'text',
  sku: 'text',
  oemNumber: 'text',
  brand: 'text',
  category: 'text',
  description: 'text',
  'compatibleVehicles.make': 'text',
  'compatibleVehicles.model': 'text'
});

productSchema.index({
  'compatibleVehicles.make': 1,
  'compatibleVehicles.model': 1,
  'compatibleVehicles.yearFrom': 1,
  'compatibleVehicles.yearTo': 1
});

export const Product = mongoose.model('Product', productSchema);
