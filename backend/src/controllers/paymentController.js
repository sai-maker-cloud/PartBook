import crypto from 'crypto';
import { env } from '../config/env.js';
import {
  CartItem,
  Order,
  OrderItem,
  Payment,
  sequelize
} from '../models/mysql/index.js';
import { Product } from '../models/mongo/Product.js';
import { decryptPII, encryptPII } from '../services/cryptoService.js';
import {
  getActiveEmailMode,
  isLiveDeliveryMode
} from '../services/emailService.js';
import { dispatchConfirmedOrderNotifications } from '../services/orderNotificationService.js';
import { deductOrderStock, InsufficientStockError } from '../services/inventoryService.js';
import {
  createPaymentIntent,
  fetchAndVerifyRazorpayPayment,
  issueGatewayRefund,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
  verifyStripePaymentIntent,
  verifyStripeWebhookSignature
} from '../services/paymentService.js';
import { calculateOrderTotals, getCategoryTaxRateMap, round2 } from '../services/taxService.js';

function generateOrderRefs() {
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
  return {
    orderNumber: `PB-${stamp}-${rand}`,
    invoiceNumber: `INV-PB-${stamp}-${rand}`
  };
}

export async function confirmPaidOrderAndDeductStock({
  orderId,
  paymentRecord,
  providerPaymentId,
  providerSignature = null,
  paymentMethod = 'online',
  verifiedVia,
  paidAmountPaise,
  paidCurrency = 'INR',
  rawPayload = null
}) {
  let stockResult = null;
  let alreadyProcessed = false;
  let lockedOrder = null;

  try {
    await sequelize.transaction(async (t) => {
      const order = await Order.findByPk(orderId, {
        include: [{ model: OrderItem, as: 'items' }],
        transaction: t,
        lock: t.LOCK.UPDATE
      });

      if (!order) {
        const err = new Error('Order not found');
        err.statusCode = 404;
        throw err;
      }

      // Serialized idempotency check inside row lock prevents callback/webhook double deduction
      if (order.paymentStatus === 'Paid' && order.status !== 'Pending') {
        alreadyProcessed = true;
        lockedOrder = order;
        return;
      }

      if (order.status !== 'Pending') {
        const err = new Error(`Order cannot be confirmed in status: ${order.status}`);
        err.statusCode = 409;
        throw err;
      }

      // 1. Enforce exact full payment amount & currency before confirming order
      const expectedPaise = Math.round(Number(order.grandTotal) * 100);
      const receivedPaise = Number(paidAmountPaise);
      if (
        !Number.isFinite(receivedPaise) ||
        receivedPaise !== expectedPaise ||
        String(paidCurrency || '').toUpperCase() !== String(order.currency || 'INR').toUpperCase()
      ) {
        const err = new Error(
          `Partial or mismatched payment amount (expected ${expectedPaise} paise ${order.currency}, received ${receivedPaise} ${paidCurrency}). Full order payment is required.`
        );
        err.statusCode = 400;
        throw err;
      }

      // 2. Enforce Admin-only price immutability against live MongoDB catalog prices
      const liveProducts = await Product.find({
        _id: { $in: order.items.map((i) => i.productMongoId) }
      });
      const liveMap = new Map(liveProducts.map((p) => [String(p._id), p]));
      for (const item of order.items) {
        const liveProduct = liveMap.get(item.productMongoId);
        if (!liveProduct || !liveProduct.isActive) {
          const err = new Error(`Part ${item.partName} is no longer active in catalog`);
          err.statusCode = 409;
          throw err;
        }
        if (round2(liveProduct.price) !== round2(item.unitPrice)) {
          const err = new Error(
            `Price for ${item.partName} was updated by Admin. Please start a fresh checkout at current pricing.`
          );
          err.statusCode = 409;
          throw err;
        }
      }

      // 3. Atomic MongoDB stock deduction (handles concurrent multi-user orders safely)
      stockResult = await deductOrderStock(order.items, order.orderNumber);

      await order.update(
        {
          status: 'Confirmed',
          paymentStatus: 'Paid',
          confirmedAt: new Date()
        },
        { transaction: t }
      );

      if (paymentRecord) {
        await paymentRecord.update(
          {
            providerPaymentId,
            providerSignature,
            paymentMethod,
            status: 'captured',
            verifiedVia,
            rawPayload
          },
          { transaction: t }
        );
      }

      await CartItem.destroy({
        where: { userId: order.userId },
        transaction: t
      });

      lockedOrder = order;
    });
  } catch (err) {
    // If simultaneous checkout depleted stock right after full payment capture, auto-refund live payments
    if (err instanceof InsufficientStockError && paymentRecord && verifiedVia !== 'sandbox') {
      try {
        await paymentRecord.update({
          providerPaymentId,
          providerSignature,
          paymentMethod,
          status: 'captured',
          verifiedVia,
          rawPayload
        });
        await issueGatewayRefund({ payment: paymentRecord, reason: 'concurrent_stock_exhausted' });
        await Order.update(
          {
            status: 'Cancelled',
            paymentStatus: 'Refunded',
            cancelledAt: new Date(),
            notes: 'Auto-refunded because stock sold out during concurrent checkout'
          },
          { where: { id: orderId, status: 'Pending' } }
        );
      } catch (refundErr) {
        console.error('Auto-refund after concurrent stock depletion failed:', refundErr.message);
      }
    }
    throw err;
  }

  if (alreadyProcessed) {
    const mode = getActiveEmailMode();
    const liveActive = isLiveDeliveryMode(mode);
    return {
      order: lockedOrder,
      alreadyProcessed: true,
      emailDelivery: {
        sent: liveActive,
        mode,
        recipient: lockedOrder.customerEmail,
        alreadySent: true
      }
    };
  }

  await lockedOrder.reload({ include: [{ model: OrderItem, as: 'items' }] });
  const freshPayment = paymentRecord ? await paymentRecord.reload() : null;

  const emailDelivery = await dispatchConfirmedOrderNotifications({
    order: lockedOrder,
    payment: freshPayment,
    stockResult,
    includeAdminAlerts: true
  });

  return {
    order: lockedOrder,
    payment: freshPayment,
    alreadyProcessed: false,
    emailDelivery
  };
}

