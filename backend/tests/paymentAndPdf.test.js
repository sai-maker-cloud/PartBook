import crypto from 'crypto';
import { EventEmitter } from 'events';
import https from 'https';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { env } from '../src/config/env.js';
import { CartItem, Order, OtpVerification, Payment, User, sequelize } from '../src/models/mysql/index.js';
import { Product } from '../src/models/mongo/Product.js';
import {
  confirmCodOrder,
  confirmPaidOrderAndDeductStock,
  verifySandboxPayment
} from '../src/controllers/paymentController.js';
import { encryptPII } from '../src/services/cryptoService.js';
import * as emailService from '../src/services/emailService.js';
import {
  clearEmailTransportCache,
  sendOrderConfirmationEmail,
  sendVerificationOtpEmail,
  verifyEmailTransport
} from '../src/services/emailService.js';
import * as inventoryService from '../src/services/inventoryService.js';
import * as orderNotificationService from '../src/services/orderNotificationService.js';
import { dispatchConfirmedOrderNotifications } from '../src/services/orderNotificationService.js';
import { issueEmailOtp, verifyEmailOtp } from '../src/services/otpService.js';
import {
  createPaymentIntent,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature
} from '../src/services/paymentService.js';
import { generateOrderReportPdf } from '../src/services/pdfService.js';

