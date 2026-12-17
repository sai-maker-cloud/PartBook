import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

let cachedTransporter = null;

function getTransporter() {
  if (cachedTransporter) return cachedTransporter;

  if (env.email.gmailUser && env.email.gmailAppPassword) {
    cachedTransporter = nodemailer.createTransport({
      service: 'gmail',
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: {
        user: env.email.gmailUser,
        pass: env.email.gmailAppPassword
      }
    });
  } else {
    cachedTransporter = nodemailer.createTransport({
      jsonTransport: true
    });
  }
  return cachedTransporter;
}

function wrapMonochromeTemplate({ title, subtitle, bodyHtml, ctaLabel, ctaUrl }) {
  return `
  <!DOCTYPE html>
  <html>
    <head>
      <meta charset="utf-8" />
      <style>
        body { margin: 0; padding: 0; background-color: #F8F9FA; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #1A1A1A; }
        .container { max-width: 640px; margin: 24px auto; background: #FFFFFF; border: 1px solid #E5E5E5; }
        .header { background: #000000; color: #FFFFFF; padding: 24px 28px; }
        .brand { font-size: 20px; font-weight: 700; letter-spacing: 0.08em; margin: 0; }
        .sub { font-size: 12px; color: #A3A3A3; margin: 6px 0 0; }
        .content { padding: 28px; font-size: 14px; line-height: 1.6; }
        .title { font-size: 18px; font-weight: 700; color: #000000; margin: 0 0 12px; }
        table { width: 100%; border-collapse: collapse; margin: 16px 0; }
        th, td { border: 1px solid #E5E5E5; padding: 10px 12px; text-align: left; font-size: 13px; }
        th { background: #F8F9FA; color: #000000; font-weight: 600; }
        .btn { display: inline-block; margin-top: 16px; background: #000000; color: #FFFFFF !important; text-decoration: none; padding: 12px 22px; font-size: 13px; font-weight: 600; }
        .footer { padding: 18px 28px; border-top: 1px solid #E5E5E5; background: #F8F9FA; font-size: 12px; color: #525252; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <p class="brand">PARTBOOK</p>
          <p class="sub">${subtitle}</p>
        </div>
        <div class="content">
          <h1 class="title">${title}</h1>
          ${bodyHtml}
          ${ctaLabel && ctaUrl ? `<a class="btn" href="${ctaUrl}">${ctaLabel}</a>` : ''}
        </div>
        <div class="footer">
          Partbook Automobile Parts Platform &bull; Automated Notification &bull; Do not reply directly to this system email.
        </div>
      </div>
    </body>
  </html>`;
}

async function sendMail({ to, subject, html, attachments = [] }) {
  const transporter = getTransporter();
  const fromAddress = env.email.gmailUser
    ? `"Partbook" <${env.email.gmailUser}>`
    : '"Partbook" <no-reply@partbook.local>';

  const info = await transporter.sendMail({
    from: fromAddress,
    to,
    subject,
    html,
    attachments
  });

  if (!env.email.gmailUser || !env.email.gmailAppPassword) {
    console.info(`[Partbook Email Sandbox] To: ${to} | Subject: ${subject}`);
  }
  return info;
}

function buildItemsTableHtml(items) {
  const rows = items
    .map((item) => {
      const meta = item.metadataSnapshot || {};
      const specsText = Array.isArray(meta.technicalSpecs) && meta.technicalSpecs.length > 0
        ? meta.technicalSpecs.slice(0, 3).map((s) => `${s.key}: ${s.value}`).join(', ')
        : '';
      const vehText = Array.isArray(meta.compatibleVehicles) && meta.compatibleVehicles.length > 0
        ? meta.compatibleVehicles.slice(0, 2).map((v) => `${v.make} ${v.model} (${v.yearFrom}-${v.yearTo})`).join('; ')
        : '';

      return `
      <tr>
        <td>
          <strong>${item.partName}</strong><br/>
          <span style="color:#525252;font-size:12px;">Brand: ${meta.brand || 'OEM'} | ID: ${item.productMongoId} | SKU: ${item.sku} | OEM: ${item.oemNumber || 'N/A'}</span>
          ${specsText ? `<br/><span style="color:#525252;font-size:11px;">Specs: ${specsText}</span>` : ''}
          ${vehText ? `<br/><span style="color:#525252;font-size:11px;">Fits: ${vehText}</span>` : ''}
        </td>
        <td>${item.quantity}</td>
        <td>INR ${Number(item.unitPrice).toFixed(2)}</td>
        <td>${Number(item.taxRate).toFixed(0)}% (INR ${Number(item.taxAmount).toFixed(2)})</td>
        <td><strong>INR ${Number(item.lineTotal).toFixed(2)}</strong></td>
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
    title: `Order Confirmed — ${order.orderNumber}`,
    subtitle: 'ORDER CONFIRMATION & PAYMENT RECEIPT',
    bodyHtml: `
      <p>Hello <strong>${order.customerNameSnapshot}</strong>,</p>
      <p>Thank you for your purchase. Full payment has been verified and your order <strong>${order.orderNumber}</strong> (Invoice <strong>${order.invoiceNumber}</strong>) is now confirmed.</p>
      <table>
        <tbody>
          <tr><th>Amount Paid</th><td><strong>INR ${Number(order.grandTotal).toFixed(2)} (${order.currency || 'INR'})</strong></td></tr>
          <tr><th>Payment Status</th><td><strong>${order.paymentStatus || 'Paid'}</strong></td></tr>
          <tr><th>Payment Transaction ID</th><td style="font-family:monospace;">${payment?.providerPaymentId || payment?.providerOrderId || 'Verified'}</td></tr>
          <tr><th>Payment Method</th><td>${(payment?.provider || 'Online').toUpperCase()} (${payment?.paymentMethod || 'Online'})</td></tr>
          <tr><th>Order Timestamp</th><td>${new Date(order.confirmedAt || order.createdAt || Date.now()).toUTCString()}</td></tr>
          <tr><th>Delivery Shop Address</th><td>${deliveryAddress}</td></tr>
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
    subject: `[Partbook] Order Confirmed (${order.orderNumber}) — INR ${Number(order.grandTotal).toFixed(2)} Paid`,
    html,
    attachments: pdfBuffer
      ? [
          {
            filename: `${order.orderNumber}-Order-Report.pdf`,
            content: pdfBuffer,
            contentType: 'application/pdf'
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
          <tr><th>Shop Delivery Address</th><td>${deliveryAddress}</td></tr>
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

export async function sendPasswordResetOtpEmail({ userEmail, userName, otp }) {
  const html = wrapMonochromeTemplate({
    title: 'Password Reset Verification Code',
    subtitle: 'ACCOUNT SECURITY',
    bodyHtml: `
      <p>Hello <strong>${userName}</strong>,</p>
      <p>Use the 6-digit verification code below to reset your Partbook password. This code expires in <strong>5 minutes</strong> and allows at most 3 attempts.</p>
      <div style="margin:20px 0;padding:16px;border:1px solid #000000;background:#F8F9FA;text-align:center;font-size:24px;font-weight:700;letter-spacing:0.35em;">
        ${otp}
      </div>
      <p>If you did not request a password reset, ignore this email and consider changing your password.</p>`
  });

  return sendMail({
    to: userEmail,
    subject: '[Partbook] Password Reset Code',
    html
  });
}
