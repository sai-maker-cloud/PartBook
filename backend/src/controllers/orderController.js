import { ORDER_STATUS_TRANSITIONS } from '../config/constants.js';
import { CartItem, Order, OrderItem, Payment, ReturnTicket } from '../models/mysql/index.js';
import { Product } from '../models/mongo/Product.js';
import { logAdminAudit } from '../services/auditService.js';
import { decryptPII } from '../services/cryptoService.js';
import { isLiveDeliveryMode, sendOrderCompletedEmail, sendOrderShippedEmail } from '../services/emailService.js';
import { rollbackOrderStock } from '../services/inventoryService.js';
import { issueGatewayRefund } from '../services/paymentService.js';
import { dispatchConfirmedOrderNotifications } from '../services/orderNotificationService.js';
import { generateOrderReportPdf } from '../services/pdfService.js';

function parseMetaSnapshot(raw) {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw);
    } catch {
      return {};
    }
  }
  return raw;
}

function isCodOrder(order) {
  const payments = Array.isArray(order?.payments) ? order.payments : [];
  return payments.some((p) => p.provider === 'cod' || p.paymentMethod === 'cod');
}

function formatOrderForClient(order) {
  const json = order.toJSON();
  const formattedItems = Array.isArray(json.items)
    ? json.items.map((item) => {
      const meta = parseMetaSnapshot(item.metadataSnapshot);
      return {
        ...item,
        partNumber: item.partNumber || meta.partNumber || item.oemNumber || item.sku || ''
      };
    })
    : json.items;
  const primaryPayment =
    Array.isArray(json.payments) && json.payments.length > 0 ? json.payments[0] : null;
  const codFlag = isCodOrder(json);
  const paymentMethodLabel = codFlag
    ? order.paymentStatus === 'Paid'
      ? 'COD (Collected)'
      : 'Cash on Delivery'
    : primaryPayment?.paymentMethod
      ? `${String(primaryPayment.provider || '').toUpperCase()} (${primaryPayment.paymentMethod})`
      : String(primaryPayment?.provider || 'Online').toUpperCase();

  return {
    ...json,
    isCod: codFlag,
    paymentMethodLabel,
    items: formattedItems,
    id: Number(order.id),
    userId: Number(order.userId),
    subtotal: Number(order.subtotal),
    taxTotal: Number(order.taxTotal),
    shippingFee: Number(order.shippingFee),
    grandTotal: Number(order.grandTotal),
    customerMobile: order.customerMobileEncrypted ? decryptPII(order.customerMobileEncrypted) : '',
    deliveryAddress: order.deliveryAddressEncrypted ? decryptPII(order.deliveryAddressEncrypted) : '',
    customerMobileEncrypted: undefined,
    deliveryAddressEncrypted: undefined
  };
}

export async function getMyOrders(req, res, next) {
  try {
    const orders = await Order.findAll({
      where: { userId: req.user.id },
      include: [
        { model: OrderItem, as: 'items' },
        { model: Payment, as: 'payments' },
        { model: ReturnTicket, as: 'returns' }
      ],
      order: [['createdAt', 'DESC']]
    });

    return res.json({
      success: true,
      orders: orders.map(formatOrderForClient)
    });
  } catch (err) {
    next(err);
  }
}

export async function getMyOrderById(req, res, next) {
  try {
    const order = await Order.findOne({
      where: { id: req.params.id, userId: req.user.id },
      include: [
        { model: OrderItem, as: 'items' },
        { model: Payment, as: 'payments' },
        { model: ReturnTicket, as: 'returns' }
      ]
    });
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    return res.json({ success: true, order: formatOrderForClient(order) });
  } catch (err) {
    next(err);
  }
}

async function streamOrderPdfResponse(order, res) {
  const payment = order.payments?.[0] || null;
  const pdfBuffer = await generateOrderReportPdf({
    order,
    items: order.items || [],
    payment,
    customerMobile: decryptPII(order.customerMobileEncrypted),
    deliveryAddress: decryptPII(order.deliveryAddressEncrypted)
  });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${order.orderNumber}-Order-Report.pdf"`
  );
  return res.send(pdfBuffer);
}

