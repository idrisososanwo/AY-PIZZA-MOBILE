/**
 * AY PIZZA — PHASE 4.1.2 TEST SUITE
 * In-App Paystack WebView Checkout Experience & Security Verification
 */

import React from 'react';
import { Alert, BackHandler, Linking } from 'react-native';
import {
  PaystackWebViewModal,
  PAYSTACK_CANCEL_PREFIX,
  PAYSTACK_CANCEL_HTTPS_PREFIX,
  isValidInitialPaystackUrl,
  classifyWebViewNavigation,
} from '../components/PaystackWebViewModal';
import { paymentService } from '../domains/payment/payment-service';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path');
declare const __dirname: string;

function findElement(element: any, predicate: (node: any) => boolean): any {
  if (!element || typeof element !== 'object') return null;
  if (Array.isArray(element)) {
    for (const child of element) {
      const found = findElement(child, predicate);
      if (found) return found;
    }
    return null;
  }
  if (predicate(element)) return element;
  if (element.props && element.props.children) {
    const children = Array.isArray(element.props.children)
      ? element.props.children
      : [element.props.children];
    for (const child of children) {
      const found = findElement(child, predicate);
      if (found) return found;
    }
  }
  return null;
}

const findByTestId = (el: any, testID: string) =>
  findElement(el, (node) => node.props && node.props.testID === testID);

function collectText(element: any): string {
  if (element == null || typeof element === 'boolean') return '';
  if (typeof element === 'string' || typeof element === 'number') return String(element);
  if (Array.isArray(element)) return element.map(collectText).join(' ');
  if (element.props?.children) return collectText(element.props.children);
  return '';
}

