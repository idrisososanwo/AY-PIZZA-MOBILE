/**
 * AY Pizza — Phase 5 Targeted Remediation Behavioral Test Suite
 *
 * Covers:
 * - P5-M1: Payment status badge, receipt status, and total label accuracy across paid & unpaid states
 * - P5-L1: OrderReceiptModal pending/cancelled/refunded wording & narrow-screen (360dp) wrapping
 * - P5-L2: Explicit VERIFIED PIN exclusion, cancellation conflict + double-tap guard, and alert cleanup
 */

import React, { act } from 'react';
import { Alert } from 'react-native';
import { OrderTrackingModal } from '../components/OrderTrackingModal';
import { CancelOrderConfirmationModal } from '../components/CancelOrderConfirmationModal';
import { OrderReceiptModal } from '../components/OrderReceiptModal';
import { orderTrackingService } from '../domains/order/order-tracking-service';
import { orderService } from '../domains/order/order-service';
import { shareReceipt } from '../domains/receipt/receipt-pdf-service';
import { Order } from '../types/order';
import { Palette } from '../theme';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { createRoot } = require('react-dom/client') as {
  createRoot: (container: unknown) => { render: (node: React.ReactNode) => void; unmount: () => void };
};

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

class MockTextNode {
  nodeType = 3;
  nodeValue: string;
  ownerDocument: any;
  parentNode: any = null;
  constructor(text: string, doc: any) {
    this.nodeValue = text;
    this.ownerDocument = doc;
  }
  get data() {
    return this.nodeValue;
  }
  set data(v: string) {
    this.nodeValue = v;
  }
  get textContent() {
    return this.nodeValue;
  }
}

class MockElementNode {
  nodeType = 1;
  tagName: string;
  ownerDocument: any;
  parentNode: any = null;
  childNodes: any[] = [];
  props: Record<string, any> = {};
  style: Record<string, any> = {};
  eventListeners: Record<string, ((...args: any[]) => void)[]> = {};
  namespaceURI = 'http://www.w3.org/1999/xhtml';

  constructor(tagName: string, doc: any) {
    this.tagName = tagName;
    this.ownerDocument = doc;
  }
  get children() {
    return this.childNodes.filter((n) => n.nodeType === 1);
  }
  get textContent(): string {
    return this.childNodes.map((c) => c.textContent || '').join('');
  }
  set textContent(val: string) {
    this.childNodes = val ? [new MockTextNode(String(val), this.ownerDocument)] : [];
  }
  appendChild(node: any) {
    if (node.parentNode) node.parentNode.removeChild(node);
    node.parentNode = this;
    this.childNodes.push(node);
    return node;
  }
  removeChild(node: any) {
    const idx = this.childNodes.indexOf(node);
    if (idx >= 0) {
      this.childNodes.splice(idx, 1);
      node.parentNode = null;
    }
    return node;
  }
  insertBefore(newNode: any, refNode: any) {
    if (!refNode) return this.appendChild(newNode);
    if (newNode.parentNode) newNode.parentNode.removeChild(newNode);
    const idx = this.childNodes.indexOf(refNode);
    if (idx >= 0) {
      newNode.parentNode = this;
      this.childNodes.splice(idx, 0, newNode);
    } else {
      this.appendChild(newNode);
    }
    return newNode;
  }
  setAttribute(name: string, value: any) {
    this.props[name] = value;
  }
  getAttribute(name: string) {
    return this.props[name] ?? null;
  }
  removeAttribute(name: string) {
    delete this.props[name];
  }
  addEventListener(type: string, fn: (...args: any[]) => void) {
    this.eventListeners[type] = this.eventListeners[type] || [];
    this.eventListeners[type].push(fn);
  }
  removeEventListener(type: string, fn: (...args: any[]) => void) {
    if (!this.eventListeners[type]) return;
    this.eventListeners[type] = this.eventListeners[type].filter((f) => f !== fn);
  }
}

