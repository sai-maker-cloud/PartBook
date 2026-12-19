import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

let cachedTransporter = null;
let cachedPortMode = '465';

function isCustomSmtpConfigured() {
  return Boolean(env.email.smtpHost && env.email.smtpUser && env.email.smtpPass);
}

export function isGmailSmtpConfigured() {
  return Boolean(
    isCustomSmtpConfigured() || (env.email.gmailUser && env.email.gmailAppPassword)
  );
}

function createSmtpTransporter(portMode = '465') {
  if (isCustomSmtpConfigured()) {
    const port = Number(env.email.smtpPort || 587);
    const secure = Boolean(env.email.smtpSecure || port === 465);
    return nodemailer.createTransport({
      host: env.email.smtpHost,
      port,
      secure,
      requireTLS: !secure,
      family: 4,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
      auth: {
        user: env.email.smtpUser,
        pass: env.email.smtpPass
      }
    });
  }

  const useStartTls = portMode === '587';
  return nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: useStartTls ? 587 : 465,
    secure: !useStartTls,
    requireTLS: useStartTls,
    family: 4,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    auth: {
      user: env.email.gmailUser,
      pass: env.email.gmailAppPassword
    }
  });
}

function getTransporter(portMode = cachedPortMode) {
  if (cachedTransporter && cachedPortMode === portMode) return cachedTransporter;

  if (isGmailSmtpConfigured()) {
    cachedPortMode = portMode;
    cachedTransporter = createSmtpTransporter(portMode);
  } else {
    cachedPortMode = 'sandbox';
    cachedTransporter = nodemailer.createTransport({
      jsonTransport: true
    });
  }
  return cachedTransporter;
}

function isRetryableNetworkError(err) {
  const code = String(err?.code || '').toUpperCase();
  return ['ETIMEDOUT', 'ECONNREFUSED', 'ESOCKET', 'ENETUNREACH', 'EHOSTUNREACH', 'ECONNRESET'].includes(
    code
  );
}

