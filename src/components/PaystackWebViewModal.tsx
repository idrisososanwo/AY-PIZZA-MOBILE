import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Linking,
  BackHandler,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView, type WebViewProps } from 'react-native-webview';
import { Brand } from '../constants/brand';
import { Colors } from '../constants/colors';
import { Palette, Radius, Typography, FontFamilies } from '../theme';
import { AYModalCloseButton } from './common/AYModalCloseButton';
import { AYIcon } from './ui';

type ShouldStartLoadRequest = Parameters<NonNullable<WebViewProps['onShouldStartLoadWithRequest']>>[0];
type WebViewNavigation = Parameters<NonNullable<WebViewProps['onNavigationStateChange']>>[0];
type WebViewMessageEvent = Parameters<NonNullable<WebViewProps['onMessage']>>[0];
type WebViewOpenWindowEvent = Parameters<NonNullable<WebViewProps['onOpenWindow']>>[0];
type WebViewErrorEvent = Parameters<NonNullable<WebViewProps['onError']>>[0];
type WebViewHttpErrorEvent = Parameters<NonNullable<WebViewProps['onHttpError']>>[0];
type WebViewProgressEvent = Parameters<NonNullable<WebViewProps['onLoadProgress']>>[0];

export const PAYSTACK_CALLBACK_PREFIX = 'aypizza://payment-callback';
export const PAYSTACK_CANCEL_PREFIX = 'aypizza://payment-cancel';
export const PAYSTACK_CANCEL_HTTPS_PREFIX = 'https://aypizza.ng/payment-cancel';
const PAYSTACK_CANCEL_HTTPS_WWW_PREFIX = 'https://www.aypizza.ng/payment-cancel';

function matchesUrlPrefix(lowerUrl: string, prefix: string): boolean {
  return (
    lowerUrl === prefix ||
    lowerUrl.startsWith(`${prefix}?`) ||
    lowerUrl.startsWith(`${prefix}/`) ||
    lowerUrl.startsWith(`${prefix}#`)
  );
}

export type WebViewNavigationDecision =
  | { action: 'CALLBACK'; url: string }
  | { action: 'CANCEL'; url: string }
  | { action: 'OPEN_EXTERNAL_TEL'; url: string }
  | { action: 'ALLOW_IN_WEBVIEW'; url: string }
  | { action: 'BLOCK'; url: string; reason: string };

/**
 * Strictly validates the initial Paystack authorization URL.
 * Only permits HTTPS URLs hosted on checkout.paystack.com.
 */
export function isValidInitialPaystackUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!/^https:\/\/checkout\.paystack\.com\//i.test(trimmed)) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && parsed.hostname.toLowerCase() === 'checkout.paystack.com';
  } catch {
    return false;
  }
}

/**
 * Classifies WebView navigation requests safely:
 * - Intercepts aypizza://payment-callback before load to trigger authoritative server verification
 * - Hands off tel: USSD / dialer links safely via Linking
 * - Allows legitimate HTTPS pages (Paystack checkout + external bank 3DS / ACS pages)
 * - Blocks insecure HTTP, javascript:, file:, data:, and arbitrary unknown schemes
 */