const domDoc: any = {
  nodeType: 9,
  documentElement: null,
  body: null,
  activeElement: null,
  defaultView: globalThis,
  addEventListener: () => {},
  removeEventListener: () => {},
  createElement(tag: string) {
    return new MockElementNode(tag, domDoc);
  },
  createElementNS(_ns: string, tag: string) {
    return new MockElementNode(tag, domDoc);
  },
  createTextNode(text: string) {
    return new MockTextNode(text, domDoc);
  },
  createComment() {
    return new MockTextNode('', domDoc);
  },
};
domDoc.documentElement = new MockElementNode('html', domDoc);
domDoc.body = new MockElementNode('body', domDoc);
domDoc.activeElement = domDoc.body;
(globalThis as any).document = domDoc;
(globalThis as any).window = globalThis;
(globalThis as any).Node = MockElementNode;
(globalThis as any).HTMLIFrameElement = class HTMLIFrameElement {};

const rnPropsRegistry = new WeakMap<object, Record<string, any>>();
function getProps(el: any): Record<string, any> {
  return (el && rnPropsRegistry.get(el)) || el?.props || {};
}
function findAll(root: MockElementNode, predicate: (el: MockElementNode) => boolean): MockElementNode[] {
  const out: MockElementNode[] = [];
  const walk = (n: any) => {
    if (!n || typeof n !== 'object') return;
    if (n.nodeType === 1) {
      if (predicate(n)) out.push(n);
      for (const c of n.childNodes || []) walk(c);
    }
  };
  walk(root);
  return out;
}
function flattenStyle(styleProp: any): Record<string, any> {
  return Object.assign({}, ...[styleProp].flat(Infinity).filter(Boolean));
}

jest.mock('react-native', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ReactLocal = require('react');
  const host = (name: string) => {
    const Comp = ReactLocal.forwardRef((props: any, forwardedRef: any) => {
      ReactLocal.useImperativeHandle(forwardedRef, () => ({ focus: jest.fn(), scrollTo: jest.fn() }));
      const domRef = ReactLocal.useCallback(
        (el: any) => {
          if (el) rnPropsRegistry.set(el, props);
        },
        [props]
      );
      return ReactLocal.createElement(`rn-${name.toLowerCase()}`, { ...props, ref: domRef }, props?.children);
    });
    Comp.displayName = name;
    return Comp;
  };
  return {
    Platform: { OS: 'android', select: (obj: Record<string, any>) => obj.android ?? obj.default },
    StyleSheet: {
      create: <T extends Record<string, any>>(s: T) => s,
      flatten: (s: any) => (Array.isArray(s) ? Object.assign({}, ...s.filter(Boolean)) : s),
    },
    Dimensions: { get: () => ({ width: 360, height: 780 }) },
    useWindowDimensions: () => ({ width: 360, height: 780 }),
    Linking: {
      getInitialURL: jest.fn(async () => null),
      addEventListener: jest.fn(() => ({ remove: jest.fn() })),
      openURL: jest.fn(async () => true),
      canOpenURL: jest.fn(async () => true),
    },
    Share: { share: jest.fn(async () => ({ action: 'sharedAction' })) },
    Alert: { alert: jest.fn() },
    Keyboard: { dismiss: jest.fn(), addListener: jest.fn(() => ({ remove: jest.fn() })) },
    BackHandler: { addEventListener: jest.fn(() => ({ remove: jest.fn() })) },
    AppState: { currentState: 'active', addEventListener: jest.fn(() => ({ remove: jest.fn() })) },
    KeyboardAvoidingView: host('KeyboardAvoidingView'),
    RefreshControl: host('RefreshControl'),
    View: host('View'),
    Text: host('Text'),
    TextInput: host('TextInput'),
    TouchableOpacity: host('TouchableOpacity'),
    ScrollView: host('ScrollView'),
    Image: host('Image'),
    ActivityIndicator: host('ActivityIndicator'),
    Modal: ({ visible, onRequestClose, children }: any) => {
      if (!visible) return null;
      return ReactLocal.createElement(
        'rn-modal',
        {
          onRequestClose,
          ref: (el: any) => {
            if (el) rnPropsRegistry.set(el, { onRequestClose });
          },
        },
        children
      );
    },
  };
});

jest.mock('react-native-svg', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ReactLocal = require('react');
  const svgTag = (name: string) => (props: any) => ReactLocal.createElement(name, props, props?.children);
  return {
    __esModule: true,
    default: svgTag('svg'),
    Svg: svgTag('svg'),
    Path: svgTag('path'),
    Circle: svgTag('circle'),
    Rect: svgTag('rect'),
    Line: svgTag('line'),
  };
});

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, right: 0, bottom: 16, left: 0 }),
}));

jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock('../domains/receipt/receipt-pdf-service', () => ({
  shareReceipt: jest.fn(async () => ({ success: true, sharedAsPdf: true })),
}));
jest.mock('../domains/notifications/notification-service', () => ({
  notificationService: {
    checkPermissionStatus: jest.fn(async () => 'granted'),
    getPermissionState: jest.fn(async () => ({ status: 'granted', canAskAgain: false })),
    registerForPushNotificationsAsync: jest.fn(async () => null),
  },
}));
jest.mock('@supabase/supabase-js', () => ({
  createClient: jest.fn(() => ({
    auth: {
      getSession: jest.fn(async () => ({ data: { session: null }, error: null })),
      getUser: jest.fn(async () => ({ data: { user: null }, error: null })),
      onAuthStateChange: jest.fn(() => ({ data: { subscription: { unsubscribe: jest.fn() } } })),
    },
    from: jest.fn(() => ({
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      order: jest.fn().mockResolvedValue({ data: [], error: null }),
      maybeSingle: jest.fn(async () => ({ data: null, error: null })),
    })),
    rpc: jest.fn(async () => ({ data: null, error: null })),
    functions: { invoke: jest.fn(async () => ({ data: null, error: null })) },
    removeChannel: jest.fn(),
  })),
}));

function mountElement(element: React.ReactElement) {
  const container = domDoc.createElement('div');
  const root = createRoot(container);
  act(() => {
    root.render(element);
  });
  return {
    container,
    rerender(next: React.ReactElement) {
      act(() => {
        root.render(next);
      });
    },
    unmount() {
      act(() => {
        root.unmount();
      });
    },
    findByTestId(testID: string): MockElementNode | null {
      return findAll(container, (el) => getProps(el).testID === testID)[0] || null;
    },
    findAll(pred: (el: MockElementNode) => boolean) {
      return findAll(container, pred);
    },
  };
}

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 'ord-rem-1',
    orderNumber: 'AYP-7001',
    status: 'CONFIRMED',
    fulfillmentType: 'delivery',
    landmarkId: 'lm-jaja',
    landmarkName: 'King Jaja Hall',
    deliveryAddress: 'Block B Room 12',
    subtotal: 9000,
    deliveryFee: 500,
    discountAmount: 0,
    total: 9500,
    idempotencyKey: 'idem-rem-1',
    paymentReference: 'psk_ref_7001',
    deliveryVerificationCode: '6391',
    deliveryCodeStatus: 'ACTIVE',
    refundStatus: 'NOT_APPLICABLE',
    createdAt: '2026-12-07T11:00:00.000Z',
    updatedAt: '2026-12-07T11:01:00.000Z',
    items: [
      {
        id: 'item-1',
        orderId: 'ord-rem-1',
        productId: 'prod-pizza-1',
        productName: 'Chicken Suya Pizza',
        sizeName: 'Large',
        quantity: 1,
        basePrice: 9000,
        itemTotal: 9000,
        customizations: [],
      },
    ],
    events: [],
    ...overrides,
  };
}

