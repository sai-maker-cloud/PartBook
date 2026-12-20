import PDFDocument from 'pdfkit';
import { env } from '../config/env.js';

function formatInr(amount) {
  return `INR ${Number(amount || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;
}

function formatInvoiceDate(rawDate) {
  const dt = new Date(rawDate || Date.now());
  if (Number.isNaN(dt.getTime())) return 'N/A';
  const iso = dt.toISOString();
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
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

function resolveItemPartNumber(item, meta) {
  return item?.partNumber || meta?.partNumber || item?.oemNumber || meta?.oemNumber || item?.sku || 'N/A';
}

function summarizeMetadata(rawMeta, oemNumber = '', partNumber = '') {
  const meta = parseMetadataSnapshot(rawMeta);
  const parts = [];
  if (meta.brand) parts.push(`Brand: ${meta.brand}`);
  const oem = meta.oemNumber || oemNumber;
  if (oem && oem !== partNumber) parts.push(`Ref: ${oem}`);
  if (Array.isArray(meta.technicalSpecs) && meta.technicalSpecs.length > 0) {
    const specs = meta.technicalSpecs
      .slice(0, 3)
      .map((s) => `${s.key}: ${s.value}`)
      .join(', ');
    parts.push(specs);
  }
  if (Array.isArray(meta.compatibleVehicles) && meta.compatibleVehicles.length > 0) {
    const veh = meta.compatibleVehicles
      .slice(0, 2)
      .map((v) => `${v.make} ${v.model} (${v.yearFrom}-${v.yearTo})`)
      .join('; ');
    parts.push(`Fits: ${veh}`);
  }
  return parts.join(' | ') || 'Standard Automobile Specification';
}

function drawHeaderBar(doc, order) {
  doc.rect(42, 40, 511, 64).fill('#000000');

  doc
    .fillColor('#FFFFFF')
    .font('Helvetica-Bold')
    .fontSize(19)
    .text('PARTBOOK', 56, 52, { width: 250, lineBreak: false });

  doc
    .fillColor('#D4D4D4')
    .font('Helvetica')
    .fontSize(8)
    .text('AUTOMOBILE PARTS  |  TAX INVOICE & ORDER REPORT', 56, 76, {
      width: 250,
      lineBreak: false
    });

  doc
    .fillColor('#FFFFFF')
    .font('Helvetica-Bold')
    .fontSize(9.5)
    .text(`INVOICE: ${order.invoiceNumber || 'N/A'}`, 312, 53, {
      width: 227,
      align: 'right',
      ellipsis: true,
      lineBreak: false
    });

  doc
    .fillColor('#E5E5E5')
    .font('Helvetica')
    .fontSize(8.5)
    .text(`ORDER ID: ${order.orderNumber || 'N/A'}`, 312, 75, {
      width: 227,
      align: 'right',
      ellipsis: true,
      lineBreak: false
    });
}

function drawSummaryCards(doc, y, { order, payment, customerMobile, deliveryAddress }) {
  const leftX = 42;
  const rightX = 304;
  const cardWidth = 249;
  const innerWidth = 225;

  const customerName = String(order.customerNameSnapshot || 'Customer');
  const mobileText = `Mobile: ${customerMobile || 'Verified'}`;
  const addressText = String(deliveryAddress || 'Registered Address');

  doc.font('Helvetica-Bold').fontSize(9.5);
  const nameH = doc.heightOfString(customerName, { width: innerWidth });
  doc.font('Helvetica').fontSize(8.2);
  const addrH = doc.heightOfString(addressText, { width: innerWidth });

  const leftRequiredHeight = 32 + nameH + 4 + 13 + addrH + 12;
  const rightRequiredHeight = 32 + 5 * 15 + 10;
  const cardHeight = Math.max(116, leftRequiredHeight, rightRequiredHeight);

  // Left card (Bill To & Delivery)
  doc.rect(leftX, y, cardWidth, 22).fill('#F8F9FA');
  doc.rect(leftX, y, cardWidth, cardHeight).stroke('#E5E5E5');
  doc.moveTo(leftX, y + 22).lineTo(leftX + cardWidth, y + 22).stroke('#E5E5E5');

  doc
    .fillColor('#1A1A1A')
    .font('Helvetica-Bold')
    .fontSize(8)
    .text('BILL TO & DELIVERY ADDRESS', leftX + 12, y + 7, { width: innerWidth });

  let leftY = y + 31;
  doc
    .fillColor('#000000')
    .font('Helvetica-Bold')
    .fontSize(9.5)
    .text(customerName, leftX + 12, leftY, { width: innerWidth });
  leftY += nameH + 4;

  doc
    .fillColor('#525252')
    .font('Helvetica')
    .fontSize(8.2)
    .text(mobileText, leftX + 12, leftY, { width: innerWidth, lineBreak: false });
  leftY += 14;

  doc
    .fillColor('#1A1A1A')
    .font('Helvetica')
    .fontSize(8.2)
    .text(addressText, leftX + 12, leftY, { width: innerWidth });

  // Right card (Order & Payment Metadata)
  doc.rect(rightX, y, cardWidth, 22).fill('#F8F9FA');
  doc.rect(rightX, y, cardWidth, cardHeight).stroke('#E5E5E5');
  doc.moveTo(rightX, y + 22).lineTo(rightX + cardWidth, y + 22).stroke('#E5E5E5');

  doc
    .fillColor('#1A1A1A')
    .font('Helvetica-Bold')
    .fontSize(8)
    .text('ORDER & PAYMENT METADATA', rightX + 12, y + 7, { width: innerWidth });

  const txnId = payment?.providerPaymentId || payment?.providerOrderId || 'PENDING';
  const isCod = payment?.provider === 'cod' || payment?.paymentMethod === 'cod';
  const isCodPending = isCod && order.paymentStatus !== 'Paid';
  const methodText = isCod
    ? 'Cash on Delivery'
    : `${(payment?.provider || 'N/A').toUpperCase()} (${payment?.paymentMethod || 'Online'})`;
  const paymentStatusText = isCodPending
    ? 'Pending (COD)'
    : isCod
      ? 'Paid (COD)'
      : String(order.paymentStatus || 'Paid');

  const metaRows = [
    ['Order Date', formatInvoiceDate(order.confirmedAt || order.createdAt)],
    ['Order Status', String(order.status || 'Confirmed')],
    ['Payment Status', paymentStatusText],
    ['Transaction ID', String(txnId)],
    ['Method', methodText]
  ];

  let rightY = y + 31;
  for (const [label, value] of metaRows) {
    doc
      .fillColor('#525252')
      .font('Helvetica')
      .fontSize(8)
      .text(label, rightX + 12, rightY, { width: 74, lineBreak: false });

    doc
      .fillColor('#000000')
      .font(label === 'Payment Status' ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(8)
      .text(value, rightX + 86, rightY, {
        width: 151,
        align: 'right',
        ellipsis: true,
        lineBreak: false
      });

    rightY += 15;
  }

  return y + cardHeight;
}

function drawTableHeader(doc, y) {
  doc.rect(42, y, 511, 24).fill('#1A1A1A');
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(7.8);
  doc.text('PART NAME / PART NO / SPECIFICATIONS', 52, y + 8, { width: 212 });
  doc.text('QTY', 268, y + 8, { width: 32, align: 'right' });
  doc.text('UNIT PRICE', 304, y + 8, { width: 74, align: 'right' });
  doc.text('GST / TAX', 382, y + 8, { width: 80, align: 'right' });
  doc.text('TOTAL', 466, y + 8, { width: 77, align: 'right' });
  return y + 24;
}

export async function generateOrderReportPdf({
  order,
  items = [],
  payment = null,
  customerMobile = '',
  deliveryAddress = ''
}) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40 });
    const chunks = [];

    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    drawHeaderBar(doc, order);

    let y = 118;
    y = drawSummaryCards(doc, y, { order, payment, customerMobile, deliveryAddress });
    y += 16;

    y = drawTableHeader(doc, y);
    doc.fillColor('#000000');

    items.forEach((item, idx) => {
      const meta = parseMetadataSnapshot(item.metadataSnapshot);
      const partNumber = resolveItemPartNumber(item, meta);
      const codeLine = `Part No: ${partNumber}  |  ID: ${item.productMongoId}`;
      const metaLine = summarizeMetadata(meta, item.oemNumber, partNumber);

      doc.font('Helvetica-Bold').fontSize(8.8);
      const partNameH = doc.heightOfString(String(item.partName || 'Automobile Part'), { width: 212 });
      doc.font('Helvetica').fontSize(7.3);
      const codeLineH = doc.heightOfString(codeLine, { width: 212 });
      const metaLineH = doc.heightOfString(metaLine, { width: 212 });

      const textBlockHeight = partNameH + 3 + codeLineH + 2 + metaLineH;
      const rowHeight = Math.max(52, Math.ceil(textBlockHeight) + 18);

      if (y + rowHeight > 745) {
        doc.addPage();
        y = 42;
        y = drawTableHeader(doc, y);
      }

      if (idx % 2 === 1) {
        doc.rect(42, y, 511, rowHeight).fill('#FAFAFA');
      }
      doc.rect(42, y, 511, rowHeight).stroke('#E5E5E5');

      let textY = y + 9;
      doc
        .fillColor('#000000')
        .font('Helvetica-Bold')
        .fontSize(8.8)
        .text(String(item.partName || 'Automobile Part'), 52, textY, { width: 212 });
      textY += partNameH + 3;

      doc
        .fillColor('#1A1A1A')
        .font('Helvetica')
        .fontSize(7.3)
        .text(codeLine, 52, textY, { width: 212 });
      textY += codeLineH + 2;

      doc
        .fillColor('#525252')
        .font('Helvetica')
        .fontSize(7.3)
        .text(metaLine, 52, textY, { width: 212 });

      const numY = y + Math.max(12, Math.floor((rowHeight - 10) / 2));
      doc.fillColor('#000000').font('Helvetica').fontSize(8.5);
      doc.text(String(item.quantity), 268, numY, { width: 32, align: 'right', lineBreak: false });
      doc.text(formatInr(item.unitPrice), 304, numY, { width: 74, align: 'right', lineBreak: false });

      doc.text(`${Number(item.taxRate || 0).toFixed(0)}% GST`, 382, numY - 5, {
        width: 80,
        align: 'right',
        lineBreak: false
      });
      doc
        .fillColor('#525252')
        .fontSize(7.3)
        .text(formatInr(item.taxAmount), 382, numY + 6, {
          width: 80,
          align: 'right',
          lineBreak: false
        });

      doc
        .fillColor('#000000')
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .text(formatInr(item.lineTotal), 466, numY, { width: 77, align: 'right', lineBreak: false });

      y += rowHeight;
    });

    y += 16;
    if (y + 130 > 790) {
      doc.addPage();
      y = 42;
    }

    // Bottom Left: Payment Verification Card
    const txnId = payment?.providerPaymentId || payment?.providerOrderId || 'PENDING';
    const isCod = payment?.provider === 'cod' || payment?.paymentMethod === 'cod';
    const isCodPending = isCod && order.paymentStatus !== 'Paid';
    doc.rect(42, y, 266, 94).fill('#F8F9FA');
    doc.rect(42, y, 266, 94).stroke('#E5E5E5');

    doc
      .fillColor('#000000')
      .font('Helvetica-Bold')
      .fontSize(8)
      .text('PAYMENT RECEIPT & TERMS', 54, y + 11, { width: 242 });

    doc
      .fillColor('#000000')
      .font('Helvetica-Bold')
      .fontSize(8.2)
      .text(
        isCodPending
          ? 'Status: PAY ON DELIVERY (COD)'
          : isCod
            ? 'Status: PAID (CASH COLLECTED)'
            : `Status: ${String(order.paymentStatus || 'Paid').toUpperCase()}`,
        54,
        y + 27,
        {
          width: 242,
          lineBreak: false
        }
      );

    doc
      .fillColor('#525252')
      .font('Helvetica')
      .fontSize(7.8)
      .text(`Txn Ref: ${txnId}`, 54, y + 41, {
        width: 242,
        ellipsis: true,
        lineBreak: false
      })
      .text(
        `Seller: Partbook Store (${env.email.fromAddress || env.email.gmailUser || 'orders@partbook.shop'})`,
        54,
        y + 54,
        {
          width: 242,
          ellipsis: true,
          lineBreak: false
        }
      )
      .text('Returns or replacements can be raised within 7 days of delivery.', 54, y + 68, {
        width: 242
      });

    // Bottom Right: Totals Box
    doc.rect(320, y, 233, 94).fill('#FFFFFF');
    doc.rect(320, y, 233, 94).stroke('#000000');

    doc
      .fillColor('#525252')
      .font('Helvetica')
      .fontSize(8.8)
      .text('Subtotal (Excl. GST)', 332, y + 14, { width: 108, lineBreak: false });
    doc
      .fillColor('#000000')
      .font('Helvetica-Bold')
      .fontSize(8.8)
      .text(formatInr(order.subtotal), 438, y + 14, { width: 103, align: 'right', lineBreak: false });

    doc
      .fillColor('#525252')
      .font('Helvetica')
      .fontSize(8.8)
      .text('Total GST / Tax', 332, y + 34, { width: 108, lineBreak: false });
    doc
      .fillColor('#000000')
      .font('Helvetica-Bold')
      .fontSize(8.8)
      .text(formatInr(order.taxTotal), 438, y + 34, { width: 103, align: 'right', lineBreak: false });

    doc.rect(320, y + 60, 233, 34).fill('#000000');
    doc
      .fillColor('#FFFFFF')
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .text(isCodPending ? 'AMOUNT DUE' : 'GRAND TOTAL', 332, y + 72, { width: 96, lineBreak: false });
    doc
      .fillColor('#FFFFFF')
      .font('Helvetica-Bold')
      .fontSize(10.5)
      .text(formatInr(order.grandTotal), 428, y + 71, { width: 113, align: 'right', lineBreak: false });

    // Clean Footer Note
    const footerY = y + 110;
    doc.moveTo(42, footerY).lineTo(553, footerY).stroke('#E5E5E5');
    doc
      .fillColor('#737373')
      .font('Helvetica')
      .fontSize(7.6)
      .text(
        'Partbook Tax Invoice & Order Report  |  Computer-generated invoice; no physical signature required.',
        42,
        footerY + 7,
        { width: 511, align: 'center', lineBreak: false }
      );

    doc.end();
  });
}
