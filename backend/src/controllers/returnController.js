import crypto from 'crypto';
import { Op } from 'sequelize';
import { env } from '../config/env.js';
import { Order, OrderItem, ReturnTicket } from '../models/mysql/index.js';
import { logAdminAudit } from '../services/auditService.js';
import {
  sendAdminReturnTicketEmail,
  sendReturnTicketUpdateEmail
} from '../services/emailService.js';
import { uploadImageBuffer } from '../services/mediaService.js';
import { createReturnTicketSchema } from '../validators/cartOrderValidators.js';

export function isWithinReturnWindow(completedAt, windowDays = env.commerce.returnWindowDays) {
  if (!completedAt) return false;
  const elapsedMs = Date.now() - new Date(completedAt).getTime();
  return elapsedMs >= 0 && elapsedMs <= windowDays * 24 * 60 * 60 * 1000;
}

export async function createReturnTicket(req, res, next) {
  try {
    const parsed = createReturnTicketSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }))
      });
    }

    const { orderId, orderItemId, type, reason, description } = parsed.data;

    const order = await Order.findOne({
      where: { id: orderId, userId: req.user.id },
      include: [{ model: OrderItem, as: 'items' }]
    });

    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    if (order.status !== 'Completed') {
      return res.status(400).json({
        success: false,
        message: 'Return or replacement requests can only be submitted for Completed orders'
      });
    }

    if (!isWithinReturnWindow(order.completedAt)) {
      return res.status(400).json({
        success: false,
        message: `Return/replacement window of ${env.commerce.returnWindowDays} days from delivery completion has expired`
      });
    }

    let selectedOrderItem = null;
    if (orderItemId) {
      selectedOrderItem = order.items.find((i) => Number(i.id) === Number(orderItemId)) || null;
      if (!selectedOrderItem) {
        return res.status(400).json({ success: false, message: 'Order item does not belong to this order' });
      }
    }

    const files = Array.isArray(req.files) ? req.files : [];
    if (files.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Please upload at least one clear proof photo showing the defect, damage, or wrong part.'
      });
    }

    const existingActive = await ReturnTicket.findOne({
      where: {
        orderId: order.id,
        userId: req.user.id,
        status: { [Op.in]: ['Requested', 'Approved'] },
        ...(orderItemId ? { orderItemId } : { orderItemId: null })
      }
    });
    if (existingActive) {
      return res.status(409).json({
        success: false,
        message: `An active return/replacement ticket (${existingActive.ticketNumber}) already exists for this order selection.`
      });
    }

    const evidenceUrls = [];
    for (const file of files) {
      const uploaded = await uploadImageBuffer(file.buffer, file.mimetype, 'returns', 'upload');
      evidenceUrls.push(uploaded.url);
    }

    const ticketNumber = `RET-PB-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const ticket = await ReturnTicket.create({
      ticketNumber,
      orderId: order.id,
      orderItemId: orderItemId || null,
      userId: req.user.id,
      type,
      reason,
      description,
      evidenceUrls,
      status: 'Requested'
    });

    sendAdminReturnTicketEmail({
      ticket,
      order,
      orderItem: selectedOrderItem
    }).catch((err) => console.error('Admin return alert email error:', err.message));

    return res.status(201).json({
      success: true,
      message: 'Return/replacement request submitted with defect proof photo(s). Our team will review it shortly.',
      ticket
    });
  } catch (err) {
    next(err);
  }
}

export async function getMyReturnTickets(req, res, next) {
  try {
    const tickets = await ReturnTicket.findAll({
      where: { userId: req.user.id },
      include: [
        { model: Order, as: 'order', attributes: ['id', 'orderNumber', 'status'] },
        { model: OrderItem, as: 'orderItem', attributes: ['id', 'partName', 'sku', 'oemNumber', 'quantity'] }
      ],
      order: [['createdAt', 'DESC']]
    });
    return res.json({ success: true, tickets });
  } catch (err) {
    next(err);
  }
}

export async function adminListReturnTickets(req, res, next) {
  try {
    const tickets = await ReturnTicket.findAll({
      include: [
        {
          model: Order,
          as: 'order',
          attributes: ['id', 'orderNumber', 'customerNameSnapshot', 'customerEmail', 'grandTotal']
        },
        {
          model: OrderItem,
          as: 'orderItem',
          attributes: ['id', 'partName', 'sku', 'oemNumber', 'quantity']
        }
      ],
      order: [['createdAt', 'DESC']]
    });
    return res.json({ success: true, tickets });
  } catch (err) {
    next(err);
  }
}

export async function adminUpdateReturnStatus(req, res, next) {
  try {
    const { status, adminNotes } = req.body;
    const ticket = await ReturnTicket.findByPk(req.params.id, {
      include: [
        {
          model: Order,
          as: 'order',
          attributes: ['id', 'orderNumber', 'customerNameSnapshot', 'customerEmail']
        },
        {
          model: OrderItem,
          as: 'orderItem',
          attributes: ['id', 'partName', 'sku', 'oemNumber', 'quantity']
        }
      ]
    });
    if (!ticket) {
      return res.status(404).json({ success: false, message: 'Return ticket not found' });
    }

    const beforeState = { status: ticket.status, adminNotes: ticket.adminNotes };
    await ticket.update({
      status,
      ...(adminNotes !== undefined ? { adminNotes } : {})
    });

    await logAdminAudit({
      adminId: req.admin.id,
      action: 'RETURN_UPDATE',
      entityType: 'return',
      entityId: String(ticket.id),
      beforeState,
      afterState: { status: ticket.status, adminNotes: ticket.adminNotes },
      req
    });

    if (ticket.order?.customerEmail && status !== beforeState.status) {
      sendReturnTicketUpdateEmail({
        userEmail: ticket.order.customerEmail,
        userName: ticket.order.customerNameSnapshot,
        ticket,
        order: ticket.order
      }).catch((err) => console.error('Return update user email error:', err.message));
    }

    return res.json({ success: true, ticket });
  } catch (err) {
    next(err);
  }
}
