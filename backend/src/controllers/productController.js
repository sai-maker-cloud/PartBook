import { PART_CATEGORIES } from '../config/constants.js';
import { CartItem } from '../models/mysql/index.js';
import { Product } from '../models/mongo/Product.js';
import { StockHistory } from '../models/mongo/StockHistory.js';
import { logAdminAudit } from '../services/auditService.js';
import { restockProduct } from '../services/inventoryService.js';
import { deleteMediaAsset, uploadBase64CameraImage, uploadImageBuffer } from '../services/mediaService.js';
import {
  buildFuzzyOrClauses,
  buildFuzzyRegex,
  buildTokenMatchConditions,
  escapeRegex,
  extractQuerySuggestions,
  scoreProductRelevance
} from '../services/searchService.js';
import { getCategoryTaxRateMap } from '../services/taxService.js';
import {
  applyProductLanguage,
  ensureProductTranslations,
  normalizeLanguage,
  prewarmProductTranslations
} from '../services/translationService.js';
import { createProductSchema, updateProductSchema } from '../validators/productValidators.js';

function buildSlug(name, sku) {
  return `${name}-${sku}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

function parseMaybeJsonField(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'string') {
    try {
      return JSON.parse(value);
    } catch {
      return fallback;
    }
  }
  return value;
}

function normalizeMultipartProductBody(raw) {
  return {
    ...raw,
    ...(raw.isActive !== undefined ? { isActive: raw.isActive === true || raw.isActive === 'true' } : {}),
    ...(raw.technicalSpecs !== undefined
      ? { technicalSpecs: parseMaybeJsonField(raw.technicalSpecs, []) }
      : {}),
    ...(raw.compatibleVehicles !== undefined
      ? { compatibleVehicles: parseMaybeJsonField(raw.compatibleVehicles, []) }
      : {}),
    ...(raw.cameraImages !== undefined
      ? { cameraImages: parseMaybeJsonField(raw.cameraImages, []) }
      : {}),
    ...(raw.existingImages !== undefined
      ? { existingImages: parseMaybeJsonField(raw.existingImages, []) }
      : {})
  };
}

async function processProductImages({ files = [], cameraImages = [], existingImages = [] }) {
  const images = [...existingImages];
  const newlyUploaded = [];

  try {
    for (const file of files) {
      const uploaded = await uploadImageBuffer(file.buffer, file.mimetype, 'parts', 'upload');
      newlyUploaded.push(uploaded);
      images.push({ ...uploaded, isPrimary: images.length === 0 });
    }

    for (const dataUrl of cameraImages) {
      const uploaded = await uploadBase64CameraImage(dataUrl, 'parts');
      newlyUploaded.push(uploaded);
      images.push({ ...uploaded, isPrimary: images.length === 0 });
    }
  } catch (err) {
    await Promise.allSettled(newlyUploaded.map((img) => deleteMediaAsset(img.publicId)));
    throw err;
  }

  if (images.length > 0 && !images.some((img) => img.isPrimary)) {
    images[0].isPrimary = true;
  }

  return { images, newlyUploaded };
}

export async function listProducts(req, res, next) {
  try {
    const {
      q,
      category,
      brand,
      make,
      model,
      year,
      minPrice,
      maxPrice,
      stockStatus,
      sort,
      page,
      limit,
      lang
    } = req.validatedQuery;

    const resolvedLang = normalizeLanguage(lang);
    const baseFilter = { isActive: true };

    if (category) baseFilter.category = category;
    if (brand) baseFilter.brand = brand;

    if (make || model || year) {
      const elemMatch = {};
      if (make) elemMatch.make = new RegExp(`^${escapeRegex(make)}$`, 'i');
      if (model) elemMatch.model = new RegExp(escapeRegex(model), 'i');
      if (year) {
        elemMatch.yearFrom = { $lte: year };
        elemMatch.yearTo = { $gte: year };
      }
      baseFilter.compatibleVehicles = { $elemMatch: elemMatch };
    }

    if (minPrice !== undefined || maxPrice !== undefined) {
      baseFilter.price = {};
      if (minPrice !== undefined) baseFilter.price.$gte = minPrice;
      if (maxPrice !== undefined) baseFilter.price.$lte = maxPrice;
    }

    if (stockStatus === 'in_stock') {
      baseFilter.$expr = { $gte: ['$stock', { $ifNull: ['$lowStockThreshold', 5] }] };
    } else if (stockStatus === 'low_stock') {
      baseFilter.$and = [
        { stock: { $gt: 0 } },
        { $expr: { $lt: ['$stock', { $ifNull: ['$lowStockThreshold', 5] }] } }
      ];
    } else if (stockStatus === 'out_of_stock') {
      baseFilter.stock = { $lte: 0 };
    }

    const filter = { ...baseFilter };
    if (q) {
      const tokenConditions = buildTokenMatchConditions(q);
      if (tokenConditions && tokenConditions.length > 0) {
        filter.$and = [...(baseFilter.$and || []), ...tokenConditions];
      }
    }

    const sortSpec =
      sort === 'price_asc'
        ? { price: 1 }
        : sort === 'price_desc'
          ? { price: -1 }
          : { createdAt: -1 };

    const skip = (page - 1) * limit;

    let [products, total, categories, brands, makes, taxRateMap] = await Promise.all([
      Product.find(filter).sort(sortSpec).skip(skip).limit(limit),
      Product.countDocuments(filter),
      Product.distinct('category', { isActive: true }),
      Product.distinct('brand', { isActive: true }),
      Product.distinct('compatibleVehicles.make', { isActive: true }),
      getCategoryTaxRateMap()
    ]);

    // Fuzzy typo fallback when exact token search finds 0 products (preserving sidebar filters)
    if (q && total === 0) {
      const fuzzyRegex = buildFuzzyRegex(q);
      if (fuzzyRegex) {
        const fuzzyFilter = {
          ...baseFilter,
          $or: buildFuzzyOrClauses(fuzzyRegex)
        };
        [products, total] = await Promise.all([
          Product.find(fuzzyFilter).sort(sortSpec).skip(skip).limit(limit),
          Product.countDocuments(fuzzyFilter)
        ]);
      }
    }

    await ensureProductTranslations(products, resolvedLang);

    const items = products.map((p) => {
      const rawObj = typeof p.toObject === 'function' ? p.toObject() : { ...p };
      const obj = applyProductLanguage(rawObj, resolvedLang);
      obj.effectiveTaxRate =
        obj.taxRate !== null && obj.taxRate !== undefined
          ? Number(obj.taxRate)
          : Number(taxRateMap[obj.category] ?? 18);
      return obj;
    });

    return res.json({
      success: true,
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1
      },
      facets: {
        categories: Array.from(new Set([...PART_CATEGORIES, ...categories])).sort(),
        brands: brands.sort(),
        vehicleMakes: makes.filter(Boolean).sort()
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function autocompleteProducts(req, res, next) {
  try {
    const q = String(req.query.q || '').trim();
    if (!q || q.length < 1) {
      return res.json({ success: true, suggestions: [], querySuggestions: [] });
    }

    const tokenConditions = buildTokenMatchConditions(q);
    const primaryFilter = {
      isActive: true,
      ...(tokenConditions ? { $and: tokenConditions } : {})
    };

    let candidates = await Product.find(primaryFilter)
      .select('name partNumber sku oemNumber brand category description technicalSpecs compatibleVehicles price stock images translations')
      .limit(24);

    // Fuzzy typo tolerance fallback (e.g. "brmbo" -> "Brembo", "inova" -> "Innova")
    if (candidates.length < 4) {
      const fuzzyRegex = buildFuzzyRegex(q);
      if (fuzzyRegex) {
        const existingIds = candidates.map((c) => c._id);
        const fuzzyHits = await Product.find({
          isActive: true,
          _id: { $nin: existingIds },
          $or: buildFuzzyOrClauses(fuzzyRegex)
        })
          .select('name partNumber sku oemNumber brand category description technicalSpecs compatibleVehicles price stock images translations')
          .limit(12);
        candidates = [...candidates, ...fuzzyHits];
      }
    }

    const resolvedLang = normalizeLanguage(req.query.lang);
    const ranked = candidates
      .map((p) => ({ doc: p, score: scoreProductRelevance(p, q) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 8)
      .map(({ doc: p }) => p);

    await ensureProductTranslations(ranked, resolvedLang);

    const querySuggestions = extractQuerySuggestions(candidates, q, 5);

    return res.json({
      success: true,
      querySuggestions,
      suggestions: ranked.map((p) => {
        const rawObj = typeof p.toObject === 'function' ? p.toObject() : { ...p };
        const localized = applyProductLanguage(rawObj, resolvedLang);
        return {
          _id: p._id,
          name: localized.name,
          translations: localized.translations,
          partNumber: p.partNumber || p.oemNumber || p.sku,
          sku: p.sku,
          oemNumber: p.oemNumber,
          brand: p.brand,
          category: p.category,
          price: p.price,
          stock: p.stock,
          vehicleSummary: p.compatibleVehicles?.[0]
            ? `${p.compatibleVehicles[0].make} ${p.compatibleVehicles[0].model}`
            : '',
          thumbnail: p.images?.[0]?.url || ''
        };
      })
    });
  } catch (err) {
    next(err);
  }
}

export async function getProductById(req, res, next) {
  try {
    const product = await Product.findById(req.params.id);
    if (!product || !product.isActive) {
      return res.status(404).json({ success: false, message: 'Automobile part not found' });
    }
    const resolvedLang = normalizeLanguage(req.query.lang);
    await ensureProductTranslations([product], resolvedLang);

    const taxRateMap = await getCategoryTaxRateMap();
    const rawObj = typeof product.toObject === 'function' ? product.toObject() : { ...product };
    const obj = applyProductLanguage(rawObj, resolvedLang);
    obj.effectiveTaxRate =
      obj.taxRate !== null && obj.taxRate !== undefined
        ? Number(obj.taxRate)
        : Number(taxRateMap[obj.category] ?? 18);

    return res.json({ success: true, product: obj });
  } catch (err) {
    next(err);
  }
}

export async function adminListProducts(req, res, next) {
  try {
    const q = String(req.query.q || '').trim();
    const category = String(req.query.category || '').trim();
    const filter = {};
    if (category) {
      filter.category = category;
    }
    if (q) {
      const regex = new RegExp(escapeRegex(q), 'i');
      filter.$or = [
        { name: regex },
        { partNumber: regex },
        { sku: regex },
        { oemNumber: regex },
        { brand: regex }
      ];
    }
    if (req.query.lowStockOnly === 'true') {
      filter.$expr = { $lt: ['$stock', { $ifNull: ['$lowStockThreshold', 5] }] };
    }

    const products = await Product.find(filter).sort({ createdAt: -1 });
    return res.json({ success: true, items: products });
  } catch (err) {
    next(err);
  }
}

export async function adminCreateProduct(req, res, next) {
  try {
    const normalized = normalizeMultipartProductBody(req.body);
    const parsed = createProductSchema.safeParse(normalized);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: 'Product validation failed',
        errors: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }))
      });
    }

    const data = parsed.data;
    const resolvedPartNumber = (data.partNumber || data.oemNumber || data.sku).trim().toUpperCase();
    const resolvedSku = (data.sku || resolvedPartNumber).trim().toUpperCase();
    const resolvedOemNumber = (data.oemNumber || resolvedPartNumber).trim().toUpperCase();

    const existingPart = await Product.findOne({
      $or: [{ partNumber: resolvedPartNumber }, { sku: resolvedSku }]
    });
    if (existingPart) {
      return res
        .status(409)
        .json({ success: false, message: `Part number ${resolvedPartNumber} already exists` });
    }

    const { images, newlyUploaded: uploadedImages } = await processProductImages({
      files: req.files || [],
      cameraImages: data.cameraImages,
      existingImages: data.existingImages
    });

    const baseSlug = buildSlug(data.name, resolvedSku) || `part-${Date.now()}`;
    const productDoc = {
      name: data.name,
      slug: baseSlug,
      partNumber: resolvedPartNumber,
      sku: resolvedSku,
      oemNumber: resolvedOemNumber,
      brand: data.brand,
      category: data.category,
      description: data.description,
      images,
      price: data.price,
      taxRate: data.taxRate ?? null,
      stock: data.stock,
      lowStockThreshold: data.lowStockThreshold,
      isActive: data.isActive,
      technicalSpecs: data.technicalSpecs,
      compatibleVehicles: data.compatibleVehicles,
      createdByAdminId: Number(req.admin.id),
      updatedByAdminId: Number(req.admin.id)
    };

    let product;
    try {
      try {
        product = await Product.create(productDoc);
      } catch (firstErr) {
        if (firstErr?.code === 11000 && (firstErr?.keyPattern?.slug || firstErr?.keyValue?.slug)) {
          product = await Product.create({
            ...productDoc,
            slug: `${baseSlug}-${Date.now().toString(36)}`
          });
        } else {
          throw firstErr;
        }
      }
    } catch (createErr) {
      await Promise.allSettled(
        uploadedImages.map((img) => deleteMediaAsset(img.publicId))
      );
      throw createErr;
    }

    try {
      await StockHistory.create({
        productId: product._id,
        partNumber: product.partNumber,
        sku: product.sku,
        partName: product.name,
        changeType: 'initial',
        quantityDelta: product.stock,
        previousStock: 0,
        newStock: product.stock,
        referenceType: 'admin',
        referenceId: String(req.admin.id),
        note: 'Initial product listing',
        performedBy: `admin:${req.admin.id}`
      });
    } catch (historyErr) {
      console.error('[Partbook] Initial stock history write failed:', historyErr.message);
    }

    await logAdminAudit({
      adminId: req.admin.id,
      action: 'PRODUCT_CREATE',
      entityType: 'product',
      entityId: String(product._id),
      afterState: {
        name: product.name,
        partNumber: product.partNumber,
        sku: product.sku,
        price: product.price,
        stock: product.stock
      },
      req
    });

    if (process.env.NODE_ENV !== 'test') {
      void prewarmProductTranslations(product).catch(() => {});
    }

    return res.status(201).json({ success: true, product });
  } catch (err) {
    next(err);
  }
}

export async function adminUpdateProduct(req, res, next) {
  try {
    const existing = await Product.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    const normalized = normalizeMultipartProductBody(req.body);
    const parsed = updateProductSchema.safeParse(normalized);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: 'Product update validation failed',
        errors: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }))
      });
    }

    const data = parsed.data;
    const beforeState = {
      name: existing.name,
      price: existing.price,
      stock: existing.stock,
      isActive: existing.isActive
    };

    const hasNewFiles = Array.isArray(req.files) && req.files.length > 0;
    const hasNewCamera = Array.isArray(data.cameraImages) && data.cameraImages.length > 0;
    const hasExistingOverride = normalized.existingImages !== undefined;

    if (hasNewFiles || hasNewCamera || hasExistingOverride) {
      const processed = await processProductImages({
        files: req.files || [],
        cameraImages: data.cameraImages || [],
        existingImages: hasExistingOverride ? data.existingImages || [] : existing.images
      });
      existing.images = processed.images;
    }

    const previousStock = existing.stock;
    if (data.name !== undefined) existing.name = data.name;
    if (data.partNumber !== undefined) {
      const normalizedPartNumber = data.partNumber.trim().toUpperCase();
      const conflict = await Product.findOne({
        _id: { $ne: existing._id },
        $or: [{ partNumber: normalizedPartNumber }, { sku: normalizedPartNumber }]
      });
      if (conflict) {
        return res
          .status(409)
          .json({ success: false, message: `Part number ${normalizedPartNumber} already exists` });
      }
      existing.partNumber = normalizedPartNumber;
      existing.sku = data.sku !== undefined ? data.sku.toUpperCase() : normalizedPartNumber;
      existing.oemNumber =
        data.oemNumber !== undefined ? data.oemNumber.toUpperCase() : normalizedPartNumber;
    } else {
      if (data.sku !== undefined) existing.sku = data.sku.toUpperCase();
      if (data.oemNumber !== undefined) existing.oemNumber = data.oemNumber.toUpperCase();
    }
    if (data.brand !== undefined) existing.brand = data.brand;
    if (data.category !== undefined) existing.category = data.category;
    if (data.description !== undefined) existing.description = data.description;
    if (data.price !== undefined) existing.price = data.price;
    if (data.taxRate !== undefined) existing.taxRate = data.taxRate;
    if (data.stock !== undefined) existing.stock = data.stock;
    if (data.lowStockThreshold !== undefined) existing.lowStockThreshold = data.lowStockThreshold;
    if (data.isActive !== undefined) existing.isActive = data.isActive;
    if (data.technicalSpecs !== undefined) existing.technicalSpecs = data.technicalSpecs;
    if (data.compatibleVehicles !== undefined) existing.compatibleVehicles = data.compatibleVehicles;
    existing.updatedByAdminId = Number(req.admin.id);

    await existing.save();

    if (
      process.env.NODE_ENV !== 'test' &&
      (data.name !== undefined || data.description !== undefined || data.technicalSpecs !== undefined)
    ) {
      void prewarmProductTranslations(existing).catch(() => {});
    }

    if (data.stock !== undefined && data.stock !== previousStock) {
      await StockHistory.create({
        productId: existing._id,
        partNumber: existing.partNumber || existing.oemNumber || existing.sku,
        sku: existing.sku,
        partName: existing.name,
        changeType: 'manual_adjustment',
        quantityDelta: existing.stock - previousStock,
        previousStock,
        newStock: existing.stock,
        referenceType: 'admin',
        referenceId: String(req.admin.id),
        note: 'Manual stock edit from product update',
        performedBy: `admin:${req.admin.id}`
      });
    }

    await logAdminAudit({
      adminId: req.admin.id,
      action: 'PRODUCT_UPDATE',
      entityType: 'product',
      entityId: String(existing._id),
      beforeState,
      afterState: {
        name: existing.name,
        price: existing.price,
        stock: existing.stock,
        isActive: existing.isActive
      },
      req
    });

    return res.json({ success: true, product: existing });
  } catch (err) {
    next(err);
  }
}

export async function adminDeleteProduct(req, res, next) {
  try {
    const product = await Product.findByIdAndDelete(req.params.id);
    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    await Promise.allSettled([
      CartItem.destroy({ where: { productMongoId: String(product._id) } }),
      StockHistory.deleteMany({ productId: product._id }),
      ...(product.images || []).map((img) => deleteMediaAsset(img.publicId))
    ]);

    await logAdminAudit({
      adminId: req.admin.id,
      action: 'PRODUCT_DELETE',
      entityType: 'product',
      entityId: String(product._id),
      beforeState: { name: product.name, sku: product.sku, stock: product.stock },
      req
    });

    return res.json({ success: true, message: 'Product deleted permanently' });
  } catch (err) {
    next(err);
  }
}

export async function adminRestockProduct(req, res, next) {
  try {
    const result = await restockProduct({
      productId: req.params.id,
      addQuantity: req.body.addQuantity,
      adminId: req.admin.id,
      note: req.body.note
    });

    if (!result) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    await logAdminAudit({
      adminId: req.admin.id,
      action: 'STOCK_RESTOCK',
      entityType: 'product',
      entityId: String(result.product._id),
      beforeState: { stock: result.previousStock },
      afterState: { stock: result.newStock, addQuantity: req.body.addQuantity },
      req
    });

    return res.json({
      success: true,
      message: `Added ${req.body.addQuantity} units. New stock: ${result.newStock}`,
      product: result.product
    });
  } catch (err) {
    next(err);
  }
}

export async function adminGetStockHistory(req, res, next) {
  try {
    const filter = req.params.id ? { productId: req.params.id } : {};
    const history = await StockHistory.find(filter).sort({ createdAt: -1 }).limit(100);
    return res.json({ success: true, items: history });
  } catch (err) {
    next(err);
  }
}