export async function verifyEmailTransport() {
  if (!isGmailSmtpConfigured()) {
    console.info(
      '[Partbook Email] Running in Sandbox mode (configure SMTP_* or GMAIL_USER + GMAIL_APP_PASSWORD in backend/.env).'
    );
    return { configured: false, verified: false, mode: 'sandbox' };
  }

  if (isCustomSmtpConfigured()) {
    try {
      await getTransporter('custom').verify();
      console.info(
        `[Partbook Email] Custom SMTP (${env.email.smtpHost}:${env.email.smtpPort}) verified and ready.`
      );
      return {
        configured: true,
        verified: true,
        mode: 'smtp',
        host: env.email.smtpHost,
        port: env.email.smtpPort
      };
    } catch (err) {
      cachedTransporter = null;
      console.error('[Partbook Email Warning] Custom SMTP verification failed:', err.message);
      return { configured: true, verified: false, mode: 'smtp', error: err.message };
    }
  }

  try {
    await getTransporter('465').verify();
    console.info('[Partbook Email] Gmail SMTP (port 465) verified and ready.');
    return { configured: true, verified: true, mode: 'smtp', port: 465 };
  } catch (err) {
    if (isRetryableNetworkError(err)) {
      try {
        cachedTransporter = null;
        await getTransporter('587').verify();
        console.info('[Partbook Email] Gmail SMTP (port 587 STARTTLS) verified and ready.');
        return { configured: true, verified: true, mode: 'smtp', port: 587 };
      } catch (fallbackErr) {
        cachedTransporter = null;
        console.error('[Partbook Email Warning] Gmail SMTP verification failed:', fallbackErr.message);
        return { configured: true, verified: false, mode: 'smtp', error: fallbackErr.message };
      }
    }
    cachedTransporter = null;
    console.error('[Partbook Email Warning] Gmail SMTP verification failed:', err.message);
    return { configured: true, verified: false, mode: 'smtp', error: err.message };
  }
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function parseMetadataSnapshot(raw) {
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

function isPublicHttpsUrl(url) {
  return typeof url === 'string' && /^https:\/\//i.test(url.trim());
}

function htmlToPlainText(html) {
  return String(html || '')
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<head[^>]*>[\s\S]*?<\/head>/gi, ' ')
    .replace(/<tr[^>]*>/gi, '\n')
    .replace(/<\/(p|div|h1|h2|h3|table|li)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<th[^>]*>([\s\S]*?)<\/th>/gi, '$1: ')
    .replace(/<td[^>]*>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&bull;/g, '-')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function wrapMonochromeTemplate({ title, subtitle, bodyHtml, ctaLabel, ctaUrl }) {
  const showCta = Boolean(ctaLabel && isPublicHttpsUrl(ctaUrl));
  return `<!DOCTYPE html>
<html>
  <body style="margin:0;padding:16px;background-color:#FFFFFF;font-family:Arial,Helvetica,sans-serif;color:#111111;font-size:14px;line-height:1.6;">
    <div style="max-width:620px;margin:0 auto;border:1px solid #E5E5E5;padding:24px;">
      <div style="border-bottom:2px solid #000000;padding-bottom:12px;margin-bottom:18px;">
        <div style="font-size:18px;font-weight:700;letter-spacing:0.06em;color:#000000;">PARTBOOK</div>
        <div style="font-size:12px;color:#525252;margin-top:2px;">${subtitle}</div>
      </div>
      <h2 style="font-size:17px;font-weight:700;color:#000000;margin:0 0 12px;">${title}</h2>
      ${bodyHtml}
      ${
        showCta
          ? `<p style="margin-top:18px;"><a href="${ctaUrl}" style="display:inline-block;background:#000000;color:#FFFFFF;text-decoration:none;padding:10px 18px;font-size:13px;font-weight:600;">${ctaLabel}</a></p>`
          : ''
      }
      <p style="margin-top:22px;padding-top:12px;border-top:1px solid #E5E5E5;font-size:12px;color:#525252;">
        Partbook Store - Reply directly to this email if you need any assistance with your order.
      </p>
    </div>
  </body>
</html>`;
}

async function sendMail({ to, subject, html, text = '', attachments = [] }) {
  if (!to || !String(to).includes('@')) {
    throw new Error(`Invalid recipient email address: ${to || 'empty'}`);
  }

  const smtpConfigured = isGmailSmtpConfigured();
  const senderEmail = env.email.fromAddress || env.email.gmailUser;
  const senderName = env.email.fromName || 'Partbook';
  const fromAddress = senderEmail
    ? `"${senderName}" <${senderEmail}>`
    : '"Partbook" <no-reply@partbook.local>';
  const plainText = (text && text.trim()) || htmlToPlainText(html);

  const normalizedAttachments = (attachments || [])
    .filter((att) => att && att.content)
    .map((att) => ({
      ...att,
      content: Buffer.isBuffer(att.content) ? att.content : Buffer.from(att.content),
      contentDisposition: att.contentDisposition || 'attachment'
    }));

  const mailOptions = {
    from: fromAddress,
    ...(senderEmail ? { replyTo: senderEmail } : {}),
    to,
    subject,
    text: plainText,
    html,
    attachments: normalizedAttachments
  };

  let info;
  try {
    info = await getTransporter(isCustomSmtpConfigured() ? 'custom' : cachedPortMode).sendMail(mailOptions);
  } catch (err) {
    cachedTransporter = null;
    if (smtpConfigured && !isCustomSmtpConfigured() && isRetryableNetworkError(err)) {
      const altPort = cachedPortMode === '465' ? '587' : '465';
      try {
        info = await getTransporter(altPort).sendMail(mailOptions);
      } catch (retryErr) {
        cachedTransporter = null;
        console.error(`[Partbook Email Error] To: ${to} | Subject: ${subject} | ${retryErr.message}`);
        throw retryErr;
      }
    } else {
      console.error(`[Partbook Email Error] To: ${to} | Subject: ${subject} | ${err.message}`);
      throw err;
    }
  }

  if (!smtpConfigured) {
    console.info(`[Partbook Email Sandbox] To: ${to} | Subject: ${subject}`);
  } else {
    console.info(`[Partbook Email Sent] To: ${to} | Subject: ${subject} | MessageId: ${info.messageId}`);
  }

  info.deliveryMode = smtpConfigured ? 'smtp' : 'sandbox';
  info.deliverySent = true;
  info.recipient = to;
  return info;
}

function buildItemsTableHtml(items = []) {
  const rows = items
    .map((item) => {
      const meta = parseMetadataSnapshot(item.metadataSnapshot);
      const specsText = Array.isArray(meta.technicalSpecs) && meta.technicalSpecs.length > 0
        ? meta.technicalSpecs.slice(0, 3).map((s) => `${s.key}: ${s.value}`).join(', ')
        : '';
      const vehText = Array.isArray(meta.compatibleVehicles) && meta.compatibleVehicles.length > 0
        ? meta.compatibleVehicles.slice(0, 2).map((v) => `${v.make} ${v.model} (${v.yearFrom}-${v.yearTo})`).join('; ')
        : '';
      const oemCode = item.oemNumber || meta.oemNumber || 'N/A';

      return `
      <tr>
        <td>
          <strong>${escapeHtml(item.partName)}</strong><br/>
          <span style="color:#525252;font-size:12px;">Brand: ${escapeHtml(meta.brand || 'OEM')} | ID: ${escapeHtml(item.productMongoId)} | SKU: ${escapeHtml(item.sku)} | OEM: ${escapeHtml(oemCode)}</span>
          ${specsText ? `<br/><span style="color:#525252;font-size:11px;">Specs: ${escapeHtml(specsText)}</span>` : ''}
          ${vehText ? `<br/><span style="color:#525252;font-size:11px;">Fits: ${escapeHtml(vehText)}</span>` : ''}
        </td>
        <td>${Number(item.quantity || 0)}</td>
        <td>INR ${Number(item.unitPrice || 0).toFixed(2)}</td>
        <td>${Number(item.taxRate || 0).toFixed(0)}% (INR ${Number(item.taxAmount || 0).toFixed(2)})</td>
        <td><strong>INR ${Number(item.lineTotal || 0).toFixed(2)}</strong></td>
      </tr>`;
    })
    .join('');

  return `
    <table>
      <thead>
        <tr>
          <th>Part &amp; Metadata</th>
          <th>Qty</th>
          <th>Unit</th>
          <th>GST</th>
          <th>Total</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>`;
}

export async function sendOrderConfirmationEmail({
  userEmail,
  order,
  items,
  payment = null,
  deliveryAddress,
  pdfBuffer
}) {
  const html = wrapMonochromeTemplate({
    title: `Order Confirmed — ${escapeHtml(order.orderNumber)}`,
    subtitle: 'ORDER CONFIRMATION & PAYMENT RECEIPT',
    bodyHtml: `
      <p>Hello <strong>${escapeHtml(order.customerNameSnapshot || 'Customer')}</strong>,</p>
      <p>Thank you for your purchase. Full payment has been verified and your order <strong>${escapeHtml(order.orderNumber)}</strong> (Invoice <strong>${escapeHtml(order.invoiceNumber)}</strong>) is now confirmed.</p>
      <table>
        <tbody>
          <tr><th>Amount Paid</th><td><strong>INR ${Number(order.grandTotal).toFixed(2)} (${escapeHtml(order.currency || 'INR')})</strong></td></tr>
          <tr><th>Payment Status</th><td><strong>${escapeHtml(order.paymentStatus || 'Paid')}</strong></td></tr>
          <tr><th>Payment Transaction ID</th><td style="font-family:monospace;">${escapeHtml(payment?.providerPaymentId || payment?.providerOrderId || 'Verified')}</td></tr>
          <tr><th>Payment Method</th><td>${escapeHtml((payment?.provider || 'Online').toUpperCase())} (${escapeHtml(payment?.paymentMethod || 'Online')})</td></tr>
          <tr><th>Order Timestamp</th><td>${new Date(order.confirmedAt || order.createdAt || Date.now()).toUTCString()}</td></tr>
          <tr><th>Delivery Address</th><td>${escapeHtml(deliveryAddress || 'Registered Address')}</td></tr>
        </tbody>
      </table>
      ${buildItemsTableHtml(items)}
      <p><strong>Subtotal:</strong> INR ${Number(order.subtotal).toFixed(2)} &nbsp;|&nbsp; <strong>GST:</strong> INR ${Number(order.taxTotal).toFixed(2)} &nbsp;|&nbsp; <strong>Shipping:</strong> INR ${Number(order.shippingFee).toFixed(2)}<br/>
      <strong>Total Amount Paid: INR ${Number(order.grandTotal).toFixed(2)}</strong></p>
      <p>Your structured Order Report &amp; Tax Invoice PDF is attached to this email.</p>`,
    ctaLabel: 'Track Order in Partbook',
    ctaUrl: `${env.cors.userFrontendUrl}/dashboard`
  });

  return sendMail({
    to: userEmail,
    subject: `Partbook Order Confirmed (${order.orderNumber}) - INR ${Number(order.grandTotal).toFixed(2)} Paid`,
    html,
    attachments: pdfBuffer
      ? [
          {
            filename: `${order.orderNumber}-Order-Report.pdf`,
            content: pdfBuffer,
            contentType: 'application/pdf',
            contentDisposition: 'attachment'
          }
        ]
      : []
  });
}

export async function sendOrderShippedEmail({ userEmail, order }) {
  const html = wrapMonochromeTemplate({
    title: `Order Shipped — ${order.orderNumber}`,
    subtitle: 'DISPATCH & TRACKING UPDATE',
    bodyHtml: `
      <p>Hello <strong>${order.customerNameSnapshot}</strong>,</p>
      <p>Your order <strong>${order.orderNumber}</strong> has been packed and dispatched.</p>
      <table>
        <tbody>
          <tr><th>Courier Partner</th><td>${order.courierName || 'Partbook Express Logistics'}</td></tr>
          <tr><th>Tracking Number</th><td><strong>${order.trackingNumber || 'Assigned at Hub'}</strong></td></tr>
          <tr><th>Dispatched At</th><td>${new Date(order.shippedAt || Date.now()).toUTCString()}</td></tr>
        </tbody>
      </table>`,
    ctaLabel: 'Track Shipment',
    ctaUrl: `${env.cors.userFrontendUrl}/dashboard`
  });

  return sendMail({
    to: userEmail,
    subject: `[Partbook] Order Shipped (${order.orderNumber})`,
    html
  });
}

export async function sendOrderCompletedEmail({ userEmail, order, items, pdfBuffer }) {
  const html = wrapMonochromeTemplate({
    title: `Order Delivered & Completed — ${order.orderNumber}`,
    subtitle: 'DELIVERY COMPLETION & FINAL INVOICE',
    bodyHtml: `
      <p>Hello <strong>${order.customerNameSnapshot}</strong>,</p>
      <p>Your order <strong>${order.orderNumber}</strong> has been marked <strong>Completed / Delivered</strong>.</p>
      ${buildItemsTableHtml(items)}
      <p>Your final Order Report / Tax Invoice PDF is attached. Need to report a damaged or incorrect part? You can raise a Return or Replacement ticket within <strong>7 days</strong> of delivery.</p>`,
    ctaLabel: 'View Order / Raise Return Ticket',
    ctaUrl: `${env.cors.userFrontendUrl}/dashboard`
  });

  return sendMail({
    to: userEmail,
    subject: `[Partbook] Order Completed (${order.orderNumber})`,
    html,
    attachments: pdfBuffer
      ? [
          {
            filename: `${order.invoiceNumber}-Tax-Invoice.pdf`,
            content: pdfBuffer,
            contentType: 'application/pdf'
          }
        ]
      : []
  });
}

export async function sendRequestedPartAvailableEmail({ userEmail, partRequest, product }) {
  const productUrl = product
    ? `${env.cors.userFrontendUrl}/parts/${product._id}`
    : env.cors.userFrontendUrl;

  const html = wrapMonochromeTemplate({
    title: `Requested Part Now Available — ${partRequest.partName}`,
    subtitle: 'CUSTOM PART SOURCING UPDATE',
    bodyHtml: `
      <p>Hello <strong>${partRequest.userName}</strong>,</p>
      <p>Good news! The automobile part you requested (<strong>${partRequest.requestNumber}</strong>) has been sourced and listed on Partbook.</p>
      <table>
        <tbody>
          <tr><th>Requested Part</th><td>${partRequest.partName}</td></tr>
          <tr><th>Vehicle</th><td>${partRequest.vehicleMake} ${partRequest.vehicleModel} (${partRequest.vehicleYear})</td></tr>
          ${product ? `<tr><th>Catalog Listing</th><td>${product.name} (SKU: ${product.sku}) — INR ${Number(product.price).toFixed(2)}</td></tr>` : ''}
          ${partRequest.adminNotes ? `<tr><th>Admin Note</th><td>${partRequest.adminNotes}</td></tr>` : ''}
        </tbody>
      </table>`,
    ctaLabel: 'View & Order Part',
    ctaUrl: productUrl
  });

  return sendMail({
    to: userEmail,
    subject: `[Partbook] Your Requested Part is Available (${partRequest.partName})`,
    html
  });
}

export async function sendAdminNewOrderEmail({
  order,
  items,
  customerMobile,
  deliveryAddress,
  remainingStockBySku
}) {
  const stockRows = items
    .map(
      (item) => `
      <tr>
        <td>${item.partName} (${item.sku})</td>
        <td>${item.quantity}</td>
        <td>INR ${Number(item.lineTotal).toFixed(2)}</td>
        <td><strong>${remainingStockBySku[item.sku] ?? 'N/A'}</strong></td>
      </tr>`
    )
    .join('');

  const html = wrapMonochromeTemplate({
    title: `New Confirmed Order — ${order.orderNumber}`,
    subtitle: 'ADMIN ORDER ALERT',
    bodyHtml: `
      <p>A new paid order has been placed on Partbook.</p>
      <table>
        <tbody>
          <tr><th>Customer</th><td>${order.customerNameSnapshot} (${order.customerEmail})</td></tr>
          <tr><th>Verified Mobile</th><td>${customerMobile}</td></tr>
          <tr><th>Delivery Address</th><td>${deliveryAddress}</td></tr>
          <tr><th>Grand Total Paid</th><td><strong>INR ${Number(order.grandTotal).toFixed(2)}</strong></td></tr>
        </tbody>
      </table>
      <table>
        <thead>
          <tr><th>Part (SKU)</th><th>Ordered Qty</th><th>Line Total</th><th>Remaining Stock</th></tr>
        </thead>
        <tbody>${stockRows}</tbody>
      </table>`,
    ctaLabel: 'Open Admin Orders',
    ctaUrl: `${env.cors.adminFrontendUrl}/orders`
  });

  return sendMail({
    to: env.email.adminNotificationEmail,
    subject: `[Partbook Admin] New Order ${order.orderNumber} — INR ${Number(order.grandTotal).toFixed(2)}`,
    html
  });
}

export async function sendAdminPartRequestEmail({ partRequest }) {
  const html = wrapMonochromeTemplate({
    title: `Unavailable Part Request — ${partRequest.partName}`,
    subtitle: 'ADMIN CUSTOM PART REQUEST ALERT',
    bodyHtml: `
      <p>A customer requested a part not currently listed on Partbook.</p>
      <table>
        <tbody>
          <tr><th>Request #</th><td>${partRequest.requestNumber}</td></tr>
          <tr><th>Customer</th><td>${partRequest.userName} (${partRequest.userEmail})</td></tr>
          <tr><th>Part Name</th><td><strong>${partRequest.partName}</strong></td></tr>
          <tr><th>Vehicle</th><td>${partRequest.vehicleMake} ${partRequest.vehicleModel} (${partRequest.vehicleYear})</td></tr>
          <tr><th>OEM Number</th><td>${partRequest.oemNumber || 'Not provided'}</td></tr>
          <tr><th>Required Qty</th><td>${partRequest.requiredQuantity}</td></tr>
          <tr><th>Description</th><td>${partRequest.description}</td></tr>
          ${partRequest.referenceImage?.url ? `<tr><th>Reference Photo</th><td><a href="${partRequest.referenceImage.url}">${partRequest.referenceImage.url}</a></td></tr>` : ''}
        </tbody>
      </table>`,
    ctaLabel: 'Review Request in Admin Panel',
    ctaUrl: `${env.cors.adminFrontendUrl}/part-requests`
  });

  return sendMail({
    to: env.email.adminNotificationEmail,
    subject: `[Partbook Admin] Custom Part Request: ${partRequest.partName}`,
    html
  });
}

export async function sendAdminLowStockEmail({ products }) {
  if (!products || products.length === 0) return null;

  const rows = products
    .map(
      (p) => `
      <tr>
        <td>${p.name}</td>
        <td>${p.sku}</td>
        <td><strong>${p.stock}</strong></td>
        <td>${p.lowStockThreshold || 5}</td>
      </tr>`
    )
    .join('');

  const html = wrapMonochromeTemplate({
    title: 'Low Stock Alert — Immediate Restock Recommended',
    subtitle: 'ADMIN INVENTORY THRESHOLD ALERT',
    bodyHtml: `
      <p>The following automobile parts dropped below their minimum stock threshold after recent order deductions:</p>
      <table>
        <thead>
          <tr><th>Part Name</th><th>SKU</th><th>Remaining Stock</th><th>Threshold</th></tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>`,
    ctaLabel: 'Restock Inventory Now',
    ctaUrl: `${env.cors.adminFrontendUrl}/inventory`
  });

  return sendMail({
    to: env.email.adminNotificationEmail,
    subject: `[Partbook Admin] Low Stock Warning (${products.length} item${products.length > 1 ? 's' : ''})`,
    html
  });
}

export async function sendVerificationOtpEmail({
  userEmail,
  userName = 'Customer',
  otp,
  purpose = 'registration'
}) {
  const purposeLabelMap = {
    registration: 'account registration',
    google_onboarding: 'profile setup',
    mobile_update: 'account verification',
    login_2fa: 'sign-in verification'
  };
  const purposeLabel = purposeLabelMap[purpose] || 'account verification';

  const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:#111111;font-size:14px;line-height:1.6;max-width:520px;">
  <p>Hi ${escapeHtml(userName)},</p>
  <p>Use this 6-digit code to finish your Partbook ${escapeHtml(purposeLabel)}:</p>
  <p style="font-size:24px;font-weight:700;letter-spacing:6px;margin:16px 0;color:#000000;">${escapeHtml(otp)}</p>
  <p>This code expires in 5 minutes and allows up to 3 attempts.</p>
  <p style="color:#525252;font-size:13px;">If you did not sign up on Partbook, you can ignore this email.</p>
  <p style="color:#525252;font-size:13px;">— Partbook</p>
</div>`;

  const plainText = [
    `Hi ${userName},`,
    '',
    `Use this 6-digit code to finish your Partbook ${purposeLabel}: ${otp}`,
    '',
    'This code expires in 5 minutes and allows up to 3 attempts.',
    'If you did not sign up on Partbook, you can ignore this email.',
    '',
    '— Partbook'
  ].join('\n');

  return sendMail({
    to: userEmail,
    subject: `Partbook verification code: ${otp}`,
    text: plainText,
    html
  });
}

export async function sendPasswordResetOtpEmail({ userEmail, userName, otp }) {
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:#111111;font-size:14px;line-height:1.6;max-width:520px;">
  <p>Hi ${escapeHtml(userName || 'Customer')},</p>
  <p>Use this 6-digit code to reset your Partbook password:</p>
  <p style="font-size:24px;font-weight:700;letter-spacing:6px;margin:16px 0;color:#000000;">${escapeHtml(otp)}</p>
  <p>This code expires in 5 minutes.</p>
  <p style="color:#525252;font-size:13px;">If you did not request a password reset, you can ignore this email.</p>
  <p style="color:#525252;font-size:13px;">— Partbook</p>
</div>`;

  return sendMail({
    to: userEmail,
    subject: `Partbook password reset code: ${otp}`,
    text: `Hi ${userName || 'Customer'},\n\nUse this 6-digit code to reset your Partbook password: ${otp}\n\nThis code expires in 5 minutes.\n\n— Partbook`,
    html
  });
}
