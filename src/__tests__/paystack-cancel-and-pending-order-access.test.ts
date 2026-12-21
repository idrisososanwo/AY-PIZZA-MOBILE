/**
 * AY PIZZA — PENDING-PAYMENT ORDER ACCESS & CANCELLATION SAFETY SUITE
 * Covers OrdersScreen PENDING_PAYMENT actions, orderService 3/4-arg RPC compatibility,
 * and structural/concurrency invariants of migration 20261220000001.
 */

import React from 'react';
import { Alert } from 'react-native';
import { act } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { createRoot } = require('react-dom/client');
declare const __dirname: string;
import { OrdersScreen } from '../components/OrdersScreen';
import { orderService } from '../domains/order/order-service';
import { paymentService } from '../domains/payment/payment-service';
import { GuestReceiptStore } from '../domains/order/guest-receipt-store';
import { supabase } from '../config/supabase';
import type { Order } from '../types/order';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path');

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

class MockTextNode {
  nodeType = 3;
  data: string;
  parentNode: any = null;
  constructor(text: string) {
    this.data = text;
  }
  get textContent() {
    return this.data;
  }
  set textContent(v: string) {
    this.data = String(v);
  }
}

class MockElementNode {
  nodeType = 1;
  tagName: string;
  childNodes: any[] = [];
  parentNode: any = null;
  attributes: Record<string, string> = {};
  eventListeners: Record<string, ((...args: any[]) => void)[]> = {};
  style: Record<string, any> = {};
  ownerDocument: any;
  constructor(tagName: string, ownerDocument: any) {
    this.tagName = tagName.toLowerCase();
    this.ownerDocument = ownerDocument;
  }
  setAttribute(name: string, value: string) {
    this.attributes[name] = String(value);
  }
  removeAttribute(name: string) {
    delete this.attributes[name];
  }
  appendChild(child: any) {
    if (child.parentNode) child.parentNode.removeChild(child);
    child.parentNode = this;
    this.childNodes.push(child);
    return child;
  }
  insertBefore(child: any, ref: any) {
    if (!ref) return this.appendChild(child);
    if (child.parentNode) child.parentNode.removeChild(child);
    const idx = this.childNodes.indexOf(ref);
    if (idx === -1) return this.appendChild(child);
    child.parentNode = this;
    this.childNodes.splice(idx, 0, child);
    return child;
  }
  removeChild(child: any) {
    const idx = this.childNodes.indexOf(child);
    if (idx !== -1) this.childNodes.splice(idx, 1);
    child.parentNode = null;
    return child;
  }
  get firstChild() {
    return this.childNodes[0] || null;
  }
  get textContent(): string {
    return this.childNodes.map((c) => c.textContent).join('');
  }
  set textContent(v: string) {
    this.childNodes = v ? [new MockTextNode(String(v))] : [];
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
  createElement: (tag: string) => new MockElementNode(tag, domDoc),
  createElementNS: (_ns: string, tag: string) => new MockElementNode(tag, domDoc),
  createTextNode: (text: string) => new MockTextNode(text),
  createComment: () => new MockTextNode(''),
};
domDoc.documentElement = new MockElementNode('html', domDoc);
domDoc.body = new MockElementNode('body', domDoc);
domDoc.activeElement = domDoc.body;
(globalThis as any).document = domDoc;
(globalThis as any).window = globalThis;
(globalThis as any).Node = MockElementNode;
(globalThis as any).HTMLIFrameElement = class HTMLIFrameElement {};

const rnPropsRegistry = new WeakMap<object, Record<string, any>>();
function getProps(node: any): Record<string, any> {
  return rnPropsRegistry.get(node) || {};
}
function findAll(root: MockElementNode, predicate: (el: MockElementNode) => boolean): MockElementNode[] {
  const out: MockElementNode[] = [];
  const walk = (n: any) => {
    if (n && n.nodeType === 1) {
      if (predicate(n)) out.push(n);
      for (const c of n.childNodes || []) walk(c);
    }
  };
  walk(root);
  return out;
}
function findByTestId(root: MockElementNode, testID: string): MockElementNode | null {
  return findAll(root, (el) => getProps(el).testID === testID)[0] || null;
}

const mockAlert = jest.fn();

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
      flatten: (s: any) => Object.assign({}, ...[s].flat(Infinity).filter(Boolean)),
    },
    Dimensions: { get: () => ({ width: 360, height: 780 }) },
    useWindowDimensions: () => ({ width: 360, height: 780 }),
    View: host('View'),
    Text: host('Text'),
    ScrollView: host('ScrollView'),
    TouchableOpacity: host('TouchableOpacity'),
    ActivityIndicator: host('ActivityIndicator'),
    RefreshControl: host('RefreshControl'),
    Modal: ({ visible, children }: any) => (visible ? ReactLocal.createElement('rn-modal', null, children) : null),
    Alert: { alert: (...args: any[]) => mockAlert(...args) },
    Linking: { openURL: jest.fn().mockResolvedValue(true) },
  };
});

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('../components/ui', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ReactLocal = require('react');
  return {
    AYIcon: ({ name }: any) => ReactLocal.createElement('rn-icon', null, name),
  };
});