describe('Payments & PDF Order Report Generation', () => {
  const originalEmailConfig = { ...env.email };

  beforeEach(() => {
    vi.restoreAllMocks();
    Object.assign(env.email, originalEmailConfig);
    clearEmailTransportCache();
  });

  afterEach(() => {
    Object.assign(env.email, originalEmailConfig);
    clearEmailTransportCache();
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
        customerNameSnapshot: 'Rajesh Sharma',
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
    expect(res.body.message).toContain('Live gateway or Cash on Delivery orders cannot be confirmed via sandbox endpoint');
  });

  it('supports Cash on Delivery intent creation, confirmation (keeping paymentStatus Pending), and rejects sandbox confirmation', async () => {
    const intent = await createPaymentIntent({
      provider: 'cod',
      amountInr: 1180,
      currency: 'INR',
      receipt: 'PB-COD-001',
      notes: {}
    });
    expect(intent.provider).toBe('cod');
    expect(intent.sandbox).toBe(false);
    expect(intent.providerOrderId).toMatch(/^cod_ord_/);

    // Block sandbox endpoint for COD
    vi.spyOn(Payment, 'findOne').mockResolvedValueOnce({
      id: 101,
      orderId: 61,
      userId: 7,
      provider: 'cod',
      providerOrderId: intent.providerOrderId
    });
    const sbxRes = {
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
    await verifySandboxPayment(
      { user: { id: 7 }, body: { orderId: 61, paymentMethod: 'upi' } },
      sbxRes,
      vi.fn()
    );
    expect(sbxRes.statusCode).toBe(403);

    // Confirm COD order cleanly
    const mockPayment = {
      id: 101,
      orderId: 61,
      userId: 7,
      provider: 'cod',
      update: vi.fn(async function update(patch) {
        Object.assign(this, patch);
        return this;
      }),
      reload: vi.fn(async function reload() {
        return this;
      })
    };
    const mockOrder = {
      id: 61,
      userId: 7,
      orderNumber: 'PB-20261220-COD01',
      invoiceNumber: 'INV-PB-20261220-COD01',
      customerEmail: 'buyer@gmail.com',
      status: 'Pending',
      paymentStatus: 'Pending',
      confirmedAt: null,
      grandTotal: 1180,
      items: [{ productMongoId: '507f1f77bcf86cd799439011', partName: 'Oil Filter', unitPrice: 1000, quantity: 1 }],
      update: vi.fn(async function update(patch) {
        Object.assign(this, patch);
        return this;
      }),
      reload: vi.fn(async function reload() {
        return this;
      })
    };

    vi.spyOn(Payment, 'findOne').mockResolvedValueOnce(mockPayment);
    vi.spyOn(sequelize, 'transaction').mockImplementationOnce(async (cb) => cb({ LOCK: { UPDATE: 'UPDATE' } }));
    vi.spyOn(Order, 'findByPk').mockResolvedValueOnce(mockOrder);
    vi.spyOn(Product, 'find').mockResolvedValueOnce([
      { _id: '507f1f77bcf86cd799439011', isActive: true, price: 1000 }
    ]);
    const stockSpy = vi
      .spyOn(inventoryService, 'deductOrderStock')
      .mockResolvedValueOnce({ deducted: [], lowStockProducts: [] });
    const cartSpy = vi.spyOn(CartItem, 'destroy').mockResolvedValueOnce(1);
    const notifSpy = vi
      .spyOn(orderNotificationService, 'dispatchConfirmedOrderNotifications')
      .mockResolvedValueOnce({ sent: true, mode: 'sandbox', recipient: 'buyer@gmail.com' });

    const codRes = {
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
    await confirmCodOrder(
      { user: { id: 7 }, body: { orderId: 61, clearCart: true } },
      codRes,
      vi.fn()
    );

    expect(codRes.statusCode).toBe(200);
    expect(codRes.body.paymentMethod).toBe('cod');
    expect(stockSpy).toHaveBeenCalledTimes(1);
    expect(cartSpy).toHaveBeenCalledWith({ where: { userId: 7 }, transaction: expect.anything() });
    expect(mockOrder.status).toBe('Confirmed');
    expect(mockOrder.paymentStatus).toBe('Pending');
    expect(mockPayment.status).toBe('created');
    expect(mockPayment.verifiedVia).toBe('cod');
    expect(notifSpy).toHaveBeenCalledTimes(1);
  });

  it('builds Cash on Delivery confirmation email and PDF invoice with Amount Due wording', async () => {
    const orderData = {
      orderNumber: 'PB-20261220-COD02',
      invoiceNumber: 'INV-PB-20261220-COD02',
      createdAt: new Date(),
      status: 'Confirmed',
      paymentStatus: 'Pending',
      customerNameSnapshot: 'Vikram Motors',
      subtotal: 1000,
      taxTotal: 180,
      shippingFee: 0,
      grandTotal: 1180,
      currency: 'INR',
      confirmedAt: new Date()
    };
    const paymentData = {
      provider: 'cod',
      providerOrderId: 'cod_ord_abc',
      providerPaymentId: 'COD-PB-20261220-COD02',
      paymentMethod: 'cod',
      status: 'created'
    };

    const pdfBuffer = await generateOrderReportPdf({
      order: orderData,
      items: [],
      payment: paymentData,
      customerMobile: '+919876543210',
      deliveryAddress: 'Plot 10, Auto Hub, Pune'
    });
    expect(Buffer.isBuffer(pdfBuffer)).toBe(true);
    expect(pdfBuffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');

    const mailInfo = await sendOrderConfirmationEmail({
      userEmail: 'vikram@gmail.com',
      order: orderData,
      items: [],
      payment: paymentData,
      deliveryAddress: 'Plot 10, Auto Hub, Pune',
      pdfBuffer
    });
    const parsed = JSON.parse(mailInfo.message);
    expect(parsed.subject).toContain('Cash on Delivery');
    expect(parsed.html).toContain('Amount Due on Delivery');
    expect(parsed.html).toContain('Pending (Cash on Delivery)');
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
        shippingFee: 0,
        grandTotal: 1180,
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
    expect(parsed.subject).toContain('INR 1180.00 Paid');
    expect(parsed.html).toContain('Bosch Oil Filter');
    expect(parsed.html).toContain('pay_998877');
    expect(parsed.html).toContain('INR 1180.00');
    expect(parsed.html).not.toContain('Shipping:');
    expect(parsed.attachments).toHaveLength(1);
    expect(parsed.attachments[0].filename).toBe('PB-20261217-TEST01-Order-Report.pdf');
  });

  it('dispatches confirmation email with generated PDF even when metadataSnapshot is JSON stringified', async () => {
    const mailSpy = vi.spyOn(emailService, 'sendOrderConfirmationEmail');
    const result = await dispatchConfirmedOrderNotifications({
      order: {
        id: 55,
        orderNumber: 'PB-20261218-PDF01',
        invoiceNumber: 'INV-PB-20261218-PDF01',
        customerNameSnapshot: 'Rajesh <Shop> & Co',
        customerEmail: 'rajesh@gmail.com',
        customerMobileEncrypted: encryptPII('+919876543210'),
        deliveryAddressEncrypted: encryptPII('42 MG Road, Gurugram'),
        paymentStatus: 'Paid',
        subtotal: 500,
        taxTotal: 90,
        shippingFee: 0,
        grandTotal: 590,
        currency: 'INR',
        confirmedAt: new Date(),
        items: [
          {
            productMongoId: '507f1f77bcf86cd799439011',
            sku: 'PB-SPK-001',
            partName: 'NGK Iridium Spark Plug',
            oemNumber: '12290-RB0-J01',
            quantity: 2,
            unitPrice: 250,
            taxRate: 18,
            taxAmount: 90,
            lineTotal: 590,
            metadataSnapshot: JSON.stringify({
              brand: 'NGK',
              technicalSpecs: [{ key: 'Gap', value: '1.1mm' }],
              compatibleVehicles: [{ make: 'Honda', model: 'City', yearFrom: 2016, yearTo: 2024 }]
            })
          }
        ]
      },
      payment: {
        provider: 'sandbox',
        providerPaymentId: 'pay_sbx_123456',
        paymentMethod: 'upi'
      },
      includeAdminAlerts: false
    });

    expect(result.mode).toBe('sandbox');
    expect(result.pdfAttached).toBe(true);
    expect(result.recipient).toBe('rajesh@gmail.com');
    expect(mailSpy).toHaveBeenCalledTimes(1);
    const callArg = mailSpy.mock.calls[0][0];
    expect(Buffer.isBuffer(callArg.pdfBuffer)).toBe(true);
    expect(callArg.pdfBuffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');
  });

  it('surfaces email delivery failure cleanly without swallowing SMTP rejection', async () => {
    vi.spyOn(emailService, 'sendOrderConfirmationEmail').mockRejectedValueOnce(
      new Error('Invalid login: 535-5.7.8 Username and Password not accepted')
    );

    const result = await dispatchConfirmedOrderNotifications({
      order: {
        id: 56,
        orderNumber: 'PB-20261218-ERR01',
        invoiceNumber: 'INV-PB-20261218-ERR01',
        customerNameSnapshot: 'Rajesh Sharma',
        customerEmail: 'rajesh@gmail.com',
        customerMobileEncrypted: encryptPII('+919876543210'),
        deliveryAddressEncrypted: encryptPII('42 MG Road, Gurugram'),
        paymentStatus: 'Paid',
        subtotal: 500,
        taxTotal: 90,
        shippingFee: 0,
        grandTotal: 590,
        currency: 'INR',
        items: []
      },
      includeAdminAlerts: false
    });

    expect(result.sent).toBe(false);
    expect(result.mode).toBe('failed');
    expect(result.pdfAttached).toBe(true);
    expect(result.error).toContain('535-5.7.8');
  });

  it('issues and verifies 6-digit verification OTP via Gmail Email OTP service', async () => {
    const mailSpy = vi.spyOn(emailService, 'sendVerificationOtpEmail');
    vi.spyOn(OtpVerification, 'update').mockResolvedValueOnce([0]);
    let savedRecord = null;
    vi.spyOn(OtpVerification, 'create').mockImplementationOnce(async (payload) => {
      savedRecord = {
        id: 77,
        ...payload,
        update: vi.fn(async () => {})
      };
      return savedRecord;
    });

    const issued = await issueEmailOtp({
      userId: 91,
      userEmail: 'rajesh@gmail.com',
      userName: 'Rajesh Sharma',
      mobileNumber: '+919876543210',
      purpose: 'registration'
    });

    expect(issued.maskedEmail).toBe('ra***@gmail.com');
    expect(issued.devOtpPreview).toBeUndefined();
    expect(mailSpy).toHaveBeenCalledTimes(1);
    const sentOtp = mailSpy.mock.calls[0][0].otp;
    expect(sentOtp).toMatch(/^\d{6}$/);

    const directMail = await sendVerificationOtpEmail({
      userEmail: 'rajesh@gmail.com',
      userName: 'Rajesh Sharma',
      otp: sentOtp,
      purpose: 'registration'
    });
    const parsed = JSON.parse(directMail.message);
    expect(parsed.to[0].address).toBe('rajesh@gmail.com');
    expect(parsed.subject).toContain(sentOtp);
    expect(parsed.text).toContain(sentOtp);
    expect(parsed.html).toContain(sentOtp);

    vi.spyOn(OtpVerification, 'findOne').mockResolvedValueOnce(savedRecord);
    const userUpdateSpy = vi.spyOn(User, 'update').mockResolvedValueOnce([1]);

    const verified = await verifyEmailOtp({
      userId: 91,
      otp: sentOtp,
      purpose: 'registration'
    });
    expect(verified.ok).toBe(true);
    expect(userUpdateSpy).toHaveBeenCalledWith({ isVerified: true }, { where: { id: 91 } });
  });

  it('sends emails and PDF attachments over HTTPS port 443 via Gmail REST API (Render Free friendly)', async () => {
    env.email.gmailUser = 'orderpartbook@gmail.com';
    env.email.fromAddress = 'orderpartbook@gmail.com';
    env.email.gmailApiClientId = 'test-client-id';
    env.email.gmailApiClientSecret = 'test-client-secret';
    env.email.gmailApiRefreshToken = 'test-refresh-token';

    const recordedCalls = [];
    vi.spyOn(https, 'request').mockImplementation((options, onResponse) => {
      const req = new EventEmitter();
      const chunks = [];
      req.setTimeout = () => {};
      req.destroy = (err) => req.emit('error', err);
      req.write = (chunk) => chunks.push(Buffer.from(chunk));
      req.end = () => {
        const bodyText = Buffer.concat(chunks).toString('utf8');
        const fullUrl = `https://${options.hostname}${options.path}`;
        recordedCalls.push({ url: fullUrl, options, body: bodyText });

        const res = new EventEmitter();
        if (fullUrl.includes('oauth2.googleapis.com/token')) {
          res.statusCode = 200;
          res.statusMessage = 'OK';
          onResponse(res);
          res.emit(
            'data',
            Buffer.from(JSON.stringify({ access_token: 'ya29.test_access_token', expires_in: 3600 }))
          );
          res.emit('end');
          return;
        }
        if (fullUrl.includes('gmail.googleapis.com/gmail/v1/users/me/messages/send')) {
          res.statusCode = 200;
          res.statusMessage = 'OK';
          onResponse(res);
          res.emit('data', Buffer.from(JSON.stringify({ id: 'gmail_msg_443_ok' })));
          res.emit('end');
          return;
        }
        req.emit('error', new Error(`Unexpected HTTPS URL: ${fullUrl}`));
      };
      return req;
    });

    const verified = await verifyEmailTransport();
    expect(verified.verified).toBe(true);
    expect(verified.mode).toBe('gmail_api');

    const sent = await sendOrderConfirmationEmail({
      userEmail: 'buyer@gmail.com',
      order: {
        orderNumber: 'PB-GMAIL-API-01',
        invoiceNumber: 'INV-PB-GMAIL-API-01',
        customerNameSnapshot: 'Rajesh Sharma',
        paymentStatus: 'Paid',
        subtotal: 500,
        taxTotal: 90,
        grandTotal: 590,
        currency: 'INR',
        confirmedAt: new Date()
      },
      items: [],
      payment: { provider: 'sandbox', providerPaymentId: 'pay_443', paymentMethod: 'upi' },
      deliveryAddress: '42 MG Road, Gurugram',
      pdfBuffer: Buffer.from('%PDF-1.4 dummy-invoice')
    });

    expect(sent.deliveryMode).toBe('gmail_api');
    expect(sent.deliverySent).toBe(true);
    expect(sent.messageId).toBe('gmail_msg_443_ok');
    expect(recordedCalls).toHaveLength(2);
    expect(recordedCalls[0].options.family).toBe(4);

    const sendCall = recordedCalls.find((c) => c.url.includes('messages/send'));
    const bodyJson = JSON.parse(sendCall.body);
    const decodedMime = Buffer.from(bodyJson.raw, 'base64url').toString('utf8');
    expect(decodedMime).toContain('To: buyer@gmail.com');
    expect(decodedMime).toContain('PB-GMAIL-API-01-Order-Report.pdf');
  });

  it('sends emails and base64 PDF attachments over HTTPS port 443 via Brevo HTTP API', async () => {
    env.email.brevoApiKey = 'xkeysib-test-key';
    env.email.fromAddress = 'orders@partbook.shop';
    env.email.fromName = 'Partbook';

    const recordedCalls = [];
    vi.spyOn(https, 'request').mockImplementation((options, onResponse) => {
      const req = new EventEmitter();
      const chunks = [];
      req.setTimeout = () => {};
      req.destroy = (err) => req.emit('error', err);
      req.write = (chunk) => chunks.push(Buffer.from(chunk));
      req.end = () => {
        const bodyText = Buffer.concat(chunks).toString('utf8');
        const fullUrl = `https://${options.hostname}${options.path}`;
        recordedCalls.push({ url: fullUrl, options, body: bodyText });

        const res = new EventEmitter();
        if (fullUrl.includes('/v3/account')) {
          res.statusCode = 200;
          res.statusMessage = 'OK';
          onResponse(res);
          res.emit('data', Buffer.from(JSON.stringify({ email: 'orders@partbook.shop' })));
          res.emit('end');
          return;
        }
        if (fullUrl.includes('/v3/smtp/email')) {
          res.statusCode = 201;
          res.statusMessage = 'Created';
          onResponse(res);
          res.emit('data', Buffer.from(JSON.stringify({ messageId: '<brevo_443_ok@brevo>' })));
          res.emit('end');
          return;
        }
        req.emit('error', new Error(`Unexpected HTTPS URL: ${fullUrl}`));
      };
      return req;
    });

    const verified = await verifyEmailTransport();
    expect(verified.verified).toBe(true);
    expect(verified.mode).toBe('brevo_api');

    const sent = await sendOrderConfirmationEmail({
      userEmail: 'buyer@gmail.com',
      order: {
        orderNumber: 'PB-BREVO-API-01',
        invoiceNumber: 'INV-PB-BREVO-API-01',
        customerNameSnapshot: 'Rajesh Sharma',
        paymentStatus: 'Paid',
        subtotal: 500,
        taxTotal: 90,
        grandTotal: 590,
        currency: 'INR',
        confirmedAt: new Date()
      },
      items: [],
      payment: { provider: 'sandbox', providerPaymentId: 'pay_brevo', paymentMethod: 'upi' },
      deliveryAddress: '42 MG Road, Gurugram',
      pdfBuffer: Buffer.from('%PDF-1.4 brevo-invoice')
    });

    expect(sent.deliveryMode).toBe('brevo_api');
    expect(sent.deliverySent).toBe(true);
    expect(sent.messageId).toBe('<brevo_443_ok@brevo>');

    const sendCall = recordedCalls.find((c) => c.url.includes('/v3/smtp/email'));
    expect(sendCall.options.family).toBe(4);
    const payload = JSON.parse(sendCall.body);
    expect(payload.sender.email).toBe('orders@partbook.shop');
    expect(payload.attachment[0].name).toBe('PB-BREVO-API-01-Order-Report.pdf');
    expect(Buffer.from(payload.attachment[0].content, 'base64').toString('utf8')).toBe(
      '%PDF-1.4 brevo-invoice'
    );
  });
});
