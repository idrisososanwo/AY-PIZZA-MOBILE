/**
 * AY Pizza — Phase 5 Post-Purchase Redesign & Regression Suite
 *
 * Verifies mounted behavior and Stitch fidelity across:
 * - OrdersScreen
 * - OrderTrackingModal
 * - CancelOrderConfirmationModal
 * - OrderReceiptModal (and buildSanitizedReceiptText)
 */

import React, { act } from 'react';
import { Alert } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { SEEDED_PRODUCTS, HALF_AND_HALF_OPTION_ID } from '../domains/catalog/catalog-repository';
import { GuestReceiptStore } from '../domains/order/guest-receipt-store';
import { orderService } from '../domains/order/order-service';
import { orderTrackingService } from '../domains/order/order-tracking-service';
import { cartStore } from '../domains/cart/cart-store';
import { shareReceipt } from '../domains/receipt/receipt-pdf-service';
import { OrdersScreen } from '../components/OrdersScreen';
import { OrderTrackingModal } from '../components/OrderTrackingModal';
import { CancelOrderConfirmationModal } from '../components/CancelOrderConfirmationModal';
import { OrderReceiptModal, buildSanitizedReceiptText } from '../components/OrderReceiptModal';
import { Order } from '../types/order';
import { Palette } from '../theme';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path');
declare const __dirname: string;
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
      ReactLocal.useImperativeHandle(forwardedRef, () => ({
        focus: jest.fn(),
        scrollTo: jest.fn(),
      }));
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
    Platform: {
      OS: 'android',
      select: (obj: Record<string, any>) => obj.android ?? obj.default,
    },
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
    Switch: host('Switch'),
    ActivityIndicator: host('ActivityIndicator'),
    Modal: ({ visible, children }: any) => (visible ? ReactLocal.createElement('rn-modal', null, children) : null),
    SafeAreaView: host('SafeAreaView'),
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

jest.mock('react-native-safe-area-context', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ReactLocal = require('react');
  return {
    SafeAreaProvider: ({ children }: any) => ReactLocal.createElement('rn-safep', null, children),
    SafeAreaView: ({ children, ...rest }: any) => ReactLocal.createElement('rn-safev', rest, children),
    useSafeAreaInsets: () => ({ top: 24, right: 0, bottom: 16, left: 0 }),
  };
});

jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock('../domains/receipt/receipt-pdf-service', () => ({
  shareReceipt: jest.fn(async () => {}),
}));
jest.mock('../domains/notifications/notification-service', () => ({
  notificationService: {
    checkPermissionStatus: jest.fn(async () => 'undetermined'),
    getPermissionState: jest.fn(async () => ({ status: 'undetermined', canAskAgain: true })),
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
    id: 'ord-501',
    orderNumber: 'AY-501',
    status: 'CONFIRMED',
    fulfillmentType: 'delivery',
    landmarkId: 'lm-jaja',
    landmarkName: 'King Jaja Hall',
    deliveryAddress: 'Room 214',
    deliveryNotes: 'Call at porter lodge',
    guestName: 'Ada Lovelace',
    guestPhone: '08012345678',
    subtotal: 12000,
    deliveryFee: 800,
    discountAmount: 500,
    total: 12300,
    idempotencyKey: 'idem-501',
    paymentReference: 'psk_ref_501_secret',
    deliveryVerificationCode: '4829',
    deliveryVerifiedAt: null,
    refundStatus: 'NOT_APPLICABLE',
    createdAt: '2026-12-07T10:00:00.000Z',
    updatedAt: '2026-12-07T10:05:00.000Z',
    acceptedAt: null,
    preparedAt: null,
    readyAt: null,
    inTransitAt: null,
    completedAt: null,
    items: [
      {
        id: 'itm-1',
        orderId: 'ord-501',
        productId: SEEDED_PRODUCTS[0].id,
        productName: 'Chicken Suya Pizza',
        sizeName: 'Large',
        quantity: 1,
        basePrice: 8500,
        itemTotal: 9000,
        halfSecondaryFlavor: 'Pepperoni Feast',
        specialInstructions: 'Extra spicy drizzle',
        customizations: [
          { optionId: HALF_AND_HALF_OPTION_ID, optionName: 'Half & Half', price: 500 },
          { optionId: 'ext-1', optionName: 'Extra Mozzarella', price: 500 },
        ],
      },
      {
        id: 'itm-2',
        orderId: 'ord-501',
        productId: (SEEDED_PRODUCTS.find((p) => p.categorySlug !== 'pizza') || SEEDED_PRODUCTS[0]).id,
        productName: (SEEDED_PRODUCTS.find((p) => p.categorySlug !== 'pizza') || SEEDED_PRODUCTS[0]).name,
        quantity: 1,
        basePrice: 3000,
        itemTotal: 3000,
        customizations: [],
        flavors: ['Strawberry', 'Vanilla Bean'],
      } as any,
    ],
    events: [
      {
        id: 'evt-1',
        orderId: 'ord-501',
        previousStatus: null,
        newStatus: 'CONFIRMED',
        title: 'Payment Verified',
        description: 'Paystack settlement confirmed.',
        version: 1,
        createdAt: '2026-12-07T10:00:00.000Z',
      },
    ],
    ...overrides,
  };
}

describe('Phase 5 — Post-Purchase Redesign & Regression Suite', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await cartStore.clearAllLocalData();
  });

  // -------------------------------------------------------------------------
  // 1. Source-level Stitch design contract checks
  // -------------------------------------------------------------------------
  describe('1. Stitch Visual Contract & Anti-Mock Safeguards', () => {
    const postPurchaseFiles = [
      'OrdersScreen.tsx',
      'OrderTrackingModal.tsx',
      'CancelOrderConfirmationModal.tsx',
      'OrderReceiptModal.tsx',
    ];

    it.each(postPurchaseFiles)('%s adopts Stitch tokens, tabular numerals, and AYIcon SVGs', (filename) => {
      const content = fs.readFileSync(path.resolve(__dirname, `../components/${filename}`), 'utf-8');
      expect(content).toContain("from '../theme'");
      expect(content).toContain('Palette.');
      expect(content).toContain('FontFamilies.tabularVariant');
      expect(content).toContain('<AYIcon');
    });

    it('rejects invented Stitch placeholders ("Guest Receipt", "Crust Slot 01", "Applicable Charges")', () => {
      for (const filename of postPurchaseFiles) {
        const content = fs.readFileSync(path.resolve(__dirname, `../components/${filename}`), 'utf-8');
        expect(content).not.toContain('Guest Receipt');
        expect(content).not.toContain('Crust Slot 01');
        expect(content).not.toContain('Applicable Charges');
      }
    });

    it('uses Typography.headlineMd without overriding fontWeight on Playfair titles', () => {
      const ordersSrc = fs.readFileSync(path.resolve(__dirname, '../components/OrdersScreen.tsx'), 'utf-8');
      const trackingSrc = fs.readFileSync(path.resolve(__dirname, '../components/OrderTrackingModal.tsx'), 'utf-8');
      const cancelSrc = fs.readFileSync(path.resolve(__dirname, '../components/CancelOrderConfirmationModal.tsx'), 'utf-8');
      const receiptSrc = fs.readFileSync(path.resolve(__dirname, '../components/OrderReceiptModal.tsx'), 'utf-8');

      expect(ordersSrc).toContain('...Typography.headlineMd');
      expect(trackingSrc).toContain('...Typography.headlineMd');
      expect(trackingSrc).toContain('...Typography.receiptMasthead');
      expect(cancelSrc).toContain('...Typography.headlineMd');
      expect(receiptSrc).toContain('...Typography.headlineMd');
      expect(receiptSrc).toContain('...Typography.receiptMasthead');
    });
  });

  // -------------------------------------------------------------------------
  // 2. OrdersScreen: Tabs, Guest + Auth Merge, Cancel Window & Reorder
  // -------------------------------------------------------------------------
  describe('2. OrdersScreen Filtering, History Recovery & Reorder Passthrough', () => {
    const activeOrder = makeOrder({ id: 'ord-act', orderNumber: 'AY-ACT1', status: 'CONFIRMED' });
    const kitchenOrder = makeOrder({ id: 'ord-kit', orderNumber: 'AY-KIT2', status: 'ACCEPTED' });
    const completedOrder = makeOrder({ id: 'ord-cmp', orderNumber: 'AY-CMP3', status: 'DELIVERED' });
    const cancelledOrder = makeOrder({
      id: 'ord-can',
      orderNumber: 'AY-CAN4',
      status: 'CANCELLED',
      refundStatus: 'REFUND_PENDING',
    });

    beforeEach(() => {
      jest.spyOn(GuestReceiptStore, 'getAllReceipts').mockResolvedValue([
        {
          orderId: 'ord-act',
          orderNumber: 'AY-ACT1',
          savedAt: '2026-12-07T10:04:00.000Z',
          receiptToken: 'tok-act',
          ownershipScope: 'authenticated',
          ownerCustomerId: 'user-1',
        },
        {
          orderId: 'ord-can',
          orderNumber: 'AY-CAN4',
          savedAt: '2026-12-07T08:00:00.000Z',
          receiptToken: 'tok-can',
          ownershipScope: 'authenticated',
          ownerCustomerId: 'user-1',
        },
      ]);
      jest.spyOn(orderService, 'getCustomerOrders').mockResolvedValue({
        success: true,
        orders: [kitchenOrder, completedOrder],
      });
      jest.spyOn(orderService, 'getOrderReceipt').mockImplementation(async (id: string) => {
        if (id === 'ord-act') return { success: true, order: activeOrder };
        if (id === 'ord-can') return { success: true, order: cancelledOrder };
        return { success: false };
      });
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('defaults to active tab, merges guest + auth orders, and switches across All | Active | Completed | Cancelled', async () => {
      const mounted = mountElement(
        React.createElement(OrdersScreen, {
          userId: 'user-1',
          catalogProducts: SEEDED_PRODUCTS,
          onExploreMenu: jest.fn(),
          onNavigateToCart: jest.fn(),
        })
      );

      await act(async () => {
        await new Promise((r) => setTimeout(r, 15));
      });

      // Default tab is 'active': shows active + kitchen, not delivered/cancelled
      expect(mounted.container.textContent).toContain('#AY-ACT1');
      expect(mounted.container.textContent).toContain('#AY-KIT2');
      expect(mounted.container.textContent).not.toContain('#AY-CMP3');
      expect(mounted.container.textContent).not.toContain('#AY-CAN4');

      // CONFIRMED order exposes cancel button; ACCEPTED kitchen order does not
      expect(mounted.findByTestId('order-cancel-btn-ord-act')).not.toBeNull();
      expect(mounted.findByTestId('order-cancel-btn-ord-kit')).toBeNull();

      // Switch to 'all' tab
      await act(async () => {
        getProps(mounted.findByTestId('orders-tab-all')).onPress();
      });
      expect(mounted.container.textContent).toContain('#AY-ACT1');
      expect(mounted.container.textContent).toContain('#AY-CMP3');
      expect(mounted.container.textContent).toContain('#AY-CAN4');

      // Switch to 'completed' tab
      await act(async () => {
        getProps(mounted.findByTestId('orders-tab-completed')).onPress();
      });
      expect(mounted.container.textContent).toContain('#AY-CMP3');
      expect(mounted.container.textContent).not.toContain('#AY-ACT1');

      // Switch to 'cancelled' tab — clean refund notice without decorative emoji
      await act(async () => {
        getProps(mounted.findByTestId('orders-tab-cancelled')).onPress();
      });
      expect(mounted.container.textContent).toContain('#AY-CAN4');
      expect(mounted.container.textContent).toContain('Refund Processing — Manager Review in Progress');

      // Never leaks secret tokens in rendered UI
      expect(mounted.container.textContent).not.toContain('tok-act');
      expect(mounted.container.textContent).not.toContain('rcpt_SECRET_TOKEN_999');

      mounted.unmount();
    });

    it('passes defensive item.flavors and filters HALF_AND_HALF_OPTION_ID on reorder & card rendering', async () => {
      const addItemSpy = jest.spyOn(cartStore, 'addItem');
      const onNavigateToCart = jest.fn();

      const mounted = mountElement(
        React.createElement(OrdersScreen, {
          userId: 'user-1',
          catalogProducts: SEEDED_PRODUCTS,
          onExploreMenu: jest.fn(),
          onNavigateToCart,
        })
      );

      await act(async () => {
        await new Promise((r) => setTimeout(r, 15));
      });

      const text = mounted.container.textContent;
      expect(text).toContain('Strawberry, Vanilla Bean');
      expect(text).toContain('Pepperoni Feast');

      // Switch to Completed tab where Reorder button is rendered
      await act(async () => {
        getProps(mounted.findByTestId('orders-tab-completed')).onPress();
      });

      const reorderBtn = mounted.findByTestId('order-reorder-btn-ord-cmp');
      expect(reorderBtn).not.toBeNull();

      await act(async () => {
        getProps(reorderBtn).onPress();
      });

      expect(addItemSpy).toHaveBeenCalled();
      const milkOrIceCall = addItemSpy.mock.calls.find(
        (c) => Array.isArray((c[0] as any).flavors) && (c[0] as any).flavors.includes('Strawberry')
      );
      expect(milkOrIceCall).toBeDefined();
      expect(Alert.alert).toHaveBeenCalledWith(
        'Added to Cart',
        expect.stringContaining('#AY-CMP3'),
        expect.any(Array)
      );
      const alertButtons = (Alert.alert as jest.Mock).mock.calls.find((c) => c[0] === 'Added to Cart')?.[2];
      const viewCartAction = alertButtons?.find((b: any) => b.text === 'View Cart');
      viewCartAction?.onPress?.();
      expect(onNavigateToCart).toHaveBeenCalled();

      mounted.unmount();
    });

    it('renders >= 44dp touch targets across OrdersScreen tabs and buttons', async () => {
      const mounted = mountElement(
        React.createElement(OrdersScreen, {
          userId: null,
          catalogProducts: SEEDED_PRODUCTS,
          onExploreMenu: jest.fn(),
          onNavigateToCart: jest.fn(),
        })
      );
      await act(async () => {
        await new Promise((r) => setTimeout(r, 15));
      });

      for (const tabId of ['orders-tab-all', 'orders-tab-active', 'orders-tab-completed', 'orders-tab-cancelled']) {
        const st = flattenStyle(getProps(mounted.findByTestId(tabId)).style);
        expect(st.minHeight).toBeGreaterThanOrEqual(44);
      }

      mounted.unmount();
    });
  });

  // -------------------------------------------------------------------------
  // 3. OrderTrackingModal: Dual-Track Milestones, PIN Security & Cancellation
  // -------------------------------------------------------------------------
  describe('3. OrderTrackingModal Milestones, Readable PIN & Cancellation Race Recovery', () => {
    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('renders 6-stage Delivery timeline, 4-digit readable PIN + isSensitive copy, Half & Half split thumbnail, and expandable receipt', async () => {
      const deliveryOrder = makeOrder({
        status: 'IN_TRANSIT',
        fulfillmentType: 'delivery',
        acceptedAt: '2026-12-07T10:02:00.000Z',
        preparedAt: '2026-12-07T10:12:00.000Z',
        readyAt: '2026-12-07T10:18:00.000Z',
        inTransitAt: '2026-12-07T10:25:00.000Z',
      });

      jest.spyOn(orderTrackingService, 'startTracking').mockImplementation((_id, _tok, cb) => {
        cb?.({ order: deliveryOrder, isLoading: false, error: null, isRealtimeConnected: true, trackingMode: 'realtime' });
        return jest.fn();
      });

      const mounted = mountElement(
        React.createElement(OrderTrackingModal, {
          visible: true,
          orderId: 'ord-501',
          receiptToken: 'rcpt_SECRET_TOKEN_999',
          onClose: jest.fn(),
        })
      );

      // Delivery code card & copy
      expect(mounted.findByTestId('delivery-verification-code-value')?.textContent).toBe('4829');
      expect(mounted.container.textContent).toContain('DELIVERY VERIFICATION CODE');
      expect(mounted.container.textContent).toContain('HANDOVER');
      expect(mounted.container.textContent).toContain('Delivery Progress Timeline');
      expect(mounted.container.textContent).toContain('Out for Delivery');
      expect(mounted.container.textContent).toContain('Preparation in Progress');
      expect(mounted.findByTestId('tracking-cancel-order-btn')).toBeNull();

      // Half & Half thumb preview + filtered customizations + defensive flavors + note
      expect(mounted.findByTestId('tracking-half-preview-itm-1')).not.toBeNull();
      expect(mounted.container.textContent).toContain('Flavors: Strawberry, Vanilla Bean');
      expect(mounted.container.textContent).toContain('Note: Extra spicy drizzle');
      expect(mounted.container.textContent).not.toContain('+Half & Half');

      // Copy button invokes sensitive Clipboard API
      await act(async () => {
        getProps(mounted.findByTestId('delivery-verification-code-copy-btn')).onPress();
      });
      expect(Clipboard.setStringAsync).toHaveBeenCalledWith('4829', { android: { isSensitive: true } });

      // Toggle expanded receipt & share PDF
      await act(async () => {
        getProps(mounted.findByTestId('tracking-toggle-receipt-btn')).onPress();
      });
      expect(mounted.findByTestId('tracking-full-receipt-container')).not.toBeNull();
      expect(mounted.container.textContent).not.toContain('rcpt_SECRET_TOKEN_999');

      await act(async () => {
        await getProps(mounted.findByTestId('tracking-share-receipt-btn')).onPress();
      });
      expect(shareReceipt).toHaveBeenCalled();

      mounted.unmount();
    });

    it('renders 5-stage Pickup timeline (no Out for Delivery) and hides verification PIN on CANCELLED', () => {
      const pickupCancelled = makeOrder({
        status: 'CANCELLED',
        fulfillmentType: 'pickup',
        deliveryVerificationCode: '9912',
        refundStatus: 'REFUND_PENDING',
      });
      jest.spyOn(orderTrackingService, 'startTracking').mockImplementation((_id, _tok, cb) => {
        cb?.({ order: pickupCancelled, isLoading: false, error: null, isRealtimeConnected: false, trackingMode: 'terminal' });
        return jest.fn();
      });

      const mounted = mountElement(
        React.createElement(OrderTrackingModal, {
          visible: true,
          orderId: 'ord-501',
          receiptToken: 'tok-501',
          onClose: jest.fn(),
        })
      );

      expect(mounted.findByTestId('delivery-verification-code-card')).toBeNull();
      expect(mounted.container.textContent).not.toContain('9912');
      expect(mounted.container.textContent).not.toContain('Out for Delivery');
      expect(mounted.container.textContent).toContain('Paystack Refund Notice');

      mounted.unmount();
    });

    it('shows verification completion badge on DELIVERED and hides active PIN box', () => {
      const delivered = makeOrder({
        status: 'DELIVERED',
        fulfillmentType: 'pickup',
        deliveryVerificationCode: '7741',
        completedAt: '2026-12-07T10:35:00.000Z',
      });
      jest.spyOn(orderTrackingService, 'startTracking').mockImplementation((_id, _tok, cb) => {
        cb?.({ order: delivered, isLoading: false, error: null, isRealtimeConnected: false, trackingMode: 'terminal' });
        return jest.fn();
      });

      const mounted = mountElement(
        React.createElement(OrderTrackingModal, {
          visible: true,
          orderId: 'ord-501',
          receiptToken: 'tok-501',
          onClose: jest.fn(),
        })
      );

      expect(mounted.findByTestId('delivery-verification-code-card')).toBeNull();
      expect(mounted.findByTestId('delivery-code-verified-badge')).not.toBeNull();
      expect(mounted.container.textContent).toContain('Pickup Collection Code Verified');

      mounted.unmount();
    });

    it('shows CONFIRMED hero (#3E2723), opens Cancel modal, and handles cancellation conflict refresh safely', async () => {
      const confirmed = makeOrder({ status: 'CONFIRMED' });
      jest.spyOn(orderTrackingService, 'startTracking').mockImplementation((_id, _tok, cb) => {
        cb?.({ order: confirmed, isLoading: false, error: null, isRealtimeConnected: true, trackingMode: 'realtime' });
        return jest.fn();
      });
      jest.spyOn(orderService, 'cancelOrderByCustomer').mockResolvedValue({
        success: false,
        code: 'CANCELLATION_CONFLICT',
        error: 'Kitchen already accepted this order.',
      });
      const refreshSpy = jest.spyOn(orderService, 'getOrderReceipt').mockResolvedValue({
        success: true,
        order: { ...confirmed, status: 'ACCEPTED' },
      });

      const mounted = mountElement(
        React.createElement(OrderTrackingModal, {
          visible: true,
          orderId: 'ord-501',
          receiptToken: 'tok-501',
          onClose: jest.fn(),
        })
      );

      const heroStyle = flattenStyle(getProps(mounted.findByTestId('confirmed-hero-card')).style);
      expect(heroStyle.backgroundColor).toBe(Palette.chocolateBrown);

      const cancelBtn = mounted.findByTestId('tracking-cancel-order-btn');
      expect(cancelBtn).not.toBeNull();
      expect(flattenStyle(getProps(cancelBtn).style).minHeight).toBeGreaterThanOrEqual(44);

      await act(async () => {
        getProps(cancelBtn).onPress();
      });

      // Confirm inside CancelOrderConfirmationModal
      const confirmCancelBtn = mounted.findAll(
        (el) => el.tagName === 'rn-touchableopacity' && el.textContent === 'Cancel Order'
      ).pop();
      expect(confirmCancelBtn).toBeDefined();

      await act(async () => {
        await getProps(confirmCancelBtn).onPress();
      });

      expect(refreshSpy).toHaveBeenCalledWith('ord-501', 'tok-501');
      expect(Alert.alert).toHaveBeenCalledWith(
        'Cannot Cancel Order',
        'Kitchen already accepted this order.'
      );
      expect(mounted.container.textContent).toContain('KITCHEN ACCEPTED');
      expect(mounted.container.textContent).toContain('Preparation in Progress');

      mounted.unmount();
    });
  });

  // -------------------------------------------------------------------------
  // 4. CancelOrderConfirmationModal & OrderReceiptModal + Sanitized Receipt
  // -------------------------------------------------------------------------
  describe('4. CancelOrderConfirmationModal & OrderReceiptModal Behaviors', () => {
    it('CancelOrderConfirmationModal supports custom Other reason (maxLength 200) and blocks close while isCancelling', async () => {
      const onClose = jest.fn();
      const onConfirm = jest.fn(async () => {});

      const mounted = mountElement(
        React.createElement(CancelOrderConfirmationModal, {
          visible: true,
          orderNumber: 'AY-501',
          orderTotal: 12300,
          isCancelling: true,
          onConfirm,
          onClose,
        })
      );

      // Select 'Other' & inspect TextInput
      const otherBtn = mounted.findAll(
        (el) => el.tagName === 'rn-touchableopacity' && el.textContent === 'Other'
      )[0];
      expect(otherBtn).toBeDefined();

      const closeBtn = mounted.findByTestId('cancel-order-close-btn');
      expect(closeBtn).not.toBeNull();
      expect(getProps(closeBtn).disabled).toBe(true);

      mounted.rerender(
        React.createElement(CancelOrderConfirmationModal, {
          visible: true,
          orderNumber: 'AY-501',
          orderTotal: 12300,
          isCancelling: false,
          onConfirm,
          onClose,
        })
      );

      await act(async () => {
        getProps(otherBtn).onPress();
      });

      const input = mounted.findAll((el) => el.tagName === 'rn-textinput')[0];
      expect(input).toBeDefined();
      expect(getProps(input).maxLength).toBe(200);

      await act(async () => {
        getProps(input).onChangeText('Wrong campus hall');
      });

      const confirmBtn = mounted.findAll(
        (el) => el.tagName === 'rn-touchableopacity' && el.textContent === 'Cancel Order'
      )[0];
      await act(async () => {
        await getProps(confirmBtn).onPress();
      });

      expect(onConfirm).toHaveBeenCalledWith('Other: Wrong campus hall');
      mounted.unmount();
    });

    it('OrderReceiptModal renders dynamic payment states, split thumb, flavors, fee/discount & gates cancel on CONFIRMED', async () => {
      const onCancel = jest.fn();
      const onDone = jest.fn();
      const sampleOrder = makeOrder({ status: 'CONFIRMED' });

      const mounted = mountElement(
        React.createElement(OrderReceiptModal, {
          visible: true,
          orderNumber: sampleOrder.orderNumber,
          paymentReference: sampleOrder.paymentReference!,
          receiptToken: 'rcpt_TOP_SECRET_123',
          customerName: sampleOrder.guestName!,
          fulfillmentType: 'delivery',
          landmarkName: sampleOrder.landmarkName ?? undefined,
          deliveryAddress: sampleOrder.deliveryAddress ?? undefined,
          items: sampleOrder.items as any,
          subtotal: sampleOrder.subtotal,
          deliveryFee: sampleOrder.deliveryFee,
          discountAmount: sampleOrder.discountAmount,
          total: sampleOrder.total,
          orderStatus: 'CONFIRMED',
          onDone,
          onCancelOrder: onCancel,
        })
      );

      expect(mounted.container.textContent).toContain('PAID');
      expect(mounted.container.textContent).toContain('Verified Paid via Paystack');
      expect(mounted.container.textContent).toContain('Half: Pepperoni Feast');
      expect(mounted.container.textContent).toContain('Flavors: Strawberry, Vanilla Bean');
      expect(mounted.container.textContent).toContain('Note: Extra spicy drizzle');
      expect(mounted.container.textContent).not.toContain('+ Half & Half');
      expect(mounted.container.textContent).toContain('₦800');
      expect(mounted.container.textContent).toContain('-₦500');
      expect(mounted.container.textContent).not.toContain('rcpt_TOP_SECRET_123');
      expect(mounted.findByTestId('receipt-half-preview-0')).not.toBeNull();
      expect(mounted.findByTestId('receipt-cancel-order-btn')).not.toBeNull();
      expect(flattenStyle(getProps(mounted.findByTestId('receipt-share-btn')).style).minHeight).toBeGreaterThanOrEqual(48);

      await act(async () => {
        await getProps(mounted.findByTestId('receipt-share-btn')).onPress();
      });
      expect(shareReceipt).toHaveBeenCalled();

      // Switch to CANCELLED — cancel button hidden, dynamic status updated
      mounted.rerender(
        React.createElement(OrderReceiptModal, {
          visible: true,
          orderNumber: sampleOrder.orderNumber,
          paymentReference: sampleOrder.paymentReference!,
          receiptToken: 'rcpt_TOP_SECRET_123',
          customerName: sampleOrder.guestName!,
          fulfillmentType: 'pickup',
          items: sampleOrder.items as any,
          subtotal: sampleOrder.subtotal,
          deliveryFee: 0,
          discountAmount: 0,
          total: 12000,
          orderStatus: 'CANCELLED',
          onDone,
          onCancelOrder: onCancel,
        })
      );

      expect(mounted.findByTestId('receipt-cancel-order-btn')).toBeNull();
      expect(mounted.container.textContent).toContain('CANCELLED');
      expect(mounted.container.textContent).toContain('FREE (₦0)');

      mounted.unmount();
    });

    it('buildSanitizedReceiptText strips HALF_AND_HALF_OPTION_ID, preserves flavors/notes, and never exposes tokens', () => {
      const sampleOrder = makeOrder();
      const text = buildSanitizedReceiptText({
        orderNumber: sampleOrder.orderNumber,
        customerName: sampleOrder.guestName!,
        fulfillmentType: 'delivery',
        landmarkName: sampleOrder.landmarkName ?? undefined,
        deliveryAddress: sampleOrder.deliveryAddress ?? undefined,
        items: sampleOrder.items as any,
        subtotal: sampleOrder.subtotal,
        deliveryFee: sampleOrder.deliveryFee,
        discountAmount: sampleOrder.discountAmount,
        total: sampleOrder.total,
        paymentStatus: 'Verified Paid via Paystack',
      });

      expect(text).toContain('Half: Pepperoni Feast');
      expect(text).toContain('+ Extra Mozzarella');
      expect(text).not.toContain('+ Half & Half');
      expect(text).toContain('Flavors: Strawberry, Vanilla Bean');
      expect(text).toContain('Note: Extra spicy drizzle');
      expect(text).not.toContain('rcpt_SECRET_TOKEN_999');
    });
  });
});
