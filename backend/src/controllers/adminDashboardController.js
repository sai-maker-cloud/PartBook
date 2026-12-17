import bcrypt from 'bcryptjs';
import { Op } from 'sequelize';
import { BCRYPT_SALT_ROUNDS } from '../config/constants.js';
import {
  Admin,
  AuditLog,
  CategoryTaxRate,
  Order,
  ReturnTicket,
  User
} from '../models/mysql/index.js';
import { PartRequest } from '../models/mongo/PartRequest.js';
import { Product } from '../models/mongo/Product.js';
import { logAdminAudit } from '../services/auditService.js';
import { decryptPII, maskMobile } from '../services/cryptoService.js';

export async function getAdminOverviewStats(req, res, next) {
  try {
    const [
      totalRevenueRaw,
      totalOrders,
      verifiedUsers,
      totalProducts,
      lowStockParts,
      pendingPartRequests,
      openReturnTickets,
      recentOrders
    ] = await Promise.all([
      Order.sum('grandTotal', {
        where: {
          paymentStatus: 'Paid',
          status: { [Op.ne]: 'Cancelled' }
        }
      }),
      Order.count(),
      User.count({ where: { isVerified: true } }),
      Product.countDocuments(),
      Product.countDocuments({ $expr: { $lt: ['$stock', '$lowStockThreshold'] } }),
      PartRequest.countDocuments({ status: { $in: ['Pending', 'Reviewing'] } }),
      ReturnTicket.count({ where: { status: 'Requested' } }),
      Order.findAll({
        order: [['createdAt', 'DESC']],
        limit: 8,
        attributes: [
          'id',
          'orderNumber',
          'invoiceNumber',
          'customerNameSnapshot',
          'status',
          'paymentStatus',
          'grandTotal',
          'createdAt'
        ]
      })
    ]);

    return res.json({
      success: true,
      kpis: {
        totalRevenue: Number(totalRevenueRaw || 0),
        totalOrders,
        verifiedUsers,
        totalProducts,
        lowStockParts,
        pendingPartRequests,
        openReturnTickets
      },
      recentOrders
    });
  } catch (err) {
    next(err);
  }
}

export async function getCategoryTaxRates(req, res, next) {
  try {
    const rates = await CategoryTaxRate.findAll({ order: [['category', 'ASC']] });
    return res.json({ success: true, rates });
  } catch (err) {
    next(err);
  }
}

export async function upsertCategoryTaxRate(req, res, next) {
  try {
    const { category, gstPercentage, hsnCode } = req.body;
    const existing = await CategoryTaxRate.findOne({ where: { category } });
    const beforeState = existing
      ? { gstPercentage: Number(existing.gstPercentage), hsnCode: existing.hsnCode }
      : null;

    const [record] = await CategoryTaxRate.upsert({
      category,
      gstPercentage,
      hsnCode: hsnCode || null,
      updatedByAdminId: req.admin.id
    });

    await logAdminAudit({
      adminId: req.admin.id,
      action: 'TAX_CONFIG_UPDATE',
      entityType: 'category_tax',
      entityId: category,
      beforeState,
      afterState: { gstPercentage, hsnCode },
      req
    });

    return res.json({ success: true, taxRate: record });
  } catch (err) {
    next(err);
  }
}

export async function getAuditLogs(req, res, next) {
  try {
    const logs = await AuditLog.findAll({
      include: [
        {
          model: Admin,
          as: 'admin',
          attributes: ['id', 'fullName', 'email', 'role']
        }
      ],
      order: [['createdAt', 'DESC']],
      limit: 150
    });
    return res.json({ success: true, logs });
  } catch (err) {
    next(err);
  }
}

export async function adminListUsers(req, res, next) {
  try {
    const users = await User.findAll({
      order: [['createdAt', 'DESC']],
      limit: 200
    });

    return res.json({
      success: true,
      users: users.map((u) => {
        const mobile = u.mobileEncrypted ? decryptPII(u.mobileEncrypted) : null;
        return {
          id: Number(u.id),
          fullName: u.fullName,
          email: u.email,
          authProvider: u.authProvider,
          maskedMobile: mobile ? maskMobile(mobile) : 'Not set',
          shopName: u.shopName || '',
          gstin: u.gstin || '',
          isVerified: Boolean(u.isVerified),
          isActive: Boolean(u.isActive),
          createdAt: u.createdAt
        };
      })
    });
  } catch (err) {
    next(err);
  }
}

export async function adminUpdateUserStatus(req, res, next) {
  try {
    const user = await User.findByPk(req.params.id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    const beforeState = { isActive: user.isActive, isVerified: user.isVerified };
    const updates = {
      isActive: req.body.isActive,
      ...(req.body.isVerified !== undefined ? { isVerified: req.body.isVerified } : {}),
      ...(req.body.isActive === false ? { refreshTokenHash: null } : {})
    };

    await user.update(updates);

    await logAdminAudit({
      adminId: req.admin.id,
      action: 'USER_STATUS_UPDATE',
      entityType: 'user',
      entityId: String(user.id),
      beforeState,
      afterState: { isActive: user.isActive, isVerified: user.isVerified },
      req
    });

    return res.json({
      success: true,
      user: {
        id: Number(user.id),
        fullName: user.fullName,
        email: user.email,
        isActive: Boolean(user.isActive),
        isVerified: Boolean(user.isVerified)
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function adminListAdmins(req, res, next) {
  try {
    const admins = await Admin.findAll({
      attributes: ['id', 'fullName', 'email', 'role', 'isActive', 'lastLoginAt', 'createdAt'],
      order: [['createdAt', 'DESC']]
    });
    return res.json({ success: true, admins });
  } catch (err) {
    next(err);
  }
}

export async function adminCreateAdmin(req, res, next) {
  try {
    const { fullName, email, password, role } = req.body;
    const normalizedEmail = email.toLowerCase();
    const existing = await Admin.findOne({ where: { email: normalizedEmail } });
    if (existing) {
      return res.status(409).json({ success: false, message: 'Admin account with this email already exists' });
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);
    const created = await Admin.create({
      fullName,
      email: normalizedEmail,
      passwordHash,
      role,
      isActive: true
    });

    await logAdminAudit({
      adminId: req.admin.id,
      action: 'ADMIN_CREATE',
      entityType: 'admin',
      entityId: String(created.id),
      afterState: { email: created.email, role: created.role },
      req
    });

    return res.status(201).json({
      success: true,
      admin: {
        id: Number(created.id),
        fullName: created.fullName,
        email: created.email,
        role: created.role,
        isActive: created.isActive
      }
    });
  } catch (err) {
    next(err);
  }
}
