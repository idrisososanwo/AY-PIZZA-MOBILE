/**
 * AY PIZZA — PHASE 4.2.6 TEST SUITE
 * Paystack External Browser Deep-Link Recovery (`aypizza://payment-callback`)
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  parsePaystackCallbackUrl,
  savePendingPaymentContext,
  getPendingPaymentContext,
  clearPendingPaymentContext,
  createPaystackCallbackDeduplicator,
  doesActiveCheckoutMatchCallback,
  prepareExternalBrowserPaymentHandoff,
  handleExternalPaystackCallbackUrl,
} from '../domains/payment/paystack-deep-link';
import { paymentService } from '../domains/payment/payment-service';
import { orderService } from '../domains/order/order-service';
import { GuestReceiptStore } from '../domains/order/guest-receipt-store';

/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require('fs');
const path = require('path');
declare const __dirname: string;

describe('Phase 4.2.6 — Paystack Deep-Link Recovery', () => {
  const appSource = fs.readFileSync(path.resolve(__dirname, '../../App.tsx'), 'utf-8');
  const checkoutSource = fs.readFileSync(
    path.resolve(__dirname, '../components/CheckoutModal.tsx'),
    'utf-8'
  );

  beforeEach(async () => {
    jest.restoreAllMocks();
    await AsyncStorage.clear();
    await GuestReceiptStore.clearAllReceipts();
  });

  describe('1. URL Parsing & Validation', () => {
    it('accepts valid aypizza://payment-callback URLs with trxref/reference', () => {
      const parsed = parsePaystackCallbackUrl(
        'aypizza://payment-callback?trxref=ay_ref_1001&reference=ay_ref_1001'
      );
      expect(parsed.matched).toBe(true);
      if (parsed.matched) {
        expect(parsed.reference).toBe('ay_ref_1001');
        expect(parsed.dedupeKey).toBe('aypizza://payment-callback?ref=ay_ref_1001');
      }
    });

    it('rejects malformed URLs, unrelated routes, and unsupported schemes', () => {
      expect(parsePaystackCallbackUrl('')).toEqual({ matched: false, reason: 'EMPTY' });
      expect(parsePaystackCallbackUrl('not a valid url')).toEqual({
        matched: false,
        reason: 'MALFORMED_URL',
      });
      expect(parsePaystackCallbackUrl('https://checkout.paystack.com/abc')).toEqual({
        matched: false,
        reason: 'INVALID_SCHEME',
      });
      expect(parsePaystackCallbackUrl('aypizza://reset-password?code=123')).toEqual({
        matched: false,
        reason: 'UNRELATED_ROUTE',
      });
      expect(parsePaystackCallbackUrl('aypizza://other-route')).toEqual({
        matched: false,
        reason: 'UNRELATED_ROUTE',
      });
    });

    it('sanitizes/drops overly long or unsafe reference values cleanly', () => {
      const parsed = parsePaystackCallbackUrl(
        'aypizza://payment-callback?reference=<script>alert(1)</script>&status=success&paid=true'
      );
      expect(parsed.matched).toBe(true);
      if (parsed.matched) {
        expect(parsed.reference).toBeNull();
      }
    });
  });

  describe('2. Cold-Start & Server-Authoritative Settlement', () => {
    it('verifies valid callback via server-authoritative API and confirms order once', async () => {
      await GuestReceiptStore.saveReceipt('ord-426-1', 'AYP-4261', 'rcpt_secret_426', { ownershipScope: 'guest', ownerCustomerId: null });
      await savePendingPaymentContext({
        orderId: 'ord-426-1',
        orderNumber: 'AYP-4261',
        reference: 'ay_ref_4261',
        ownershipScope: 'guest',
        ownerCustomerId: null,
      });

      const verifySpy = jest
        .spyOn(paymentService, 'verifyPayment')
        .mockResolvedValueOnce({
          success: true,
          outcome: 'CONFIRMED',
          paymentReference: 'ay_ref_4261',
        } as any);
      const onPaymentConfirmed = jest.fn(async () => true);

      const outcome = await handleExternalPaystackCallbackUrl({
        rawUrl: 'aypizza://payment-callback?trxref=ay_ref_4261&reference=ay_ref_4261',
        deduplicator: createPaystackCallbackDeduplicator(),
        isActiveCheckoutHandling: () => false,
        isOrderAlreadyCompleted: () => false,
        onActiveCheckoutSignal: jest.fn(),
        onPaymentConfirmed,
      });

      expect(outcome.handled).toBe(true);
      expect(outcome.reason).toBe('VERIFIED_PAID');
      expect(verifySpy).toHaveBeenCalledTimes(1);
      expect(verifySpy).toHaveBeenCalledWith('ay_ref_4261', 'ord-426-1', 'rcpt_secret_426');
      expect(onPaymentConfirmed).toHaveBeenCalledTimes(1);
      expect(await getPendingPaymentContext()).toBeNull();
    });

    it('never marks order paid from spoofed callback query parameters when server reports FAILED', async () => {
      await GuestReceiptStore.saveReceipt('ord-426-2', 'AYP-4262', 'rcpt_secret_4262', { ownershipScope: 'guest', ownerCustomerId: null });
      await savePendingPaymentContext({
        orderId: 'ord-426-2',
        orderNumber: 'AYP-4262',
        reference: 'ay_ref_4262',
        ownershipScope: 'guest',
        ownerCustomerId: null,
      });

      jest.spyOn(paymentService, 'verifyPayment').mockResolvedValueOnce({
        success: false,
        outcome: 'FAILED',
        error: 'Transaction declined',
      } as any);
      jest.spyOn(orderService, 'getOrderReceipt').mockResolvedValueOnce({
        success: true,
        order: { id: 'ord-426-2', status: 'PENDING_PAYMENT' },
      } as any);
      const onPaymentConfirmed = jest.fn(async () => true);

      const outcome = await handleExternalPaystackCallbackUrl({
        rawUrl: 'aypizza://payment-callback?status=success&paid=true&reference=ay_ref_4262',
        deduplicator: createPaystackCallbackDeduplicator(),
        isActiveCheckoutHandling: () => false,
        isOrderAlreadyCompleted: () => false,
        onActiveCheckoutSignal: jest.fn(),
        onPaymentConfirmed,
      });

      expect(outcome.handled).toBe(true);
      expect(outcome.reason).toBe('FAILED_OR_CANCELLED');
      expect(onPaymentConfirmed).not.toHaveBeenCalled();
      expect(await getPendingPaymentContext()).not.toBeNull();
    });

    it('handles pending settlement cleanly without false success and retains pending context', async () => {
      await GuestReceiptStore.saveReceipt('ord-426-3', 'AYP-4263', 'rcpt_secret_4263', { ownershipScope: 'guest', ownerCustomerId: null });
      await savePendingPaymentContext({
        orderId: 'ord-426-3',
        orderNumber: 'AYP-4263',
        reference: 'ay_ref_4263',
        ownershipScope: 'guest',
        ownerCustomerId: null,
      });

      jest.spyOn(paymentService, 'verifyPayment').mockResolvedValueOnce({
        success: false,
        outcome: 'PENDING',
        error: 'Awaiting NIP bank confirmation',
      } as any);
      jest.spyOn(orderService, 'getOrderReceipt').mockResolvedValueOnce({
        success: true,
        order: { id: 'ord-426-3', status: 'PENDING_PAYMENT' },
      } as any);
      const onPaymentConfirmed = jest.fn(async () => true);

      const outcome = await handleExternalPaystackCallbackUrl({
        rawUrl: 'aypizza://payment-callback?reference=ay_ref_4263',
        deduplicator: createPaystackCallbackDeduplicator(),
        isActiveCheckoutHandling: () => false,
        isOrderAlreadyCompleted: () => false,
        onActiveCheckoutSignal: jest.fn(),
        onPaymentConfirmed,
      });

      expect(outcome.handled).toBe(true);
      expect(outcome.reason).toBe('PENDING_SETTLEMENT');
      expect(onPaymentConfirmed).not.toHaveBeenCalled();
      expect(await getPendingPaymentContext()).not.toBeNull();
    });

    it('rejects mismatched callback reference and never calls verifyPayment for wrong order', async () => {
      await GuestReceiptStore.saveReceipt('ord-426-4', 'AYP-4264', 'rcpt_4264', { ownershipScope: 'guest', ownerCustomerId: null });
      await savePendingPaymentContext({
        orderId: 'ord-426-4',
        orderNumber: 'AYP-4264',
        reference: 'ay_ref_expected',
        ownershipScope: 'guest',
        ownerCustomerId: null,
      });

      const verifySpy = jest.spyOn(paymentService, 'verifyPayment');
      const outcome = await handleExternalPaystackCallbackUrl({
        rawUrl: 'aypizza://payment-callback?reference=ay_ref_different',
        deduplicator: createPaystackCallbackDeduplicator(),
        isActiveCheckoutHandling: () => false,
        isOrderAlreadyCompleted: () => false,
        onActiveCheckoutSignal: jest.fn(),
        onPaymentConfirmed: jest.fn(async () => true),
      });

      expect(outcome.handled).toBe(false);
      expect(outcome.reason).toBe('REFERENCE_MISMATCH');
      expect(verifySpy).not.toHaveBeenCalled();
    });

    it('handles network interruption safely as ambiguous without marking paid', async () => {
      await GuestReceiptStore.saveReceipt('ord-426-net', 'AYP-426N', 'rcpt_net', { ownershipScope: 'guest', ownerCustomerId: null });
      await savePendingPaymentContext({
        orderId: 'ord-426-net',
        orderNumber: 'AYP-426N',
        reference: 'ay_ref_net',
        ownershipScope: 'guest',
        ownerCustomerId: null,
      });

      jest.spyOn(paymentService, 'verifyPayment').mockRejectedValueOnce(new Error('Network down'));
      jest.spyOn(orderService, 'getOrderReceipt').mockRejectedValueOnce(new Error('Network down'));
      const onPaymentConfirmed = jest.fn(async () => true);

      const outcome = await handleExternalPaystackCallbackUrl({
        rawUrl: 'aypizza://payment-callback?reference=ay_ref_net',
        deduplicator: createPaystackCallbackDeduplicator(),
        isActiveCheckoutHandling: () => false,
        isOrderAlreadyCompleted: () => false,
        onActiveCheckoutSignal: jest.fn(),
        onPaymentConfirmed,
      });

      expect(outcome.handled).toBe(true);
      expect(outcome.reason).toBe('AMBIGUOUS_OR_NETWORK_ERROR');
      expect(onPaymentConfirmed).not.toHaveBeenCalled();
    });
  });

  describe('3. Foreground Delegation, Deduplication & App Lifecycle Contracts', () => {
    it('delegates foreground callback to active CheckoutModal when CheckoutModal is visible', async () => {
      const deduplicator = createPaystackCallbackDeduplicator();
      const onActiveCheckoutSignal = jest.fn();
      const verifySpy = jest.spyOn(paymentService, 'verifyPayment');

      const outcome = await handleExternalPaystackCallbackUrl({
        rawUrl: 'aypizza://payment-callback?reference=ay_ref_fg',
        deduplicator,
        isActiveCheckoutHandling: () => true,
        isOrderAlreadyCompleted: () => false,
        onActiveCheckoutSignal,
        onPaymentConfirmed: jest.fn(async () => true),
      });

      expect(outcome.handled).toBe(true);
      expect(outcome.reason).toBe('DELEGATED_TO_ACTIVE_CHECKOUT');
      expect(onActiveCheckoutSignal).toHaveBeenCalledTimes(1);
      expect(verifySpy).not.toHaveBeenCalled();
    });

    it('deduplicates repeated callbacks (e.g. cold-start getInitialURL followed by url event)', async () => {
      await GuestReceiptStore.saveReceipt('ord-426-dup', 'AYP-426D', 'rcpt_dup', { ownershipScope: 'guest', ownerCustomerId: null });
      await savePendingPaymentContext({
        orderId: 'ord-426-dup',
        orderNumber: 'AYP-426D',
        reference: 'ay_ref_dup',
        ownershipScope: 'guest',
        ownerCustomerId: null,
      });

      const deduplicator = createPaystackCallbackDeduplicator();
      const verifySpy = jest.spyOn(paymentService, 'verifyPayment').mockResolvedValue({
        success: true,
        outcome: 'CONFIRMED',
        paymentReference: 'ay_ref_dup',
      } as any);
      const onPaymentConfirmed = jest.fn(async () => true);

      const first = await handleExternalPaystackCallbackUrl({
        rawUrl: 'aypizza://payment-callback?reference=ay_ref_dup',
        deduplicator,
        isActiveCheckoutHandling: () => false,
        isOrderAlreadyCompleted: () => false,
        onActiveCheckoutSignal: jest.fn(),
        onPaymentConfirmed,
      });

      const second = await handleExternalPaystackCallbackUrl({
        rawUrl: 'aypizza://payment-callback?trxref=ay_ref_dup&reference=ay_ref_dup',
        deduplicator,
        isActiveCheckoutHandling: () => false,
        isOrderAlreadyCompleted: () => false,
        onActiveCheckoutSignal: jest.fn(),
        onPaymentConfirmed,
      });

      expect(first.reason).toBe('VERIFIED_PAID');
      expect(second.handled).toBe(false);
      expect(second.reason).toBe('DUPLICATE_CALLBACK');
      expect(verifySpy).toHaveBeenCalledTimes(1);
      expect(onPaymentConfirmed).toHaveBeenCalledTimes(1);
    });

    it('prevents duplicate processing if WebView already completed the order before OS callback arrives', async () => {
      await GuestReceiptStore.saveReceipt('ord-426-wv', 'AYP-426W', 'rcpt_wv', { ownershipScope: 'guest', ownerCustomerId: null });
      await savePendingPaymentContext({
        orderId: 'ord-426-wv',
        orderNumber: 'AYP-426W',
        reference: 'ay_ref_wv',
        ownershipScope: 'guest',
        ownerCustomerId: null,
      });

      const verifySpy = jest.spyOn(paymentService, 'verifyPayment');
      const outcome = await handleExternalPaystackCallbackUrl({
        rawUrl: 'aypizza://payment-callback?reference=ay_ref_wv',
        deduplicator: createPaystackCallbackDeduplicator(),
        isActiveCheckoutHandling: () => false,
        isOrderAlreadyCompleted: (id) => id === 'ord-426-wv',
        onActiveCheckoutSignal: jest.fn(),
        onPaymentConfirmed: jest.fn(async () => true),
      });

      expect(outcome.handled).toBe(false);
      expect(outcome.reason).toBe('ALREADY_COMPLETED');
      expect(verifySpy).not.toHaveBeenCalled();
      expect(await getPendingPaymentContext()).toBeNull();
    });

    it('registers getInitialURL + url listener with clean unmount removal in App.tsx and AppState deduplication in CheckoutModal', () => {
      expect(appSource).toContain('Linking.getInitialURL()');
      expect(appSource).toContain("Linking.addEventListener('url'");
      expect(appSource).toContain('urlSub?.remove?.()');

      // CheckoutModal prevents AppState + deep-link overlap and enforces authoritative verification
      expect(checkoutSource).toContain('externalPaymentCallback');
      expect(checkoutSource).toContain('handledExternalCallbackNonceRef');
      expect(checkoutSource).toContain('Date.now() - lastVerifyAttemptAtRef.current < 2000');
      expect(checkoutSource).toContain('performAuthoritativeVerify({ silent: false })');
    });

    it('clears pending payment context cleanly', async () => {
      await savePendingPaymentContext({
        orderId: 'ord-clean',
        orderNumber: 'AYP-CLN',
        reference: 'ay_clean',
        ownershipScope: 'guest',
        ownerCustomerId: null,
      });
      await clearPendingPaymentContext();
      expect(await getPendingPaymentContext()).toBeNull();
    });

    it('matches active checkout strictly on Stage 3 visibility and payment reference (P426-1)', () => {
      expect(
        doesActiveCheckoutMatchCallback(
          { visible: true, checkoutStep: 3, orderId: 'ord-1', paymentReference: 'ref-active' },
          'ref-active'
        )
      ).toBe(true);

      // Step 1 or Step 2 checkout must NOT intercept deep links
      expect(
        doesActiveCheckoutMatchCallback(
          { visible: true, checkoutStep: 1, orderId: 'ord-1', paymentReference: 'ref-active' },
          'ref-active'
        )
      ).toBe(false);

      // Mismatched reference must NOT be swallowed by an unrelated active checkout
      expect(
        doesActiveCheckoutMatchCallback(
          { visible: true, checkoutStep: 3, orderId: 'ord-2', paymentReference: 'ref-other' },
          'ref-active'
        )
      ).toBe(false);

      // App.tsx uses doesActiveCheckoutMatchCallback (CheckoutModal's runtime context + handoff are tested mounted in component-integration.test.ts)
      expect(appSource).toContain('doesActiveCheckoutMatchCallback');
      expect(appSource).toContain('onActivePaymentContextChange={handleActiveCheckoutPaymentContextChange}');
    });

    it('allows immediate callback retry after transient failure or PENDING_SETTLEMENT while blocking duplicates once paid (P426-2)', async () => {
      await GuestReceiptStore.saveReceipt('ord-426-retry', 'AYP-426R', 'rcpt_retry', { ownershipScope: 'guest', ownerCustomerId: null });
      await savePendingPaymentContext({
        orderId: 'ord-426-retry',
        orderNumber: 'AYP-426R',
        reference: 'ay_ref_retry',
        ownershipScope: 'guest',
        ownerCustomerId: null,
      });

      const deduplicator = createPaystackCallbackDeduplicator();
      const onPaymentConfirmed = jest.fn(async () => true);

      // Attempt 1: transient network failure
      jest.spyOn(paymentService, 'verifyPayment').mockRejectedValueOnce(new Error('Network timeout'));
      jest.spyOn(orderService, 'getOrderReceipt').mockRejectedValueOnce(new Error('Network timeout'));
      const first = await handleExternalPaystackCallbackUrl({
        rawUrl: 'aypizza://payment-callback?reference=ay_ref_retry',
        deduplicator,
        isActiveCheckoutHandling: () => false,
        isOrderAlreadyCompleted: () => false,
        onActiveCheckoutSignal: jest.fn(),
        onPaymentConfirmed,
      });
      expect(first.reason).toBe('AMBIGUOUS_OR_NETWORK_ERROR');

      // Attempt 2: immediate retry on the exact same callback succeeds once server settles
      jest.spyOn(paymentService, 'verifyPayment').mockResolvedValueOnce({
        success: true,
        outcome: 'CONFIRMED',
        paymentReference: 'ay_ref_retry',
      } as any);
      const second = await handleExternalPaystackCallbackUrl({
        rawUrl: 'aypizza://payment-callback?reference=ay_ref_retry',
        deduplicator,
        isActiveCheckoutHandling: () => false,
        isOrderAlreadyCompleted: () => false,
        onActiveCheckoutSignal: jest.fn(),
        onPaymentConfirmed,
      });
      expect(second.reason).toBe('VERIFIED_PAID');
      expect(onPaymentConfirmed).toHaveBeenCalledTimes(1);

      // Attempt 3: duplicate callback after verified settlement is permanently suppressed
      const third = await handleExternalPaystackCallbackUrl({
        rawUrl: 'aypizza://payment-callback?reference=ay_ref_retry',
        deduplicator,
        isActiveCheckoutHandling: () => false,
        isOrderAlreadyCompleted: () => false,
        onActiveCheckoutSignal: jest.fn(),
        onPaymentConfirmed,
      });
      expect(third.handled).toBe(false);
      expect(third.reason).toBe('DUPLICATE_CALLBACK');
      expect(onPaymentConfirmed).toHaveBeenCalledTimes(1);
    });

    it('surfaces storage failures in savePendingPaymentContext and blocks unrecoverable external-browser handoff while preserving in-app flow (P426)', async () => {
      // 1. Successful persistence allows external browser handoff cleanly
      const okSave = await savePendingPaymentContext({
        orderId: 'ord-handoff-ok',
        orderNumber: 'AYP-OK',
        reference: 'ref-ok',
        ownershipScope: 'guest',
        ownerCustomerId: null,
      });
      expect(okSave).toEqual({ success: true });

      const okHandoff = await prepareExternalBrowserPaymentHandoff({
        orderId: 'ord-handoff-ok',
        orderNumber: 'AYP-OK',
        reference: 'ref-ok',
        ownershipScope: 'guest',
        ownerCustomerId: null,
      });
      expect(okHandoff).toEqual({ allowed: true });

      // 2. AsyncStorage failure surfaces error and blocks external browser handoff
      jest
        .spyOn(AsyncStorage, 'setItem')
        .mockRejectedValueOnce(new Error('SQLITE_FULL: storage unavailable'));
      const failSave = await savePendingPaymentContext({
        orderId: 'ord-handoff-fail',
        orderNumber: 'AYP-FAIL',
        reference: 'ref-fail',
        ownershipScope: 'guest',
        ownerCustomerId: null,
      });
      expect(failSave.success).toBe(false);
      expect(failSave.error).toContain('SQLITE_FULL');

      jest
        .spyOn(AsyncStorage, 'setItem')
        .mockRejectedValueOnce(new Error('Keystore/AsyncStorage write denied'));
      const blockedHandoff = await prepareExternalBrowserPaymentHandoff({
        orderId: 'ord-handoff-fail',
        orderNumber: 'AYP-FAIL',
        reference: 'ref-fail',
        ownershipScope: 'guest',
        ownerCustomerId: null,
      });
      expect(blockedHandoff.allowed).toBe(false);
      expect(blockedHandoff.error).toContain('AsyncStorage write denied');

      // 3. Missing identifiers also block external handoff safely
      const missingRefHandoff = await prepareExternalBrowserPaymentHandoff({
        orderId: 'ord-missing',
        orderNumber: 'AYP-M',
        reference: '',
      });
      expect(missingRefHandoff.allowed).toBe(false);
    });
  });
});