jest.mock('../components/OrderTrackingModal', () => ({
  OrderTrackingModal: () => null,
}));

jest.mock('../components/OrderReceiptModal', () => ({
  OrderReceiptModal: () => null,
}));

const mockCancelModalProps: { current: any } = { current: null };
jest.mock('../components/CancelOrderConfirmationModal', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ReactLocal = require('react');
  return {
    CancelOrderConfirmationModal: (props: any) => {
      mockCancelModalProps.current = props;
      if (!props?.visible) return null;
      return ReactLocal.createElement('rn-cancel-modal', { 'data-testid': 'mock-cancel-modal' });
    },
  };
});

const mockOrdersWebViewProps: { current: any } = { current: null };
jest.mock('../components/PaystackWebViewModal', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ReactLocal = require('react');
  return {
    PaystackWebViewModal: (props: any) => {
      mockOrdersWebViewProps.current = props;
      if (!props?.visible) return null;
      return ReactLocal.createElement('rn-orders-webview', { 'data-testid': 'mock-orders-webview' });
    },
  };
});

async function mountElement(element: React.ReactElement) {
  const container = domDoc.createElement('div');
  const root = createRoot(container);
  await act(async () => {
    root.render(element);
    for (let i = 0; i < 16; i++) await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
  return {
    container,
    unmount: () => {
      act(() => {
        root.unmount();
      });
    },
  };
}

describe('Pending-Payment Order Access & Cancellation Safety', () => {
  const pendingGuestOrder: Order = {
    id: 'ord-pend-1',
    orderNumber: 'AYP-PEND-01',
    customerId: null,
    guestName: 'Guest Tester',
    guestPhone: '08012345678',
    guestEmail: 'guest@aypizza.ng',
    fulfillmentType: 'pickup',
    subtotal: 5500,
    deliveryFee: 0,
    discountAmount: 0,
    total: 5500,
    status: 'PENDING_PAYMENT',
    paymentReference: 'ay_ref_pend_1',
    idempotencyKey: 'idem-pend-1',
    createdAt: '2026-12-20T10:00:00Z',
    updatedAt: '2026-12-20T10:00:00Z',
    items: [
      {
        id: 'item-1',
        orderId: 'ord-pend-1',
        productId: 'prod-1',
        productName: 'Pepperoni Pizza',
        quantity: 1,
        basePrice: 5500,
        sizePrice: 0,
        itemTotal: 5500,
        customizations: [],
      },
    ],
  };

  const confirmedOrder: Order = {
    ...pendingGuestOrder,
    id: 'ord-conf-1',
    orderNumber: 'AYP-CONF-01',
    status: 'CONFIRMED',
    paymentReference: 'ay_ref_conf_1',
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockCancelModalProps.current = null;
    mockOrdersWebViewProps.current = null;
    await AsyncStorage.clear();
    await GuestReceiptStore.clearAllReceipts();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('renders Complete Payment, Check Status, and Cancel Unpaid Order (never Track Live) for PENDING_PAYMENT and preserves Track Live for CONFIRMED', async () => {
    await GuestReceiptStore.saveReceipt('ord-pend-1', 'AYP-PEND-01', 'rcpt-pend-1', {
      ownershipScope: 'guest',
      ownerCustomerId: null,
    });
    await GuestReceiptStore.saveReceipt('ord-conf-1', 'AYP-CONF-01', 'rcpt-conf-1', {
      ownershipScope: 'guest',
      ownerCustomerId: null,
    });

    jest.spyOn(orderService, 'getOrderReceipt').mockImplementation(async (orderId: string) => {
      if (orderId === 'ord-pend-1') return { success: true, order: pendingGuestOrder };
      if (orderId === 'ord-conf-1') return { success: true, order: confirmedOrder };
      return { success: false, error: 'Not found' };
    });

    const mounted = await mountElement(
      React.createElement(OrdersScreen, {
        userId: null,
        catalogProducts: [],
        onExploreMenu: jest.fn(),
        onNavigateToCart: jest.fn(),
      })
    );

    expect(mounted.container.textContent).toContain('Awaiting Payment');
    expect(findByTestId(mounted.container, 'order-complete-payment-btn-ord-pend-1')).not.toBeNull();
    expect(findByTestId(mounted.container, 'order-check-status-btn-ord-pend-1')).not.toBeNull();
    expect(findByTestId(mounted.container, 'order-cancel-unpaid-btn-ord-pend-1')).not.toBeNull();
    expect(findByTestId(mounted.container, 'order-track-btn-ord-pend-1')).toBeNull();

    // Confirmed order keeps Track Live + Cancel Order
    expect(findByTestId(mounted.container, 'order-track-btn-ord-conf-1')).not.toBeNull();
    expect(findByTestId(mounted.container, 'order-cancel-btn-ord-conf-1')).not.toBeNull();

    mounted.unmount();
  });

  it('Complete Payment reuses existing orderId via initializePayment without creating a duplicate order', async () => {
    await GuestReceiptStore.saveReceipt('ord-pend-1', 'AYP-PEND-01', 'rcpt-pend-1', {
      ownershipScope: 'guest',
      ownerCustomerId: null,
    });

    jest.spyOn(orderService, 'getOrderReceipt').mockResolvedValue({
      success: true,
      order: pendingGuestOrder,
    });
    const createOrderSpy = jest.spyOn(orderService, 'createAuthoritativeOrder');
    const initSpy = jest.spyOn(paymentService, 'initializePayment').mockResolvedValue({
      success: true,
      authorizationUrl: 'https://checkout.paystack.com/pay/reused_1',
      reference: 'ay_ref_pend_1',
      amount: 5500,
      amountInKobo: 550000,
    });

    const mounted = await mountElement(
      React.createElement(OrdersScreen, {
        userId: null,
        catalogProducts: [],
        onExploreMenu: jest.fn(),
        onNavigateToCart: jest.fn(),
      })
    );

    const payBtn = findByTestId(mounted.container, 'order-complete-payment-btn-ord-pend-1')!;
    await act(async () => {
      await getProps(payBtn).onPress();
      for (let i = 0; i < 6; i++) await Promise.resolve();
    });

    expect(createOrderSpy).not.toHaveBeenCalled();
    expect(initSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: 'ord-pend-1',
        orderNumber: 'AYP-PEND-01',
        receiptToken: 'rcpt-pend-1',
      })
    );
    expect(mockOrdersWebViewProps.current?.visible).toBe(true);

    // Cancelling WebView closes WebView cleanly without calling verifyPayment
    const verifySpy = jest.spyOn(paymentService, 'verifyPayment');
    await act(async () => {
      mockOrdersWebViewProps.current.onCancel();
      for (let i = 0; i < 6; i++) await Promise.resolve();
    });
    expect(findAll(mounted.container, (el) => el.tagName === 'rn-orders-webview')).toHaveLength(0);
    expect(verifySpy).not.toHaveBeenCalled();
    expect(mockAlert).toHaveBeenCalledWith('Payment Cancelled', expect.stringContaining('preserved'));

    mounted.unmount();
  });

  it('Check Status calls verifyPayment and refreshes order state when settled', async () => {
    await GuestReceiptStore.saveReceipt('ord-pend-1', 'AYP-PEND-01', 'rcpt-pend-1', {
      ownershipScope: 'guest',
      ownerCustomerId: null,
    });

    const getReceiptSpy = jest
      .spyOn(orderService, 'getOrderReceipt')
      .mockResolvedValueOnce({ success: true, order: pendingGuestOrder })
      .mockResolvedValueOnce({ success: true, order: { ...pendingGuestOrder, status: 'CONFIRMED' } });

    const verifySpy = jest.spyOn(paymentService, 'verifyPayment').mockResolvedValue({
      success: true,
      outcome: 'SUCCESS',
      orderId: 'ord-pend-1',
    } as any);

    const mounted = await mountElement(
      React.createElement(OrdersScreen, {
        userId: null,
        catalogProducts: [],
        onExploreMenu: jest.fn(),
        onNavigateToCart: jest.fn(),
      })
    );

    const checkBtn = findByTestId(mounted.container, 'order-check-status-btn-ord-pend-1');
    expect(checkBtn).not.toBeNull();
    await act(async () => {
      await getProps(checkBtn!).onPress();
      for (let i = 0; i < 12; i++) await Promise.resolve();
      await new Promise((resolve) => setTimeout(resolve, 10));
    });

    expect(verifySpy).toHaveBeenCalledWith('ay_ref_pend_1', 'ord-pend-1', 'rcpt-pend-1');
    expect(getReceiptSpy).toHaveBeenCalledTimes(2);
    expect(mockAlert).toHaveBeenCalledWith('Payment Confirmed', expect.stringContaining('AYP-PEND-01'));
    expect(findByTestId(mounted.container, 'order-track-btn-ord-pend-1')).not.toBeNull();

    mounted.unmount();
  });

  it('Cancel Unpaid Order runs verifyPayment pre-check, aborts if settled, and sends p_expected_status=PENDING_PAYMENT when unpaid', async () => {
    await GuestReceiptStore.saveReceipt('ord-pend-1', 'AYP-PEND-01', 'rcpt-pend-1', {
      ownershipScope: 'guest',
      ownerCustomerId: null,
    });

    jest.spyOn(orderService, 'getOrderReceipt').mockResolvedValue({
      success: true,
      order: pendingGuestOrder,
    });

    // 1. If pre-check finds payment succeeded, do NOT open cancellation modal
    const verifySpy = jest
      .spyOn(paymentService, 'verifyPayment')
      .mockResolvedValueOnce({ success: true, outcome: 'SUCCESS' } as any)
      .mockResolvedValueOnce({ success: false, outcome: 'FAILED', error: 'Unpaid' } as any);

    const cancelSpy = jest.spyOn(orderService, 'cancelOrderByCustomer').mockResolvedValue({
      success: false,
      code: 'ORDER_STATUS_CHANGED',
      error: 'Your order status has changed.',
    });

    const mounted = await mountElement(
      React.createElement(OrdersScreen, {
        userId: null,
        catalogProducts: [],
        onExploreMenu: jest.fn(),
        onNavigateToCart: jest.fn(),
      })
    );

    const cancelUnpaidBtn = findByTestId(mounted.container, 'order-cancel-unpaid-btn-ord-pend-1')!;
    await act(async () => {
      await getProps(cancelUnpaidBtn).onPress();
      for (let i = 0; i < 6; i++) await Promise.resolve();
    });
    expect(verifySpy).toHaveBeenCalledTimes(1);
    expect(mockCancelModalProps.current).toBeNull();
    expect(mockAlert).toHaveBeenCalledWith('Payment Already Confirmed', expect.any(String));

    // 2. When pre-check confirms unpaid, modal opens and passes expectedStatus='PENDING_PAYMENT'
    await act(async () => {
      await getProps(cancelUnpaidBtn).onPress();
      for (let i = 0; i < 6; i++) await Promise.resolve();
    });
    expect(mockCancelModalProps.current?.visible).toBe(true);

    await act(async () => {
      await mockCancelModalProps.current.onConfirm('Changed my mind');
      for (let i = 0; i < 6; i++) await Promise.resolve();
    });

    expect(cancelSpy).toHaveBeenCalledWith('ord-pend-1', 'rcpt-pend-1', 'Changed my mind', 'PENDING_PAYMENT');
    expect(mockAlert).toHaveBeenCalledWith('Order Status Updated', expect.any(String));

    mounted.unmount();
  });

  it('orderService.cancelOrderByCustomer preserves 3-arg RPC compatibility and sends p_expected_status when supplied', async () => {
    const rpcSpy = jest.spyOn(supabase, 'rpc' as any).mockResolvedValue({
      data: {
        success: true,
        code: 'CANCELLED_SUCCESSFULLY',
        order_id: 'ord-1',
        order_number: 'AYP-1',
        status: 'CANCELLED',
        refund_status: 'NOT_APPLICABLE',
      },
      error: null,
    });

    await orderService.cancelOrderByCustomer('ord-1', 'rcpt-1', 'reason');
    expect(rpcSpy).toHaveBeenNthCalledWith(1, 'cancel_order_by_customer', {
      p_order_id: 'ord-1',
      p_receipt_token: 'rcpt-1',
      p_reason: 'reason',
    });

    await orderService.cancelOrderByCustomer('ord-1', 'rcpt-1', 'reason', 'PENDING_PAYMENT');
    expect(rpcSpy).toHaveBeenNthCalledWith(2, 'cancel_order_by_customer', {
      p_order_id: 'ord-1',
      p_receipt_token: 'rcpt-1',
      p_reason: 'reason',
      p_expected_status: 'PENDING_PAYMENT',
    });
  });

  it('migration 20261220000001 drops 3-arg overload, preserves canonical lock order, guards blocking tx states, and preserves CONFIRMED refund semantics', () => {
    const sql = fs.readFileSync(
      path.resolve(__dirname, '../../supabase/migrations/20261220000001_paystack_pending_payment_cancellation.sql'),
      'utf-8'
    );
    expect(sql).toContain('DROP FUNCTION IF EXISTS public.cancel_order_by_customer(UUID, TEXT, TEXT);');
    expect(sql).toContain('p_expected_status public.order_status DEFAULT NULL');
    expect(sql).toContain('SET search_path = public, extensions, pg_temp');
    expect(sql).toContain('SECURITY DEFINER');
    expect(sql).toContain('FROM public.orders');
    expect(sql).toContain('FOR UPDATE;');
    expect(sql).toContain("'ORDER_STATUS_CHANGED'");
    expect(sql).toContain("'PAYMENT_IN_PROGRESS'");
    expect(sql).toContain("'PAYMENT_VERIFICATION_REQUIRED'");
    expect(sql).toContain("'initiating'");
    expect(sql).toContain("'requires_reconciliation'");
    expect(sql).toContain("'pending'");
    expect(sql).toContain("'success'");
    expect(sql).toContain("'duplicate_success_needs_refund'");
    expect(sql).toContain("'paid_after_cancellation'");
    expect(sql).toContain("refund_status = 'NOT_APPLICABLE'");
    expect(sql).toContain("WHERE order_id = p_order_id\n          AND status = 'initialized'");
    expect(sql).toContain("refund_status = 'REFUND_REQUIRED'");
    expect(sql).toContain('UPDATE public.order_delivery_codes');
    expect(sql).toContain("NOTIFY pgrst, 'reload schema';");
  });
});
