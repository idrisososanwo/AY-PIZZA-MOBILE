/**
 * AY Pizza — Authoritative Digital Receipt PDF & Sharing Service
 *
 * Provides local, offline-capable PDF receipt generation and native Android/iOS
 * file sharing using expo-print, expo-sharing, and expo-file-system.
 *
 * Adheres strictly to AY Pizza Concept 3 Visual Identity:
 * - Brand Red: #B91C1C
 * - Chocolate Brown: #3E2723
 * - Warm Cream: #FFF7E6
 * - Golden Orange: #F59E0B
 * - High-Contrast Charcoal: #1F1F1F
 *
 * Security & Reliability Guarantees:
 * - 100% Offline-capable: No external fonts, scripts, or remote network images.
 * - Strict Token Exclusion: Never exposes guest receipt tokens, auth tokens, or secret keys.
 * - Meaningful Filename: AY-Pizza-Receipt-<ORDERNUMBER>.pdf
 * - Graceful Fallback: Plain-text sharing offered ONLY on PDF generation/sharing failure.
 * - User Cancellation: Dismissing share sheet returns cleanly without triggering text fallback.
 */

import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Directory, File, Paths } from 'expo-file-system';
import { Share, Alert } from 'react-native';
import { Brand } from '../../constants/brand';
import { buildSanitizedReceiptText } from '../../components/OrderReceiptModal';

export const RECEIPT_PDF_FILENAME_REGEX = /^AY-Pizza-Receipt-.*\.pdf$/i;
export const MIN_RECEIPT_PDF_RETENTION_MS = 60 * 60 * 1000; // 1 hour

const activeShareUris = new Set<string>();
let pdfCacheLock: Promise<unknown> = Promise.resolve();

async function withPdfCacheLock<T>(fn: () => Promise<T>): Promise<T> {
  const prev = pdfCacheLock;
  let release!: () => void;
  pdfCacheLock = new Promise<void>((resolve) => {
    release = resolve;
  });
  try {
    await prev;
    return await fn();
  } finally {
    release();
  }
}

export interface ReceiptItemData {
  quantity: number;
  productName: string;
  sizeName?: string;
  basePrice?: number;
  unitPrice?: number;
  lineTotal?: number;
  itemTotal?: number;
  halfSecondaryFlavor?: string;
  flavors?: string[];
  customizations?: {
    optionName: string;
    price?: number;
    optionId?: string;
  }[];
  specialInstructions?: string;
}

export interface ReceiptChargeLine {
  label: string;
  amount: number;
}

export interface ReceiptData {
  orderNumber: string;
  paymentReference?: string | null;
  paymentMethod?: string | null;
  paymentStatus?: string;
  orderStatus?: string;
  customerName?: string | null;
  customerPhone?: string | null;
  fulfillmentType: 'pickup' | 'delivery';
  landmarkName?: string | null;
  deliveryAddress?: string | null;
  deliveryNotes?: string | null;
  items: (ReceiptItemData | any)[];
  subtotal: number;
  deliveryFee: number;
  discountAmount?: number;
  serviceFee?: number;
  taxAmount?: number;
  otherCharges?: ReceiptChargeLine[];
  total: number;
  orderDate?: string | null;
  acceptedAt?: string | null;
  preparedAt?: string | null;
  readyAt?: string | null;
  inTransitAt?: string | null;
  completedAt?: string | null;
}

export interface ShareReceiptResult {
  success: boolean;
  sharedAsPdf: boolean;
  cancelled?: boolean;
  error?: string;
}

/**
 * Escapes raw strings for safe HTML inclusion.
 */
export function escapeHtml(str?: string | null): string {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Sanitizes order number for safe local filename generation.
 */
export function sanitizeFilename(orderNumber: string): string {
  const clean = String(orderNumber || 'Order').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `AY-Pizza-Receipt-${clean}.pdf`;
}

/**
 * Generates a unique, sanitized PDF filename for experience-scoped cache storage.
 */
function buildUniquePdfFilename(orderNumber: string): string {
  const base = sanitizeFilename(orderNumber).replace(/\.pdf$/i, '');
  const uniqueSuffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return `${base}-${uniqueSuffix}.pdf`;
}

/**
 * Formats ISO date/time string for receipt display.
 * Never fabricates current time when orderDate is missing or invalid.
 */
function formatDateTime(isoString?: string | null): string {
  if (!isoString || typeof isoString !== 'string' || isoString.trim().length === 0) {
    return 'Date Unavailable';
  }
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return 'Date Unavailable';
    return d.toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return 'Date Unavailable';
  }
}

/**
 * Formats time-only string for timestamps lifecycle.
 */
function formatTimeOnly(isoString?: string | null): string | null {
  if (!isoString) return null;
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return null;
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return null;
  }
}