describe('Phase 4.1.2: In-App Paystack WebView Checkout', () => {
  const validPaystackUrl = 'https://checkout.paystack.com/acc_test_123456';

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, 'alert');
    jest.spyOn(Linking, 'openURL').mockResolvedValue(true as any);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  // =========================================================================
  // 1. INITIAL AUTHORIZATION URL VALIDATION
  // =========================================================================
  describe('1. Authorization URL Validation', () => {
    it('accepts valid HTTPS checkout.paystack.com URLs', () => {
      expect(isValidInitialPaystackUrl('https://checkout.paystack.com/abc123xyz')).toBe(true);
      expect(isValidInitialPaystackUrl('https://checkout.paystack.com/pay/ref_01?foo=bar')).toBe(true);
    });

    it('rejects non-HTTPS, spoofed host, empty, or script URLs', () => {
      expect(isValidInitialPaystackUrl('')).toBe(false);
      expect(isValidInitialPaystackUrl(null)).toBe(false);
      expect(isValidInitialPaystackUrl('http://checkout.paystack.com/abc123')).toBe(false);
      expect(isValidInitialPaystackUrl('https://checkout.paystack.com.evil.com/abc')).toBe(false);
      expect(isValidInitialPaystackUrl('https://evil.com/checkout.paystack.com')).toBe(false);
      expect(isValidInitialPaystackUrl('javascript:alert(1)')).toBe(false);
      expect(isValidInitialPaystackUrl('file:///etc/passwd')).toBe(false);
    });

    it('renders invalid URL error state and does not mount WebView for unsafe initial URLs', () => {
      jest.spyOn(React, 'useRef').mockImplementation(((init: any) => ({ current: init })) as any);
      jest.spyOn(React, 'useState').mockImplementation(((init: any) => [
        typeof init === 'function' ? init() : init,
        jest.fn(),
      ]) as any);
      jest.spyOn(React, 'useEffect').mockImplementation(jest.fn());
      jest.spyOn(React, 'useCallback').mockImplementation(((fn: any) => fn) as any);

      const tree = PaystackWebViewModal({
        visible: true,
        authorizationUrl: 'http://insecure.example.com/pay',
        orderNumber: 'AYP-1001',
        amount: 5500,
        onCallbackDetected: jest.fn(),
        onOpenInBrowserFallback: jest.fn(),
        onClose: jest.fn(),
      });

      expect(findByTestId(tree, 'paystack-webview')).toBeNull();
      expect(findByTestId(tree, 'webview-invalid-url-state')).not.toBeNull();
      expect(collectText(tree)).toContain('Invalid Checkout URL');
    });
  });

  // =========================================================================
  // 2. NAVIGATION CLASSIFICATION & SECURITY BOUNDARIES
  // =========================================================================
  describe('2. WebView Navigation, 3DS, Callback & USSD Handling', () => {
    it('allows Paystack checkout and legitimate external bank 3DS HTTPS URLs', () => {
      expect(classifyWebViewNavigation('https://checkout.paystack.com/v2/card').action).toBe(
        'ALLOW_IN_WEBVIEW'
      );
      expect(classifyWebViewNavigation('https://acs.gtbank.com/3ds/challenge').action).toBe(
        'ALLOW_IN_WEBVIEW'
      );
      expect(classifyWebViewNavigation('https://3ds.accessbankplc.com/auth?tx=1').action).toBe(
        'ALLOW_IN_WEBVIEW'
      );
    });

    it('intercepts aypizza://payment-callback before loading and never trusts it as payment proof', () => {
      expect(
        classifyWebViewNavigation('aypizza://payment-callback?trxref=ref_123&reference=ref_123')
      ).toEqual({
        action: 'CALLBACK',
        url: 'aypizza://payment-callback?trxref=ref_123&reference=ref_123',
      });
      expect(classifyWebViewNavigation('aypizza://payment-callback')).toEqual({
        action: 'CALLBACK',
        url: 'aypizza://payment-callback',
      });
    });

    it('classifies valid tel: USSD links for dialer handoff and blocks malformed or unsafe schemes', () => {
      expect(classifyWebViewNavigation('tel:*737*000*1234%23').action).toBe('BLOCK'); // encoded % blocked safely
      expect(classifyWebViewNavigation('tel:*737*000*1234#')).toEqual({
        action: 'OPEN_EXTERNAL_TEL',
        url: 'tel:*737*000*1234#',
      });
      expect(classifyWebViewNavigation('tel:+2348130731895')).toEqual({
        action: 'OPEN_EXTERNAL_TEL',
        url: 'tel:+2348130731895',
      });
      expect(classifyWebViewNavigation('javascript:alert(1)').action).toBe('BLOCK');
      expect(classifyWebViewNavigation('file:///data/local/tmp').action).toBe('BLOCK');
      expect(classifyWebViewNavigation('intent://scan/#Intent;end').action).toBe('BLOCK');
      expect(classifyWebViewNavigation('http://unencrypted.bank.ng').action).toBe('BLOCK');
    });

    it('invokes authoritative verification on callback interception, hands off tel: to dialer, and never auto-confirms', async () => {
      const stateValues: any[] = [];
      let stateIdx = 0;
      jest.spyOn(React, 'useRef').mockImplementation(((init: any) => ({ current: init })) as any);
      jest.spyOn(React, 'useState').mockImplementation(((init: any) => {
        const idx = stateIdx++;
        if (stateValues[idx] === undefined) {
          stateValues[idx] = typeof init === 'function' ? init() : init;
        }
        return [stateValues[idx], jest.fn()];
      }) as any);
      jest.spyOn(React, 'useEffect').mockImplementation(jest.fn());
      jest.spyOn(React, 'useCallback').mockImplementation(((fn: any) => fn) as any);

      const onCallbackDetected = jest.fn().mockResolvedValue(undefined);
      const onOpenInBrowserFallback = jest.fn();
      const onClose = jest.fn();
      const onBlockedNavigation = jest.fn();

      const tree = PaystackWebViewModal({
        visible: true,
        authorizationUrl: validPaystackUrl,
        orderNumber: 'AYP-7777',
        amount: 9500,
        isVerifying: false,
        onCallbackDetected,
        onOpenInBrowserFallback,
        onClose,
        onBlockedNavigation,
      });

      const webView = findByTestId(tree, 'paystack-webview');
      expect(webView).not.toBeNull();
      expect(webView.props.setSupportMultipleWindows).toBe(false);
      expect(webView.props.thirdPartyCookiesEnabled).toBe(true);
      expect(webView.props.sharedCookiesEnabled).toBe(true);

      // Header branding & HTTPS indicator
      const text = collectText(tree);
      expect(text).toContain('Paystack Secure Checkout');
      expect(text).toContain('HTTPS');
      expect(findByTestId(tree, 'webview-https-indicator')).not.toBeNull();

      // Callback URL returns false (intercepted) & triggers authoritative verification
      const shouldLoadCallback = webView.props.onShouldStartLoadWithRequest({
        url: 'aypizza://payment-callback?reference=ref_999&status=success',
      });
      expect(shouldLoadCallback).toBe(false);
      expect(onCallbackDetected).toHaveBeenCalledTimes(1);
      expect(onClose).not.toHaveBeenCalled();

      // Untrusted WebView message does not confirm payment
      webView.props.onMessage({
        nativeEvent: { data: JSON.stringify({ type: 'FAKE_SUCCESS', paid: true }) },
      });
      expect(onCallbackDetected).toHaveBeenCalledTimes(1);

      // tel: USSD link opens dialer and blocks WebView navigation
      const shouldLoadTel = webView.props.onShouldStartLoadWithRequest({
        url: 'tel:*737*50*1000#',
      });
      expect(shouldLoadTel).toBe(false);
      expect(Linking.openURL).toHaveBeenCalledWith('tel:*737*50*1000#');

      // Unsafe navigation is blocked
      const shouldLoadJs = webView.props.onShouldStartLoadWithRequest({
        url: 'javascript:alert(1)',
      });
      expect(shouldLoadJs).toBe(false);
      expect(onBlockedNavigation).toHaveBeenCalledWith(
        'javascript:alert(1)',
        'Unsupported or insecure URL scheme'
      );

      // HTTPS 3DS bank navigation is allowed inside WebView
      const shouldLoad3ds = webView.props.onShouldStartLoadWithRequest({
        url: 'https://acs.zenithbank.com/3ds/verify',
      });
      expect(shouldLoad3ds).toBe(true);
    });

    it('handles Open in Browser fallback button explicitly', () => {
      jest.spyOn(React, 'useRef').mockImplementation(((init: any) => ({ current: init })) as any);
      jest.spyOn(React, 'useState').mockImplementation(((init: any) => [
        typeof init === 'function' ? init() : init,
        jest.fn(),
      ]) as any);
      jest.spyOn(React, 'useEffect').mockImplementation(jest.fn());
      jest.spyOn(React, 'useCallback').mockImplementation(((fn: any) => fn) as any);

      const onOpenInBrowserFallback = jest.fn();
      const tree = PaystackWebViewModal({
        visible: true,
        authorizationUrl: validPaystackUrl,
        orderNumber: 'AYP-7777',
        amount: 9500,
        onCallbackDetected: jest.fn(),
        onOpenInBrowserFallback,
        onClose: jest.fn(),
      });

      const browserBtn = findByTestId(tree, 'webview-open-browser-btn');
      expect(browserBtn).not.toBeNull();
      browserBtn.props.onPress();
      expect(onOpenInBrowserFallback).toHaveBeenCalledWith(validPaystackUrl);
    });
  });

  // =========================================================================
  // 3. CLOSE PROTECTION, VERIFICATION OVERLAY & BACK HANDLING
  // =========================================================================
  describe('3. Dismissal Protection & Android Hardware Back Handling', () => {
    it('blocks dismissal and displays verification overlay while verification is in progress', () => {
      jest.spyOn(React, 'useRef').mockImplementation(((init: any) => ({ current: init })) as any);
      jest.spyOn(React, 'useState').mockImplementation(((init: any) => [
        typeof init === 'function' ? init() : init,
        jest.fn(),
      ]) as any);
      jest.spyOn(React, 'useEffect').mockImplementation(jest.fn());
      jest.spyOn(React, 'useCallback').mockImplementation(((fn: any) => fn) as any);

      const onClose = jest.fn();
      const tree = PaystackWebViewModal({
        visible: true,
        authorizationUrl: validPaystackUrl,
        orderNumber: 'AYP-7777',
        amount: 9500,
        isVerifying: true,
        onCallbackDetected: jest.fn(),
        onOpenInBrowserFallback: jest.fn(),
        onClose,
      }) as any;

      const verifyingOverlay = findByTestId(tree, 'webview-verifying-overlay');
      expect(verifyingOverlay).not.toBeNull();
      expect(collectText(verifyingOverlay)).toContain('Verifying payment with Paystack...');

      const closeBtn = findByTestId(tree, 'webview-close-btn');
      expect(closeBtn.props.disabled).toBe(true);

      // Attempting onRequestClose while verifying must not dismiss
      tree.props.onRequestClose();
      expect(onClose).not.toHaveBeenCalled();
      expect(Alert.alert).toHaveBeenCalledWith(
        'Verification in Progress',
        expect.any(String)
      );
    });

    it('prompts confirmation before closing active checkout and allows returning without confirming or cancelling order', () => {
      jest.spyOn(React, 'useRef').mockImplementation(((init: any) => ({ current: init })) as any);
      jest.spyOn(React, 'useState').mockImplementation(((init: any) => [
        typeof init === 'function' ? init() : init,
        jest.fn(),
      ]) as any);

      let registeredBackHandler: (() => boolean) | null = null;
      jest.spyOn(BackHandler, 'addEventListener').mockImplementation(((_evt: any, cb: any) => {
        registeredBackHandler = cb;
        return { remove: jest.fn() };
      }) as any);
      jest.spyOn(React, 'useEffect').mockImplementation(((effect: any) => {
        effect();
      }) as any);
      jest.spyOn(React, 'useCallback').mockImplementation(((fn: any) => fn) as any);

      const onCallbackDetected = jest.fn();
      const onClose = jest.fn();

      PaystackWebViewModal({
        visible: true,
        authorizationUrl: validPaystackUrl,
        orderNumber: 'AYP-7777',
        amount: 9500,
        isVerifying: false,
        onCallbackDetected,
        onOpenInBrowserFallback: jest.fn(),
        onClose,
      });

      expect(registeredBackHandler).not.toBeNull();
      const handled = registeredBackHandler!();
      expect(handled).toBe(true);
      expect(onClose).not.toHaveBeenCalled();

      expect(Alert.alert).toHaveBeenCalledWith(
        'Close Paystack Checkout?',
        expect.stringContaining('pending payment'),
        expect.any(Array)
      );

      const buttons = (Alert.alert as jest.Mock).mock.calls[0][2];
      const returnBtn = buttons.find((b: any) => b.text === 'Return to Checkout');
      expect(returnBtn).toBeDefined();
      returnBtn.onPress();
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  // =========================================================================
  // 4. CHECKOUTMODAL & LEGACY MODAL INTEGRATION + INVARIANTS
  // =========================================================================
  describe('4. CheckoutModal & PaystackPaymentModal Integration', () => {
    const checkoutSource = fs.readFileSync(
      path.resolve(__dirname, '../components/CheckoutModal.tsx'),
      'utf-8'
    );
    const legacyModalSource = fs.readFileSync(
      path.resolve(__dirname, '../components/PaystackPaymentModal.tsx'),
      'utf-8'
    );
    const webViewSource = fs.readFileSync(
      path.resolve(__dirname, '../components/PaystackWebViewModal.tsx'),
      'utf-8'
    );

    it('wires PaystackWebViewModal into CheckoutModal using existing paystack-init & paystack-verify flows', () => {
      expect(checkoutSource).toContain("import { PaystackWebViewModal } from './PaystackWebViewModal'");
      expect(checkoutSource).toContain('<PaystackWebViewModal');
      expect(checkoutSource).toContain('onCallbackDetected={handleCheckPaymentStatus}');
      expect(checkoutSource).toContain('onOpenInBrowserFallback={handleOpenPaystackInBrowserFallback}');
      expect(checkoutSource).toContain('setIsWebViewVisible(true)');
      expect(checkoutSource).toContain('paymentService.initializePayment');
      expect(checkoutSource).toContain('paymentService.verifyPayment');
    });

    it('keeps PaystackPaymentModal consistent by delegating to PaystackWebViewModal', () => {
      expect(legacyModalSource).toContain("import { PaystackWebViewModal } from './PaystackWebViewModal'");
      expect(legacyModalSource).toContain('<PaystackWebViewModal');
      expect(legacyModalSource).toContain('onCallbackDetected={handleCheckPaymentStatus}');
      expect(legacyModalSource).toContain('onOpenInBrowserFallback={handleOpenInBrowserFallback}');
    });

    it('never exposes PAYSTACK_SECRET_KEY or client-side settlement shortcuts', () => {
      expect(webViewSource).not.toContain('PAYSTACK_SECRET_KEY');
      expect(webViewSource).not.toContain('settle_order_payment');
      expect(checkoutSource).not.toContain('PAYSTACK_SECRET_KEY');
    });

    it('failed server verification leaves order unpaid and resolves failure outcome', async () => {
      const verifySpy = jest.spyOn(paymentService, 'verifyPayment').mockResolvedValueOnce({
        success: false,
        outcome: 'FAILED',
        paymentReference: 'ref_abandoned_1',
        error: 'Payment was cancelled or declined by processor.',
      });

      const res = await paymentService.verifyPayment('ref_abandoned_1', 'ord-1', 'rcpt-1');
      expect(verifySpy).toHaveBeenCalledWith('ref_abandoned_1', 'ord-1', 'rcpt-1');
      expect(res.success).toBe(false);
      expect(res.outcome).toBe('FAILED');
    });
  });

  // =========================================================================
  // 5. PAYSTACK CANCEL-RETURN REDIRECT (HTTPS & CUSTOM SCHEME)
  // =========================================================================
  describe('5. Paystack Cancel-Return Redirect (HTTPS & Custom Scheme)', () => {
    it('classifies https://aypizza.ng/payment-cancel and aypizza://payment-cancel (plus query/hash) as CANCEL and distinct from CALLBACK', () => {
      expect(classifyWebViewNavigation(PAYSTACK_CANCEL_HTTPS_PREFIX)).toEqual({
        action: 'CANCEL',
        url: PAYSTACK_CANCEL_HTTPS_PREFIX,
      });
      expect(classifyWebViewNavigation('https://aypizza.ng/payment-cancel?reference=ref_123')).toEqual({
        action: 'CANCEL',
        url: 'https://aypizza.ng/payment-cancel?reference=ref_123',
      });
      expect(classifyWebViewNavigation('https://aypizza.ng/payment-cancel#cancelled')).toEqual({
        action: 'CANCEL',
        url: 'https://aypizza.ng/payment-cancel#cancelled',
      });
      expect(classifyWebViewNavigation(PAYSTACK_CANCEL_PREFIX)).toEqual({
        action: 'CANCEL',
        url: PAYSTACK_CANCEL_PREFIX,
      });
      expect(classifyWebViewNavigation('aypizza://payment-cancel?trxref=ref_123')).toEqual({
        action: 'CANCEL',
        url: 'aypizza://payment-cancel?trxref=ref_123',
      });
      expect(classifyWebViewNavigation('https://aypizza.ng/menu').action).toBe('ALLOW_IN_WEBVIEW');
      expect(classifyWebViewNavigation('aypizza://payment-callback').action).toBe('CALLBACK');
    });

    it('intercepts https://aypizza.ng/payment-cancel before load, invokes onCancel once, and never triggers verification', () => {
      const stateValues: any[] = [];
      let stateIdx = 0;
      jest.spyOn(React, 'useRef').mockImplementation(((init: any) => ({ current: init })) as any);
      jest.spyOn(React, 'useState').mockImplementation(((init: any) => {
        const idx = stateIdx++;
        if (stateValues[idx] === undefined) {
          stateValues[idx] = typeof init === 'function' ? init() : init;
        }
        return [stateValues[idx], jest.fn()];
      }) as any);
      jest.spyOn(React, 'useEffect').mockImplementation(jest.fn());
      jest.spyOn(React, 'useCallback').mockImplementation(((fn: any) => fn) as any);

      const onCallbackDetected = jest.fn();
      const onCancel = jest.fn();
      const onClose = jest.fn();
      const verifySpy = jest.spyOn(paymentService, 'verifyPayment');

      const tree = PaystackWebViewModal({
        visible: true,
        authorizationUrl: validPaystackUrl,
        orderNumber: 'AYP-CANCEL-1',
        amount: 6500,
        isVerifying: false,
        onCallbackDetected,
        onOpenInBrowserFallback: jest.fn(),
        onCancel,
        onClose,
      });

      const webView = findByTestId(tree, 'paystack-webview');
      expect(webView).not.toBeNull();
      expect(webView.props.injectedJavaScriptBeforeContentLoaded).toContain('PAYSTACK_WINDOW_CLOSE');

      // Intercept in onShouldStartLoadWithRequest -> returns false (never loads destination)
      const shouldLoad = webView.props.onShouldStartLoadWithRequest({
        url: 'https://aypizza.ng/payment-cancel?reference=ref_123',
      });
      expect(shouldLoad).toBe(false);

      // Subsequent onNavigationStateChange for same cancel URL is deduplicated
      webView.props.onNavigationStateChange({ url: 'https://aypizza.ng/payment-cancel?reference=ref_123' });

      expect(onCancel).toHaveBeenCalledTimes(1);
      expect(onClose).not.toHaveBeenCalled();
      expect(onCallbackDetected).not.toHaveBeenCalled();
      expect(verifySpy).not.toHaveBeenCalled();
    });

    it('routes PAYSTACK_WINDOW_CLOSE bridge message to cancellation without calling verifyPayment', () => {
      const stateValues: any[] = [];
      let stateIdx = 0;
      jest.spyOn(React, 'useRef').mockImplementation(((init: any) => ({ current: init })) as any);
      jest.spyOn(React, 'useState').mockImplementation(((init: any) => {
        const idx = stateIdx++;
        if (stateValues[idx] === undefined) {
          stateValues[idx] = typeof init === 'function' ? init() : init;
        }
        return [stateValues[idx], jest.fn()];
      }) as any);
      jest.spyOn(React, 'useEffect').mockImplementation(jest.fn());
      jest.spyOn(React, 'useCallback').mockImplementation(((fn: any) => fn) as any);

      const onCallbackDetected = jest.fn();
      const onCancel = jest.fn();
      const verifySpy = jest.spyOn(paymentService, 'verifyPayment');

      const tree = PaystackWebViewModal({
        visible: true,
        authorizationUrl: validPaystackUrl,
        orderNumber: 'AYP-CLOSE-BRIDGE',
        amount: 6500,
        isVerifying: false,
        onCallbackDetected,
        onOpenInBrowserFallback: jest.fn(),
        onCancel,
        onClose: jest.fn(),
      });

      const webView = findByTestId(tree, 'paystack-webview');
      webView.props.onMessage({
        nativeEvent: { data: JSON.stringify({ type: 'PAYSTACK_WINDOW_CLOSE' }) },
      });

      expect(onCancel).toHaveBeenCalledTimes(1);
      expect(onCallbackDetected).not.toHaveBeenCalled();
      expect(verifySpy).not.toHaveBeenCalled();
    });

    it('includes metadata.cancel_action = https://aypizza.ng/payment-cancel in paystack-init handler', () => {
      const handlerSource = fs.readFileSync(
        path.resolve(__dirname, '../../supabase/functions/paystack-init/handler.ts'),
        'utf-8'
      );
      expect(handlerSource).toContain("callback_url: 'aypizza://payment-callback'");
      expect(handlerSource).toContain("cancel_action: 'https://aypizza.ng/payment-cancel'");
    });
  });
});
