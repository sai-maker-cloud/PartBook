import https from 'https';
import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

let cachedTransporter = null;
let cachedPortMode = '465';
let cachedGmailToken = { accessToken: '', expiresAt: 0, cacheKey: '' };

export function clearEmailTransportCache() {
  cachedTransporter = null;
  cachedGmailToken = { accessToken: '', expiresAt: 0, cacheKey: '' };
}

export function isBrevoApiConfigured() {
  return Boolean(env.email.brevoApiKey);
}

export function isGmailApiConfigured() {
  return Boolean(
    env.email.gmailApiClientId && env.email.gmailApiClientSecret && env.email.gmailApiRefreshToken
  );
}

function isCustomSmtpConfigured() {
  return Boolean(env.email.smtpHost && env.email.smtpUser && env.email.smtpPass);
}

function isGmailAppPasswordSmtpConfigured() {
  return Boolean(env.email.gmailUser && env.email.gmailAppPassword);
}

export function getActiveEmailMode() {
  if (isBrevoApiConfigured()) return 'brevo_api';
  if (isGmailApiConfigured()) return 'gmail_api';
  if (isCustomSmtpConfigured() || isGmailAppPasswordSmtpConfigured()) return 'smtp';
  return 'sandbox';
}

export function isLiveDeliveryMode(mode) {
  return mode === 'brevo_api' || mode === 'gmail_api' || mode === 'smtp';
}

export function isGmailSmtpConfigured() {
  return getActiveEmailMode() !== 'sandbox';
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

  if (isCustomSmtpConfigured() || isGmailAppPasswordSmtpConfigured()) {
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

function httpsJsonRequest(urlString, { method = 'GET', headers = {}, body = '', timeoutMs = 15000 } = {}) {
  return new Promise((resolve, reject) => {
    const parsedUrl = new URL(urlString);
    const reqHeaders = { ...headers };
    if (body && !reqHeaders['Content-Length']) {
      reqHeaders['Content-Length'] = Buffer.byteLength(body);
    }

    const req = https.request(
      {
        protocol: parsedUrl.protocol,
        hostname: parsedUrl.hostname,
        port: parsedUrl.port || 443,
        path: `${parsedUrl.pathname}${parsedUrl.search}`,
        method,
        headers: reqHeaders,
        family: 4
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const rawText = Buffer.concat(chunks).toString('utf8');
          let data = {};
          try {
            data = rawText ? JSON.parse(rawText) : {};
          } catch {
            data = {};
          }
          resolve({
            ok: res.statusCode >= 200 && res.statusCode < 300,
            status: res.statusCode || 0,
            statusText: res.statusMessage || '',
            data
          });
        });
      }
    );

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`HTTPS request timed out after ${timeoutMs}ms`));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

async function getGmailApiAccessToken() {
  const cacheKey = `${env.email.gmailApiClientId}:${env.email.gmailApiRefreshToken}`;
  if (
    cachedGmailToken.accessToken &&
    cachedGmailToken.cacheKey === cacheKey &&
    Date.now() < cachedGmailToken.expiresAt - 60_000
  ) {
    return cachedGmailToken.accessToken;
  }

  const body = new URLSearchParams({
    client_id: env.email.gmailApiClientId,
    client_secret: env.email.gmailApiClientSecret,
    refresh_token: env.email.gmailApiRefreshToken,
    grant_type: 'refresh_token'
  });

  const tokenRes = await httpsJsonRequest('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    timeoutMs: 15000
  });

  const tokenData = tokenRes.data || {};
  if (!tokenRes.ok || !tokenData.access_token) {
    throw new Error(
      `Gmail OAuth2 token refresh failed (${tokenRes.status}): ${tokenData.error_description || tokenData.error || 'Unknown error'}`
    );
  }

  cachedGmailToken = {
    accessToken: tokenData.access_token,
    expiresAt: Date.now() + Number(tokenData.expires_in || 3600) * 1000,
    cacheKey
  };
  return cachedGmailToken.accessToken;
}

async function buildRawMimeBase64Url(mailOptions) {
  const streamTransporter = nodemailer.createTransport({
    streamTransport: true,
    newline: 'windows',
    buffer: true
  });
  const compiled = await streamTransporter.sendMail(mailOptions);
  return Buffer.from(compiled.message).toString('base64url');
}

