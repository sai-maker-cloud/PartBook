import crypto from 'crypto';
import Razorpay from 'razorpay';
import Stripe from 'stripe';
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

export function getStripeClient() {
  if (!isConfiguredSecret(env.payments.stripeSecretKey)) {
    return null;
  }
  return new Stripe(env.payments.stripeSecretKey);
}

export async function createPaymentIntent({ provider, amountInr, orderNumber, userEmail }) {
  const amountPaise = Math.round(Number(amountInr) * 100);

  if (provider === 'razorpay') {
    const client = getRazorpayClient();
    if (client) {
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
        keyId: env.payments.razorpayKeyId,
        sandbox: false
      };
    }

    if (!env.payments.allowSandboxPayments) {
      throw new Error('Razorpay credentials are not configured');
    }

    return {
      provider: 'razorpay',
      providerOrderId: `order_rzp_sbx_${orderNumber}`,
      amount: amountPaise,
      currency: 'INR',
      keyId: env.payments.razorpayKeyId || 'rzp_test_sandbox',
      sandbox: true
    };
  }

  if (provider === 'stripe') {
    const stripe = getStripeClient();
    if (stripe) {
      const intent = await stripe.paymentIntents.create({
        amount: amountPaise,
        currency: 'inr',
        receipt_email: userEmail,
        metadata: { orderNumber },
        automatic_payment_methods: { enabled: true }
      });
      return {
        provider: 'stripe',
        providerOrderId: intent.id,
        clientSecret: intent.client_secret,
        amount: amountPaise,
        currency: 'INR',
        sandbox: false
      };
    }

    if (!env.payments.allowSandboxPayments) {
      throw new Error('Stripe credentials are not configured');
    }

    return {
      provider: 'stripe',
      providerOrderId: `pi_sbx_${orderNumber}`,
      clientSecret: `pi_sbx_secret_${orderNumber}`,
      amount: amountPaise,
      currency: 'INR',
      sandbox: true
    };
  }

  if (provider === 'cod') {
    return {
      provider: 'cod',
      providerOrderId: `cod_ord_${orderNumber}`,
      amount: amountPaise,
      currency: 'INR',
      sandbox: false
    };
  }

  if (provider === 'sandbox') {
    if (!env.payments.allowSandboxPayments) {
      throw new Error('Sandbox payment mode is disabled in production');
    }
    return {
      provider: 'sandbox',
      providerOrderId: `sbx_ord_${orderNumber}`,
      amount: amountPaise,
      currency: 'INR',
      sandbox: true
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

export function verifyStripeWebhookSignature({ rawBody, signature }) {
  const stripe = getStripeClient();
  if (!stripe || !env.payments.stripeWebhookSecret) {
    throw new Error('Stripe webhook verification is not configured');
  }
  return stripe.webhooks.constructEvent(rawBody, signature, env.payments.stripeWebhookSecret);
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

export async function verifyStripePaymentIntent(paymentIntentId) {
  const stripe = getStripeClient();
  if (!stripe) {
    throw new Error('Stripe client is not configured');
  }
  const intent = await stripe.paymentIntents.retrieve(paymentIntentId);
  return {
    succeeded: intent.status === 'succeeded',
    status: intent.status,
    amountReceivedPaise: Number(intent.amount_received),
    currency: String(intent.currency || '').toUpperCase(),
    paymentMethod: intent.payment_method_types?.[0] || 'card',
    raw: intent
  };
}

export async function issueGatewayRefund({ payment, reason = 'requested_by_customer' }) {
  if (!payment || payment.status !== 'captured') {
    return { refunded: false, mode: 'none' };
  }
  if (payment.provider === 'cod') {
    if (payment.status !== 'captured') {
      return { refunded: false, mode: 'cod_not_collected' };
    }
    await payment.update({ status: 'refunded' });
    return { refunded: true, mode: 'cod_manual', refundId: `rfnd_cod_${payment.id}` };
  }

  if (payment.verifiedVia === 'sandbox' || payment.provider === 'sandbox') {
    await payment.update({ status: 'refunded' });
    return { refunded: true, mode: 'sandbox', refundId: `rfnd_sbx_${payment.id}` };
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

  if (payment.provider === 'stripe') {
    const stripe = getStripeClient();
    if (!stripe || !payment.providerOrderId) {
      throw new Error('Cannot issue Stripe refund: gateway client or PaymentIntent ID missing');
    }
    const refund = await stripe.refunds.create({
      payment_intent: payment.providerOrderId,
      reason: 'requested_by_customer'
    });
    await payment.update({ status: 'refunded' });
    return { refunded: true, mode: 'stripe', refundId: refund.id };
  }

  return { refunded: false, mode: 'unsupported' };
}
