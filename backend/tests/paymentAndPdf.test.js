import crypto from 'crypto';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { Order, Payment, sequelize } from '../src/models/mysql/index.js';
import { Product } from '../src/models/mongo/Product.js';
import {
  confirmPaidOrderAndDeductStock,
  verifySandboxPayment
} from '../src/controllers/paymentController.js';
import { sendOrderConfirmationEmail } from '../src/services/emailService.js';
import {
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature
} from '../src/services/paymentService.js';
import { generateOrderReportPdf } from '../src/services/pdfService.js';

describe('Payments & PDF Order Report Generation', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
  it('verifies Razorpay payment HMAC-SHA256 signatures accurately', () => {
    const secret = 'rzp_test_secret_12345';
    const orderId = 'order_PB12345';
    const paymentId = 'pay_PB98765';
    const validSignature = crypto
      .createHmac('sha256', secret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    expect(
      verifyRazorpayPaymentSignature({
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: validSignature,
        secretOverride: secret
      })
    ).toBe(true);

    expect(
      verifyRazorpayPaymentSignature({
        razorpayOrderId: orderId,
        razorpayPaymentId: 'pay_TAMPERED',
        razorpaySignature: validSignature,
        secretOverride: secret
      })
    ).toBe(false);
  });

  it('verifies Razorpay webhook HMAC-SHA256 payload signatures', () => {
    const webhookSecret = 'whsec_test_abc';
    const rawBody = JSON.stringify({ event: 'payment.captured', payload: { id: 'pay_1' } });
    const sig = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');

    expect(
      verifyRazorpayWebhookSignature({
        rawBody,
        signature: sig,
        secretOverride: webhookSecret
      })
    ).toBe(true);

    expect(
      verifyRazorpayWebhookSignature({
        rawBody: '{"event":"tampered"}',
        signature: sig,
        secretOverride: webhookSecret
      })
    ).toBe(false);
  });

  it('generates a valid multi-line PDF Order Report buffer containing invoice metadata', async () => {
    const pdfBuffer = await generateOrderReportPdf({
      order: {
        orderNumber: 'PB-20261215-AABBCC',
        invoiceNumber: 'INV-PB-20261215-AABBCC',
        createdAt: new Date(),
        status: 'Confirmed',
        paymentStatus: 'Paid',
        customerNameSnapshot: 'Apex Auto Garage',
        shopNameSnapshot: 'Apex Auto Garage',
        gstinSnapshot: '06AABCA1234F1Z5',
        subtotal: 3450,
        taxTotal: 966,
        shippingFee: 0,
        grandTotal: 4416
      },
      items: [
        {
          productMongoId: '507f1f77bcf86cd799439011',
          sku: 'PB-BRK-001',
          partName: 'Brembo Prime Ceramic Front Brake Pad Set',
          quantity: 1,
          unitPrice: 3450,
          taxRate: 28,
          taxAmount: 966,
          lineTotal: 4416,
          metadataSnapshot: {
            brand: 'Brembo',
            oemNumber: '04465-0K240',
            technicalSpecs: [{ key: 'Material', value: 'Ceramic' }],
            compatibleVehicles: [{ make: 'Toyota', model: 'Innova Crysta', yearFrom: 2016, yearTo: 2024 }]
          }
        }
      ],
      payment: {
        provider: 'razorpay',
        providerOrderId: 'order_123',
        providerPaymentId: 'pay_456',
        paymentMethod: 'upi'
      },
      customerMobile: '+919876543210',
      deliveryAddress: 'Plot 42, Industrial Auto Market, Gurugram'
    });

    expect(Buffer.isBuffer(pdfBuffer)).toBe(true);
    expect(pdfBuffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');
    expect(pdfBuffer.length).toBeGreaterThan(1500);
  });

  it('blocks verifySandboxPayment from confirming non-sandbox live Razorpay/Stripe orders', async () => {
    vi.spyOn(Payment, 'findOne').mockResolvedValueOnce({
      id: 99,
      orderId: 50,
      userId: 7,
      provider: 'razorpay',
      providerOrderId: 'order_LIVE_RAZORPAY_123'
    });

    const req = {
      user: { id: 7 },
      body: { orderId: 50, paymentMethod: 'upi' }
    };
    const res = {
      statusCode: 200,
      body: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(payload) {
        this.body = payload;
        return this;
      }
    };

    await verifySandboxPayment(req, res, vi.fn());
    expect(res.statusCode).toBe(403);
    expect(res.body.message).toContain('Live gateway orders cannot be confirmed via sandbox endpoint');
  });

  it('rejects partial payment amounts and leaves order unconfirmed', async () => {
    vi.spyOn(sequelize, 'transaction').mockImplementation(async (cb) => cb({ LOCK: { UPDATE: 'UPDATE' } }));
    vi.spyOn(Order, 'findByPk').mockResolvedValueOnce({
      id: 10,
      status: 'Pending',
      paymentStatus: 'Pending',
      grandTotal: 1000,
      currency: 'INR',
      items: []
    });

    await expect(
      confirmPaidOrderAndDeductStock({
        orderId: 10,
        paymentRecord: null,
        providerPaymentId: 'pay_partial',
        verifiedVia: 'callback',
        paidAmountPaise: 50000, // INR 500 instead of INR 1000 (100000 paise)
        paidCurrency: 'INR'
      })
    ).rejects.toThrow('Partial or mismatched payment amount');
  });

  it('rejects order confirmation if Admin changed item price after checkout initiation', async () => {
    vi.spyOn(sequelize, 'transaction').mockImplementation(async (cb) => cb({ LOCK: { UPDATE: 'UPDATE' } }));
    vi.spyOn(Order, 'findByPk').mockResolvedValueOnce({
      id: 11,
      status: 'Pending',
      paymentStatus: 'Pending',
      grandTotal: 1180,
      currency: 'INR',
      items: [{ productMongoId: '507f1f77bcf86cd799439011', partName: 'Oil Filter', unitPrice: 1000 }]
    });
    vi.spyOn(Product, 'find').mockResolvedValueOnce([
      { _id: '507f1f77bcf86cd799439011', isActive: true, price: 1250 }
    ]);

    await expect(
      confirmPaidOrderAndDeductStock({
        orderId: 11,
        paymentRecord: null,
        providerPaymentId: 'pay_stale',
        verifiedVia: 'callback',
        paidAmountPaise: 118000,
        paidCurrency: 'INR'
      })
    ).rejects.toThrow('Price for Oil Filter was updated by Admin');
  });

  it('builds user order confirmation email containing product metadata, amount paid, txn ID & PDF', async () => {
    const mailInfo = await sendOrderConfirmationEmail({
      userEmail: 'buyer@gmail.com',
      order: {
        orderNumber: 'PB-20261217-TEST01',
        invoiceNumber: 'INV-PB-20261217-TEST01',
        customerNameSnapshot: 'Apex Auto Garage',
        paymentStatus: 'Paid',
        subtotal: 1000,
        taxTotal: 180,
        shippingFee: 99,
        grandTotal: 1279,
        currency: 'INR',
        confirmedAt: new Date()
      },
      items: [
        {
          productMongoId: '507f1f77bcf86cd799439011',
          sku: 'PB-FLT-002',
          partName: 'Bosch Oil Filter',
          oemNumber: '16510-M79F00',
          quantity: 1,
          unitPrice: 1000,
          taxRate: 18,
          taxAmount: 180,
          lineTotal: 1180,
          metadataSnapshot: {
            brand: 'Bosch',
            technicalSpecs: [{ key: 'Thread', value: '3/4-16 UNF' }],
            compatibleVehicles: [{ make: 'Maruti Suzuki', model: 'Swift', yearFrom: 2018, yearTo: 2025 }]
          }
        }
      ],
      payment: {
        provider: 'razorpay',
        providerPaymentId: 'pay_998877',
        paymentMethod: 'upi'
      },
      deliveryAddress: 'Plot 42, Auto Market, Gurugram',
      pdfBuffer: Buffer.from('%PDF-1.4 dummy')
    });

    const parsed = JSON.parse(mailInfo.message);
    expect(parsed.to[0].address).toBe('buyer@gmail.com');
    expect(parsed.subject).toContain('INR 1279.00 Paid');
    expect(parsed.html).toContain('Bosch Oil Filter');
    expect(parsed.html).toContain('pay_998877');
    expect(parsed.html).toContain('INR 1279.00');
    expect(parsed.attachments).toHaveLength(1);
    expect(parsed.attachments[0].filename).toBe('PB-20261217-TEST01-Order-Report.pdf');
  });
});