export async function downloadMyOrderReportPdf(req, res, next) {
  try {
    const order = await Order.findOne({
      where: { id: req.params.id, userId: req.user.id },
      include: [
        { model: OrderItem, as: 'items' },
        { model: Payment, as: 'payments' }
      ]
    });
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    return streamOrderPdfResponse(order, res);
  } catch (err) {
    next(err);
  }
}

export async function resendMyOrderConfirmationEmail(req, res, next) {
  try {
    const order = await Order.findOne({
      where: { id: req.params.id, userId: req.user.id },
      include: [
        { model: OrderItem, as: 'items' },
        { model: Payment, as: 'payments' }
      ]
    });

    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    const codOrder = isCodOrder(order);
    if (order.paymentStatus !== 'Paid' && !(codOrder && !['Pending', 'Cancelled'].includes(order.status))) {
      return res.status(400).json({
        success: false,
        message: 'Confirmation email with PDF is only available for confirmed or paid orders.'
      });
    }

    const payment = order.payments?.find((p) => p.status === 'captured') || order.payments?.[0] || null;
    const emailDelivery = await dispatchConfirmedOrderNotifications({
      order,
      payment,
      includeAdminAlerts: false
    });

    return res.json({
      success: emailDelivery.mode !== 'failed',
      message:
        isLiveDeliveryMode(emailDelivery.mode)
          ? `Confirmation email with Order Report PDF sent to ${emailDelivery.recipient}. Check your Primary inbox or Spam/Junk folder.`
          : emailDelivery.mode === 'sandbox'
            ? 'Email processed in sandbox mode (configure BREVO_API_KEY, Gmail REST API, or Gmail SMTP in backend/.env for real delivery).'
            : emailDelivery.error || 'Failed to send confirmation email.',
      emailDelivery
    });
  } catch (err) {
    next(err);
  }
}

export async function cancelMyOrder(req, res, next) {
  try {
    const order = await Order.findOne({
      where: { id: req.params.id, userId: req.user.id },
      include: [
        { model: OrderItem, as: 'items' },
        { model: Payment, as: 'payments' }
      ]
    });
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    if (!['Pending', 'Confirmed'].includes(order.status)) {
      return res.status(400).json({
        success: false,
        message: `Orders in "${order.status}" state cannot be self-cancelled. Please contact support or raise a return after delivery.`
      });
    }

    const updates = { status: 'Cancelled', cancelledAt: new Date() };
    const codOrder = isCodOrder(order);
    if (order.paymentStatus === 'Paid') {
      await rollbackOrderStock(order.items, order.orderNumber, `user:${req.user.id}`);
      const capturedPayment = order.payments?.find((p) => p.status === 'captured');
      if (capturedPayment) {
        await issueGatewayRefund({ payment: capturedPayment, reason: 'customer_self_cancel' });
      }
      updates.paymentStatus = 'Refunded';
    } else if (codOrder && order.status !== 'Pending') {
      await rollbackOrderStock(order.items, order.orderNumber, `user:${req.user.id}`);
      const codPayment = order.payments?.find((p) => p.provider === 'cod');
      if (codPayment) {
        await codPayment.update({ status: 'failed' });
      }
    }

    await order.update(updates);
    await order.reload({
      include: [
        { model: OrderItem, as: 'items' },
        { model: Payment, as: 'payments' },
        { model: ReturnTicket, as: 'returns' }
      ]
    });

    return res.json({
      success: true,
      message: 'Order cancelled and stock/refund processed.',
      order: formatOrderForClient(order)
    });
  } catch (err) {
    next(err);
  }
}

