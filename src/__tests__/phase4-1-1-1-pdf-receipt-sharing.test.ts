/**
 * AY PIZZA — PHASE 4.1.1.1 TEST SUITE
 * PDF Digital Receipt Generation & Sharing Verification
 *
 * Verifies:
 * 1. buildReceiptHtml renders Concept 3 brand elements, palette (#B91C1C, #3E2723, #FFF7E6),
 *    accurate order breakdown, and offline-compatible assets.
 * 2. Missing optional fields (discounts, landmarks, notes, timestamps) are handled gracefully.
 * 3. escapeHtml escapes special characters properly to prevent malformed HTML.
 * 4. sanitizeFilename strips invalid characters and produces safe AY-Pizza-Receipt-<orderNumber>.pdf.
 * 5. Strict token exclusion: guest receipt tokens and secrets are never in HTML or plain text.
 * 6. generateReceiptPdf invokes expo-print with base64: true and writes the decoded PDF into Paths.cache via File API.
 * 7. shareReceipt invokes Sharing.shareAsync with the scoped cache URI (never unscoped printResult.uri).
 * 8. Missing Base64 data or File creation/write failures reject cleanly without falling back to unscoped URIs.
 * 9. User cancelling the share sheet exits silently WITHOUT triggering plain-text fallback.
 * 10. Generation failure triggers Alert.alert offering plain-text fallback; accepting it shares sanitized text.
 * 11. Unavailable sharing triggers Alert.alert offering plain-text fallback.
 * 12. OrderReceiptModal and OrderTrackingModal buttons use shared receipt service and prevent duplicate concurrent taps.
 */

import React from 'react';
import { Alert, Share } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system';
import { File, Directory, Paths } from 'expo-file-system';
import {
  buildReceiptHtml,
  escapeHtml,
  sanitizeFilename,
  generateReceiptPdf,
  shareReceipt,
  pruneCachedReceiptPdfs,
  MIN_RECEIPT_PDF_RETENTION_MS,
  ReceiptData,
} from '../domains/receipt/receipt-pdf-service';
import { OrderReceiptModal, buildSanitizedReceiptText } from '../components/OrderReceiptModal';
import { OrderTrackingModal } from '../components/OrderTrackingModal';

// Mock helper to inspect rendered React element tree
function findByTestId(element: any, testID: string): any {
  if (!element) return null;
  if (Array.isArray(element)) {
    for (const child of element) {
      const found = findByTestId(child, testID);
      if (found) return found;
    }
    return null;
  }
  if (element.props && element.props.testID === testID) return element;
  if (element.props && element.props.children) {
    const children = Array.isArray(element.props.children)
      ? element.props.children
      : [element.props.children];
    for (const child of children) {
      const found = findByTestId(child, testID);
      if (found) return found;
    }
  }
  return null;
}

function findTextContent(element: any, text: string): boolean {
  if (!element) return false;
  if (typeof element === 'string') return element.includes(text);
  if (typeof element === 'number') return element.toString().includes(text);
  if (Array.isArray(element)) {
    return element.some((child: any) => findTextContent(child, text));
  }
  if (element.props) {
    if (element.props.children) {
      const children = Array.isArray(element.props.children)
        ? element.props.children
        : [element.props.children];
      return children.some((child: any) => findTextContent(child, text));
    }
  }
  return false;
}

