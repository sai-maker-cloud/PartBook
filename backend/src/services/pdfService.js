import PDFDocument from 'pdfkit';

function formatInr(amount) {
  return `INR ${Number(amount || 0).toFixed(2)}`;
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

function summarizeMetadata(rawMeta, oemNumber = '') {
  const meta = parseMetadataSnapshot(rawMeta);
  const parts = [];
  if (meta.brand) parts.push(`Brand: ${meta.brand}`);
  const oem = meta.oemNumber || oemNumber;
  if (oem) parts.push(`OEM: ${oem}`);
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
  return parts.join(' | ') || 'Standard OEM Specification';
}

export async function generateOrderReportPdf({
  order,
  items = [],
  payment = null,
  customerMobile = '',
  deliveryAddress = ''
}) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 42 });
    const chunks = [];

    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header Bar (Minimalistic Black & White)
    doc.rect(42, 40, 511, 56).fill('#000000');
    doc
      .fillColor('#FFFFFF')
      .font('Helvetica-Bold')
      .fontSize(20)
      .text('PARTBOOK', 56, 54);
    doc
      .font('Helvetica')
      .fontSize(9)
      .text('AUTOMOBILE PARTS E-COMMERCE | TAX INVOICE & ORDER REPORT', 56, 77);

    doc
      .font('Helvetica-Bold')
      .fontSize(10)
      .text(`INVOICE: ${order.invoiceNumber}`, 360, 54, { width: 178, align: 'right' });
    doc
      .font('Helvetica')
      .fontSize(9)
      .text(`ORDER ID: ${order.orderNumber}`, 360, 72, { width: 178, align: 'right' });

    doc.fillColor('#000000');
    let y = 114;

    // Order & Payment Summary Columns
    doc.rect(42, y, 248, 92).stroke('#E5E5E5');
    doc.rect(305, y, 248, 92).stroke('#E5E5E5');

    doc.font('Helvetica-Bold').fontSize(9).text('BILL TO / DELIVERY ADDRESS', 52, y + 10);
    doc
      .font('Helvetica-Bold')
      .fontSize(10)
      .text(order.customerNameSnapshot || 'Customer', 52, y + 26, {
        width: 228,
        height: 14,
        ellipsis: true
      });
    doc.font('Helvetica').fontSize(8.5);
    doc.text(`Mobile: ${customerMobile || 'Verified'}`, 52, y + 43);
    doc.text(deliveryAddress || 'Registered Address', 52, y + 58, {
      width: 228,
      height: 28,
      ellipsis: true
    });

    doc.font('Helvetica-Bold').fontSize(9).text('ORDER & PAYMENT METADATA', 315, y + 10);
    doc.font('Helvetica').fontSize(8.5);
    const orderTimestamp = new Date(order.confirmedAt || order.createdAt || Date.now()).toISOString();
    doc.text(`Order Timestamp: ${orderTimestamp}`, 315, y + 26, { width: 228 });
    doc.text(`Order Status: ${order.status}`, 315, y + 39);
    doc.text(`Payment Status: ${order.paymentStatus}`, 315, y + 52);
    doc.text(
      `Transaction ID: ${payment?.providerPaymentId || payment?.providerOrderId || 'PENDING'}`,
      315,
      y + 65,
      { width: 228 }
    );
    doc.text(
      `Gateway / Method: ${(payment?.provider || 'N/A').toUpperCase()} (${payment?.paymentMethod || 'Online'})`,
      315,
      y + 78
    );

    y += 110;

    // Table Header
    doc.rect(42, y, 511, 22).fill('#1A1A1A');
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8);
    doc.text('PART NAME / ID / SKU / METADATA', 50, y + 7, { width: 235 });
    doc.text('QTY', 290, y + 7, { width: 30, align: 'right' });
    doc.text('UNIT', 325, y + 7, { width: 65, align: 'right' });
    doc.text('GST', 395, y + 7, { width: 68, align: 'right' });
    doc.text('TOTAL', 468, y + 7, { width: 78, align: 'right' });

    y += 22;
    doc.fillColor('#000000');

    for (const item of items) {
      const metaLine = summarizeMetadata(item.metadataSnapshot, item.oemNumber);
      const rowHeight = 52;

      if (y + rowHeight > 740) {
        doc.addPage();
        y = 48;
      }

      doc.rect(42, y, 511, rowHeight).stroke('#E5E5E5');
      doc
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .text(item.partName, 50, y + 6, { width: 235, ellipsis: true });
      doc
        .font('Helvetica')
        .fontSize(7.2)
        .fillColor('#525252')
        .text(`Mongo ID: ${item.productMongoId}  |  SKU: ${item.sku}`, 50, y + 19, { width: 235 })
        .text(metaLine, 50, y + 30, { width: 235, height: 18, ellipsis: true });

      doc.fillColor('#000000').font('Helvetica').fontSize(8.5);
      doc.text(String(item.quantity), 290, y + 14, { width: 30, align: 'right' });
      doc.text(formatInr(item.unitPrice), 325, y + 14, { width: 65, align: 'right' });
      doc.text(`${Number(item.taxRate).toFixed(0)}% (${formatInr(item.taxAmount)})`, 395, y + 14, {
        width: 68,
        align: 'right'
      });
      doc
        .font('Helvetica-Bold')
        .text(formatInr(item.lineTotal), 468, y + 14, { width: 78, align: 'right' });

      y += rowHeight;
    }

    y += 14;
    if (y + 110 > 780) {
      doc.addPage();
      y = 48;
    }

    // Totals Box
    doc.rect(325, y, 228, 94).stroke('#000000');
    doc.font('Helvetica').fontSize(9);
    doc.text('Subtotal (Excl. GST)', 337, y + 12);
    doc.text(formatInr(order.subtotal), 455, y + 12, { width: 88, align: 'right' });

    doc.text('Total GST / Tax', 337, y + 30);
    doc.text(formatInr(order.taxTotal), 455, y + 30, { width: 88, align: 'right' });

    doc.text('Shipping & Handling', 337, y + 48);
    doc.text(formatInr(order.shippingFee), 455, y + 48, { width: 88, align: 'right' });

    doc.moveTo(335, y + 66).lineTo(543, y + 66).stroke('#000000');
    doc.font('Helvetica-Bold').fontSize(10.5);
    doc.text('GRAND TOTAL', 337, y + 73);
    doc.text(formatInr(order.grandTotal), 445, y + 73, { width: 98, align: 'right' });

    // Footer Note
    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor('#525252')
      .text(
        'This is a computer-generated GST Order Report & Tax Invoice issued by Partbook. Returns or replacements may be raised within 7 days of delivery completion.',
        42,
        y + 108,
        { width: 511 }
      );

    doc.end();
  });
}