const VERIFIED_PAID_ORDER_STATUSES = new Set([
  'PAID',
  'CONFIRMED',
  'ACCEPTED',
  'PREPARING',
  'READY_FOR_PICKUP',
  'IN_TRANSIT',
  'DELIVERED',
]);

/**
 * Formats a Naira currency value safely without fabricating ₦0 for non-finite values.
 */
function formatCurrency(amount?: number | null): string {
  if (amount === null || amount === undefined) return 'N/A';
  const safeAmount = Number(amount);
  if (!Number.isFinite(safeAmount)) return 'N/A';
  if (safeAmount < 0) {
    return `-₦${Math.abs(safeAmount).toLocaleString('en-US')}`;
  }
  return `₦${safeAmount.toLocaleString('en-US')}`;
}

/**
 * Strips decorative status emojis for clean typography in print PDFs.
 */
function stripStatusEmojis(text?: string | null): string {
  if (!text) return '';
  return String(text)
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}✅⏳🚫💳🍕🛵🏬📄]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Resolves authoritative payment verification badge and label.
 * Never returns isPaid = true for unverified, pending, draft, cancelled, or refunded orders.
 */
function resolvePaymentConfirmation(data: ReceiptData): {
  isPaid: boolean;
  badgeLabel: string;
  badgeTone: 'paid' | 'refunded' | 'cancelled' | 'pending';
  statusText: string;
} {
  const statusUpper = data.orderStatus ? String(data.orderStatus).toUpperCase() : '';
  const cleanedPaymentStatus = stripStatusEmojis(data.paymentStatus);

  if (statusUpper) {
    if (VERIFIED_PAID_ORDER_STATUSES.has(statusUpper)) {
      return {
        isPaid: true,
        badgeLabel: 'PAID',
        badgeTone: 'paid',
        statusText: cleanedPaymentStatus || 'Verified Paid',
      };
    }
    if (statusUpper === 'REFUNDED') {
      return {
        isPaid: false,
        badgeLabel: 'REFUNDED',
        badgeTone: 'refunded',
        statusText: cleanedPaymentStatus || 'Refund Confirmed',
      };
    }
    if (statusUpper === 'CANCELLED') {
      return {
        isPaid: false,
        badgeLabel: 'CANCELLED',
        badgeTone: 'cancelled',
        statusText: cleanedPaymentStatus || 'Order Cancelled',
      };
    }
    return {
      isPaid: false,
      badgeLabel: statusUpper === 'DRAFT' ? 'DRAFT' : 'PAYMENT PENDING',
      badgeTone: 'pending',
      statusText: cleanedPaymentStatus || 'Payment Pending',
    };
  }

  const hasNegativeSignal = /\b(pending|unpaid|unverified|not\s+paid|refund|cancel|fail|draft)\b/i.test(
    cleanedPaymentStatus
  );
  const hasPaidSignal = /\b(paid|verified)\b/i.test(cleanedPaymentStatus) && !hasNegativeSignal;

  if (hasPaidSignal) {
    return {
      isPaid: true,
      badgeLabel: 'PAID',
      badgeTone: 'paid',
      statusText: cleanedPaymentStatus,
    };
  }

  if (/refund/i.test(cleanedPaymentStatus)) {
    return {
      isPaid: false,
      badgeLabel: 'REFUNDED',
      badgeTone: 'refunded',
      statusText: cleanedPaymentStatus,
    };
  }

  if (/cancel/i.test(cleanedPaymentStatus)) {
    return {
      isPaid: false,
      badgeLabel: 'CANCELLED',
      badgeTone: 'cancelled',
      statusText: cleanedPaymentStatus,
    };
  }

  return {
    isPaid: false,
    badgeLabel: 'UNVERIFIED',
    badgeTone: 'pending',
    statusText: cleanedPaymentStatus || 'Payment Unverified',
  };
}

/**
 * Builds high-fidelity, offline-ready HTML receipt template adhering to Concept 3 branding.
 */
