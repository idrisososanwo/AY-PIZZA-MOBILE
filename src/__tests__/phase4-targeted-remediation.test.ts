/**
 * AY Pizza — Phase 4 Targeted Remediation Regression Suite (P4-L1 & P4-L2)
 *
 * Verifies:
 * 1. P4-L1: CheckoutModal synchronizes `deliveryNotes` with `cartState.deliveryNotes`
 *    whenever `visible` transitions from `false -> true` (including empty resets and
 *    multiple open/close cycles), without overwriting active user edits during rerenders
 *    while `visible` remains `true`, and passes the synced note to order creation while
 *    preserving distinct per-item `specialInstructions`.
 * 2. P4-L2: Actual rendered interactive touch targets meet >= 44dp minimum sizing
 *    (without relying solely on hitSlop) for:
 *    - CheckoutModal `stepTab` (`step-tab-1`, `step-tab-2`, `step-tab-3`)
 *    - LandmarkPickerModal `gpsResetBtn` (`Clear GPS suggestion`)
 *    - PaystackWebViewModal `browserFallbackBtn` (`webview-open-browser-btn`) and
 *      `secondaryErrorBtn` (`webview-error-browser-btn`)
 */

import React, { act } from 'react';
import { cartStore } from '../domains/cart/cart-store';
import { CartItem, CartState } from '../domains/cart/cart-types';
import { PROVISIONAL_LANDMARKS, deliveryPricingEngine } from '../domains/delivery/delivery-pricing-engine';
import { locationService } from '../domains/delivery/location-service';
import { orderService } from '../domains/order/order-service';
import { paymentService } from '../domains/payment/payment-service';
import { customerService } from '../domains/customer/customer-service';
import { CheckoutModal } from '../components/CheckoutModal';
import { LandmarkPickerModal } from '../components/LandmarkPickerModal';
import { PaystackWebViewModal } from '../components/PaystackWebViewModal';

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
function findByTestId(root: MockElementNode, testID: string): MockElementNode | null {
  return findAll(root, (el) => getProps(el).testID === testID)[0] || null;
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
        reload: jest.fn(),
        stopLoading: jest.fn(),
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
      flatten: (s: any) => Object.assign({}, ...[s].flat(Infinity).filter(Boolean)),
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
    Animated: {
      View: host('AnimatedView'),
      Text: host('AnimatedText'),
      Value: class {
        constructor(public v: number) {}
        interpolate() {
          return this.v;
        }
        setValue(val: number) {
          this.v = val;
        }
      },
      delay: () => ({ start: jest.fn(), stop: jest.fn() }),
      timing: () => ({ start: jest.fn(), stop: jest.fn() }),
    },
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

jest.mock('react-native-webview', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ReactLocal = require('react');
  const WebView = ReactLocal.forwardRef((props: any, forwardedRef: any) => {
    ReactLocal.useImperativeHandle(forwardedRef, () => ({
      reload: jest.fn(),
      stopLoading: jest.fn(),
    }));
    const domRef = ReactLocal.useCallback(
      (el: any) => {
        if (el) rnPropsRegistry.set(el, props);
      },
      [props]
    );
    return ReactLocal.createElement('rn-webview', { ...props, ref: domRef }, null);
  });
  WebView.displayName = 'WebView';
  return { WebView };
});

jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock('expo-print', () => ({ printToFileAsync: jest.fn(async () => ({ uri: 'file:///tmp/receipt.pdf' })) }));
jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn(async () => true), shareAsync: jest.fn(async () => {}) }));
jest.mock('expo-file-system', () => ({
  File: class {},
  Paths: { document: 'file:///tmp' },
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
    rerender: (nextElement: React.ReactElement) => {
      act(() => {
        root.render(nextElement);
      });
    },
    unmount: () => {
      act(() => {
        root.unmount();
      });
    },
  };
}

function makeCartItem(overrides?: Partial<CartItem>): CartItem {
  return {
    id: 'cart-item-1',
    itemHash: 'hash-1',
    productId: 'prod-1',
    productName: 'Chicken Suya Pizza',
    categorySlug: 'pizza',
    imageUrl: null,
    basePrice: 7000,
    sizeId: 'medium',
    sizeName: 'Medium (12")',
    sizePrice: 7000,
    flavors: [],
    customizations: [],
    specialInstructions: 'No onions please',
    quantity: 1,
    unitPrice: 7000,
    lineTotal: 7000,
    ...overrides,
  };
}

function makeCartState(overrides?: Partial<CartState>): CartState {
  return {
    schemaVersion: 1,
    items: [makeCartItem()],
    fulfillmentType: 'delivery',
    selectedLandmark: PROVISIONAL_LANDMARKS[0],
    deliveryAddress: 'Moremi Hall, Room 214',
    deliveryNotes: '',
    subtotal: 7000,
    deliveryFee: PROVISIONAL_LANDMARKS[0].fee,
    discountAmount: 0,
    estimatedTotal: 7000 + PROVISIONAL_LANDMARKS[0].fee,
    itemCount: 1,
    isStale: false,
    isReadyForCheckout: true,
    checkoutBlockers: [],
    requiresCorrection: false,
    storageError: null,
    ...overrides,
  };
}

describe('Phase 4 Targeted Remediation (P4-L1 & P4-L2)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(deliveryPricingEngine, 'initialize').mockResolvedValue(undefined as any);
    jest.spyOn(deliveryPricingEngine, 'getActiveLandmarks').mockReturnValue(PROVISIONAL_LANDMARKS);
    jest.spyOn(cartStore, 'setDeliveryDetails').mockResolvedValue({ success: true });
    jest.spyOn(cartStore, 'setLandmark').mockResolvedValue({ success: true });
    jest.spyOn(customerService, 'getAddresses').mockResolvedValue({ success: true, addresses: [] });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  // =========================================================================
  // P4-L1: CheckoutModal deliveryNotes hidden -> visible synchronization
  // =========================================================================
  describe('P4-L1: CheckoutModal deliveryNotes visibility synchronization', () => {
    it('syncs updated cartState.deliveryNotes when mounted hidden modal opens (false -> true)', async () => {
      const mounted = mountElement(
        React.createElement(CheckoutModal, {
          visible: false,
          cartState: makeCartState({ deliveryNotes: '' }),
          onClose: jest.fn(),
        })
      );

      // Update draft note while CheckoutModal stays mounted & hidden (as if typed in CartView)
      mounted.rerender(
        React.createElement(CheckoutModal, {
          visible: true,
          cartState: makeCartState({ deliveryNotes: 'Leave with Hall Porter at Gate B' }),
          onClose: jest.fn(),
        })
      );
      await act(async () => {
        await Promise.resolve();
      });

      const notesInput = findByTestId(mounted.container, 'input-delivery-notes');
      expect(notesInput).not.toBeNull();
      expect(getProps(notesInput).value).toBe('Leave with Hall Porter at Gate B');

      mounted.unmount();
    });

    it('resynchronizes across repeated close -> update/clear -> reopen cycles (including empty reset)', async () => {
      const mounted = mountElement(
        React.createElement(CheckoutModal, {
          visible: true,
          cartState: makeCartState({ deliveryNotes: 'Initial note' }),
          onClose: jest.fn(),
        })
      );
      await act(async () => {
        await Promise.resolve();
      });
      expect(getProps(findByTestId(mounted.container, 'input-delivery-notes')).value).toBe('Initial note');

      // Close modal, clear deliveryNotes in CartView, then reopen
      mounted.rerender(
        React.createElement(CheckoutModal, {
          visible: false,
          cartState: makeCartState({ deliveryNotes: 'Initial note' }),
          onClose: jest.fn(),
        })
      );
      mounted.rerender(
        React.createElement(CheckoutModal, {
          visible: false,
          cartState: makeCartState({ deliveryNotes: '' }),
          onClose: jest.fn(),
        })
      );
      mounted.rerender(
        React.createElement(CheckoutModal, {
          visible: true,
          cartState: makeCartState({ deliveryNotes: '' }),
          onClose: jest.fn(),
        })
      );
      await act(async () => {
        await Promise.resolve();
      });
      expect(getProps(findByTestId(mounted.container, 'input-delivery-notes')).value).toBe('');

      // Close again, set a fresh note in CartView, and reopen
      mounted.rerender(
        React.createElement(CheckoutModal, {
          visible: false,
          cartState: makeCartState({ deliveryNotes: '' }),
          onClose: jest.fn(),
        })
      );
      mounted.rerender(
        React.createElement(CheckoutModal, {
          visible: true,
          cartState: makeCartState({ deliveryNotes: 'Ring the hostel bell twice' }),
          onClose: jest.fn(),
        })
      );
      await act(async () => {
        await Promise.resolve();
      });
      expect(getProps(findByTestId(mounted.container, 'input-delivery-notes')).value).toBe(
        'Ring the hostel bell twice'
      );

      mounted.unmount();
    });

    it('preserves active user edits while modal stays open across parent rerenders', async () => {
      const mounted = mountElement(
        React.createElement(CheckoutModal, {
          visible: true,
          cartState: makeCartState({ deliveryNotes: 'From CartView' }),
          onClose: jest.fn(),
        })
      );
      await act(async () => {
        await Promise.resolve();
      });

      const notesInput = findByTestId(mounted.container, 'input-delivery-notes');
      expect(getProps(notesInput).value).toBe('From CartView');

      // User actively edits deliveryNotes inside CheckoutModal
      act(() => {
        getProps(notesInput).onChangeText('Call me outside New Hall');
      });
      expect(cartStore.setDeliveryDetails).toHaveBeenCalledWith(
        'Moremi Hall, Room 214',
        'Call me outside New Hall'
      );
      expect(getProps(findByTestId(mounted.container, 'input-delivery-notes')).value).toBe(
        'Call me outside New Hall'
      );

      // Rerender while visible remains true (e.g. cartState or customerProfile prop updates)
      mounted.rerender(
        React.createElement(CheckoutModal, {
          visible: true,
          cartState: makeCartState({ deliveryNotes: 'Stale prop snapshot' }),
          customerProfile: {
            id: 'cust-1',
            fullName: 'Adaeze Obi',
            phone: '08012345678',
            email: 'ada@example.com',
          } as any,
          onClose: jest.fn(),
        })
      );
      await act(async () => {
        await Promise.resolve();
      });

      expect(getProps(findByTestId(mounted.container, 'input-delivery-notes')).value).toBe(
        'Call me outside New Hall'
      );

      mounted.unmount();
    });

    it('submits synchronized deliveryNotes while keeping per-item specialInstructions distinct', async () => {
      const createSpy = jest.spyOn(orderService, 'createAuthoritativeOrder').mockResolvedValue({
        success: true,
        orderId: 'ord-1',
        orderNumber: 'AYP-9001',
        receiptToken: 'rcpt-1',
        subtotal: 7000,
        deliveryFee: PROVISIONAL_LANDMARKS[0].fee,
        total: 7000 + PROVISIONAL_LANDMARKS[0].fee,
        totalInKobo: (7000 + PROVISIONAL_LANDMARKS[0].fee) * 100,
        status: 'PENDING_PAYMENT',
      });
      jest.spyOn(paymentService, 'initializePayment').mockResolvedValue({
        success: true,
        paymentReference: 'PAY-REF-1',
        authorizationUrl: 'https://checkout.paystack.com/acc_123456',
      } as any);

      const syncedNote = 'Meet rider at Faculty of Science car park';
      const customerProfile = {
        id: 'cust-1',
        fullName: 'Chinedu Okafor',
        phone: '08098765432',
        email: 'chinedu@example.com',
      } as any;

      const mounted = mountElement(
        React.createElement(CheckoutModal, {
          visible: false,
          cartState: makeCartState({ deliveryNotes: '' }),
          customerProfile,
          onClose: jest.fn(),
        })
      );

      mounted.rerender(
        React.createElement(CheckoutModal, {
          visible: true,
          cartState: makeCartState({ deliveryNotes: syncedNote }),
          customerProfile,
          onClose: jest.fn(),
        })
      );
      await act(async () => {
        await Promise.resolve();
      });

      // Trigger authoritative order creation & payment initialization
      const payBtn = findByTestId(mounted.container, 'btn-proceed-to-payment');
      expect(payBtn).not.toBeNull();
      await act(async () => {
        await getProps(payBtn).onPress();
      });

      expect(createSpy).toHaveBeenCalledTimes(1);
      const submittedCart = createSpy.mock.calls[0][0];
      const submittedCustomerDetails = createSpy.mock.calls[0][1];
      expect(submittedCustomerDetails.deliveryNotes).toBe(syncedNote);
      expect(submittedCart.items[0].specialInstructions).toBe('No onions please');

      mounted.unmount();
    });
  });

  // =========================================================================
  // P4-L2: >= 44dp Touch Targets across Checkout, LandmarkPicker & PaystackWebView
  // =========================================================================
  describe('P4-L2: >= 44dp minimum interactive touch targets', () => {
    it('CheckoutModal step tabs have >= 44dp touch targets and remain interactive', async () => {
      const mounted = mountElement(
        React.createElement(CheckoutModal, {
          visible: true,
          cartState: makeCartState({ deliveryNotes: 'Call gate' }),
          customerProfile: {
            id: 'cust-1',
            fullName: 'Chinedu Okafor',
            phone: '08098765432',
            email: 'chinedu@example.com',
          } as any,
          onClose: jest.fn(),
        })
      );
      await act(async () => {
        await Promise.resolve();
      });

      for (const tabId of ['step-tab-1', 'step-tab-2', 'step-tab-3']) {
        const tab = findByTestId(mounted.container, tabId);
        expect(tab).not.toBeNull();
        const style = flattenStyle(getProps(tab).style);
        expect(style.minHeight).toBeGreaterThanOrEqual(44);
        expect(style.minWidth).toBeGreaterThanOrEqual(44);
      }

      // Pressing step-tab-2 switches step cleanly and keeps stage content mounted
      act(() => {
        getProps(findByTestId(mounted.container, 'step-tab-2')).onPress();
      });
      expect(findByTestId(mounted.container, 'btn-proceed-to-payment')).not.toBeNull();

      act(() => {
        getProps(findByTestId(mounted.container, 'step-tab-1')).onPress();
      });
      expect(findByTestId(mounted.container, 'input-delivery-notes')).not.toBeNull();

      mounted.unmount();
    });

    it('LandmarkPickerModal Clear GPS suggestion button has >= 44dp x 44dp touch target and clears suggestion', async () => {
      jest.spyOn(locationService, 'assistAddressSelection').mockResolvedValue({
        success: true,
        suggestedLandmark: PROVISIONAL_LANDMARKS[0],
        distanceFromStoreKm: 0.4,
        isLastKnown: false,
      } as any);

      const mounted = mountElement(
        React.createElement(LandmarkPickerModal, {
          visible: true,
          selectedLandmark: PROVISIONAL_LANDMARKS[0],
          onSelectLandmark: jest.fn(),
          onClose: jest.fn(),
        })
      );

      // Trigger GPS assist to render the Clear GPS suggestion button
      const gpsTrigger = findAll(
        mounted.container,
        (el) => getProps(el).accessibilityLabel === 'Use Current Location GPS Assist'
      )[0];
      expect(gpsTrigger).toBeDefined();

      await act(async () => {
        await getProps(gpsTrigger).onPress();
      });

      const resetBtn = findAll(
        mounted.container,
        (el) => getProps(el).accessibilityLabel === 'Clear GPS suggestion'
      )[0];
      expect(resetBtn).toBeDefined();

      const resetStyle = flattenStyle(getProps(resetBtn).style);
      expect(resetStyle.minHeight).toBeGreaterThanOrEqual(44);
      expect(resetStyle.minWidth).toBeGreaterThanOrEqual(44);

      // Pressing Clear GPS suggestion restores the GPS trigger
      act(() => {
        getProps(resetBtn).onPress();
      });
      expect(
        findAll(mounted.container, (el) => getProps(el).accessibilityLabel === 'Clear GPS suggestion')
      ).toHaveLength(0);
      expect(
        findAll(mounted.container, (el) => getProps(el).accessibilityLabel === 'Use Current Location GPS Assist')
      ).toHaveLength(1);

      mounted.unmount();
    });

    it('PaystackWebViewModal Open in Browser controls have >= 44dp touch targets and trigger browser fallback', async () => {
      const onOpenInBrowserFallback = jest.fn();
      const onClose = jest.fn();
      const onCallbackDetected = jest.fn();
      const url = 'https://checkout.paystack.com/acc_p4l2_test';

      const mounted = mountElement(
        React.createElement(PaystackWebViewModal, {
          visible: true,
          authorizationUrl: url,
          orderNumber: 'AYP-4402',
          amount: 7500,
          onCallbackDetected,
          onOpenInBrowserFallback,
          onClose,
        })
      );

      const headerBrowserBtn = findByTestId(mounted.container, 'webview-open-browser-btn');
      expect(headerBrowserBtn).not.toBeNull();
      const headerBtnStyle = flattenStyle(getProps(headerBrowserBtn).style);
      expect(headerBtnStyle.minHeight).toBeGreaterThanOrEqual(44);
      expect(headerBtnStyle.minWidth).toBeGreaterThanOrEqual(44);

      await act(async () => {
        await getProps(headerBrowserBtn).onPress();
      });
      expect(onOpenInBrowserFallback).toHaveBeenCalledTimes(1);
      expect(onOpenInBrowserFallback).toHaveBeenCalledWith(url);

      // Also simulate WebView load error and inspect secondary error-state Open in Browser button
      const webview = findByTestId(mounted.container, 'paystack-webview');
      expect(webview).not.toBeNull();
      act(() => {
        getProps(webview).onError({
          nativeEvent: { description: 'net::ERR_INTERNET_DISCONNECTED' },
        });
      });

      const errorBrowserBtn = findByTestId(mounted.container, 'webview-error-browser-btn');
      expect(errorBrowserBtn).not.toBeNull();
      const errorBtnStyle = flattenStyle(getProps(errorBrowserBtn).style);
      expect(errorBtnStyle.minHeight).toBeGreaterThanOrEqual(44);

      await act(async () => {
        await getProps(errorBrowserBtn).onPress();
      });
      expect(onOpenInBrowserFallback).toHaveBeenCalledTimes(2);
      expect(onOpenInBrowserFallback).toHaveBeenLastCalledWith(url);

      mounted.unmount();
    });
  });
});