describe('Phase 5 Targeted Remediation (P5-M1, P5-L1, P5-L2)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  // -------------------------------------------------------------------------
  // 1. P5-M1: OrderTrackingModal Payment Presentation
  // -------------------------------------------------------------------------
  describe('1. P5-M1 — OrderTrackingModal Payment State Presentation', () => {
    it.each([
      {
        name: 'Genuinely paid order (CONFIRMED)',
        overrides: { status: 'CONFIRMED' as const },
        expectedBadge: 'PAID',
        expectedTotalLabel: 'Total Paid:',
        expectedReceiptStatus: 'Verified Paid via Paystack',
        expectVerifiedPaidWording: true,
      },
      {
        name: 'Genuinely paid order (PAID)',
        overrides: { status: 'PAID' as const },
        expectedBadge: 'PAID',
        expectedTotalLabel: 'Total Paid:',
        expectedReceiptStatus: 'Verified Paid via Paystack',
        expectVerifiedPaidWording: true,
      },
      {
        name: 'Pending payment order (PENDING_PAYMENT)',
        overrides: { status: 'PENDING_PAYMENT' as const },
        expectedBadge: 'PENDING',
        expectedTotalLabel: 'Amount Due:',
        expectedReceiptStatus: 'Payment Pending',
        expectVerifiedPaidWording: false,
      },
      {
        name: 'Draft order (DRAFT)',
        overrides: { status: 'DRAFT' as const },
        expectedBadge: 'PENDING',
        expectedTotalLabel: 'Amount Due:',
        expectedReceiptStatus: 'Payment Pending',
        expectVerifiedPaidWording: false,
      },
      {
        name: 'Refunded order (REFUNDED)',
        overrides: { status: 'REFUNDED' as const, refundStatus: 'REFUNDED' as const },
        expectedBadge: 'REFUNDED',
        expectedTotalLabel: 'Amount Refunded:',
        expectedReceiptStatus: 'Refund Confirmed',
        expectVerifiedPaidWording: false,
      },
      {
        name: 'Cancelled order with pending refund review',
        overrides: { status: 'CANCELLED' as const, refundStatus: 'REFUND_PENDING' as const },
        expectedBadge: 'CANCELLED',
        expectedTotalLabel: 'Order Total:',
        expectedReceiptStatus: 'Cancelled (Refund Flagged / Pending Review)',
        expectVerifiedPaidWording: false,
      },
      {
        name: 'Cancelled order with confirmed refund shows REFUNDED',
        overrides: { status: 'CANCELLED' as const, refundStatus: 'REFUNDED' as const },
        expectedBadge: 'REFUNDED',
        expectedTotalLabel: 'Amount Refunded:',
        expectedReceiptStatus: 'Refund Confirmed',
        expectVerifiedPaidWording: false,
      },
    ])(
      '$name renders agreeing badge, total label, expandable receipt status & PDF share state',
      async ({
        overrides,
        expectedBadge,
        expectedTotalLabel,
        expectedReceiptStatus,
        expectVerifiedPaidWording,
      }) => {
        const order = makeOrder(overrides);
        jest.spyOn(orderTrackingService, 'startTracking').mockImplementation((_id, _tok, cb) => {
          cb?.({
            order,
            isLoading: false,
            error: null,
            isRealtimeConnected: false,
            trackingMode: 'polling',
          });
          return jest.fn();
        });

        const mounted = mountElement(
          React.createElement(OrderTrackingModal, {
            visible: true,
            orderId: order.id,
            receiptToken: 'tok-rem-1',
            initialShowReceipt: true,
            onClose: jest.fn(),
          })
        );

        expect(mounted.findByTestId('tracking-payment-badge')?.textContent).toBe(expectedBadge);
        expect(mounted.findByTestId('tracking-summary-total-label')?.textContent).toBe(expectedTotalLabel);
        expect(mounted.findByTestId('tracking-receipt-payment-status')?.textContent).toBe(
          expectedReceiptStatus
        );
        expect(mounted.findByTestId('tracking-receipt-total-label')?.textContent).toBe(expectedTotalLabel);

        if (!expectVerifiedPaidWording) {
          expect(mounted.container.textContent).not.toContain('Verified Paid via Paystack');
          expect(mounted.container.textContent).not.toContain('Total Paid:');
        }

        await act(async () => {
          await getProps(mounted.findByTestId('tracking-share-receipt-btn')).onPress();
        });
        expect(shareReceipt).toHaveBeenCalledWith(
          expect.objectContaining({
            orderStatus: order.status,
            paymentStatus: expectedReceiptStatus,
          })
        );

        mounted.unmount();
      }
    );
  });

  // -------------------------------------------------------------------------
  // 2. P5-L1: OrderReceiptModal Payment Labels & Narrow-Screen Wrapping
  // -------------------------------------------------------------------------
  describe('2. P5-L1 — OrderReceiptModal Payment Wording & Text Wrapping', () => {
    const baseReceiptProps = {
      visible: true,
      orderNumber: 'AYP-7001',
      paymentReference: 'psk_ref_7001',
      receiptToken: 'rcpt_SECRET',
      customerName: 'Ada Lovelace',
      fulfillmentType: 'delivery' as const,
      landmarkName: 'King Jaja Hall',
      deliveryAddress: 'Block B Room 12',
      items: [
        {
          quantity: 1,
          productName: 'Chicken Suya Pizza',
          sizeName: 'Large',
          lineTotal: 9000,
        },
      ],
      subtotal: 9000,
      deliveryFee: 500,
      discountAmount: 0,
      total: 9500,
      onDone: jest.fn(),
    };

    it('renders Amount Due: and PENDING badge on PENDING_PAYMENT and DRAFT without Total Paid:', () => {
      for (const status of ['PENDING_PAYMENT', 'DRAFT'] as const) {
        const mounted = mountElement(
          React.createElement(OrderReceiptModal, {
            ...baseReceiptProps,
            orderStatus: status,
          })
        );
        expect(mounted.findByTestId('receipt-payment-badge')?.textContent).toBe('PENDING');
        expect(mounted.findByTestId('receipt-payment-status-value')?.textContent).toBe('Payment Pending');
        expect(mounted.findByTestId('receipt-total-label')?.textContent).toBe('Amount Due:');
        expect(mounted.container.textContent).not.toContain('Total Paid:');
        expect(mounted.container.textContent).not.toContain('Payment Verified');
        mounted.unmount();
      }
    });

    it('renders Amount Refunded: on REFUNDED and Order Total: on CANCELLED with readable wrapping styles', () => {
      const refundedMounted = mountElement(
        React.createElement(OrderReceiptModal, {
          ...baseReceiptProps,
          orderStatus: 'REFUNDED',
          refundStatus: 'REFUNDED',
        })
      );
      expect(refundedMounted.findByTestId('receipt-payment-badge')?.textContent).toBe('REFUNDED');
      expect(refundedMounted.findByTestId('receipt-total-label')?.textContent).toBe('Amount Refunded:');
      refundedMounted.unmount();

      const cancelledMounted = mountElement(
        React.createElement(OrderReceiptModal, {
          ...baseReceiptProps,
          orderStatus: 'CANCELLED',
          refundStatus: 'REFUND_PENDING',
        })
      );

      expect(cancelledMounted.findByTestId('receipt-payment-badge')?.textContent).toBe('CANCELLED');
      expect(cancelledMounted.findByTestId('receipt-total-label')?.textContent).toBe('Order Total:');
      expect(cancelledMounted.container.textContent).not.toContain('Total Paid:');

      const statusTextNode = cancelledMounted.findByTestId('receipt-payment-status-value');
      expect(statusTextNode?.textContent).toBe('Cancelled (Refund Flagged / Pending Review)');
      const statusProps = getProps(statusTextNode);
      const statusStyle = flattenStyle(statusProps.style);
      expect(statusStyle.flexShrink).toBe(1);
      expect(statusStyle.textAlign).toBe('right');
      expect(statusStyle.fontSize).toBeGreaterThanOrEqual(12);
      expect(statusStyle.color).toBe(Palette.statusDanger);
      expect(statusProps.numberOfLines).toBeUndefined();

      const rowNode = cancelledMounted.findByTestId('receipt-payment-status-row');
      const rowChildren = rowNode?.children || [];
      const rightContainerStyle = flattenStyle(getProps(rowChildren[1]).style);
      expect(rightContainerStyle.flex).toBe(1);
      expect(rightContainerStyle.flexWrap).toBe('wrap');

      cancelledMounted.unmount();
    });
  });

  // -------------------------------------------------------------------------
  // 3. P5-L2: PIN Eligibility, Cancellation Conflict & Alert Cleanup
  // -------------------------------------------------------------------------
  describe('3. P5-L2 — PIN Visibility Rules & Safe Cancellation Conflict Handling', () => {
    it.each([
      {
        caseName: 'Eligible PAID active order shows 4-digit PIN',
        overrides: { status: 'PREPARING' as const, deliveryCodeStatus: 'ACTIVE' as const },
        expectVisible: true,
        expectVerifiedBadge: false,
      },
      {
        caseName: 'VERIFIED code excludes active PIN card even before DELIVERED',
        overrides: { status: 'IN_TRANSIT' as const, deliveryCodeStatus: 'VERIFIED' as const },
        expectVisible: false,
        expectVerifiedBadge: true,
      },
      {
        caseName: 'DELIVERED order hides active PIN and shows verified badge',
        overrides: { status: 'DELIVERED' as const, deliveryCodeStatus: 'ACTIVE' as const },
        expectVisible: false,
        expectVerifiedBadge: true,
      },
      {
        caseName: 'CANCELLED order hides PIN',
        overrides: { status: 'CANCELLED' as const, deliveryCodeStatus: 'ACTIVE' as const },
        expectVisible: false,
        expectVerifiedBadge: false,
      },
      {
        caseName: 'REFUNDED order hides PIN',
        overrides: { status: 'REFUNDED' as const, deliveryCodeStatus: 'ACTIVE' as const },
        expectVisible: false,
        expectVerifiedBadge: false,
      },
      {
        caseName: 'EXPIRED PIN hides PIN card',
        overrides: { status: 'IN_TRANSIT' as const, deliveryCodeStatus: 'EXPIRED' as const },
        expectVisible: false,
        expectVerifiedBadge: false,
      },
      {
        caseName: 'REVOKED PIN hides PIN card',
        overrides: { status: 'READY_FOR_PICKUP' as const, deliveryCodeStatus: 'REVOKED' as const },
        expectVisible: false,
        expectVerifiedBadge: false,
      },
      {
        caseName: 'Unpaid PENDING_PAYMENT hides PIN even when string present',
        overrides: { status: 'PENDING_PAYMENT' as const, deliveryCodeStatus: 'ACTIVE' as const },
        expectVisible: false,
        expectVerifiedBadge: false,
      },
      {
        caseName: 'Unsupported fulfillment type hides PIN',
        overrides: {
          status: 'CONFIRMED' as const,
          fulfillmentType: 'drone' as any,
          deliveryCodeStatus: 'ACTIVE' as const,
        },
        expectVisible: false,
        expectVerifiedBadge: false,
      },
    ])('$caseName', ({ overrides, expectVisible, expectVerifiedBadge }) => {
      const order = makeOrder(overrides);
      jest.spyOn(orderTrackingService, 'startTracking').mockImplementation((_id, _tok, cb) => {
        cb?.({ order, isLoading: false, error: null, isRealtimeConnected: true, trackingMode: 'realtime' });
        return jest.fn();
      });

      const mounted = mountElement(
        React.createElement(OrderTrackingModal, {
          visible: true,
          orderId: order.id,
          receiptToken: 'tok-rem-1',
          onClose: jest.fn(),
        })
      );

      const codeCard = mounted.findByTestId('delivery-verification-code-card');
      const verifiedBadge = mounted.findByTestId('delivery-code-verified-badge');

      if (expectVisible) {
        expect(codeCard).not.toBeNull();
        expect(mounted.findByTestId('delivery-verification-code-value')?.textContent).toBe('6391');
      } else {
        expect(codeCard).toBeNull();
        expect(mounted.container.textContent).not.toContain('6391');
      }

      if (expectVerifiedBadge) {
        expect(verifiedBadge).not.toBeNull();
      } else {
        expect(verifiedBadge).toBeNull();
      }

      mounted.unmount();
    });

    it('successful cancellation triggers plain-text Order Cancelled alert without emojis', async () => {
      const confirmed = makeOrder({ status: 'CONFIRMED' });
      const cancelled = makeOrder({ status: 'CANCELLED', refundStatus: 'REFUND_PENDING' });

      jest.spyOn(orderTrackingService, 'startTracking').mockImplementation((_id, _tok, cb) => {
        cb?.({ order: confirmed, isLoading: false, error: null, isRealtimeConnected: true, trackingMode: 'realtime' });
        return jest.fn();
      });
      const cancelSpy = jest.spyOn(orderService, 'cancelOrderByCustomer').mockResolvedValue({
        success: true,
      });
      jest.spyOn(orderService, 'getOrderReceipt').mockResolvedValue({
        success: true,
        order: cancelled,
      });

      const mounted = mountElement(
        React.createElement(OrderTrackingModal, {
          visible: true,
          orderId: confirmed.id,
          receiptToken: 'tok-rem-1',
          onClose: jest.fn(),
        })
      );

      await act(async () => {
        getProps(mounted.findByTestId('tracking-cancel-order-btn')).onPress();
      });

      const confirmBtn = mounted
        .findAll((el) => el.tagName === 'rn-touchableopacity' && el.textContent === 'Cancel Order')
        .pop();

      await act(async () => {
        await getProps(confirmBtn).onPress();
      });

      expect(cancelSpy).toHaveBeenCalledTimes(1);
      expect(mounted.findByTestId('cancel-order-close-btn')).toBeNull();
      expect(Alert.alert).toHaveBeenCalledWith(
        'Order Cancelled',
        expect.stringContaining('cancelled successfully')
      );
      const alertTitle = (Alert.alert as jest.Mock).mock.calls[0][0];
      expect(alertTitle).not.toContain('🚫');

      mounted.unmount();
    });

    it('reconciles conflict safely, closes stale cancel sheet, prevents false success, and blocks concurrent double-submit', async () => {
      const confirmed = makeOrder({ status: 'CONFIRMED' });
      const accepted = makeOrder({ status: 'ACCEPTED', acceptedAt: '2026-12-07T11:02:00.000Z' });

      jest.spyOn(orderTrackingService, 'startTracking').mockImplementation((_id, _tok, cb) => {
        cb?.({ order: confirmed, isLoading: false, error: null, isRealtimeConnected: true, trackingMode: 'realtime' });
        return jest.fn();
      });

      let resolveCancel!: (val: any) => void;
      const cancelPromise = new Promise((r) => {
        resolveCancel = r;
      });
      const cancelSpy = jest
        .spyOn(orderService, 'cancelOrderByCustomer')
        .mockReturnValue(cancelPromise as any);
      const refreshSpy = jest.spyOn(orderService, 'getOrderReceipt').mockResolvedValue({
        success: true,
        order: accepted,
      });

      const mounted = mountElement(
        React.createElement(OrderTrackingModal, {
          visible: true,
          orderId: confirmed.id,
          receiptToken: 'tok-rem-1',
          onClose: jest.fn(),
        })
      );

      await act(async () => {
        getProps(mounted.findByTestId('tracking-cancel-order-btn')).onPress();
      });

      const confirmBtn = mounted
        .findAll((el) => el.tagName === 'rn-touchableopacity' && el.textContent === 'Cancel Order')
        .pop();

      // Simulate rapid double-tap while first request is still pending
      let p1!: Promise<void>;
      let p2!: Promise<void>;
      act(() => {
        p1 = getProps(confirmBtn).onPress();
        p2 = getProps(confirmBtn).onPress();
      });

      await act(async () => {
        resolveCancel({
          success: false,
          code: 'CANCELLATION_CONFLICT',
          error: 'Kitchen already accepted this order.',
        });
        await Promise.all([p1, p2]);
      });

      expect(cancelSpy).toHaveBeenCalledTimes(1);
      expect(refreshSpy).toHaveBeenCalledWith(confirmed.id, 'tok-rem-1');
      expect(Alert.alert).toHaveBeenCalledWith(
        'Cannot Cancel Order',
        'Kitchen already accepted this order.'
      );
      expect(Alert.alert).not.toHaveBeenCalledWith('Order Cancelled', expect.anything());
      // Cancel sheet dismissed after reconciling non-cancellable state
      expect(mounted.findByTestId('cancel-order-close-btn')).toBeNull();
      expect(mounted.findByTestId('tracking-cancel-order-btn')).toBeNull();
      expect(mounted.container.textContent).toContain('Preparation in Progress');

      mounted.unmount();
    });

    it('CancelOrderConfirmationModal refuses Modal.onRequestClose dismissal while isCancelling is true', () => {
      const onClose = jest.fn();
      const mounted = mountElement(
        React.createElement(CancelOrderConfirmationModal, {
          visible: true,
          orderNumber: 'AYP-7001',
          orderTotal: 9500,
          isCancelling: true,
          onConfirm: jest.fn(async () => {}),
          onClose,
        })
      );

      const modalNode = mounted.container.children[0];
      expect(modalNode).toBeDefined();
      act(() => {
        getProps(modalNode).onRequestClose();
      });
      expect(onClose).not.toHaveBeenCalled();

      mounted.rerender(
        React.createElement(CancelOrderConfirmationModal, {
          visible: true,
          orderNumber: 'AYP-7001',
          orderTotal: 9500,
          isCancelling: false,
          onConfirm: jest.fn(async () => {}),
          onClose,
        })
      );

      const modalNodeAfter = mounted.container.children[0];
      act(() => {
        getProps(modalNodeAfter).onRequestClose();
      });
      expect(onClose).toHaveBeenCalledTimes(1);

      mounted.unmount();
    });
  });
});
