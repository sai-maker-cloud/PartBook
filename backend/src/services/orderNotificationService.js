import { decryptPII } from './cryptoService.js';
import {
  getActiveEmailMode,
  isLiveDeliveryMode,
  sendAdminLowStockEmail,
  sendAdminNewOrderEmail,
  sendOrderConfirmationEmail
} from './emailService.js';
import { generateOrderReportPdf } from './pdfService.js';

/**
 * Generates the Order Report PDF and dispatches confirmation notifications,
 * awaiting completion so SMTP/attachment errors are surfaced rather than swallowed.
 */
export async function dispatchConfirmedOrderNotifications({
  order,
  payment = null,
  stockResult = null,
  includeAdminAlerts = true
}) {
  const customerMobile = order.customerMobileEncrypted
    ? decryptPII(order.customerMobileEncrypted)
    : '';
  const deliveryAddress = order.deliveryAddressEncrypted
    ? decryptPII(order.deliveryAddressEncrypted)
    : '';

  let pdfBuffer = null;
  try {
    pdfBuffer = await generateOrderReportPdf({
      order,
      items: order.items || [],
      payment,
      customerMobile,
      deliveryAddress
    });
  } catch (pdfErr) {
    console.error(
      `[Partbook PDF Error] Order ${order.orderNumber} report generation failed:`,
      pdfErr.message
    );
  }

  const tasks = [
    {
      label: 'customer_confirmation',
      promise: sendOrderConfirmationEmail({
        userEmail: order.customerEmail,
        order,
        items: order.items || [],
        payment,
        deliveryAddress,
        pdfBuffer
      })
    }
  ];

  if (includeAdminAlerts && stockResult) {
    tasks.push({
      label: 'admin_new_order',
      promise: sendAdminNewOrderEmail({
        order,
        items: order.items || [],
        customerMobile,
        deliveryAddress,
        remainingStockBySku: stockResult.remainingStockBySku
      })
    });

    if (Array.isArray(stockResult.lowStockProducts) && stockResult.lowStockProducts.length > 0) {
      tasks.push({
        label: 'admin_low_stock',
        promise: sendAdminLowStockEmail({ products: stockResult.lowStockProducts })
      });
    }
  }

  const settled = await Promise.allSettled(tasks.map((t) => t.promise));
  settled.forEach((res, idx) => {
    if (res.status === 'rejected') {
      console.error(
        `[Partbook Email Error] ${tasks[idx].label} failed for order ${order.orderNumber}:`,
        res.reason?.message || res.reason
      );
    }
  });

  const userResult = settled[0];
  if (userResult.status === 'fulfilled') {
    const mode = userResult.value?.deliveryMode || getActiveEmailMode();
    return {
      sent: isLiveDeliveryMode(mode),
      mode,
      pdfAttached: Boolean(pdfBuffer && pdfBuffer.length > 0),
      recipient: order.customerEmail
    };
  }

  return {
    sent: false,
    mode: 'failed',
    pdfAttached: Boolean(pdfBuffer && pdfBuffer.length > 0),
    recipient: order.customerEmail,
    error: userResult.reason?.message || 'Failed to deliver confirmation email'
  };
}