async function sendViaGmailApi(mailOptions) {
  const accessToken = await getGmailApiAccessToken();
  const raw = await buildRawMimeBase64Url(mailOptions);

  const res = await httpsJsonRequest('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ raw }),
    timeoutMs: 15000
  });

  const data = res.data || {};
  if (!res.ok) {
    throw new Error(
      `Gmail REST API failed (${res.status}): ${data?.error?.message || res.statusText || 'Unknown error'}`
    );
  }

  return { messageId: data.id || data.threadId || 'gmail-api-sent' };
}

async function sendViaBrevoApi({ to, subject, html, plainText, senderName, senderEmail, attachments }) {
  if (!senderEmail) {
    throw new Error('BREVO_API_KEY requires EMAIL_FROM or GMAIL_USER to be configured');
  }

  const payload = {
    sender: { name: senderName, email: senderEmail },
    to: [{ email: to }],
    subject,
    htmlContent: html,
    textContent: plainText,
    replyTo: { email: senderEmail, name: senderName }
  };

  if (attachments.length > 0) {
    payload.attachment = attachments.map((att) => ({
      name: att.filename || 'attachment.pdf',
      content: att.content.toString('base64')
    }));
  }

  const res = await httpsJsonRequest('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'api-key': env.email.brevoApiKey
    },
    body: JSON.stringify(payload),
    timeoutMs: 15000
  });

  const data = res.data || {};
  if (!res.ok) {
    throw new Error(
      `Brevo HTTPS API failed (${res.status}): ${data?.message || data?.code || res.statusText || 'Unknown error'}`
    );
  }

  return { messageId: data.messageId || 'brevo-api-sent' };
}

function isRetryableNetworkError(err) {
  const code = String(err?.code || '').toUpperCase();
  return ['ETIMEDOUT', 'ECONNREFUSED', 'ESOCKET', 'ENETUNREACH', 'EHOSTUNREACH', 'ECONNRESET'].includes(
    code
  );
}