export async function initiateCheckout(req, res, next) {
  try {
    const { provider, deliveryAddress, recipientName, shopName, notes, directItem } = req.body;

    let itemPairs = [];
    if (directItem) {
      const product = await Product.findById(directItem.productId);
      if (!product || !product.isActive) {
        return res.status(404).json({ success: false, message: 'Part not found or unavailable' });
      }
      itemPairs = [{ product, quantity: directItem.quantity }];
    } else {
      const cartRows = await CartItem.findAll({ where: { userId: req.user.id } });
      if (cartRows.length === 0) {
        return res.status(400).json({ success: false, message: 'Your shopping cart is empty' });
      }
      const products = await Product.find({
        _id: { $in: cartRows.map((c) => c.productMongoId) }
      });
      const productMap = new Map(products.map((p) => [String(p._id), p]));

      for (const row of cartRows) {
        const product = productMap.get(row.productMongoId);
        if (!product || !product.isActive) {
          return res.status(409).json({
            success: false,
            message: 'One or more items in your cart are no longer available'
          });
        }
        itemPairs.push({ product, quantity: row.quantity });
      }
    }

    // Real-time stock check at Initiate Payment stage
    for (const { product, quantity } of itemPairs) {
      if (product.stock < quantity) {
        return res.status(409).json({
          success: false,
          message: `Insufficient stock for ${product.name} (Requested: ${quantity}, Available: ${product.stock})`
        });
      }
    }

    const taxRateMap = await getCategoryTaxRateMap();
    const totals = calculateOrderTotals(itemPairs, taxRateMap);
    const { orderNumber, invoiceNumber } = generateOrderRefs();

    const finalAddress = deliveryAddress || decryptPII(req.user.shopAddressEncrypted);
    const finalMobile = decryptPII(req.user.mobileEncrypted);

    const paymentIntent = await createPaymentIntent({
      provider,
      amountInr: totals.grandTotal,
      orderNumber,
      userEmail: req.user.email
    });

    const { order, payment } = await sequelize.transaction(async (t) => {
      const createdOrder = await Order.create(
        {
          orderNumber,
          invoiceNumber,
          userId: req.user.id,
          status: 'Pending',
          paymentStatus: 'Pending',
          subtotal: totals.subtotal,
          taxTotal: totals.taxTotal,
          shippingFee: totals.shippingFee,
          grandTotal: totals.grandTotal,
          currency: 'INR',
          customerNameSnapshot: recipientName || shopName || req.user.fullName,
          customerEmail: req.user.email,
          customerMobileEncrypted: encryptPII(finalMobile),
          deliveryAddressEncrypted: encryptPII(finalAddress),
          shopNameSnapshot: null,
          gstinSnapshot: null,
          notes: notes || null
        },
        { transaction: t }
      );

      await OrderItem.bulkCreate(
        totals.items.map((item) => ({
          ...item,
          orderId: createdOrder.id
        })),
        { transaction: t }
      );

      const createdPayment = await Payment.create(
        {
          orderId: createdOrder.id,
          userId: req.user.id,
          provider: paymentIntent.provider,
          providerOrderId: paymentIntent.providerOrderId,
          amount: totals.grandTotal,
          currency: 'INR',
          status: 'created'
        },
        { transaction: t }
      );

      return { order: createdOrder, payment: createdPayment };
    });

    return res.status(201).json({
      success: true,
      order: {
        id: Number(order.id),
        orderNumber: order.orderNumber,
        invoiceNumber: order.invoiceNumber,
        subtotal: Number(order.subtotal),
        taxTotal: Number(order.taxTotal),
        shippingFee: Number(order.shippingFee),
        grandTotal: Number(order.grandTotal),
        currency: order.currency
      },
      paymentIntent: {
        ...paymentIntent,
        paymentId: Number(payment.id)
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function verifyRazorpayPayment(req, res, next) {
  try {
    const { orderId, razorpayOrderId, razorpayPaymentId, razorpaySignature, paymentMethod } =
      req.body;

    const paymentRecord = await Payment.findOne({
      where: {
        orderId,
        userId: req.user.id,
        providerOrderId: razorpayOrderId
      }
    });

    if (!paymentRecord) {
      return res.status(404).json({ success: false, message: 'Payment session not found' });
    }

    const isSandboxOrder = razorpayOrderId.startsWith('order_rzp_sbx_') && env.payments.allowSandboxPayments;
    const valid = isSandboxOrder
      ? true
      : verifyRazorpayPaymentSignature({
        razorpayOrderId,
        razorpayPaymentId,
        razorpaySignature
      });

    if (!valid) {
      await paymentRecord.update({ status: 'failed' });
      return res.status(400).json({
        success: false,
        message: 'Invalid Razorpay cryptographic signature'
      });
    }

    let paidAmountPaise = Math.round(Number(paymentRecord.amount) * 100);
    let paidCurrency = paymentRecord.currency || 'INR';
    let resolvedMethod = paymentMethod;

    if (!isSandboxOrder) {
      const rzpDetails = await fetchAndVerifyRazorpayPayment(razorpayPaymentId, razorpayOrderId);
      if (rzpDetails) {
        if (!rzpDetails.matchesOrder || !rzpDetails.isCaptured) {
          return res.status(400).json({
            success: false,
            message: 'Razorpay payment is not captured for this order'
          });
        }
        paidAmountPaise = rzpDetails.amountPaise;
        paidCurrency = rzpDetails.currency;
        resolvedMethod = rzpDetails.method;
      }
    }

    const result = await confirmPaidOrderAndDeductStock({
      orderId,
      paymentRecord,
      providerPaymentId: razorpayPaymentId,
      providerSignature: razorpaySignature,
      paymentMethod: resolvedMethod,
      verifiedVia: isSandboxOrder ? 'sandbox' : 'callback',
      paidAmountPaise,
      paidCurrency,
      rawPayload: req.body
    });

    return res.json({
      success: true,
      message: 'Payment verified and order confirmed',
      orderNumber: result.order.orderNumber,
      invoiceNumber: result.order.invoiceNumber,
      orderId: Number(result.order.id),
      emailDelivery: result.emailDelivery
    });
  } catch (err) {
    next(err);
  }
}

export async function verifyStripePayment(req, res, next) {
  try {
    const { orderId, paymentIntentId } = req.body;
    const paymentRecord = await Payment.findOne({
      where: {
        orderId,
        userId: req.user.id,
        provider: 'stripe',
        providerOrderId: paymentIntentId
      }
    });

    if (!paymentRecord) {
      return res.status(404).json({ success: false, message: 'Stripe payment session not found' });
    }

    const isSandboxIntent = paymentIntentId.startsWith('pi_sbx_') && env.payments.allowSandboxPayments;
    let verification;
    if (isSandboxIntent) {
      verification = {
        succeeded: true,
        amountReceivedPaise: Math.round(Number(paymentRecord.amount) * 100),
        currency: paymentRecord.currency || 'INR',
        paymentMethod: 'card',
        raw: { sandbox: true }
      };
    } else {
      verification = await verifyStripePaymentIntent(paymentIntentId);
    }

    if (!verification.succeeded) {
      return res.status(400).json({
        success: false,
        message: `Stripe payment not completed (status: ${verification.status})`
      });
    }

    const result = await confirmPaidOrderAndDeductStock({
      orderId,
      paymentRecord,
      providerPaymentId: paymentIntentId,
      providerSignature: 'stripe_intent_verified',
      paymentMethod: verification.paymentMethod,
      verifiedVia: isSandboxIntent ? 'sandbox' : 'callback',
      paidAmountPaise: verification.amountReceivedPaise,
      paidCurrency: verification.currency,
      rawPayload: verification.raw
    });

    return res.json({
      success: true,
      message: 'Stripe payment verified and order confirmed',
      orderNumber: result.order.orderNumber,
      invoiceNumber: result.order.invoiceNumber,
      orderId: Number(result.order.id),
      emailDelivery: result.emailDelivery
    });
  } catch (err) {
    next(err);
  }
}

export async function verifySandboxPayment(req, res, next) {
  try {
    if (!env.payments.allowSandboxPayments) {
      return res.status(403).json({
        success: false,
        message: 'Sandbox payment confirmation is disabled in production'
      });
    }

    const { orderId, paymentMethod } = req.body;
    const paymentRecord = await Payment.findOne({
      where: { orderId, userId: req.user.id }
    });

    if (!paymentRecord) {
      return res.status(404).json({ success: false, message: 'Payment record not found' });
    }

    const isEligibleSandbox =
      paymentRecord.provider === 'sandbox' ||
      paymentRecord.providerOrderId.startsWith('order_rzp_sbx_') ||
      paymentRecord.providerOrderId.startsWith('pi_sbx_') ||
      paymentRecord.providerOrderId.startsWith('sbx_ord_');

    if (!isEligibleSandbox || paymentRecord.provider === 'cod') {
      return res.status(403).json({
        success: false,
        message: 'Live gateway or Cash on Delivery orders cannot be confirmed via sandbox endpoint'
      });
    }

    const fakeTxnId = `pay_sbx_${crypto.randomBytes(6).toString('hex')}`;
    const result = await confirmPaidOrderAndDeductStock({
      orderId,
      paymentRecord,
      providerPaymentId: fakeTxnId,
      providerSignature: 'sandbox_verified',
      paymentMethod,
      verifiedVia: 'sandbox',
      paidAmountPaise: Math.round(Number(paymentRecord.amount) * 100),
      paidCurrency: paymentRecord.currency || 'INR',
      rawPayload: { mode: 'sandbox', paymentMethod }
    });

    return res.json({
      success: true,
      message: 'Sandbox payment verified and order confirmed',
      orderNumber: result.order.orderNumber,
      invoiceNumber: result.order.invoiceNumber,
      orderId: Number(result.order.id),
      emailDelivery: result.emailDelivery
    });
  } catch (err) {
    next(err);
  }
}

export async function confirmCodOrder(req, res, next) {
  try {
    const { orderId, clearCart = true } = req.body;

    const paymentRecord = await Payment.findOne({
      where: {
        orderId,
        userId: req.user.id,
        provider: 'cod'
      }
    });

    if (!paymentRecord) {
      return res.status(404).json({ success: false, message: 'Cash on Delivery session not found' });
    }

    let stockResult = null;
    let alreadyProcessed = false;
    let lockedOrder = null;

    await sequelize.transaction(async (t) => {
      const order = await Order.findByPk(orderId, {
        include: [{ model: OrderItem, as: 'items' }],
        transaction: t,
        lock: t.LOCK.UPDATE
      });

      if (!order) {
        const err = new Error('Order not found');
        err.statusCode = 404;
        throw err;
      }

      if (order.status === 'Confirmed' && order.confirmedAt) {
        alreadyProcessed = true;
        lockedOrder = order;
        return;
      }

      if (order.status !== 'Pending') {
        const err = new Error(`Order cannot be confirmed in status: ${order.status}`);
        err.statusCode = 409;
        throw err;
      }

      // Enforce Admin-only price immutability against live MongoDB catalog prices
      const liveProducts = await Product.find({
        _id: { $in: order.items.map((i) => i.productMongoId) }
      });
      const liveMap = new Map(liveProducts.map((p) => [String(p._id), p]));
      for (const item of order.items) {
        const liveProduct = liveMap.get(item.productMongoId);
        if (!liveProduct || !liveProduct.isActive) {
          const err = new Error(`Part ${item.partName} is no longer active in catalog`);
          err.statusCode = 409;
          throw err;
        }
        if (round2(liveProduct.price) !== round2(item.unitPrice)) {
          const err = new Error(
            `Price for ${item.partName} was updated by Admin. Please start a fresh checkout at current pricing.`
          );
          err.statusCode = 409;
          throw err;
        }
      }

      // Atomic MongoDB stock deduction (handles concurrent orders safely)
      stockResult = await deductOrderStock(order.items, order.orderNumber);

      await order.update(
        {
          status: 'Confirmed',
          paymentStatus: 'Pending',
          confirmedAt: new Date()
        },
        { transaction: t }
      );

      await paymentRecord.update(
        {
          providerPaymentId: `COD-${order.orderNumber}`,
          paymentMethod: 'cod',
          status: 'created',
          verifiedVia: 'cod',
          rawPayload: {
            mode: 'cod',
            amountDueInr: Number(order.grandTotal),
            confirmedAt: new Date().toISOString()
          }
        },
        { transaction: t }
      );

      if (clearCart) {
        await CartItem.destroy({
          where: { userId: order.userId },
          transaction: t
        });
      }

      lockedOrder = order;
    });

    if (alreadyProcessed) {
      const mode = getActiveEmailMode();
      return res.json({
        success: true,
        message: 'Cash on Delivery order already confirmed',
        orderNumber: lockedOrder.orderNumber,
        invoiceNumber: lockedOrder.invoiceNumber,
        orderId: Number(lockedOrder.id),
        paymentMethod: 'cod',
        emailDelivery: {
          sent: isLiveDeliveryMode(mode),
          mode,
          recipient: lockedOrder.customerEmail,
          alreadySent: true
        }
      });
    }

    await lockedOrder.reload({ include: [{ model: OrderItem, as: 'items' }] });
    const freshPayment = await paymentRecord.reload();

    const emailDelivery = await dispatchConfirmedOrderNotifications({
      order: lockedOrder,
      payment: freshPayment,
      stockResult,
      includeAdminAlerts: true
    });

    return res.json({
      success: true,
      message: 'Cash on Delivery order confirmed! Pay when delivered.',
      orderNumber: lockedOrder.orderNumber,
      invoiceNumber: lockedOrder.invoiceNumber,
      orderId: Number(lockedOrder.id),
      paymentMethod: 'cod',
      emailDelivery
    });
  } catch (err) {
    next(err);
  }
}

export async function handleRazorpayWebhook(req, res, next) {
  try {
    const signature = req.headers['x-razorpay-signature'];
    const rawBody = req.rawBody || JSON.stringify(req.body);

    if (!verifyRazorpayWebhookSignature({ rawBody, signature })) {
      return res.status(400).json({ success: false, message: 'Invalid webhook signature' });
    }

    const event = req.body;
    if (event.event === 'payment.captured' || event.event === 'order.paid') {
      const entity = event.payload?.payment?.entity;
      if (entity?.order_id && entity?.status === 'captured') {
        const paymentRecord = await Payment.findOne({
          where: { providerOrderId: entity.order_id }
        });
        if (paymentRecord) {
          await confirmPaidOrderAndDeductStock({
            orderId: paymentRecord.orderId,
            paymentRecord,
            providerPaymentId: entity.id,
            providerSignature: String(signature),
            paymentMethod: entity.method || 'online',
            verifiedVia: 'webhook',
            paidAmountPaise: Number(entity.amount),
            paidCurrency: String(entity.currency || 'INR').toUpperCase(),
            rawPayload: event
          });
        }
      }
    }

    return res.json({ received: true });
  } catch (err) {
    next(err);
  }
}

export async function handleStripeWebhook(req, res, next) {
  try {
    const signature = req.headers['stripe-signature'];
    const event = verifyStripeWebhookSignature({
      rawBody: req.rawBody,
      signature
    });

    if (event.type === 'payment_intent.succeeded') {
      const intent = event.data.object;
      const paymentRecord = await Payment.findOne({
        where: { providerOrderId: intent.id }
      });
      if (paymentRecord) {
        await confirmPaidOrderAndDeductStock({
          orderId: paymentRecord.orderId,
          paymentRecord,
          providerPaymentId: intent.id,
          providerSignature: String(signature),
          paymentMethod: intent.payment_method_types?.[0] || 'card',
          verifiedVia: 'webhook',
          paidAmountPaise: Number(intent.amount_received),
          paidCurrency: String(intent.currency || 'INR').toUpperCase(),
          rawPayload: intent
        });
      }
    }

    return res.json({ received: true });
  } catch (err) {
    return res.status(400).json({ success: false, message: `Webhook error: ${err.message}` });
  }
}