export async function reorderMyOrder(req, res, next) {
  try {
    const order = await Order.findOne({
      where: { id: req.params.id, userId: req.user.id },
      include: [{ model: OrderItem, as: 'items' }]
    });
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    const added = [];
    const skipped = [];

    for (const item of order.items || []) {
      const product = await Product.findById(item.productMongoId);
      if (!product || !product.isActive || product.stock <= 0) {
        skipped.push({ sku: item.sku, partName: item.partName, reason: 'Out of stock or inactive' });
        continue;
      }

      const existingCart = await CartItem.findOne({
        where: { userId: req.user.id, productMongoId: String(product._id) }
      });
      const currentQty = existingCart ? existingCart.quantity : 0;
      const targetQty = Math.min(product.stock, currentQty + item.quantity);

      if (targetQty <= currentQty) {
        skipped.push({ sku: item.sku, partName: item.partName, reason: `Max stock (${product.stock}) already in cart` });
        continue;
      }

      if (existingCart) {
        await existingCart.update({ quantity: targetQty });
      } else {
        await CartItem.create({
          userId: req.user.id,
          productMongoId: String(product._id),
          quantity: targetQty
        });
      }
      added.push({ sku: item.sku, partName: item.partName, quantity: targetQty - currentQty });
    }

    return res.json({
      success: true,
      message: `Added ${added.length} item(s) to cart${skipped.length ? `, skipped ${skipped.length}` : ''}.`,
      added,
      skipped
    });
  } catch (err) {
    next(err);
  }
}

export async function adminListOrders(req, res, next) {
  try {
    const where = {};
    if (req.query.status && req.query.status !== 'all') {
      where.status = req.query.status;
    }

    const orders = await Order.findAll({
      where,
      include: [
        { model: OrderItem, as: 'items' },
        { model: Payment, as: 'payments' }
      ],
      order: [['createdAt', 'DESC']]
    });

    return res.json({
      success: true,
      orders: orders.map(formatOrderForClient)
    });
  } catch (err) {
    next(err);
  }
}

export async function adminGetOrderById(req, res, next) {
  try {
    const order = await Order.findByPk(req.params.id, {
      include: [
        { model: OrderItem, as: 'items' },
        { model: Payment, as: 'payments' },
        { model: ReturnTicket, as: 'returns' }
      ]
    });
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    return res.json({ success: true, order: formatOrderForClient(order) });
  } catch (err) {
    next(err);
  }
}

export async function adminDownloadOrderReportPdf(req, res, next) {
  try {
    const order = await Order.findByPk(req.params.id, {
      include: [
        { model: OrderItem, as: 'items' },
        { model: Payment, as: 'payments' }
      ]
    });
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    return streamOrderPdfResponse(order, res);
  } catch (err) {
    next(err);
  }
}