export async function verifyEmailTransport() {
  const activeMode = getActiveEmailMode();
  if (activeMode === 'sandbox') {
    console.info(
      '[Partbook Email] Running in Sandbox mode (configure BREVO_API_KEY, GMAIL_API_*, SMTP_*, or GMAIL_USER + GMAIL_APP_PASSWORD in backend/.env).'
    );
    return { configured: false, verified: false, mode: 'sandbox' };
  }

  if (activeMode === 'brevo_api') {
    try {
      const res = await httpsJsonRequest('https://api.brevo.com/v3/account', {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'api-key': env.email.brevoApiKey
        },
        timeoutMs: 10000
      });
      if (!res.ok) {
        const data = res.data || {};
        throw new Error(`HTTP ${res.status}: ${data?.message || res.statusText}`);
      }
      console.info('[Partbook Email] Brevo HTTPS API (port 443) verified and ready.');
      return { configured: true, verified: true, mode: 'brevo_api' };
    } catch (err) {
      console.error('[Partbook Email Warning] Brevo HTTPS API verification failed:', err.message);
      return { configured: true, verified: false, mode: 'brevo_api', error: err.message };
    }
  }

  if (activeMode === 'gmail_api') {
    try {
      await getGmailApiAccessToken();
      console.info('[Partbook Email] Gmail REST API (OAuth2 HTTPS port 443) verified and ready.');
      return { configured: true, verified: true, mode: 'gmail_api' };
    } catch (err) {
      console.error('[Partbook Email Warning] Gmail REST API verification failed:', err.message);
      return { configured: true, verified: false, mode: 'gmail_api', error: err.message };
    }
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
        console.error(
          '[Partbook Email Warning] Gmail SMTP (ports 465/587) verification failed:',
          fallbackErr.message,
          '(On Render Free Tier, configure BREVO_API_KEY or Gmail REST API on port 443.)'
        );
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
      ${showCta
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

  const activeMode = getActiveEmailMode();
  const senderEmail =
    activeMode === 'gmail_api'
      ? env.email.gmailUser || env.email.fromAddress
      : env.email.fromAddress || env.email.gmailUser;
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
  if (activeMode === 'brevo_api') {
    try {
      info = await sendViaBrevoApi({
        to,
        subject,
        html,
        plainText,
        senderName,
        senderEmail,
        attachments: normalizedAttachments
      });
    } catch (err) {
      console.error(`[Partbook Email Error] To: ${to} | Subject: ${subject} | ${err.message}`);
      throw err;
    }
  } else if (activeMode === 'gmail_api') {
    try {
      info = await sendViaGmailApi(mailOptions);
    } catch (err) {
      console.error(`[Partbook Email Error] To: ${to} | Subject: ${subject} | ${err.message}`);
      throw err;
    }
  } else {
    try {
      info = await getTransporter(isCustomSmtpConfigured() ? 'custom' : cachedPortMode).sendMail(
        mailOptions
      );
    } catch (err) {
      cachedTransporter = null;
      if (activeMode === 'smtp' && !isCustomSmtpConfigured() && isRetryableNetworkError(err)) {
        const altPort = cachedPortMode === '465' ? '587' : '465';
        try {
          info = await getTransporter(altPort).sendMail(mailOptions);
        } catch (retryErr) {
          cachedTransporter = null;
          console.error(
            `[Partbook Email Error] To: ${to} | Subject: ${subject} | ${retryErr.message}`
          );
          throw retryErr;
        }
      } else {
        console.error(`[Partbook Email Error] To: ${to} | Subject: ${subject} | ${err.message}`);
        throw err;
      }
    }
  }

  if (activeMode === 'sandbox') {
    console.info(`[Partbook Email Sandbox] To: ${to} | Subject: ${subject}`);
  } else {
    console.info(
      `[Partbook Email Sent] Mode: ${activeMode} | To: ${to} | Subject: ${subject} | MessageId: ${info.messageId}`
    );
  }

  info.deliveryMode = activeMode;
  info.deliverySent = isLiveDeliveryMode(activeMode);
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
      const partNumber =
        item.partNumber || meta.partNumber || item.oemNumber || meta.oemNumber || item.sku || 'N/A';

      return `
      <tr>
        <td>
          <strong>${escapeHtml(item.partName)}</strong><br/>
          <span style="color:#525252;font-size:12px;">Brand: ${escapeHtml(meta.brand || 'Standard')} | ID: ${escapeHtml(item.productMongoId)} | Part No: ${escapeHtml(partNumber)}</span>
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
  const isCod = payment?.provider === 'cod' || payment?.paymentMethod === 'cod';
  const isCodPending = isCod && order.paymentStatus !== 'Paid';
  const amountLabel = isCodPending ? 'Amount Due on Delivery' : 'Amount Paid';
  const paymentStatusLabel = isCodPending
    ? 'Pending (Cash on Delivery)'
    : isCod
      ? 'Paid (Cash Collected)'
      : escapeHtml(order.paymentStatus || 'Paid');
  const methodLabel = isCod
    ? 'Cash on Delivery (COD)'
    : `${escapeHtml((payment?.provider || 'Online').toUpperCase())} (${escapeHtml(payment?.paymentMethod || 'Online')})`;

  const html = wrapMonochromeTemplate({
    title: `Order Confirmed — ${escapeHtml(order.orderNumber)}`,
    subtitle: isCodPending
      ? 'ORDER CONFIRMATION — CASH ON DELIVERY'
      : 'ORDER CONFIRMATION & PAYMENT RECEIPT',
    bodyHtml: `
      <p>Hello <strong>${escapeHtml(order.customerNameSnapshot || 'Customer')}</strong>,</p>
      <p>${
        isCodPending
          ? `Thank you for your order! Your Cash on Delivery order <strong>${escapeHtml(order.orderNumber)}</strong> (Invoice <strong>${escapeHtml(order.invoiceNumber)}</strong>) is confirmed. Please keep <strong>INR ${Number(order.grandTotal).toFixed(2)}</strong> ready at delivery.`
          : `Thank you for your purchase. Full payment has been verified and your order <strong>${escapeHtml(order.orderNumber)}</strong> (Invoice <strong>${escapeHtml(order.invoiceNumber)}</strong>) is now confirmed.`
      }</p>
      <table>
        <tbody>
          <tr><th>${amountLabel}</th><td><strong>INR ${Number(order.grandTotal).toFixed(2)} (${escapeHtml(order.currency || 'INR')})</strong></td></tr>
          <tr><th>Payment Status</th><td><strong>${paymentStatusLabel}</strong></td></tr>
          <tr><th>Payment Reference</th><td style="font-family:monospace;">${escapeHtml(payment?.providerPaymentId || payment?.providerOrderId || 'Verified')}</td></tr>
          <tr><th>Payment Method</th><td>${methodLabel}</td></tr>
          <tr><th>Order Timestamp</th><td>${new Date(order.confirmedAt || order.createdAt || Date.now()).toUTCString()}</td></tr>
          <tr><th>Delivery Address</th><td>${escapeHtml(deliveryAddress || 'Registered Address')}</td></tr>
        </tbody>
      </table>
      ${buildItemsTableHtml(items)}
      <p><strong>Subtotal:</strong> INR ${Number(order.subtotal).toFixed(2)} &nbsp;|&nbsp; <strong>GST:</strong> INR ${Number(order.taxTotal).toFixed(2)}<br/>
      <strong>${isCodPending ? 'Total Amount Due on Delivery' : 'Total Amount Paid'}: INR ${Number(order.grandTotal).toFixed(2)}</strong></p>
      <p>Your structured Order Report &amp; Tax Invoice PDF is attached to this email.</p>`,
    ctaLabel: 'Track Order in Partbook',
    ctaUrl: `${env.cors.userFrontendUrl}/dashboard`
  });

  return sendMail({
    to: userEmail,
    subject: isCodPending
      ? `Partbook Order Confirmed (${order.orderNumber}) - INR ${Number(order.grandTotal).toFixed(2)} Cash on Delivery`
      : `Partbook Order Confirmed (${order.orderNumber}) - INR ${Number(order.grandTotal).toFixed(2)} Paid`,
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
    title: `Requested Part Now Available — ${escapeHtml(partRequest.partName)}`,
    subtitle: 'CUSTOM PART SOURCING UPDATE',
    bodyHtml: `
      <p>Hello <strong>${escapeHtml(partRequest.userName)}</strong>,</p>
      <p>Good news! The automobile part you requested (<strong>${escapeHtml(partRequest.requestNumber)}</strong>) has been sourced and listed on Partbook.</p>
      <table>
        <tbody>
          <tr><th>Requested Part</th><td>${escapeHtml(partRequest.partName)}</td></tr>
          <tr><th>Vehicle</th><td>${escapeHtml(partRequest.vehicleMake)} ${escapeHtml(partRequest.vehicleModel)} (${escapeHtml(partRequest.vehicleYear)})</td></tr>
          ${partRequest.chassisNumber ? `<tr><th>Chassis Number</th><td>${escapeHtml(partRequest.chassisNumber)}</td></tr>` : ''}
          ${product ? `<tr><th>Catalog Listing</th><td>${escapeHtml(product.name)} (Part No: ${escapeHtml(product.partNumber || product.oemNumber || product.sku)}) — INR ${Number(product.price).toFixed(2)}</td></tr>` : ''}
          ${partRequest.adminNotes ? `<tr><th>Admin Note</th><td>${escapeHtml(partRequest.adminNotes)}</td></tr>` : ''}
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
    .map((item) => {
      const meta = parseMetadataSnapshot(item.metadataSnapshot);
      const partNo = item.partNumber || meta.partNumber || item.oemNumber || item.sku || 'N/A';
      return `
      <tr>
        <td>${escapeHtml(item.partName)} (${escapeHtml(partNo)})</td>
        <td>${Number(item.quantity || 0)}</td>
        <td>INR ${Number(item.lineTotal).toFixed(2)}</td>
        <td><strong>${remainingStockBySku[item.sku] ?? 'N/A'}</strong></td>
      </tr>`;
    })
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
          <tr><th>Part (Part No)</th><th>Ordered Qty</th><th>Line Total</th><th>Remaining Stock</th></tr>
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
    title: `Unavailable Part Request — ${escapeHtml(partRequest.partName)}`,
    subtitle: 'ADMIN CUSTOM PART REQUEST ALERT',
    bodyHtml: `
      <p>A customer requested a part not currently listed on Partbook.</p>
      <table>
        <tbody>
          <tr><th>Request #</th><td>${escapeHtml(partRequest.requestNumber)}</td></tr>
          <tr><th>Customer</th><td>${escapeHtml(partRequest.userName)} (${escapeHtml(partRequest.userEmail)})</td></tr>
          <tr><th>Part Name</th><td><strong>${escapeHtml(partRequest.partName)}</strong></td></tr>
          <tr><th>Vehicle</th><td>${escapeHtml(partRequest.vehicleMake)} ${escapeHtml(partRequest.vehicleModel)} (${escapeHtml(partRequest.vehicleYear)})</td></tr>
          <tr><th>Chassis Number</th><td>${escapeHtml(partRequest.chassisNumber || 'Not provided')}</td></tr>
          <tr><th>Required Qty</th><td>${Number(partRequest.requiredQuantity || 0)}</td></tr>
          <tr><th>Description</th><td>${escapeHtml(partRequest.description)}</td></tr>
          ${partRequest.referenceImage?.url ? `<tr><th>Reference Photo</th><td><a href="${escapeHtml(partRequest.referenceImage.url)}">${escapeHtml(partRequest.referenceImage.url)}</a></td></tr>` : ''}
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
        <td>${escapeHtml(p.name)}</td>
        <td>${escapeHtml(p.partNumber || p.oemNumber || p.sku)}</td>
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
          <tr><th>Part Name</th><th>Part Number</th><th>Remaining Stock</th><th>Threshold</th></tr>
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

export async function sendAdminReturnTicketEmail({ ticket, order, orderItem = null }) {
  const proofLinks = Array.isArray(ticket.evidenceUrls) && ticket.evidenceUrls.length > 0
    ? ticket.evidenceUrls
      .map(
        (url, idx) =>
          `<a href="${escapeHtml(url)}" target="_blank" rel="noreferrer">Proof Photo #${idx + 1}</a>`
      )
      .join(' | ')
    : 'None';

  const html = wrapMonochromeTemplate({
    title: `Defect Return Request — ${escapeHtml(ticket.ticketNumber)}`,
    subtitle: 'ADMIN RETURN / REPLACEMENT ALERT',
    bodyHtml: `
      <p>A customer reported a defective or incorrect part and uploaded proof photo(s).</p>
      <table>
        <tbody>
          <tr><th>Ticket #</th><td>${escapeHtml(ticket.ticketNumber)}</td></tr>
          <tr><th>Order #</th><td>${escapeHtml(order?.orderNumber || 'N/A')}</td></tr>
          <tr><th>Customer</th><td>${escapeHtml(order?.customerNameSnapshot || 'Customer')} (${escapeHtml(order?.customerEmail || '')})</td></tr>
          <tr><th>Affected Part</th><td>${escapeHtml(orderItem?.partName || 'Entire Order / Multiple Parts')}</td></tr>
          <tr><th>Request Type</th><td><strong>${escapeHtml(String(ticket.type || 'replacement').toUpperCase())}</strong></td></tr>
          <tr><th>Defect Reason</th><td>${escapeHtml(ticket.reason)}</td></tr>
          <tr><th>Description</th><td>${escapeHtml(ticket.description)}</td></tr>
          <tr><th>Proof Photos</th><td>${proofLinks}</td></tr>
        </tbody>
      </table>`,
    ctaLabel: 'Review Return Ticket in Admin',
    ctaUrl: `${env.cors.adminFrontendUrl}/returns`
  });

  return sendMail({
    to: env.email.adminNotificationEmail,
    subject: `[Partbook Admin] Defect ${String(ticket.type || 'return').toUpperCase()} Ticket ${ticket.ticketNumber} (${order?.orderNumber || ''})`,
    html
  });
}