export function classifyWebViewNavigation(rawUrl?: string | null): WebViewNavigationDecision {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { action: 'BLOCK', url: '', reason: 'Empty URL' };
  }

  const url = rawUrl.trim();
  const lower = url.toLowerCase();

  if (matchesUrlPrefix(lower, PAYSTACK_CALLBACK_PREFIX)) {
    return { action: 'CALLBACK', url };
  }

  if (
    matchesUrlPrefix(lower, PAYSTACK_CANCEL_HTTPS_PREFIX) ||
    matchesUrlPrefix(lower, PAYSTACK_CANCEL_HTTPS_WWW_PREFIX) ||
    matchesUrlPrefix(lower, PAYSTACK_CANCEL_PREFIX)
  ) {
    return { action: 'CANCEL', url };
  }

  if (lower.startsWith('tel:')) {
    const dialPart = url.slice(4).trim();
    if (/^[0-9+*#,;() -]{2,40}$/.test(dialPart)) {
      return { action: 'OPEN_EXTERNAL_TEL', url };
    }
    return { action: 'BLOCK', url, reason: 'Malformed telephone URI' };
  }

  if (lower === 'about:blank') {
    return { action: 'ALLOW_IN_WEBVIEW', url };
  }

  if (lower.startsWith('https://')) {
    try {
      const parsed = new URL(url);
      if (parsed.protocol === 'https:' && parsed.hostname.length > 0) {
        return { action: 'ALLOW_IN_WEBVIEW', url };
      }
    } catch {
      return { action: 'BLOCK', url, reason: 'Malformed HTTPS URL' };
    }
  }

  return { action: 'BLOCK', url, reason: 'Unsupported or insecure URL scheme' };
}

function getDisplayHost(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return 'checkout.paystack.com';
  }
}

const WINDOW_BRIDGE_SCRIPT = `
  (function() {
    if (window.__ayPizzaWindowBridgeInstalled) return true;
    window.__ayPizzaWindowBridgeInstalled = true;
    var originalClose = window.close;
    window.close = function() {
      try {
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
          window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'PAYSTACK_WINDOW_CLOSE' }));
        }
      } catch (e) {}
      if (typeof originalClose === 'function') {
        try { originalClose.apply(window, arguments); } catch (e) {}
      }
    };
    return true;
  })();
  true;
`;

export interface PaystackWebViewModalProps {
  visible: boolean;
  authorizationUrl: string;
  orderNumber?: string;
  amount?: number;
  isVerifying?: boolean;
  onCallbackDetected: () => void | Promise<void>;
  onOpenInBrowserFallback: (url: string) => void | Promise<void>;
  onCancel?: () => void;
  onClose: () => void;
  onBlockedNavigation?: (url: string, reason: string) => void;
}

type WebViewRefHandle = {
  reload: () => void;
  injectJavaScript: (script: string) => void;
};

// react-native-webview@14.0.1 declares `class WebView<P = undefined> extends Component<WebViewProps & P>`,
// which collapses props to `never` under TypeScript 6 strict intersection with `undefined`.
const SafeWebView = WebView as unknown as React.ComponentType<
  WebViewProps & { ref?: React.Ref<WebViewRefHandle> }
>;