export async function adminUpdateOrderStatus(req, res, next) {
  try {
    const { status, trackingNumber, courierName, notes } = req.body;

    const order = await Order.findByPk(req.params.id, {
      include: [
        { model: OrderItem, as: 'items' },
        { model: Payment, as: 'payments' }
      ]
    });

    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    const allowedNext = ORDER_STATUS_TRANSITIONS[order.status] || [];
    if (status !== order.status && !allowedNext.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Cannot transition order from ${order.status} to ${status}`
      });
    }

    const beforeState = { status: order.status, paymentStatus: order.paymentStatus };
    const updates = { status };
    if (trackingNumber !== undefined) updates.trackingNumber = trackingNumber;
    if (courierName !== undefined) updates.courierName = courierName;
    if (notes !== undefined) updates.notes = notes;

    if (status === 'Confirmed' && !order.confirmedAt) updates.confirmedAt = new Date();
    if (status === 'Shipped') updates.shippedAt = new Date();
    const codOrder = isCodOrder(order);
    if (status === 'Completed') {
      updates.completedAt = new Date();
      if (codOrder && order.paymentStatus !== 'Paid') {
        updates.paymentStatus = 'Paid';
        const codPayment = order.payments?.find((p) => p.provider === 'cod');
        if (codPayment) {
          await codPayment.update({
            status: 'captured',
            verifiedVia: 'cod',
            rawPayload: {
              ...(codPayment.rawPayload && typeof codPayment.rawPayload === 'object'
                ? codPayment.rawPayload
                : {}),
              cashCollectedAt: new Date().toISOString(),
              collectedByAdminId: Number(req.admin.id)
            }
          });
        }
      }
    }

    // Cancellation rollback if cancelled prior to shipping and already paid/deducted
    if (status === 'Cancelled' && order.status !== 'Cancelled') {
      updates.cancelledAt = new Date();
      if (order.paymentStatus === 'Paid') {
        await rollbackOrderStock(order.items, order.orderNumber, `admin:${req.admin.id}`);
        const capturedPayment = order.payments?.find((p) => p.status === 'captured');
        if (capturedPayment) {
          await issueGatewayRefund({ payment: capturedPayment, reason: 'admin_cancel' });
        }
        updates.paymentStatus = 'Refunded';
      } else if (codOrder && order.status !== 'Pending') {
        await rollbackOrderStock(order.items, order.orderNumber, `admin:${req.admin.id}`);
        const codPayment = order.payments?.find((p) => p.provider === 'cod');
        if (codPayment) {
          await codPayment.update({ status: 'failed' });
        }
      }
    }

    await order.update(updates);
    await order.reload({
      include: [
        { model: OrderItem, as: 'items' },
        { model: Payment, as: 'payments' }
      ]
    });

    await logAdminAudit({
      adminId: req.admin.id,
      action: 'ORDER_STATUS_UPDATE',
      entityType: 'order',
      entityId: String(order.id),
      beforeState,
      afterState: {
        status: order.status,
        paymentStatus: order.paymentStatus,
        trackingNumber: order.trackingNumber
      },
      req
    });

    // Automated Gmail updates on Shipped or Completed
    if (status === 'Shipped') {
      try {
        await sendOrderShippedEmail({ userEmail: order.customerEmail, order });
      } catch (err) {
        console.error('Shipped email error:', err.message);
      }
    } else if (status === 'Completed') {
      try {
        const pdfBuffer = await generateOrderReportPdf({
          order,
          items: order.items || [],
          payment: order.payments?.[0] || null,
          customerMobile: decryptPII(order.customerMobileEncrypted),
          deliveryAddress: decryptPII(order.deliveryAddressEncrypted)
        });
        await sendOrderCompletedEmail({
          userEmail: order.customerEmail,
          order,
          items: order.items || [],
          pdfBuffer
        });
      } catch (err) {
        console.error('Completed email/PDF error:', err.message);
      }
    }

    return res.json({
      success: true,
      message: `Order status updated to ${order.status}`,
      order: formatOrderForClient(order)
    });
  } catch (err) {
    next(err);
  }
}

export async function adminExportOrdersCsv(req, res, next) {
  try {
    const orders = await Order.findAll({
      include: [{ model: OrderItem, as: 'items' }],
      order: [['createdAt', 'DESC']]
    });

    const escapeCsv = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const headers = [
      'OrderNumber',
      'InvoiceNumber',
      'DateISO',
      'CustomerName',
      'CustomerEmail',
      'OrderStatus',
      'PaymentStatus',
      'Subtotal',
      'TaxTotal',
      'GrandTotal'
    ];
    const rows = orders.map((o) =>
      [
        o.orderNumber,
        o.invoiceNumber,
        new Date(o.createdAt).toISOString(),
        o.customerNameSnapshot,
        o.customerEmail,
        o.status,
        o.paymentStatus,
        Number(o.subtotal).toFixed(2),
        Number(o.taxTotal).toFixed(2),
        Number(o.grandTotal).toFixed(2)
      ]
        .map(escapeCsv)
        .join(',')
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="partbook-orders-gst-report.csv"');
    return res.send([headers.join(','), ...rows].join('\n'));
  } catch (err) {
    next(err);
  }
}
