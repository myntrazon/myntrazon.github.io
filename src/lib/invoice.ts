import { jsPDF } from 'jspdf';
import { Order, StoreSettings } from '../types';

export function buildInvoiceNumber(orderId: string): string {
  return `INV-${orderId.replace(/^MZN-/, '')}`;
}

export function downloadOrderInvoicePdf(order: Order, settings: StoreSettings): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const invNo = order.invoiceNumber || buildInvoiceNumber(order.orderId);
  const invDate = order.createdAt?.toDate
    ? order.createdAt.toDate().toLocaleDateString('en-IN')
    : new Date().toLocaleDateString('en-IN');

  // Header band
  doc.setFillColor(24, 24, 27);
  doc.rect(0, 0, 210, 34, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text('MYNTRAZON', 16, 18);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Official Email: ${settings.supportEmail}`, 16, 25);

  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text('TAX / ORDER INVOICE', 194, 17, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Invoice #: ${invNo}`, 194, 24, { align: 'right' });

  // Only print GSTIN when genuinely configured by Admin
  if (settings.gstNumber && settings.gstNumber.trim().length > 0) {
    doc.text(`GSTIN: ${settings.gstNumber.trim()}`, 194, 30, { align: 'right' });
  }

  doc.setTextColor(24, 24, 27);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text('BILL TO / SHIP TO', 16, 48);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(order.customerName, 16, 54);
  doc.text(order.addressLine, 16, 60, { maxWidth: 95 });
  doc.text(`${order.city}, ${order.state} - ${order.pinCode}`, 16, 71);
  doc.text(`Email: ${order.customerEmail}`, 16, 77);

  doc.setFont('helvetica', 'bold');
  doc.text('ORDER DETAILS', 130, 48);
  doc.setFont('helvetica', 'normal');
  doc.text(`Order ID: ${order.orderId}`, 130, 54);
  doc.text(`Date: ${invDate}`, 130, 60);
  doc.text(`Payment Mode: ${order.paymentMethod === 'UPI_INTENT' ? 'Direct UPI' : 'Online UPI'}`, 130, 66);
  doc.text(`Status: ${order.status}`, 130, 72);
  if (order.utrNumber) {
    doc.text(`UTR Ref: ${order.utrNumber}`, 130, 78);
  }

  // Table header
  doc.setFillColor(244, 244, 245);
  doc.rect(16, 92, 178, 10, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('Product', 20, 98.5);
  doc.text('Size', 108, 98.5);
  doc.text('Qty', 132, 98.5);
  doc.text('Unit Price', 150, 98.5);
  doc.text('Line Total', 190, 98.5, { align: 'right' });

  // Line item
  const subtotal = order.unitPrice * order.quantity;
  const shipping = order.shippingCharge ?? 0;
  const discount = order.discountAmount ?? 0;

  doc.setFont('helvetica', 'normal');
  doc.text(order.productTitle.slice(0, 52), 20, 111, { maxWidth: 82 });
  doc.text(order.selectedSize, 108, 111);
  doc.text(String(order.quantity), 132, 111);
  doc.text(`INR ${order.unitPrice.toLocaleString('en-IN')}`, 150, 111);
  doc.text(`INR ${subtotal.toLocaleString('en-IN')}`, 190, 111, { align: 'right' });

  doc.setDrawColor(228, 228, 231);
  doc.line(16, 120, 194, 120);

  // Totals block
  let y = 130;
  doc.setFontSize(9.5);
  doc.text('Product Subtotal:', 132, y);
  doc.text(`INR ${subtotal.toLocaleString('en-IN')}`, 190, y, { align: 'right' });

  y += 7;
  doc.text('Shipping Charges:', 132, y);
  doc.text(shipping > 0 ? `INR ${shipping.toLocaleString('en-IN')}` : 'FREE', 190, y, { align: 'right' });

  if (discount > 0) {
    y += 7;
    doc.text(`Coupon Discount${order.couponCode ? ` (${order.couponCode})` : ''}:`, 132, y);
    doc.text(`- INR ${discount.toLocaleString('en-IN')}`, 190, y, { align: 'right' });
  }

  if (settings.gstNumber && settings.gstRate && settings.gstRate > 0) {
    const taxable = order.totalAmount / (1 + settings.gstRate / 100);
    const gstAmt = order.totalAmount - taxable;
    y += 7;
    doc.setTextColor(82, 82, 91);
    doc.text(`Included GST (${settings.gstRate}%):`, 132, y);
    doc.text(`INR ${gstAmt.toFixed(2)}`, 190, y, { align: 'right' });
    doc.setTextColor(24, 24, 27);
  }

  y += 4;
  doc.line(130, y, 194, y);
  y += 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Final Amount:', 132, y);
  doc.text(`INR ${order.totalAmount.toLocaleString('en-IN')}`, 190, y, { align: 'right' });

  // Footer
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(113, 113, 122);
  doc.text(
    'This is a computer-generated invoice from Myntrazon. For support, contact us via our official email address only.',
    105,
    280,
    { align: 'center' }
  );

  doc.save(`${invNo}.pdf`);
}