export const PaystackWebViewModal: React.FC<PaystackWebViewModalProps> = ({
  visible,
  authorizationUrl,
  orderNumber,
  amount,
  isVerifying = false,
  onCallbackDetected,
  onOpenInBrowserFallback,
  onCancel,
  onClose,
  onBlockedNavigation,
}) => {
  const insets = useSafeAreaInsets();
  const webViewRef = useRef<WebViewRefHandle | null>(null);
  const callbackTriggeredRef = useRef(false);
  const cancelTriggeredRef = useRef(false);

  const [isWebViewLoading, setIsWebViewLoading] = useState(true);
  const [loadProgress, setLoadProgress] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [navigatedUrl, setNavigatedUrl] = useState<string | null>(null);
  const [isInterceptingCallback, setIsInterceptingCallback] = useState(false);

  const isUrlValid = isValidInitialPaystackUrl(authorizationUrl);
  const isBusyVerifying = isVerifying || isInterceptingCallback;
  const currentUrl = navigatedUrl || authorizationUrl;

  const resetSessionState = useCallback(() => {
    callbackTriggeredRef.current = false;
    setIsInterceptingCallback(false);
    setIsWebViewLoading(true);
    setLoadProgress(0);
    setLoadError(null);
    setNavigatedUrl(null);
  }, []);

  const handleCloseConfirmed = useCallback(() => {
    resetSessionState();
    onClose();
  }, [resetSessionState, onClose]);

  useEffect(() => {
    if (visible) {
      cancelTriggeredRef.current = false;
    }
  }, [visible, authorizationUrl]);

  const handleCancelRedirect = useCallback(() => {
    if (cancelTriggeredRef.current) return;
    resetSessionState();
    cancelTriggeredRef.current = true;
    if (onCancel) {
      onCancel();
    } else {
      onClose();
    }
  }, [resetSessionState, onCancel, onClose]);

  const triggerAuthoritativeVerification = useCallback(() => {
    if (callbackTriggeredRef.current) return;
    callbackTriggeredRef.current = true;
    setIsInterceptingCallback(true);

    Promise.resolve(onCallbackDetected()).finally(() => {
      setIsInterceptingCallback(false);
      callbackTriggeredRef.current = false;
    });
  }, [onCallbackDetected]);

  const handleDialerHandoff = useCallback(async (telUrl: string) => {
    try {
      await Linking.openURL(telUrl);
    } catch {
      Alert.alert(
        'Dialer Unavailable',
        `Could not open your phone dialer automatically. Dial the USSD code shown on screen to complete payment.`
      );
    }
  }, []);

  const handleNavigationDecision = useCallback(
    (url: string): boolean => {
      const decision = classifyWebViewNavigation(url);

      switch (decision.action) {
        case 'CALLBACK':
          triggerAuthoritativeVerification();
          return false;
        case 'CANCEL':
          handleCancelRedirect();
          return false;
        case 'OPEN_EXTERNAL_TEL':
          void handleDialerHandoff(decision.url);
          return false;
        case 'ALLOW_IN_WEBVIEW':
          return true;
        case 'BLOCK':
        default:
          onBlockedNavigation?.(decision.url, decision.reason);
          return false;
      }
    },
    [triggerAuthoritativeVerification, handleCancelRedirect, handleDialerHandoff, onBlockedNavigation]
  );

  const handleShouldStartLoadWithRequest = useCallback(
    (request: ShouldStartLoadRequest): boolean => {
      return handleNavigationDecision(request.url);
    },
    [handleNavigationDecision]
  );

  const handleNavigationStateChange = useCallback(
    (navState: WebViewNavigation) => {
      if (navState?.url) {
        if (navState.url.toLowerCase().startsWith('https://')) {
          setNavigatedUrl(navState.url);
        }
        const decision = classifyWebViewNavigation(navState.url);
        if (decision.action === 'CALLBACK') {
          triggerAuthoritativeVerification();
        } else if (decision.action === 'CANCEL') {
          handleCancelRedirect();
        }
      }
    },
    [triggerAuthoritativeVerification, handleCancelRedirect]
  );

  const handleOpenWindow = useCallback(
    (event: WebViewOpenWindowEvent) => {
      const targetUrl = event?.nativeEvent?.targetUrl;
      if (!targetUrl) return;

      const decision = classifyWebViewNavigation(targetUrl);
      if (decision.action === 'CALLBACK') {
        triggerAuthoritativeVerification();
        return;
      }
      if (decision.action === 'CANCEL') {
        handleCancelRedirect();
        return;
      }
      if (decision.action === 'OPEN_EXTERNAL_TEL') {
        void handleDialerHandoff(decision.url);
        return;
      }
      if (decision.action === 'ALLOW_IN_WEBVIEW' && decision.url.startsWith('https://')) {
        webViewRef.current?.injectJavaScript(`window.location.assign(${JSON.stringify(decision.url)}); true;`);
        return;
      }
      onBlockedNavigation?.(decision.url, decision.action === 'BLOCK' ? decision.reason : 'Blocked popup');
    },
    [triggerAuthoritativeVerification, handleCancelRedirect, handleDialerHandoff, onBlockedNavigation]
  );

  const handleMessage = useCallback(
    (event: WebViewMessageEvent) => {
      try {
        const payload = JSON.parse(event?.nativeEvent?.data || '{}');
        if (payload?.type === 'PAYSTACK_WINDOW_CLOSE') {
          // Never treat window close as payment success or trigger verifyPayment solely on close
          handleCancelRedirect();
        }
      } catch {
        // Ignore untrusted or non-JSON messages; never trust client WebView messages as confirmation
      }
    },
    [handleCancelRedirect]
  );

  const handleRequestClose = useCallback(() => {
    if (isBusyVerifying) {
      Alert.alert(
        'Verification in Progress',
        'Please wait while we verify your payment status with Paystack.'
      );
      return;
    }

    if (!isUrlValid) {
      handleCloseConfirmed();
      return;
    }

    Alert.alert(
      'Close Paystack Checkout?',
      'Your order remains safely saved as pending payment. If you already completed a payment, check your payment status first.',
      [
        { text: 'Continue Checkout', style: 'cancel' },
        {
          text: 'Check Payment Status',
          onPress: triggerAuthoritativeVerification,
        },
        {
          text: 'Return to Checkout',
          style: 'destructive',
          onPress: handleCloseConfirmed,
        },
      ]
    );
  }, [isBusyVerifying, isUrlValid, handleCloseConfirmed, triggerAuthoritativeVerification]);

  useEffect(() => {
    if (!visible) return;

    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      handleRequestClose();
      return true;
    });

    return () => {
      sub.remove();
    };
  }, [visible, handleRequestClose]);

  const handleBrowserFallbackPress = useCallback(() => {
    if (isBusyVerifying || !isUrlValid) return;
    void onOpenInBrowserFallback(authorizationUrl);
  }, [isBusyVerifying, isUrlValid, onOpenInBrowserFallback, authorizationUrl]);

  const handleRetryLoad = useCallback(() => {
    setLoadError(null);
    setIsWebViewLoading(true);
    webViewRef.current?.reload();
  }, []);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={false}
      onRequestClose={handleRequestClose}
      testID="paystack-webview-modal"
    >
      <View
        style={[
          styles.container,
          {
            paddingTop: Math.max(insets.top, 10),
            paddingBottom: Math.max(insets.bottom, 0),
          },
        ]}
      >
        {/* Concept 3 Branded Secure Checkout Header */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <View style={styles.titleRow}>
              <Text style={styles.headerTitle}>Paystack Secure Checkout</Text>
              <View style={styles.httpsPill} testID="webview-https-indicator">
                <AYIcon name="lock" size={11} color={Palette.chocolateBrown} />
                <Text style={styles.httpsPillText}>HTTPS</Text>
              </View>
            </View>
            <Text style={styles.headerSubtitle} numberOfLines={1}>
              {orderNumber ? `Order #${orderNumber}` : Brand.shortName}
              {typeof amount === 'number' ? ` • ₦${amount.toLocaleString()}` : ''}
              {isUrlValid ? ` • ${getDisplayHost(currentUrl)}` : ''}
            </Text>
          </View>

          <View style={styles.headerRight}>
            {isUrlValid && (
              <TouchableOpacity
                style={[styles.browserFallbackBtn, isBusyVerifying && styles.btnDisabled]}
                onPress={handleBrowserFallbackPress}
                disabled={isBusyVerifying}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Open Paystack checkout in external browser"
                testID="webview-open-browser-btn"
              >
                <Text style={styles.browserFallbackBtnText}>Open in Browser</Text>
              </TouchableOpacity>
            )}

            <AYModalCloseButton
              onPress={handleRequestClose}
              variant="neutral"
              disabled={isBusyVerifying}
              accessibilityLabel="Close Paystack checkout"
              testID="webview-close-btn"
            />
          </View>
        </View>

        {/* Subtle progress bar during page transitions */}
        {isUrlValid && isWebViewLoading && !loadError && (
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${Math.max(12, Math.round(loadProgress * 100))}%` }]} />
          </View>
        )}

        {/* Main WebView / Error Content */}
        <View style={styles.webViewWrapper}>
          {!isUrlValid ? (
            <View style={styles.errorContainer} testID="webview-invalid-url-state">
              <Text style={styles.errorBadge}>SECURE LINK CHECK FAILED</Text>
              <Text style={styles.errorTitle}>Invalid Checkout URL</Text>
              <Text style={styles.errorMessage}>
                Only verified HTTPS Paystack checkout sessions on checkout.paystack.com can be loaded.
              </Text>
              <TouchableOpacity
                style={styles.primaryErrorBtn}
                onPress={onClose}
                activeOpacity={0.85}
                testID="webview-invalid-close-btn"
              >
                <Text style={styles.primaryErrorBtnText}>Return to Checkout</Text>
              </TouchableOpacity>
            </View>
          ) : loadError ? (
            <View style={styles.errorContainer} testID="webview-load-error-state">
              <Text style={styles.errorBadge}>CONNECTION ISSUE</Text>
              <Text style={styles.errorTitle}>Unable to Load Paystack Checkout</Text>
              <Text style={styles.errorMessage}>{loadError}</Text>
              <View style={styles.errorActions}>
                <TouchableOpacity
                  style={styles.primaryErrorBtn}
                  onPress={handleRetryLoad}
                  activeOpacity={0.85}
                  testID="webview-retry-btn"
                >
                  <Text style={styles.primaryErrorBtnText}>Retry In-App Checkout</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.secondaryErrorBtn}
                  onPress={handleBrowserFallbackPress}
                  activeOpacity={0.85}
                  testID="webview-error-browser-btn"
                >
                  <Text style={styles.secondaryErrorBtnText}>Open in Browser Instead</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <SafeWebView
              ref={webViewRef}
              testID="paystack-webview"
              source={{ uri: authorizationUrl }}
              style={styles.webView}
              originWhitelist={['https://*', 'about:blank', 'aypizza://*', 'tel:*']}
              javaScriptEnabled
              domStorageEnabled
              thirdPartyCookiesEnabled
              sharedCookiesEnabled
              setSupportMultipleWindows={false}
              injectedJavaScriptBeforeContentLoaded={WINDOW_BRIDGE_SCRIPT}
              injectedJavaScript={WINDOW_BRIDGE_SCRIPT}
              onShouldStartLoadWithRequest={handleShouldStartLoadWithRequest}
              onNavigationStateChange={handleNavigationStateChange}
              onOpenWindow={handleOpenWindow}
              onMessage={handleMessage}
              onLoadStart={() => {
                setIsWebViewLoading(true);
                setLoadError(null);
              }}
              onLoadProgress={(event: WebViewProgressEvent) => {
                setLoadProgress(event?.nativeEvent?.progress ?? 0);
              }}
              onLoadEnd={() => {
                setIsWebViewLoading(false);
              }}
              onError={(event: WebViewErrorEvent) => {
                setIsWebViewLoading(false);
                const desc = event?.nativeEvent?.description;
                setLoadError(
                  desc || 'Network error loading Paystack. Check your connection or open in browser.'
                );
              }}
              onHttpError={(event: WebViewHttpErrorEvent) => {
                if ((event?.nativeEvent?.statusCode ?? 0) >= 500) {
                  setIsWebViewLoading(false);
                  setLoadError('Paystack checkout returned a temporary server error. Please retry.');
                }
              }}
            />
          )}

          {/* Initial Page Loading Overlay */}
          {isUrlValid && isWebViewLoading && !loadError && !isBusyVerifying && (
            <View style={styles.loadingOverlay} pointerEvents="none" testID="webview-loading-overlay">
              <View style={styles.loadingCard}>
                <ActivityIndicator size="large" color={Colors.primaryRed} />
                <Text style={styles.loadingTitle}>Loading Paystack Checkout...</Text>
                <Text style={styles.loadingSubtitle}>Encrypted connection via checkout.paystack.com</Text>
              </View>
            </View>
          )}

          {/* Blocking Authoritative Server Verification Overlay */}
          {isBusyVerifying && (
            <View style={styles.verifyingOverlay} testID="webview-verifying-overlay">
              <View style={styles.verifyingCard}>
                <ActivityIndicator size="large" color={Colors.primaryRed} />
                <Text style={styles.verifyingTitle}>Verifying payment with Paystack...</Text>
                <Text style={styles.verifyingSubtitle}>
                  Confirming settlement securely with our server. Please do not close this screen.
                </Text>
              </View>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFF7E6',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: Palette.cardWarmIvory,
    borderBottomWidth: 1,
    borderBottomColor: Palette.hairlineWarm,
    gap: 8,
  },
  headerLeft: {
    flex: 1,
    minWidth: 0,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  headerTitle: {
    ...Typography.headlineMd,
    fontSize: 16,
    lineHeight: 22,
    color: Palette.chocolateBrown,
  },
  httpsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: Palette.amberSoft,
    borderWidth: 1,
    borderColor: Palette.goldenOrange,
    borderRadius: Radius.smTight,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  httpsPillText: {
    fontSize: 10,
    fontWeight: '800',
    color: Palette.chocolateBrown,
  },
  headerSubtitle: {
    fontSize: 11,
    fontWeight: '600',
    color: Palette.textSecondary,
    marginTop: 2,
    fontVariant: FontFamilies.tabularVariant,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  browserFallbackBtn: {
    paddingHorizontal: 10,
    paddingVertical: 10,
    minHeight: 44,
    minWidth: 44,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    backgroundColor: Palette.cardWhite,
    justifyContent: 'center',
    alignItems: 'center',
  },
  browserFallbackBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#3E2723',
  },
  btnDisabled: {
    opacity: 0.55,
  },
  progressTrack: {
    height: 3,
    backgroundColor: '#EFE4D2',
    width: '100%',
  },
  progressFill: {
    height: 3,
    backgroundColor: '#F59E0B',
  },
  webViewWrapper: {
    flex: 1,
    position: 'relative',
    backgroundColor: '#FFFFFF',
  },
  webView: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(255, 247, 230, 0.88)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  loadingCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: '#E8DFD1',
    padding: 24,
    alignItems: 'center',
    maxWidth: 320,
    width: '100%',
  },
  loadingTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#3E2723',
    marginTop: 12,
    textAlign: 'center',
  },
  loadingSubtitle: {
    fontSize: 12,
    color: '#6B5E59',
    marginTop: 4,
    textAlign: 'center',
  },
  verifyingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(62, 39, 35, 0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  verifyingCard: {
    backgroundColor: '#FFF7E6',
    borderRadius: Radius.lg,
    borderWidth: 2,
    borderColor: '#F59E0B',
    padding: 24,
    alignItems: 'center',
    maxWidth: 340,
    width: '100%',
  },
  verifyingTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#B91C1C',
    marginTop: 14,
    textAlign: 'center',
  },
  verifyingSubtitle: {
    fontSize: 12,
    color: '#3E2723',
    marginTop: 6,
    textAlign: 'center',
    lineHeight: 18,
  },
  errorContainer: {
    flex: 1,
    backgroundColor: '#FFF7E6',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  errorBadge: {
    fontSize: 10,
    fontWeight: '800',
    color: '#B91C1C',
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  errorTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#3E2723',
    textAlign: 'center',
    marginBottom: 8,
  },
  errorMessage: {
    fontSize: 13,
    color: Palette.charcoal,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 20,
    maxWidth: 320,
  },
  errorActions: {
    width: '100%',
    maxWidth: 300,
    gap: 10,
  },
  primaryErrorBtn: {
    backgroundColor: '#B91C1C',
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 46,
  },
  primaryErrorBtnText: {
    color: '#FFF7E6',
    fontSize: 14,
    fontWeight: '800',
  },
  secondaryErrorBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#3E2723',
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 46,
  },
  secondaryErrorBtnText: {
    color: '#3E2723',
    fontSize: 13,
    fontWeight: '700',
  },
});
