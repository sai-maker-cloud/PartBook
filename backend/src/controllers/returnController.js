import crypto from 'crypto';
import { env } from '../config/env.js';
import { Order, OrderItem, ReturnTicket } from '../models/mysql/index.js';
import { logAdminAudit } from '../services/auditService.js';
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

    if (orderItemId) {
      const belongs = order.items.some((i) => Number(i.id) === Number(orderItemId));
      if (!belongs) {
        return res.status(400).json({ success: false, message: 'Order item does not belong to this order' });
      }
    }

    const evidenceUrls = [];
    for (const file of req.files || []) {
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

    return res.status(201).json({
      success: true,
      message: 'Return/replacement ticket raised',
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
      include: [{ model: Order, as: 'order', attributes: ['id', 'orderNumber', 'status'] }],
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
    const ticket = await ReturnTicket.findByPk(req.params.id);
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

    return res.json({ success: true, ticket });
  } catch (err) {
    next(err);
  }
}