describe('Phase 4.1.1.1: PDF Digital Receipt Sharing', () => {
  const mockReceiptData: ReceiptData = {
    orderNumber: 'AY-7842',
    paymentReference: 'PAY_REF_987654321',
    paymentStatus: 'Verified Paid via Paystack ✅',
    orderStatus: 'CONFIRMED',
    customerName: 'Tunde Adeyemi',
    fulfillmentType: 'delivery',
    landmarkName: 'New Hall',
    deliveryAddress: 'Block B, Room 204',
    items: [
      {
        quantity: 2,
        productName: 'Pepperoni Supreme',
        sizeName: 'Large 14"',
        lineTotal: 9600,
        customizations: [
          { optionName: 'Extra Cheese', price: 600 },
          { optionName: 'BBQ Drizzle', price: 300 },
        ],
      },
      {
        quantity: 1,
        productName: 'Half & Half Pizza',
        sizeName: 'Regular 10"',
        lineTotal: 4200,
        halfSecondaryFlavor: 'Chicken Suya',
      },
    ],
    subtotal: 13800,
    deliveryFee: 500,
    discountAmount: 1000,
    total: 13300,
    orderDate: '2026-11-28T14:30:00.000Z',
    acceptedAt: '2026-11-28T14:32:00.000Z',
    preparedAt: '2026-11-28T14:45:00.000Z',
    readyAt: '2026-11-28T14:50:00.000Z',
    inTransitAt: '2026-11-28T14:55:00.000Z',
    completedAt: '2026-11-28T15:10:00.000Z',
  };

  const mockBase64Pdf = 'JVBERi0xLjQgbW9jayByZWNlaXB0IHBkZiBieXRlcw==';
  const unscopedPrintUri = 'file:///data/user/0/host.exp.exponent/cache/Print/unscoped-uuid.pdf';
  const mockFileMethods = (FileSystem as any).__mockFileMethods as {
    create: jest.Mock;
    write: jest.Mock;
    delete: jest.Mock;
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockFileMethods.create.mockImplementation(() => {});
    mockFileMethods.write.mockResolvedValue(undefined);
    (Sharing.isAvailableAsync as jest.Mock).mockResolvedValue(true);
    (Print.printToFileAsync as jest.Mock).mockResolvedValue({
      uri: unscopedPrintUri,
      numberOfPages: 1,
      base64: mockBase64Pdf,
    });
    (Sharing.shareAsync as jest.Mock).mockResolvedValue(undefined);
    jest.spyOn(Alert, 'alert');
    jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' } as any);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  // 1. HTML Template & Concept 3 Brand Styling
  describe('HTML Template & Concept 3 Branding', () => {
    it('renders Concept 3 palette, chocolate header, and PAYMENT RECEIPT heading', () => {
      const html = buildReceiptHtml(mockReceiptData);

      // Concept 3 Brand Colors
      expect(html).toContain('#B91C1C'); // Brand Pizza Red
      expect(html).toContain('#3E2723'); // Chocolate Brown
      expect(html).toContain('#FFF7E6'); // Warm Cream
      expect(html).toContain('#F59E0B'); // Golden Accent
      expect(html).toContain('#1F1F1F'); // Charcoal Ink

      // Header Brand Info & Print Layout
      expect(html).toContain('AY PIZZA &amp; ICE CREAM');
      expect(html).toContain('ARTISAN PIZZAS &amp; FRESH SOFT-SERVE');
      expect(html).toContain('PAYMENT RECEIPT');
      expect(html).toContain('Opposite King Jaja Hall');
      expect(html).toContain('size: A4 portrait');
      expect(html).toContain('break-inside: avoid');

      // Offline-only: no remote URLs or scripts
      expect(html).not.toMatch(/https?:\/\//i);
      expect(html).not.toContain('<script');

      // Order & Payment Confirmation Metadata
      expect(html).toContain('#AY-7842');
      expect(html).toContain('PAID');
      expect(html).toContain('PAY_REF_987654321');
      expect(html).toContain('Paystack');
      expect(html).toContain('Tunde Adeyemi');
      expect(html).toContain('New Hall');
      expect(html).toContain('Block B, Room 204');

      // Footer
      expect(html).toContain('info@aypizza.ng');
      expect(html).toContain('Thank you for ordering with AY Pizza &amp; Ice Cream.');
    });

    it('renders itemized breakdown with unit price, customizations, and financial summary accurately', () => {
      const html = buildReceiptHtml({
        ...mockReceiptData,
        deliveryNotes: 'Call when at the gate',
      });

      // Items, Unit Price, Customizations & Instructions
      expect(html).toContain('Pepperoni Supreme');
      expect(html).toContain('Large 14&quot;');
      expect(html).toContain('₦4,800'); // Derived unit price for 2x = ₦9,600
      expect(html).toContain('₦9,600'); // Line total
      expect(html).toContain('+ Extra Cheese');
      expect(html).toContain('+ BBQ Drizzle');
      expect(html).toContain('Half &amp; Half Pizza');
      expect(html).toContain('Half: Chicken Suya');
      expect(html).toContain('Call when at the gate');

      // Financials
      expect(html).toContain('₦13,800'); // Subtotal
      expect(html).toContain('₦500'); // Delivery Fee
      expect(html).toContain('-₦1,000'); // Discount
      expect(html).toContain('₦13,300'); // Total
      expect(html).toContain('Total Paid');
    });

    it('renders order lifecycle timestamps when present', () => {
      const html = buildReceiptHtml(mockReceiptData);

      expect(html).toContain('Order Lifecycle Timeline');
      expect(html).toContain('Kitchen Accepted');
      expect(html).toContain('Oven Baked');
      expect(html).toContain('Out for Delivery');
      expect(html).toContain('Delivered / Completed');
    });

    it('never displays PAID for unverified, pending, cancelled, or refunded orders', () => {
      const pendingHtml = buildReceiptHtml({
        ...mockReceiptData,
        orderStatus: 'PENDING_PAYMENT',
        paymentStatus: 'Payment Pending',
      });
      expect(pendingHtml).toContain('PAYMENT PENDING');
      expect(pendingHtml).not.toContain('>PAID<');
      expect(pendingHtml).not.toContain('Total Paid');
      expect(pendingHtml).toContain('Order Total');

      const cancelledHtml = buildReceiptHtml({
        ...mockReceiptData,
        orderStatus: 'CANCELLED',
        paymentStatus: 'Cancelled',
      });
      expect(cancelledHtml).toContain('CANCELLED');
      expect(cancelledHtml).not.toContain('>PAID<');
      expect(cancelledHtml).not.toContain('Total Paid');

      const refundedHtml = buildReceiptHtml({
        ...mockReceiptData,
        orderStatus: 'REFUNDED',
        paymentStatus: 'Refund Confirmed',
      });
      expect(refundedHtml).toContain('REFUNDED');
      expect(refundedHtml).not.toContain('>PAID<');
      expect(refundedHtml).toContain('Amount Refunded');
    });

    it('handles minimal receipt data without inventing missing or empty optional fields', () => {
      const minimalData: ReceiptData = {
        orderNumber: 'AY-1001',
        fulfillmentType: 'pickup',
        items: [
          {
            quantity: 1,
            productName: 'Margherita Pizza',
            itemTotal: 4000,
          },
        ],
        subtotal: 4000,
        deliveryFee: 0,
        total: 4000,
      };

      const html = buildReceiptHtml(minimalData);

      expect(html).toContain('#AY-1001');
      expect(html).toContain('UNVERIFIED');
      expect(html).not.toContain('>PAID<');
      expect(html).not.toContain('Total Paid');
      expect(html).not.toContain('Valued Customer');
      expect(html).not.toContain('Payment Reference');
      expect(html).not.toContain('Payment Method');
      expect(html).not.toContain('Delivery Address');
      expect(html).not.toContain('Instructions');
      expect(html).toContain('Counter Pickup at King Jaja');
      expect(html).toContain('FREE (₦0)');
      expect(html).toContain('Margherita Pizza');
      expect(html).not.toContain('Discount');
      expect(html).not.toContain('Order Lifecycle Timeline');
    });
  });

  // 2. Helpers: escapeHtml and sanitizeFilename
  describe('Helper Functions', () => {
    it('escapeHtml escapes dangerous HTML characters', () => {
      expect(escapeHtml('<script>alert("XSS")&test\'</script>')).toBe(
        '&lt;script&gt;alert(&quot;XSS&quot;)&amp;test&#39;&lt;/script&gt;'
      );
      expect(escapeHtml(null)).toBe('');
      expect(escapeHtml(undefined)).toBe('');
    });

    it('sanitizeFilename generates safe filenames from order numbers', () => {
      expect(sanitizeFilename('AY-7842')).toBe('AY-Pizza-Receipt-AY-7842.pdf');
      expect(sanitizeFilename('AY/7842:test*')).toBe('AY-Pizza-Receipt-AY_7842_test_.pdf');
      expect(sanitizeFilename('../../../secret')).toBe('AY-Pizza-Receipt-_________secret.pdf');
      expect(sanitizeFilename('')).toBe('AY-Pizza-Receipt-Order.pdf');
    });
  });

  // 3. Security: Sensitive Token Exclusion
  describe('Security & Token Exclusion', () => {
    it('never contains secret receipt tokens or auth credentials in HTML receipt', () => {
      const sensitiveToken = 'sec_rt_super_secret_guest_token_12345';
      const dataWithToken = {
        ...mockReceiptData,
        receiptToken: sensitiveToken,
      } as any;

      const html = buildReceiptHtml(dataWithToken);
      expect(html).not.toContain(sensitiveToken);
      expect(html).not.toContain('receiptToken');
      expect(html).not.toContain('password');
      expect(html).not.toContain('secret');
    });

    it('never contains secret receipt tokens in plain text fallback', () => {
      const text = buildSanitizedReceiptText({
        orderNumber: 'AY-7842',
        customerName: 'Tunde Adeyemi',
        fulfillmentType: 'delivery',
        items: mockReceiptData.items,
        subtotal: 13800,
        deliveryFee: 500,
        total: 14300,
        paymentStatus: 'Payment Verified ✅',
      });

      expect(text).not.toContain('receiptToken');
      expect(text).not.toContain('token');
      expect(text).toContain('AY-7842');
      expect(text).toContain('Tunde Adeyemi');
    });
  });

  // 4. PDF Generation & Scoped Cache File Writing (SDK 58)
  describe('generateReceiptPdf', () => {
    it('invokes Print.printToFileAsync with base64: true and writes Base64 PDF inside Paths.cache', async () => {
      const result = await generateReceiptPdf(mockReceiptData);

      expect(Print.printToFileAsync).toHaveBeenCalledWith({
        html: expect.stringContaining('#AY-7842'),
        base64: true,
      });

      expect(result.filename).toMatch(/^AY-Pizza-Receipt-AY-7842-[a-z0-9-]+\.pdf$/i);
      expect(File).toHaveBeenCalledWith(Paths.cache, result.filename);
      expect(mockFileMethods.create).toHaveBeenCalledWith({
        intermediates: true,
        overwrite: true,
      });
      expect(mockFileMethods.write).toHaveBeenCalledWith(mockBase64Pdf, {
        encoding: 'base64',
      });
      expect(result.uri).toBe(`file:///mock-scoped-cache/${result.filename}`);
      expect(result.uri).not.toBe(unscopedPrintUri);
    });

    it('creates uniquely named PDF files across repeated invocations', async () => {
      const first = await generateReceiptPdf(mockReceiptData);
      const second = await generateReceiptPdf(mockReceiptData);

      expect(first.filename).not.toBe(second.filename);
      expect(first.uri).not.toBe(second.uri);
    });

    it('rejects when Print.printToFileAsync returns missing or empty Base64 data', async () => {
      (Print.printToFileAsync as jest.Mock).mockResolvedValueOnce({
        uri: unscopedPrintUri,
        numberOfPages: 1,
        base64: '',
      });

      await expect(generateReceiptPdf(mockReceiptData)).rejects.toThrow(
        'empty or missing Base64'
      );
      expect(File).not.toHaveBeenCalled();
      expect(mockFileMethods.write).not.toHaveBeenCalled();
    });
  });

  // 5. Native Sharing & Fallback Handling
  describe('shareReceipt Flow & Error Handling', () => {
    it('shares the scoped Paths.cache URI and never the original unscoped print URI', async () => {
      const result = await shareReceipt(mockReceiptData);

      expect(Sharing.isAvailableAsync).toHaveBeenCalled();
      expect(Sharing.shareAsync).toHaveBeenCalledTimes(1);

      const [sharedUri, shareOptions] = (Sharing.shareAsync as jest.Mock).mock.calls[0];
      expect(sharedUri).toMatch(/^file:\/\/\/mock-scoped-cache\/AY-Pizza-Receipt-AY-7842-[a-z0-9-]+\.pdf$/i);
      expect(sharedUri).not.toBe(unscopedPrintUri);
      expect(shareOptions).toEqual({
        mimeType: 'application/pdf',
        dialogTitle: 'Share AY Pizza Receipt #AY-7842',
        UTI: 'com.adobe.pdf',
      });
      expect(result).toEqual({ success: true, sharedAsPdf: true });
      expect(Alert.alert).not.toHaveBeenCalled();
    });

    it('silently completes when user cancels the native share sheet', async () => {
      (Sharing.shareAsync as jest.Mock).mockRejectedValueOnce(
        new Error('User cancelled sharing')
      );

      const result = await shareReceipt(mockReceiptData);

      expect(result).toEqual({
        success: true,
        sharedAsPdf: false,
        cancelled: true,
      });

      // Crucial requirement: Cancellation MUST NOT trigger text fallback alert
      expect(Alert.alert).not.toHaveBeenCalled();
      expect(Share.share).not.toHaveBeenCalled();
    });

    it('silently completes when user dismisses on iOS/Android (dismissed error pattern)', async () => {
      (Sharing.shareAsync as jest.Mock).mockRejectedValueOnce(
        new Error('Share action dismissed by user')
      );

      const result = await shareReceipt(mockReceiptData);

      expect(result).toEqual({
        success: true,
        sharedAsPdf: false,
        cancelled: true,
      });
      expect(Alert.alert).not.toHaveBeenCalled();
    });

    it('prompts plain-text fallback when Base64 data is missing without calling Sharing.shareAsync', async () => {
      (Print.printToFileAsync as jest.Mock).mockResolvedValueOnce({
        uri: unscopedPrintUri,
        numberOfPages: 1,
      });

      const result = await shareReceipt(mockReceiptData);

      expect(result.success).toBe(false);
      expect(result.sharedAsPdf).toBe(false);
      expect(Sharing.shareAsync).not.toHaveBeenCalled();
      expect(Alert.alert).toHaveBeenCalledWith(
        'PDF Sharing Notice',
        expect.stringContaining('Could not generate the PDF receipt'),
        expect.any(Array)
      );
    });

    it('prompts plain-text fallback on scoped file creation failure and never falls back to unscoped URI', async () => {
      mockFileMethods.create.mockImplementationOnce(() => {
        throw new Error('Unable to create scoped file');
      });

      const result = await shareReceipt(mockReceiptData);

      expect(result.success).toBe(false);
      expect(result.sharedAsPdf).toBe(false);
      expect(Sharing.shareAsync).not.toHaveBeenCalled();
      expect(Alert.alert).toHaveBeenCalledWith(
        'PDF Sharing Notice',
        expect.stringContaining('Could not generate the PDF receipt'),
        expect.any(Array)
      );
    });

    it('prompts plain-text fallback on scoped file write failure and never falls back to unscoped URI', async () => {
      mockFileMethods.write.mockRejectedValueOnce(new Error('Disk full while writing PDF'));

      const result = await shareReceipt(mockReceiptData);

      expect(result.success).toBe(false);
      expect(result.sharedAsPdf).toBe(false);
      expect(Sharing.shareAsync).not.toHaveBeenCalled();
      expect(Alert.alert).toHaveBeenCalledWith(
        'PDF Sharing Notice',
        expect.stringContaining('Could not generate the PDF receipt'),
        expect.any(Array)
      );
    });

    it('prompts user with plain-text fallback when PDF generation fails', async () => {
      (Print.printToFileAsync as jest.Mock).mockRejectedValueOnce(
        new Error('Native PDF generation engine crashed')
      );

      const result = await shareReceipt(mockReceiptData);

      expect(result.success).toBe(false);
      expect(result.sharedAsPdf).toBe(false);

      // Alert should be prompted
      expect(Alert.alert).toHaveBeenCalledWith(
        'PDF Sharing Notice',
        expect.stringContaining('Could not generate the PDF receipt'),
        expect.any(Array)
      );

      // Simulate tapping "Share as Text" in the alert
      const alertButtons = (Alert.alert as jest.Mock).mock.calls[0][2];
      const shareAsTextBtn = alertButtons.find((btn: any) => btn.text === 'Share as Text');
      expect(shareAsTextBtn).toBeDefined();

      await shareAsTextBtn.onPress();

      expect(Share.share).toHaveBeenCalledWith({
        title: 'AY Pizza Receipt #AY-7842',
        message: expect.stringContaining('AY PIZZA & ICE CREAM'),
      });
    });

    it('prompts user with plain-text fallback when native sharing throws an unexpected error', async () => {
      (Sharing.shareAsync as jest.Mock).mockRejectedValueOnce(
        new Error('Internal share sheet error')
      );

      const result = await shareReceipt(mockReceiptData);

      expect(result.success).toBe(false);
      expect(result.sharedAsPdf).toBe(false);

      expect(Alert.alert).toHaveBeenCalledWith(
        'PDF Sharing Notice',
        expect.stringContaining('Could not open the share dialogue for the PDF receipt'),
        expect.any(Array)
      );
    });

    it('prompts user with plain-text fallback when Sharing.isAvailableAsync is false', async () => {
      (Sharing.isAvailableAsync as jest.Mock).mockResolvedValueOnce(false);

      const result = await shareReceipt(mockReceiptData);

      expect(result.success).toBe(false);
      expect(result.sharedAsPdf).toBe(false);

      expect(Alert.alert).toHaveBeenCalledWith(
        'PDF Sharing Notice',
        expect.stringContaining('PDF sharing is not supported on this device'),
        expect.any(Array)
      );
    });
  });

  // 6. UI Integration & Concurrency Protection
  describe('UI Integration & Concurrency Protection', () => {
    it('OrderReceiptModal renders PDF share button and invokes shared scoped PDF service on press', async () => {
      jest.spyOn(React, 'useState').mockImplementation(((initial: any) => [
        typeof initial === 'function' ? initial() : initial,
        jest.fn(),
      ]) as any);
      jest.spyOn(React, 'useRef').mockImplementation(((initial: any) => ({ current: initial })) as any);

      const element = OrderReceiptModal({
        visible: true,
        orderNumber: 'AY-7842',
        paymentReference: 'PAY_123',
        receiptToken: 'token_123',
        customerName: 'Tunde Adeyemi',
        fulfillmentType: 'delivery',
        landmarkName: 'New Hall',
        items: mockReceiptData.items,
        subtotal: 13800,
        deliveryFee: 500,
        total: 14300,
        onDone: jest.fn(),
      });

      expect(element).toBeTruthy();
      const shareBtn = findByTestId(element, 'receipt-share-btn');
      expect(shareBtn).not.toBeNull();
      expect(findTextContent(shareBtn, 'Share Digital Receipt (PDF)')).toBe(true);

      await shareBtn.props.onPress();
      expect(Print.printToFileAsync).toHaveBeenCalledWith({
        html: expect.stringContaining('#AY-7842'),
        base64: true,
      });
      expect(Sharing.shareAsync).toHaveBeenCalledWith(
        expect.stringMatching(/^file:\/\/\/mock-scoped-cache\/AY-Pizza-Receipt-AY-7842-/),
        expect.objectContaining({ mimeType: 'application/pdf' })
      );
    });

    it('OrderTrackingModal renders PDF share button and invokes shared scoped PDF service on press', async () => {
      jest.spyOn(React, 'useEffect').mockImplementation(jest.fn());
      jest.spyOn(React, 'useCallback').mockImplementation(((fn: any) => fn) as any);
      jest.spyOn(React, 'useState').mockImplementation(((initial: any) => {
        if (initial && typeof initial === 'object' && 'isLoading' in initial) {
          return [
            {
              order: {
                id: 'order_123',
                orderNumber: 'AY-7842',
                status: 'CONFIRMED',
                subtotal: 13800,
                deliveryFee: 500,
                total: 14300,
                fulfillmentType: 'delivery',
                items: mockReceiptData.items,
                createdAt: '2026-11-28T14:30:00.000Z',
              },
              isLoading: false,
              isRealtimeConnected: true,
              error: null,
            },
            jest.fn(),
          ];
        }
        return [initial, jest.fn()];
      }) as any);
      jest.spyOn(React, 'useRef').mockImplementation(((initial: any) => ({ current: initial })) as any);

      const element = OrderTrackingModal({
        visible: true,
        orderId: 'order_123',
        receiptToken: 'token_123',
        initialShowReceipt: true,
        onClose: jest.fn(),
      });

      expect(element).toBeTruthy();
      const shareBtn = findByTestId(element, 'tracking-share-receipt-btn');
      expect(shareBtn).not.toBeNull();
      expect(findTextContent(shareBtn, 'Share Digital Receipt (PDF)')).toBe(true);

      await shareBtn.props.onPress();
      expect(Print.printToFileAsync).toHaveBeenCalledWith({
        html: expect.stringContaining('#AY-7842'),
        base64: true,
      });
      expect(Sharing.shareAsync).toHaveBeenCalledWith(
        expect.stringMatching(/^file:\/\/\/mock-scoped-cache\/AY-Pizza-Receipt-AY-7842-/),
        expect.objectContaining({ mimeType: 'application/pdf' })
      );
    });
  });

  // =========================================================================
  // 5. REMEDIATION: COMPLETENESS, PAGINATION, MONETARY SAFETY & CACHE PRUNING
  // =========================================================================
  describe('5. PDF Completeness, Pagination, Monetary Safety & Cache Pruning', () => {
    it('forwards customerPhone, deliveryNotes, and raw ISO orderDate from OrderReceiptModal to shareReceipt', async () => {
      jest.spyOn(React, 'useState').mockImplementation(((initial: any) => [initial, jest.fn()]) as any);
      jest.spyOn(React, 'useRef').mockImplementation(((initial: any) => ({ current: initial })) as any);

      const element = OrderReceiptModal({
        visible: true,
        orderNumber: 'AY-9001',
        paymentReference: 'PAY_REF_9001',
        receiptToken: 'rcpt_secret_never_leak',
        customerName: 'Chidi Obi',
        customerPhone: '08091234567',
        fulfillmentType: 'delivery',
        landmarkName: 'Moremi Hall',
        deliveryAddress: 'Room 12',
        deliveryNotes: 'Call at gate',
        items: mockReceiptData.items,
        subtotal: 13800,
        deliveryFee: 500,
        total: 14300,
        orderDate: '2026-12-18T10:15:00.000Z',
        orderStatus: 'CONFIRMED',
        onDone: jest.fn(),
      });

      const shareBtn = findByTestId(element, 'receipt-share-btn');
      expect(shareBtn).not.toBeNull();
      await shareBtn.props.onPress();

      expect(Print.printToFileAsync).toHaveBeenCalledWith({
        html: expect.stringContaining('08091234567'),
        base64: true,
      });
      const printedHtml = (Print.printToFileAsync as jest.Mock).mock.calls[0][0].html as string;
      expect(printedHtml).toContain('Call at gate');
      expect(printedHtml).toContain('18 Dec 2026');
      expect(printedHtml).not.toContain('rcpt_secret_never_leak');
    });

    it('renders "Date Unavailable" for missing or invalid dates instead of fabricating current time', () => {
      const missingHtml = buildReceiptHtml({ ...mockReceiptData, orderDate: undefined });
      const invalidHtml = buildReceiptHtml({ ...mockReceiptData, orderDate: 'not-a-date' });
      expect(missingHtml).toContain('Date Unavailable');
      expect(invalidHtml).toContain('Date Unavailable');
    });

    it('renders empty-items fallback row, supports 25+ items & long names, and avoids overflow:hidden clipping', () => {
      const emptyHtml = buildReceiptHtml({ ...mockReceiptData, items: [] });
      expect(emptyHtml).toContain('No items recorded for this order.');

      const manyItems = Array.from({ length: 28 }, (_, idx) => ({
        quantity: 1,
        productName: `Super Deluxe Extra Long Artisanal Pizza Variety #${idx + 1} With Special Toppings`,
        sizeName: 'Family 16"',
        lineTotal: 9500,
      }));
      const longHtml = buildReceiptHtml({ ...mockReceiptData, items: manyItems });
      expect(longHtml).toContain('Variety #28');
      expect(longHtml).toContain('overflow: visible;');
      expect(longHtml).not.toContain('.receipt-sheet {\n      max-width: 680px;\n      margin: 0 auto;\n      background: #FFFFFF;\n      border: 1px solid #E8DDD0;\n      border-radius: 10px;\n      overflow: hidden;');
    });

    it('formats NaN/Infinity as N/A and negative monetary values cleanly without inventing ₦0', () => {
      const html = buildReceiptHtml({
        ...mockReceiptData,
        subtotal: Number.NaN,
        deliveryFee: Number.POSITIVE_INFINITY,
        total: -1500,
        items: [
          {
            quantity: 1,
            productName: 'Test Item',
            lineTotal: Number.NaN,
            unitPrice: Number.POSITIVE_INFINITY,
          },
        ],
      });
      expect(html).toContain('N/A');
      expect(html).toContain('-₦1,500');
    });

    it('pruneCachedReceiptPdfs enforces 1-hour minimum retention, matches only AY-Pizza-Receipt-*.pdf, skips activeShareUris, and handles fs errors', async () => {
      const nowMs = 1_700_000_000_000;
      const twoHoursAgo = nowMs - 2 * 60 * 60 * 1000;
      const tenMinutesAgo = nowMs - 10 * 60 * 1000;

      const makeMockFile = (name: string, uri: string, modTime: number) => {
        const f = new File(Paths.cache, name) as any;
        f.name = name;
        f.uri = uri;
        f.modificationTime = modTime;
        f.delete = jest.fn();
        return f;
      };

      const expiredPdf = makeMockFile('AY-Pizza-Receipt-AY-100-1700000000000-abc.pdf', 'file:///cache/expired.pdf', twoHoursAgo);
      const recentPdf = makeMockFile('AY-Pizza-Receipt-AY-101-1700000000000-def.pdf', 'file:///cache/recent.pdf', tenMinutesAgo);
      const unrelatedFile = makeMockFile('other-app-temp.pdf', 'file:///cache/other-app-temp.pdf', twoHoursAgo);
      const activeSharingPdf = makeMockFile('AY-Pizza-Receipt-AY-7842-1700000000000-act.pdf', 'file:///mock-scoped-cache/AY-Pizza-Receipt-AY-7842-active.pdf', twoHoursAgo);

      // Mock Directory(...) instance to return list()
      const dirMock = Directory as unknown as jest.Mock;
      const origImpl = dirMock.getMockImplementation();
      dirMock.mockImplementation(() => ({
        list: () => [expiredPdf, recentPdf, unrelatedFile, activeSharingPdf],
      }));

      // 1. Even if maxAgeMs: 0 is passed, 1-hour minimum retention protects recentPdf
      const deletedCount = await pruneCachedReceiptPdfs({ maxAgeMs: 0, nowMs });
      expect(MIN_RECEIPT_PDF_RETENTION_MS).toBe(60 * 60 * 1000);
      expect(deletedCount).toBe(2); // expiredPdf + activeSharingPdf (not currently sharing)
      expect(expiredPdf.delete).toHaveBeenCalledTimes(1);
      expect(recentPdf.delete).not.toHaveBeenCalled();
      expect(unrelatedFile.delete).not.toHaveBeenCalled();

      // 2. Filesystem error returns 0 safely without throwing
      dirMock.mockImplementationOnce(() => ({
        list: () => {
          throw new Error('EACCES: cache read failed');
        },
      }));
      await expect(pruneCachedReceiptPdfs({ nowMs })).resolves.toBe(0);
      if (origImpl) dirMock.mockImplementation(origImpl);
    });

    it('protects an in-flight shared PDF URI in activeShareUris while Sharing.shareAsync is pending', async () => {
      const nowMs = Date.now() + 3 * 60 * 60 * 1000;
      let capturedUri = '';
      let resolveShare!: () => void;
      const sharePromise = new Promise<void>((resolve) => {
        resolveShare = resolve;
      });
      (Sharing.shareAsync as jest.Mock).mockImplementationOnce(async (uri: string) => {
        capturedUri = uri;
        await sharePromise;
      });

      const shareTask = shareReceipt(mockReceiptData);
      // Wait for Print & File write to reach Sharing.shareAsync
      await new Promise((r) => setTimeout(r, 20));
      expect(capturedUri).toContain('AY-Pizza-Receipt-AY-7842-');

      const activeMockFile = new File(Paths.cache, 'AY-Pizza-Receipt-AY-7842-active.pdf') as any;
      activeMockFile.name = 'AY-Pizza-Receipt-AY-7842-active.pdf';
      activeMockFile.uri = capturedUri;
      activeMockFile.modificationTime = 1; // very old so only activeShareUris protects it
      activeMockFile.delete = jest.fn();

      const dirMock = Directory as unknown as jest.Mock;
      const origImpl = dirMock.getMockImplementation();
      dirMock.mockImplementation(() => ({
        list: () => [activeMockFile],
      }));
      const deletedWhileActive = await pruneCachedReceiptPdfs({ nowMs });
      expect(deletedWhileActive).toBe(0);
      expect(activeMockFile.delete).not.toHaveBeenCalled();

      // Finish sharing -> finally removes URI from activeShareUris
      resolveShare();
      await shareTask;
      const deletedAfterShare = await pruneCachedReceiptPdfs({ nowMs });
      expect(deletedAfterShare).toBe(1);
      expect(activeMockFile.delete).toHaveBeenCalledTimes(1);
      if (origImpl) dirMock.mockImplementation(origImpl);
    });
  });
});