export function buildReceiptHtml(data: ReceiptData): string {
  const isDelivery = data.fulfillmentType === 'delivery';
  const formattedDate = formatDateTime(data.orderDate);
  const payment = resolvePaymentConfirmation(data);

  const trimmedRef = data.paymentReference?.trim() || '';
  const resolvedPaymentMethod =
    data.paymentMethod?.trim() ||
    (trimmedRef || /paystack/i.test(data.paymentStatus || '') ? 'Paystack' : '');

  const trimmedCustomerName = data.customerName?.trim() || '';
  const trimmedCustomerPhone = data.customerPhone?.trim() || '';
  const trimmedLandmark = isDelivery ? data.landmarkName?.trim() || '' : '';
  const trimmedAddress = isDelivery ? data.deliveryAddress?.trim() || '' : '';
  const trimmedDeliveryNotes = data.deliveryNotes?.trim() || '';

  const customerRows: string[] = [];
  if (trimmedCustomerName) {
    customerRows.push(`
      <tr>
        <td class="detail-label">Customer</td>
        <td class="detail-value">${escapeHtml(trimmedCustomerName)}</td>
      </tr>
    `);
  }
  if (trimmedCustomerPhone) {
    customerRows.push(`
      <tr>
        <td class="detail-label">Phone</td>
        <td class="detail-value">${escapeHtml(trimmedCustomerPhone)}</td>
      </tr>
    `);
  }
  customerRows.push(`
    <tr>
      <td class="detail-label">Fulfilment</td>
      <td class="detail-value">${isDelivery ? 'Campus Delivery' : 'Counter Pickup at King Jaja'}</td>
    </tr>
  `);
  if (trimmedLandmark) {
    customerRows.push(`
      <tr>
        <td class="detail-label">Landmark</td>
        <td class="detail-value">${escapeHtml(trimmedLandmark)}</td>
      </tr>
    `);
  }
  if (trimmedAddress) {
    customerRows.push(`
      <tr>
        <td class="detail-label">Delivery Address</td>
        <td class="detail-value">${escapeHtml(trimmedAddress)}</td>
      </tr>
    `);
  }
  if (trimmedDeliveryNotes) {
    customerRows.push(`
      <tr>
        <td class="detail-label">Instructions</td>
        <td class="detail-value">${escapeHtml(trimmedDeliveryNotes)}</td>
      </tr>
    `);
  }

  const rawItems = Array.isArray(data.items) ? data.items : [];
  const itemsHtml =
    rawItems.length === 0
      ? `
        <tr class="item-row even">
          <td colspan="4" class="item-desc">No items recorded for this order.</td>
        </tr>
      `
      : rawItems
          .map((item, index) => {
            const rawQty = Number(item.quantity);
            const qty = Number.isFinite(rawQty) && rawQty > 0 ? Math.floor(rawQty) : 1;
            const rawLineTotal =
              'lineTotal' in item && item.lineTotal != null
                ? Number(item.lineTotal)
                : 'itemTotal' in item && item.itemTotal != null
                ? Number(item.itemTotal)
                : item.basePrice != null
                ? Number(item.basePrice) * qty
                : NaN;
            const lineTotal = Number.isFinite(rawLineTotal) ? rawLineTotal : NaN;
            const rawUnitPrice =
              typeof item.unitPrice === 'number'
                ? item.unitPrice
                : Number.isFinite(lineTotal) && qty > 0
                ? Math.round(lineTotal / qty)
                : NaN;
            const unitPrice = Number.isFinite(rawUnitPrice) ? rawUnitPrice : NaN;

            const sizeText = item.sizeName?.trim() ? ` (${escapeHtml(item.sizeName.trim())})` : '';
            const halfText = item.halfSecondaryFlavor?.trim()
              ? `<div class="sub-item">Half: ${escapeHtml(item.halfSecondaryFlavor.trim())}</div>`
              : '';
            const flavorsText =
              Array.isArray(item.flavors) && item.flavors.length > 0
                ? `<div class="sub-item">Flavors: ${item.flavors.map((f: string) => escapeHtml(f)).join(', ')}</div>`
                : '';
            const customText = (item.customizations || [])
              .filter((c: any) => !c.optionId || !String(c.optionId).startsWith('half-'))
              .map(
                (c: any) =>
                  `<div class="sub-item">+ ${escapeHtml(c.optionName)}${
                    c.price != null && Number.isFinite(Number(c.price)) && Number(c.price) !== 0
                      ? ` (${formatCurrency(c.price)})`
                      : ''
                  }</div>`
              )
              .join('');
            const instructionsText = item.specialInstructions?.trim()
              ? `<div class="sub-item note">Note: ${escapeHtml(item.specialInstructions.trim())}</div>`
              : '';

            const rowClass = index % 2 === 0 ? 'even' : 'odd';

            return `
        <tr class="item-row ${rowClass}">
          <td class="item-desc">
            <div class="item-name">${escapeHtml(item.productName)}${sizeText}</div>
            ${halfText}
            ${flavorsText}
            ${customText}
            ${instructionsText}
          </td>
          <td class="item-qty">${qty}</td>
          <td class="item-unit">${formatCurrency(unitPrice)}</td>
          <td class="item-total">${formatCurrency(lineTotal)}</td>
        </tr>
      `;
          })
          .join('');

  const discountVal = Number(data.discountAmount);
  const discountHtml =
    Number.isFinite(discountVal) && discountVal > 0
      ? `
        <tr>
          <td class="summary-label discount">Discount</td>
          <td class="summary-val discount">-${formatCurrency(discountVal)}</td>
        </tr>
      `
      : '';

  const extraChargeLines: ReceiptChargeLine[] = [];
  if (data.serviceFee != null && Number.isFinite(Number(data.serviceFee)) && Number(data.serviceFee) > 0) {
    extraChargeLines.push({ label: 'Service Fee', amount: Number(data.serviceFee) });
  }
  if (data.taxAmount != null && Number.isFinite(Number(data.taxAmount)) && Number(data.taxAmount) > 0) {
    extraChargeLines.push({ label: 'Tax', amount: Number(data.taxAmount) });
  }
  if (Array.isArray(data.otherCharges)) {
    for (const charge of data.otherCharges) {
      if (charge && charge.label && Number.isFinite(Number(charge.amount)) && Number(charge.amount) > 0) {
        extraChargeLines.push({ label: charge.label, amount: Number(charge.amount) });
      }
    }
  }
  const extraChargesHtml = extraChargeLines
    .map(
      (charge) => `
        <tr>
          <td class="summary-label">${escapeHtml(charge.label)}</td>
          <td class="summary-val">${formatCurrency(charge.amount)}</td>
        </tr>
      `
    )
    .join('');

  const totalLabel =
    data.orderStatus === 'REFUNDED'
      ? 'Amount Refunded'
      : payment.isPaid
      ? 'Total Paid'
      : 'Order Total';

  const hasTimestamps =
    data.acceptedAt || data.preparedAt || data.readyAt || data.inTransitAt || data.completedAt;

  const timestampsHtml = hasTimestamps
    ? `
      <div class="section-block timeline-block">
        <div class="section-heading">Order Lifecycle Timeline</div>
        <table class="timeline-table">
          ${data.acceptedAt ? `<tr><td class="tl-label">Kitchen Accepted</td><td class="tl-val">${formatTimeOnly(data.acceptedAt)}</td></tr>` : ''}
          ${data.preparedAt ? `<tr><td class="tl-label">Oven Baked</td><td class="tl-val">${formatTimeOnly(data.preparedAt)}</td></tr>` : ''}
          ${data.readyAt ? `<tr><td class="tl-label">${isDelivery ? 'Boxed for Rider' : 'Ready at Counter'}</td><td class="tl-val">${formatTimeOnly(data.readyAt)}</td></tr>` : ''}
          ${data.inTransitAt ? `<tr><td class="tl-label">Out for Delivery</td><td class="tl-val">${formatTimeOnly(data.inTransitAt)}</td></tr>` : ''}
          ${data.completedAt ? `<tr><td class="tl-label">Delivered / Completed</td><td class="tl-val">${formatTimeOnly(data.completedAt)}</td></tr>` : ''}
        </table>
      </div>
    `
    : '';

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>AY Pizza Payment Receipt #${escapeHtml(data.orderNumber)}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 12mm 14mm;
    }
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    html, body {
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      color: #1F1F1F;
      background-color: #FFFFFF;
      padding: 16px;
      line-height: 1.4;
      font-size: 12px;
    }
    .receipt-sheet {
      max-width: 680px;
      margin: 0 auto;
      background: #FFFFFF;
      border: 1px solid #E8DDD0;
      border-radius: 10px;
      overflow: visible;
    }
    /* A. Branded Header — Chocolate #3E2723 with Cream #FFF7E6 typography */
    .header {
      background-color: #3E2723;
      color: #FFF7E6;
      padding: 20px 24px 18px;
      border-bottom: 4px solid #B91C1C;
    }
    .header-table {
      width: 100%;
      border-collapse: collapse;
    }
    .header-brand-cell {
      vertical-align: middle;
      text-align: left;
    }
    .header-title-cell {
      vertical-align: middle;
      text-align: right;
    }
    .brand-lockup {
      display: table;
    }
    .brand-monogram-cell {
      display: table-cell;
      vertical-align: middle;
      padding-right: 12px;
    }
    .brand-monogram {
      width: 40px;
      height: 40px;
      border-radius: 8px;
      background-color: #B91C1C;
      border: 1.5px solid #F59E0B;
      color: #FFF7E6;
      font-size: 16px;
      font-weight: 900;
      line-height: 37px;
      text-align: center;
      letter-spacing: 0.5px;
    }
    .brand-text-cell {
      display: table-cell;
      vertical-align: middle;
    }
    .brand-name {
      font-size: 17px;
      font-weight: 800;
      color: #FFF7E6;
      letter-spacing: 0.6px;
      line-height: 1.2;
    }
    .brand-tagline {
      font-size: 9px;
      font-weight: 700;
      color: #F59E0B;
      letter-spacing: 0.8px;
      text-transform: uppercase;
      margin-top: 3px;
    }
    .doc-heading {
      font-size: 13px;
      font-weight: 800;
      color: #FFF7E6;
      letter-spacing: 1.2px;
      text-transform: uppercase;
    }
    .doc-location {
      font-size: 10px;
      color: #EADBC8;
      margin-top: 3px;
    }

    .content-body {
      padding: 20px 24px 18px;
    }

    /* B. Payment Confirmation */
    .confirmation-bar {
      background-color: #FFF7E6;
      border: 1px solid #EBDCCB;
      border-radius: 8px;
      padding: 14px 16px;
      margin-bottom: 16px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .confirmation-top {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 10px;
      padding-bottom: 10px;
      border-bottom: 1px solid #E8D9C5;
    }
    .confirmation-top td {
      padding-bottom: 10px;
      border-bottom: 1px solid #E8D9C5;
      vertical-align: middle;
    }
    .order-number-label {
      font-size: 9px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.7px;
      color: #6B5B53;
    }
    .order-number-val {
      font-size: 16px;
      font-weight: 800;
      color: #B91C1C;
      margin-top: 1px;
    }
    .status-badge {
      display: inline-block;
      padding: 4px 11px;
      border-radius: 4px;
      font-size: 10px;
      font-weight: 800;
      letter-spacing: 0.7px;
      text-transform: uppercase;
    }
    .status-badge.paid {
      background-color: #166534;
      color: #FFFFFF;
    }
    .status-badge.pending {
      background-color: #F59E0B;
      color: #1F1F1F;
    }
    .status-badge.cancelled {
      background-color: #B91C1C;
      color: #FFFFFF;
    }
    .status-badge.refunded {
      background-color: #3E2723;
      color: #FFF7E6;
    }
    .payment-meta-table {
      width: 100%;
      border-collapse: collapse;
    }
    .payment-meta-table td {
      padding: 4px 8px 0 0;
      vertical-align: top;
      font-size: 11px;
    }
    .pm-label {
      font-size: 9px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      color: #6B5B53;
      display: block;
    }
    .pm-val {
      font-weight: 700;
      color: #1F1F1F;
      word-break: break-word;
    }

    /* Section Headings */
    .section-block {
      margin-bottom: 16px;
    }
    .section-heading {
      font-size: 10px;
      font-weight: 800;
      color: #3E2723;
      text-transform: uppercase;
      letter-spacing: 0.8px;
      padding-bottom: 5px;
      margin-bottom: 8px;
      border-bottom: 1.5px solid #E8DDD0;
    }

    /* C. Customer & Fulfilment Details */
    .details-table {
      width: 100%;
      border-collapse: collapse;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .details-table td {
      padding: 4px 0;
      vertical-align: top;
      font-size: 11.5px;
    }
    .detail-label {
      width: 130px;
      color: #6B5B53;
      font-weight: 600;
      padding-right: 12px;
    }
    .detail-value {
      color: #1F1F1F;
      font-weight: 600;
      word-break: break-word;
      overflow-wrap: anywhere;
    }

    /* D. Ordered Items */
    .items-table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 4px;
      font-size: 11.5px;
    }
    .items-table thead {
      display: table-header-group;
    }
    .items-table th {
      background-color: #FFF7E6;
      color: #3E2723;
      font-weight: 800;
      font-size: 9.5px;
      text-transform: uppercase;
      letter-spacing: 0.6px;
      padding: 8px 8px;
      border-top: 1px solid #E8DDD0;
      border-bottom: 1.5px solid #3E2723;
      text-align: left;
    }
    .items-table td {
      padding: 9px 8px;
      border-bottom: 1px solid #EFE7DC;
      vertical-align: top;
      font-variant-numeric: tabular-nums;
    }
    .item-row {
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .item-row.even {
      background-color: #FFFFFF;
    }
    .item-row.odd {
      background-color: #FCF9F4;
    }
    .item-desc {
      width: 52%;
      word-break: break-word;
      overflow-wrap: anywhere;
    }
    .item-name {
      font-weight: 700;
      color: #1F1F1F;
      font-size: 12px;
      line-height: 1.35;
    }
    .sub-item {
      font-size: 10.5px;
      color: #5C4E46;
      margin-top: 2px;
      padding-left: 8px;
      line-height: 1.35;
      word-break: break-word;
      overflow-wrap: anywhere;
    }
    .sub-item.note {
      color: #B91C1C;
      font-style: italic;
    }
    .item-qty {
      width: 10%;
      text-align: center;
      font-weight: 700;
      color: #1F1F1F;
    }
    .item-unit {
      width: 19%;
      text-align: right;
      color: #5C4E46;
      font-weight: 600;
      white-space: nowrap;
    }
    .item-total {
      width: 19%;
      text-align: right;
      font-weight: 700;
      color: #1F1F1F;
      white-space: nowrap;
    }

    /* E. Financial Breakdown */
    .summary-wrapper {
      margin-top: 12px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .summary-table {
      width: 280px;
      margin-left: auto;
      border-collapse: collapse;
      font-size: 12px;
      font-variant-numeric: tabular-nums;
    }
    .summary-table td {
      padding: 5px 8px;
    }
    .summary-label {
      text-align: left;
      color: #5C4E46;
      font-weight: 600;
    }
    .summary-val {
      text-align: right;
      font-weight: 700;
      color: #1F1F1F;
      white-space: nowrap;
    }
    .summary-label.discount,
    .summary-val.discount {
      color: #166534;
    }
    .total-row td {
      padding-top: 10px;
      padding-bottom: 10px;
      border-top: 2px solid #3E2723;
      border-bottom: 2px solid #B91C1C;
      background-color: #FFF7E6;
    }
    .total-label {
      text-align: left;
      font-size: 13px;
      font-weight: 800;
      color: #3E2723;
      text-transform: uppercase;
      letter-spacing: 0.4px;
    }
    .total-val {
      text-align: right;
      font-size: 16px;
      font-weight: 900;
      color: #B91C1C;
      white-space: nowrap;
    }

    /* Optional Lifecycle Timeline */
    .timeline-block {
      margin-top: 16px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .timeline-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 11px;
    }
    .timeline-table td {
      padding: 3px 0;
      border-bottom: 1px dotted #EFE7DC;
    }
    .tl-label {
      color: #5C4E46;
      font-weight: 600;
    }
    .tl-val {
      text-align: right;
      font-weight: 700;
      color: #1F1F1F;
      font-variant-numeric: tabular-nums;
    }

    /* F. Footer */
    .footer {
      margin-top: 18px;
      padding: 14px 24px 16px;
      background-color: #FFF7E6;
      border-top: 1px solid #E8DDD0;
      text-align: center;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .footer-thanks {
      font-size: 11.5px;
      font-weight: 700;
      color: #3E2723;
    }
    .footer-contact {
      font-size: 10.5px;
      font-weight: 600;
      color: #B91C1C;
      margin-top: 3px;
    }
    .footer-brand {
      font-size: 9.5px;
      color: #6B5B53;
      letter-spacing: 0.4px;
      margin-top: 4px;
    }
  </style>
</head>
<body>
  <div class="receipt-sheet">
    <!-- A. Branded Header -->
    <div class="header">
      <table class="header-table">
        <tr>
          <td class="header-brand-cell">
            <div class="brand-lockup">
              <div class="brand-monogram-cell">
                <div class="brand-monogram">AY</div>
              </div>
              <div class="brand-text-cell">
                <div class="brand-name">${escapeHtml(Brand.officialWordmark)}</div>
                <div class="brand-tagline">${escapeHtml(Brand.officialTagline)}</div>
              </div>
            </div>
          </td>
          <td class="header-title-cell">
            <div class="doc-heading">PAYMENT RECEIPT</div>
            <div class="doc-location">${escapeHtml(Brand.location.address)}</div>
          </td>
        </tr>
      </table>
    </div>

    <div class="content-body">
      <!-- B. Payment Confirmation -->
      <div class="confirmation-bar">
        <table class="confirmation-top">
          <tr>
            <td>
              <div class="order-number-label">Order Number</div>
              <div class="order-number-val">#${escapeHtml(data.orderNumber)}</div>
            </td>
            <td style="text-align: right;">
              <span class="status-badge ${payment.badgeTone}">${escapeHtml(payment.badgeLabel)}</span>
            </td>
          </tr>
        </table>
        <table class="payment-meta-table">
          <tr>
            <td>
              <span class="pm-label">Order Date &amp; Time</span>
              <span class="pm-val">${escapeHtml(formattedDate)}</span>
            </td>
            <td>
              <span class="pm-label">Payment Status</span>
              <span class="pm-val">${escapeHtml(payment.statusText)}</span>
            </td>
            ${
              resolvedPaymentMethod
                ? `<td>
                    <span class="pm-label">Payment Method</span>
                    <span class="pm-val">${escapeHtml(resolvedPaymentMethod)}</span>
                  </td>`
                : ''
            }
            ${
              trimmedRef
                ? `<td>
                    <span class="pm-label">Payment Reference</span>
                    <span class="pm-val">${escapeHtml(trimmedRef)}</span>
                  </td>`
                : ''
            }
          </tr>
        </table>
      </div>

      <!-- C. Customer & Fulfilment Information -->
      <div class="section-block">
        <div class="section-heading">Customer &amp; Fulfilment</div>
        <table class="details-table">
          ${customerRows.join('')}
        </table>
      </div>

      <!-- D. Ordered Items -->
      <div class="section-block">
        <div class="section-heading">Ordered Items</div>
        <table class="items-table">
          <thead>
            <tr>
              <th>Item</th>
              <th style="text-align: center;">Qty</th>
              <th style="text-align: right;">Item Price</th>
              <th style="text-align: right;">Line Total</th>
            </tr>
          </thead>
          <tbody>
            ${itemsHtml}
          </tbody>
        </table>
      </div>

      <!-- E. Financial Breakdown -->
      <div class="summary-wrapper">
        <table class="summary-table">
          <tr>
            <td class="summary-label">Subtotal</td>
            <td class="summary-val">${formatCurrency(data.subtotal)}</td>
          </tr>
          <tr>
            <td class="summary-label">Delivery Fee</td>
            <td class="summary-val">${data.deliveryFee === 0 ? 'FREE (₦0)' : formatCurrency(data.deliveryFee)}</td>
          </tr>
          ${discountHtml}
          ${extraChargesHtml}
          <tr class="total-row">
            <td class="total-label">${escapeHtml(totalLabel)}</td>
            <td class="total-val">${formatCurrency(data.total)}</td>
          </tr>
        </table>
      </div>

      ${timestampsHtml}
    </div>

    <!-- F. Footer -->
    <div class="footer">
      <div class="footer-thanks">Thank you for ordering with ${escapeHtml(Brand.name)}.</div>
      <div class="footer-contact">${escapeHtml(Brand.contact.email)}</div>
      <div class="footer-brand">${escapeHtml(Brand.officialTagline)} &bull; ${escapeHtml(Brand.location.address)}</div>
    </div>
  </div>
</body>
</html>
  `.trim();
}

/**
 * Generates the local PDF file in Expo's experience-scoped cache directory (`Paths.cache`)
 * using Base64 output from `expo-print` and the SDK 58 `expo-file-system` `File` API.
 *
 * Writing Base64 bytes directly into `Paths.cache` ensures `Sharing.shareAsync`
 * receives a URI inside the app's permitted sandbox in Expo Go on Android,
 * avoiding unscoped `context.cacheDir/Print/` permission rejections.
 */
function extractReceiptTimestampMs(file: File): number | null {
  const rawMod = file.modificationTime;
  if (typeof rawMod === 'number' && Number.isFinite(rawMod) && rawMod > 0) {
    // Normalize seconds vs milliseconds if platform returns epoch seconds
    return rawMod < 1e12 ? rawMod * 1000 : rawMod;
  }
  const match = file.name.match(/-(\d{13})-[a-z0-9]+\.pdf$/i);
  if (match && match[1]) {
    const parsed = Number(match[1]);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return null;
}

/**
 * Safely prunes expired AY Pizza receipt PDFs from `Paths.cache`.
 * Enforces a mandatory minimum 1-hour retention window across all callers
 * (including sign-out and account deletion), skips URIs in `activeShareUris`,
 * and never deletes unrelated cache files.
 */
export async function pruneCachedReceiptPdfs(options?: {
  maxAgeMs?: number;
  nowMs?: number;
}): Promise<number> {
  const requestedAge = options?.maxAgeMs;
  const effectiveMaxAgeMs = Math.max(
    MIN_RECEIPT_PDF_RETENTION_MS,
    typeof requestedAge === 'number' && Number.isFinite(requestedAge)
      ? requestedAge
      : MIN_RECEIPT_PDF_RETENTION_MS
  );
  const nowMs =
    typeof options?.nowMs === 'number' && Number.isFinite(options.nowMs)
      ? options.nowMs
      : Date.now();

  try {
    return await withPdfCacheLock(async () => {
      if (typeof Directory !== 'function' || !Paths?.cache) {
        return 0;
      }
      const cacheDir = new Directory(Paths.cache);
      const entries = typeof cacheDir?.list === 'function' ? cacheDir.list() : [];
      let deletedCount = 0;

      for (const entry of entries) {
        const isFileEntry =
          entry instanceof File ||
          (Boolean(entry) &&
            typeof entry === 'object' &&
            typeof (entry as any).name === 'string' &&
            typeof (entry as any).uri === 'string' &&
            typeof (entry as any).delete === 'function' &&
            typeof (entry as any).list !== 'function');
        if (!isFileEntry) continue;
        const fileEntry = entry as File;
        if (!RECEIPT_PDF_FILENAME_REGEX.test(fileEntry.name)) continue;
        if (activeShareUris.has(fileEntry.uri)) continue;

        const fileTs = extractReceiptTimestampMs(fileEntry);
        if (fileTs === null) continue;
        if (nowMs - fileTs < effectiveMaxAgeMs) continue;

        try {
          fileEntry.delete();
          deletedCount += 1;
        } catch {
          // Best-effort per-file cleanup; continue without throwing
        }
      }

      return deletedCount;
    });
  } catch {
    return 0;
  }
}

export async function generateReceiptPdf(data: ReceiptData): Promise<{ uri: string; filename: string }> {
  const html = buildReceiptHtml(data);
  const printResult = await Print.printToFileAsync({ html, base64: true });

  if (!printResult || typeof printResult.base64 !== 'string' || printResult.base64.trim().length === 0) {
    throw new Error('Print.printToFileAsync returned empty or missing Base64 PDF data');
  }

  const created = await withPdfCacheLock(async () => {
    const filename = buildUniquePdfFilename(data.orderNumber);
    const scopedPdfFile = new File(Paths.cache, filename);

    scopedPdfFile.create({ intermediates: true, overwrite: true });
    await scopedPdfFile.write(printResult.base64!, { encoding: 'base64' });

    if (!scopedPdfFile.uri) {
      throw new Error('Scoped PDF file creation did not produce a valid URI');
    }

    return {
      uri: scopedPdfFile.uri,
      filename,
    };
  });

  // Opportunistic best-effort pruning of expired (>1h) inactive receipt PDFs
  void pruneCachedReceiptPdfs();

  return created;
}

/**
 * Shares the authoritative PDF receipt via native share sheet.
 *
 * Rules:
 * - If user cancels the share sheet: closes quietly without triggering text fallback.
 * - If PDF generation fails or sharing is unavailable: prompts customer with text fallback option.
 * - Separates PDF generation diagnostics from native share intent diagnostics.
 * - Does not claim delivery to WhatsApp; only confirms share invocation.
 */
export async function shareReceipt(data: ReceiptData): Promise<ShareReceiptResult> {
  // 1. Check if native sharing is supported on this platform
  const isAvailable = await Sharing.isAvailableAsync().catch(() => false);

  if (!isAvailable) {
    console.warn('[ReceiptPdfService] Native sharing is unavailable on this device');
    promptTextFallback(
      data,
      'PDF sharing is not supported on this device. Would you like to share the receipt as plain text instead?'
    );
    return { success: false, sharedAsPdf: false, error: 'Sharing unavailable' };
  }

  // 2. Generate PDF locally
  let pdfResult: { uri: string; filename: string };
  try {
    pdfResult = await generateReceiptPdf(data);
  } catch (genErr: any) {
    const genErrMsg = String(genErr?.message || genErr || '');
    console.error('[ReceiptPdfService] PDF generation failed:', genErrMsg);
    promptTextFallback(
      data,
      'Could not generate the PDF receipt. Would you like to share the receipt as plain text instead?'
    );
    return { success: false, sharedAsPdf: false, error: genErrMsg };
  }

  // 3. Invoke native Android/iOS share sheet with direct PDF URI
  activeShareUris.add(pdfResult.uri);
  try {
    await Sharing.shareAsync(pdfResult.uri, {
      mimeType: 'application/pdf',
      dialogTitle: `Share AY Pizza Receipt #${data.orderNumber}`,
      UTI: 'com.adobe.pdf',
    });

    return { success: true, sharedAsPdf: true };
  } catch (shareErr: any) {
    const errorMsg = String(shareErr?.message || shareErr || '');

    // User cancellation detection across Android and iOS
    const isCancelled =
      errorMsg.toLowerCase().includes('cancel') ||
      errorMsg.toLowerCase().includes('dismiss') ||
      errorMsg.toLowerCase().includes('abort') ||
      errorMsg.toLowerCase().includes('user did not share');

    if (isCancelled) {
      console.log('[ReceiptPdfService] Share sheet dismissed/cancelled by user');
      // User cancelled share sheet -> return cleanly without triggering text fallback
      return { success: true, sharedAsPdf: false, cancelled: true };
    }

    // Real native sharing error -> log diagnostic and prompt customer with text fallback
    console.error('[ReceiptPdfService] Native sharing failed:', errorMsg);
    promptTextFallback(
      data,
      'Could not open the share dialogue for the PDF receipt. Would you like to share the receipt as plain text instead?'
    );

    return { success: false, sharedAsPdf: false, error: errorMsg };
  } finally {
    activeShareUris.delete(pdfResult.uri);
  }
}

/**
 * Prompts user to share plain-text receipt as fallback.
 */
function promptTextFallback(data: ReceiptData, message: string) {
  Alert.alert(
    'PDF Sharing Notice',
    message,
    [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Share as Text',
        onPress: async () => {
          try {
            const isDelivery = data.fulfillmentType === 'delivery';
            const text = buildSanitizedReceiptText({
              orderNumber: data.orderNumber,
              orderDate: data.orderDate ? formatDateTime(data.orderDate) : undefined,
              customerName: data.customerName || 'Valued Customer',
              fulfillmentType: isDelivery ? 'delivery' : 'pickup',
              landmarkName: data.landmarkName || undefined,
              deliveryAddress: data.deliveryAddress || undefined,
              items: data.items || [],
              subtotal: data.subtotal,
              deliveryFee: data.deliveryFee,
              discountAmount: data.discountAmount,
              total: data.total,
              paymentStatus: data.paymentStatus || 'Verified Paid via Paystack ✅',
            });

            await Share.share({
              title: `AY Pizza Receipt #${data.orderNumber}`,
              message: text,
            });
          } catch {
            Alert.alert('Notice', 'Unable to open share dialogue on this device.');
          }
        },
      },
    ]
  );
}
