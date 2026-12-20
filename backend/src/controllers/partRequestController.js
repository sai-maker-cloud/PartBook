import crypto from 'crypto';
import { PartRequest } from '../models/mongo/PartRequest.js';
import { Product } from '../models/mongo/Product.js';
import { logAdminAudit } from '../services/auditService.js';
import {
  sendAdminPartRequestEmail,
  sendRequestedPartAvailableEmail
} from '../services/emailService.js';
import { uploadImageBuffer } from '../services/mediaService.js';
import { createPartRequestSchema } from '../validators/cartOrderValidators.js';

export async function createPartRequest(req, res, next) {
  try {
    const parsed = createPartRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }))
      });
    }

    const data = parsed.data;
    let referenceImage = { url: '', publicId: '' };

    if (req.file) {
      const uploaded = await uploadImageBuffer(
        req.file.buffer,
        req.file.mimetype,
        'part-requests',
        'upload'
      );
      referenceImage = { url: uploaded.url, publicId: uploaded.publicId };
    }

    const requestNumber = `REQ-PB-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const partRequest = await PartRequest.create({
      requestNumber,
      userId: Number(req.user.id),
      userName: req.user.fullName,
      userEmail: req.user.email,
      partName: data.partName,
      vehicleMake: data.vehicleMake,
      vehicleModel: data.vehicleModel,
      vehicleYear: data.vehicleYear,
      chassisNumber: data.chassisNumber,
      requiredQuantity: data.requiredQuantity,
      description: data.description,
      referenceImage,
      status: 'Pending'
    });

    sendAdminPartRequestEmail({ partRequest }).catch((err) =>
      console.error('Admin part request email error:', err.message)
    );

    return res.status(201).json({
      success: true,
      message: 'Custom part request submitted. Our sourcing team has been notified.',
      partRequest
    });
  } catch (err) {
    next(err);
  }
}

export async function getMyPartRequests(req, res, next) {
  try {
    const items = await PartRequest.find({ userId: Number(req.user.id) })
      .populate('linkedProductId', 'name partNumber sku oemNumber price stock images')
      .sort({ createdAt: -1 });
    return res.json({ success: true, items });
  } catch (err) {
    next(err);
  }
}

export async function adminListPartRequests(req, res, next) {
  try {
    const filter = {};
    if (req.query.status && req.query.status !== 'all') {
      filter.status = req.query.status;
    }
    const items = await PartRequest.find(filter)
      .populate('linkedProductId', 'name partNumber sku oemNumber price stock')
      .sort({ createdAt: -1 });
    return res.json({ success: true, items });
  } catch (err) {
    next(err);
  }
}

export async function adminUpdatePartRequest(req, res, next) {
  try {
    const { status, linkedProductId, adminNotes } = req.body;
    const partRequest = await PartRequest.findById(req.params.id);
    if (!partRequest) {
      return res.status(404).json({ success: false, message: 'Part request not found' });
    }

    const beforeState = {
      status: partRequest.status,
      linkedProductId: partRequest.linkedProductId ? String(partRequest.linkedProductId) : null
    };

    let linkedProduct = null;
    if (linkedProductId) {
      linkedProduct = await Product.findById(linkedProductId);
      if (!linkedProduct) {
        return res.status(404).json({ success: false, message: 'Linked product ID not found' });
      }
      partRequest.linkedProductId = linkedProduct._id;
    } else if (linkedProductId === null) {
      partRequest.linkedProductId = null;
    }

    partRequest.status = status;
    if (adminNotes !== undefined) partRequest.adminNotes = adminNotes;

    if (status === 'Sourced & Listed') {
      partRequest.notifiedAt = new Date();
      if (!linkedProduct && partRequest.linkedProductId) {
        linkedProduct = await Product.findById(partRequest.linkedProductId);
      }
      sendRequestedPartAvailableEmail({
        userEmail: partRequest.userEmail,
        partRequest,
        product: linkedProduct
      }).catch((err) => console.error('Requested part available email error:', err.message));
    }

    await partRequest.save();

    await logAdminAudit({
      adminId: req.admin.id,
      action: 'PART_REQUEST_UPDATE',
      entityType: 'part_request',
      entityId: String(partRequest._id),
      beforeState,
      afterState: {
        status: partRequest.status,
        linkedProductId: partRequest.linkedProductId ? String(partRequest.linkedProductId) : null
      },
      req
    });

    return res.json({
      success: true,
      message: `Part request updated to ${status}`,
      partRequest
    });
  } catch (err) {
    next(err);
  }
}