export async function sendReturnTicketUpdateEmail({ userEmail, userName, ticket, order }) {
  const html = wrapMonochromeTemplate({
    title: `Return Request ${escapeHtml(ticket.status)} — ${escapeHtml(ticket.ticketNumber)}`,
    subtitle: 'RETURN / REPLACEMENT UPDATE',
    bodyHtml: `
      <p>Hello <strong>${escapeHtml(userName || 'Customer')}</strong>,</p>
      <p>Your ${escapeHtml(ticket.type)} request (<strong>${escapeHtml(ticket.ticketNumber)}</strong>) for order <strong>${escapeHtml(order?.orderNumber || '')}</strong> has been updated.</p>
      <table>
        <tbody>
          <tr><th>Status</th><td><strong>${escapeHtml(ticket.status)}</strong></td></tr>
          <tr><th>Reason</th><td>${escapeHtml(ticket.reason)}</td></tr>
          ${ticket.adminNotes ? `<tr><th>Resolution Note</th><td>${escapeHtml(ticket.adminNotes)}</td></tr>` : ''}
        </tbody>
      </table>`,
    ctaLabel: 'View Return Status',
    ctaUrl: `${env.cors.userFrontendUrl}/dashboard`
  });

  return sendMail({
    to: userEmail,
    subject: `[Partbook] Return Ticket ${ticket.ticketNumber} — ${ticket.status}`,
    html
  });
}
