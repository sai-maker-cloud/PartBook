import crypto from 'crypto';
import Razorpay from 'razorpay';
import { env } from '../config/env.js';
import { constantTimeEqualHex } from './cryptoService.js';

function isConfiguredSecret(val) {
  return Boolean(val && !val.includes('placeholder'));
}

export function getRazorpayClient() {
  if (!isConfiguredSecret(env.payments.razorpayKeyId) || !isConfiguredSecret(env.payments.razorpayKeySecret)) {
    return null;
  }
  return new Razorpay({
    key_id: env.payments.razorpayKeyId,
    key_secret: env.payments.razorpayKeySecret
  });
}

export async function createPaymentIntent({ provider, amountInr, orderNumber, userEmail }) {
  const amountPaise = Math.round(Number(amountInr) * 100);

  if (provider === 'razorpay') {
    const client = getRazorpayClient();
    if (!client) {
      throw new Error('Razorpay credentials are not configured');
    }

    const rzpOrder = await client.orders.create({
      amount: amountPaise,
      currency: 'INR',
      receipt: orderNumber,
      payment_capture: 1,
      notes: { orderNumber, userEmail }
    });
    return {
      provider: 'razorpay',
      providerOrderId: rzpOrder.id,
      amount: amountPaise,
      currency: 'INR',
      keyId: env.payments.razorpayKeyId
    };
  }

  if (provider === 'cod') {
    return {
      provider: 'cod',
      providerOrderId: `cod_ord_${orderNumber}`,
      amount: amountPaise,
      currency: 'INR'
    };
  }

  throw new Error(`Unsupported payment provider: ${provider}`);
}

export function verifyRazorpayPaymentSignature({
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature,
  secretOverride = null
}) {
  const secret = secretOverride || env.payments.razorpayKeySecret;
  if (!secret) return false;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');
  return constantTimeEqualHex(expected, razorpaySignature);
}

export function verifyRazorpayWebhookSignature({ rawBody, signature, secretOverride = null }) {
  const secret = secretOverride || env.payments.razorpayWebhookSecret;
  if (!secret || !signature) return false;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(rawBody)
    .digest('hex');
  return constantTimeEqualHex(expected, signature);
}

export async function fetchAndVerifyRazorpayPayment(razorpayPaymentId, expectedOrderId) {
  const client = getRazorpayClient();
  if (!client) {
    return null;
  }
  const payment = await client.payments.fetch(razorpayPaymentId);
  return {
    matchesOrder: payment.order_id === expectedOrderId,
    isCaptured: payment.status === 'captured',
    amountPaise: Number(payment.amount),
    currency: String(payment.currency || '').toUpperCase(),
    method: payment.method || 'online',
    raw: payment
  };
}

export async function issueGatewayRefund({ payment, reason = 'requested_by_customer' }) {
  if (payment?.provider === 'cod') {
    if (payment.status !== 'captured') {
      return { refunded: false, mode: 'cod_not_collected' };
    }
    await payment.update({ status: 'refunded' });
    return { refunded: true, mode: 'cod_manual', refundId: `rfnd_cod_${payment.id}` };
  }

  if (!payment || payment.status !== 'captured') {
    return { refunded: false, mode: 'none' };
  }

  if (payment.provider === 'razorpay') {
    const client = getRazorpayClient();
    if (!client || !payment.providerPaymentId) {
      throw new Error('Cannot issue Razorpay refund: gateway client or payment ID missing');
    }
    const refund = await client.payments.refund(payment.providerPaymentId, {
      amount: Math.round(Number(payment.amount) * 100),
      notes: { reason }
    });
    await payment.update({ status: 'refunded' });
    return { refunded: true, mode: 'razorpay', refundId: refund.id };
  }

  return { refunded: false, mode: 'unsupported' };
}
