/**
 * AY Pizza — Phase 4: Cart & Checkout Redesign + P4-Pre-1 / P4-Pre-2 Regression Suite
 *
 * Verifies:
 * 1. Stitch design tokens, Playfair headings, tabular numerals, AYIcon SVG usage, and
 *    rejection of invented Stitch placeholder fees/labels/bypasses.
 * 2. Mounted CartView empty-cart single CTA, active cart items, HalfHalfSplitPreview thumbnail,
 *    HALF_AND_HALF_OPTION_ID deduplication, and synced delivery/pickup selection.
 * 3. P4-Pre-1: CheckoutModal Stage 2 renders `item.flavors` accurately for Milkshakes & Ice Cream Cups
 *    and preserves them across Cart -> Checkout handoff.
 * 4. P4-Pre-2: CheckoutModal Stage 2 filters `HALF_AND_HALF_OPTION_ID`, renders HalfHalfSplitPreview
 *    thumbnail, preserves primary & secondary pizza identity, and maintains surcharge parity.
 * 5. Streamlined Checkout single-sheet workflow, price discrepancy handling, duplicate order
 *    prevention, and server-authoritative Paystack verification invariants.
 * 6. OrderTrackingModal Stitch `#3E2723` CONFIRMED hero vs ACCEPTED kitchen acceptance transition.
 */

import React, { act } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  SEEDED_PRODUCTS,
  HALF_AND_HALF_OPTION_ID,
  PIZZA_SIZES,
} from '../domains/catalog/catalog-repository';
import {
  initializeCustomizerState,
  selectSize,
  toggleHalfAndHalf,
  setHalfSecondaryProduct,
  toggleFlavor,
  toggleOption,
  toCartItem,
} from '../domains/customizer/customizer-engine';
import { cartStore } from '../domains/cart/cart-store';
import { PROVISIONAL_LANDMARKS } from '../domains/delivery/delivery-pricing-engine';
import {
  orderService,
  AuthoritativePriceDiscrepancyError,
} from '../domains/order/order-service';
import { paymentService } from '../domains/payment/payment-service';
import { orderTrackingService } from '../domains/order/order-tracking-service';
import { calculateHalfAndHalfSurcharge } from '../domains/order/order-calculator';
import { CartView } from '../components/CartView';
import { CheckoutModal } from '../components/CheckoutModal';
import { OrderTrackingModal } from '../components/OrderTrackingModal';
import { CartItem } from '../domains/cart/cart-types';
import { Order } from '../types/order';
import { Palette, FontFamilies } from '../theme';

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

jest.mock('react-native-webview', () => ({ WebView: () => null }));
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

describe('Phase 4: Cart & Checkout Redesign and P4-Pre-1 / P4-Pre-2 Regression', () => {
  const cartViewSource = fs.readFileSync(path.resolve(__dirname, '../components/CartView.tsx'), 'utf-8');
  const checkoutSource = fs.readFileSync(path.resolve(__dirname, '../components/CheckoutModal.tsx'), 'utf-8');
  const landmarkSource = fs.readFileSync(path.resolve(__dirname, '../components/LandmarkPickerModal.tsx'), 'utf-8');
  const webViewSource = fs.readFileSync(path.resolve(__dirname, '../components/PaystackWebViewModal.tsx'), 'utf-8');
  const trackingSource = fs.readFileSync(path.resolve(__dirname, '../components/OrderTrackingModal.tsx'), 'utf-8');

  beforeEach(async () => {
    jest.restoreAllMocks();
    await AsyncStorage.clear();
    await cartStore.clearCart();
    await cartStore.setFulfillmentType('delivery');
    await cartStore.setLandmark(PROVISIONAL_LANDMARKS[0]);
    await cartStore.setDeliveryDetails('King Jaja Hall, Block A, Room 14', 'Call gate');
  });

  // =========================================================================
  // 1. STITCH DESIGN FIDELITY & UNSUPPORTED CONTENT EXCLUSION
  // =========================================================================
  describe('1. Stitch Design System & Prohibition Compliance', () => {
    it('rejects invented Stitch placeholder charges, fake items, and channel pre-selection controls', () => {
      for (const src of [cartViewSource, checkoutSource, landmarkSource, webViewSource]) {
        expect(src).not.toContain('Applicable Charges');
        expect(src).not.toContain('Other Applicable Charges');
        expect(src).not.toContain('Lagos Suya Special');
        expect(src).not.toContain('Crust Slot');
        expect(src).not.toContain('Empty View');
        expect(src).not.toContain('₦—');
      }
      expect(checkoutSource).not.toContain('radio_button_checked');
      expect(checkoutSource).not.toContain('selectPayMethod');
    });

    it('uses Phase 1-3 warm editorial tokens, Playfair headings without bold override, tabular-nums, and AYIcon', () => {
      expect(cartViewSource).toContain('Palette.cardWarmIvory');
      expect(cartViewSource).toContain('Palette.hairlineWarm');
      expect(cartViewSource).toContain('FontFamilies.tabularVariant');
      expect(cartViewSource).toContain('HalfHalfSplitPreview');
      expect(cartViewSource).toContain('AYIcon');

      expect(checkoutSource).toContain('Palette.cardWarmIvory');
      expect(checkoutSource).toContain('Palette.chocolateBrown');
      expect(checkoutSource).toContain('FontFamilies.tabularVariant');
      expect(checkoutSource).toContain('HalfHalfSplitPreview');
      expect(checkoutSource).toContain('AYIcon');

      expect(landmarkSource).toContain('Palette.chocolateBrown');
      expect(landmarkSource).toContain('AYIcon');

      expect(trackingSource).toContain("backgroundColor: '#3E2723'");
      expect(trackingSource).toContain('Typography.heroTitle');
    });
  });

  // =========================================================================
  // 2. MOUNTED CART VIEW RENDERING & HALF & HALF THUMBNAILS
  // =========================================================================
  describe('2. Mounted CartView State & Half & Half Presentation', () => {
    it('renders single empty-cart CTA and no top back button when cart is empty', () => {
      const state = cartStore.getState();
      const mounted = mountElement(
        React.createElement(CartView, {
          cartState: state,
          onExploreMenu: jest.fn(),
          onClose: jest.fn(),
          onEditItem: jest.fn(),
          onProceedToCheckout: jest.fn(),
        })
      );

      expect(mounted.findByTestId('cart-empty-state')).not.toBeNull();
      expect(mounted.findByTestId('empty-cart-explore-btn')).not.toBeNull();
      expect(mounted.findByTestId('empty-cart-suggestions')).not.toBeNull();
      expect(mounted.findByTestId('cart-back-to-menu-btn')).toBeNull();
      mounted.unmount();
    });

    it('renders HalfHalfSplitPreview thumbnail and filters HALF_AND_HALF_OPTION_ID from toppings in CartView', async () => {
      const pizza1 = SEEDED_PRODUCTS.find((p) => p.categorySlug === 'pizza')!;
      const pizza2 = SEEDED_PRODUCTS.find((p) => p.categorySlug === 'pizza' && p.id !== pizza1.id)!;
      const large = PIZZA_SIZES.find((s) => s.name === 'Large')!;

      let customizer = initializeCustomizerState(pizza1, undefined, SEEDED_PRODUCTS);
      customizer = selectSize(customizer, large);
      customizer = toggleHalfAndHalf(customizer, true);
      customizer = setHalfSecondaryProduct(customizer, pizza2);
      const halfItem = toCartItem(customizer);
      // Inject legacy UUID entry as defense-in-depth check
      halfItem.customizations.push({
        optionId: HALF_AND_HALF_OPTION_ID,
        optionName: 'Half and Half Selection',
        price: 1500,
      });

      await cartStore.addItem(halfItem);
      const state = cartStore.getState();

      const mounted = mountElement(
        React.createElement(CartView, {
          cartState: state,
          onExploreMenu: jest.fn(),
          onClose: jest.fn(),
          onEditItem: jest.fn(),
          onProceedToCheckout: jest.fn(),
        })
      );

      expect(mounted.findByTestId('cart-back-to-menu-btn')).not.toBeNull();
      expect(mounted.findByTestId(`cart-half-thumb-${state.items[0].id}`)).not.toBeNull();
      const text = mounted.container.textContent;
      expect(text).toContain(`Half & Half: ${pizza1.name} + ${pizza2.name}`);
      expect(text).not.toContain('+ Half and Half Selection');

      const footerStyle = flattenStyle(getProps(mounted.findByTestId('cart-persistent-footer')).style);
      expect(footerStyle.paddingBottom).toBeGreaterThanOrEqual(16);

      mounted.unmount();
    });
  });

  // =========================================================================
  // 3. P4-PRE-1: DESSERT FLAVOURS PRESERVED IN CHECKOUT STAGE 2
  // =========================================================================
  describe('3. P4-Pre-1 — Milkshake & Ice Cream Flavours in Checkout Stage 2', () => {
    it('displays selected Milkshake and Ice Cream Cup flavours identically from Cart into Checkout Stage 2', async () => {
      const milkshake = SEEDED_PRODUCTS.find((p) => p.name.toLowerCase().includes('milkshake'))!;
      const iceCream = SEEDED_PRODUCTS.find((p) => p.name.toLowerCase().includes('ice cream'))!;

      const shakeFlavorsGroup = milkshake.customizationGroups?.find((g) => g.name.toLowerCase().includes('flavor'))!;
      let shakeState = initializeCustomizerState(milkshake);
      shakeState = toggleFlavor(shakeState, shakeFlavorsGroup.options[0].name);
      shakeState = toggleFlavor(shakeState, shakeFlavorsGroup.options[1].name);
      const shakeCartItem = toCartItem(shakeState);

      const cupFlavorsGroup = iceCream.customizationGroups?.find((g) => g.name.toLowerCase().includes('flavor'))!;
      let cupState = initializeCustomizerState(iceCream);
      cupState = toggleFlavor(cupState, cupFlavorsGroup.options[0].name);
      const cupCartItem = toCartItem(cupState);

      await cartStore.addItem(shakeCartItem);
      await cartStore.addItem(cupCartItem);
      const state = cartStore.getState();

      expect(state.items[0].flavors).toEqual([
        shakeFlavorsGroup.options[0].name,
        shakeFlavorsGroup.options[1].name,
      ]);
      expect(state.items[1].flavors).toEqual([cupFlavorsGroup.options[0].name]);

      const mounted = mountElement(
        React.createElement(CheckoutModal, {
          visible: true,
          cartState: state,
          onClose: jest.fn(),
        })
      );

      const shakeFlavorsNode = mounted.findByTestId(`checkout-item-flavors-${state.items[0].id}`);
      const cupFlavorsNode = mounted.findByTestId(`checkout-item-flavors-${state.items[1].id}`);

      expect(shakeFlavorsNode).not.toBeNull();
      expect(shakeFlavorsNode!.textContent).toBe(
        `Flavors: ${shakeFlavorsGroup.options[0].name}, ${shakeFlavorsGroup.options[1].name}`
      );
      expect(cupFlavorsNode).not.toBeNull();
      expect(cupFlavorsNode!.textContent).toBe(`Flavors: ${cupFlavorsGroup.options[0].name}`);

      mounted.unmount();
    });
  });

  // =========================================================================
  // 4. P4-PRE-2: HALF & HALF UUID FILTER, THUMBNAIL & SURCHARGE PARITY
  // =========================================================================
  describe('4. P4-Pre-2 — Half & Half Review Thumbnail, Identity & UUID Exclusion', () => {
    it('renders HalfHalfSplitPreview thumb, excludes HALF_AND_HALF_OPTION_ID from toppings, and preserves primary+secondary identity & surcharge', async () => {
      const pizza1 = SEEDED_PRODUCTS.find((p) => p.categorySlug === 'pizza')!;
      const pizza2 = SEEDED_PRODUCTS.find((p) => p.categorySlug === 'pizza' && p.id !== pizza1.id)!;
      const large = PIZZA_SIZES.find((s) => s.name === 'Large')!;
      const toppingsGroup = pizza1.customizationGroups?.find((g) => g.name.toLowerCase().includes('topping'))!;
      const extraCheese = toppingsGroup.options[0];

      let c = initializeCustomizerState(pizza1, undefined, SEEDED_PRODUCTS);
      c = selectSize(c, large);
      c = toggleHalfAndHalf(c, true);
      c = setHalfSecondaryProduct(c, pizza2);
      c = toggleOption(c, toppingsGroup, extraCheese);

      const craftedCartItem: CartItem = {
        ...toCartItem(c),
        customizations: [
          {
            optionId: HALF_AND_HALF_OPTION_ID,
            optionName: 'Half and Half Selection',
            price: 1500,
          },
          {
            optionId: 'half-and-half-surcharge',
            optionName: `Half & Half (${pizza2.name})`,
            price: 1500,
          },
          {
            optionId: extraCheese.id,
            optionName: extraCheese.name,
            price: extraCheese.price,
          },
        ],
      };

      const state = {
        ...cartStore.getState(),
        items: [craftedCartItem],
        itemCount: 1,
        subtotal: craftedCartItem.lineTotal,
        estimatedTotal: craftedCartItem.lineTotal + 500,
        isReadyForCheckout: true,
      };

      const mounted = mountElement(
        React.createElement(CheckoutModal, {
          visible: true,
          cartState: state,
          onClose: jest.fn(),
        })
      );

      // Uses HalfHalfSplitPreview thumbnail in Checkout Stage 2
      expect(mounted.findByTestId(`checkout-half-thumb-${craftedCartItem.id}`)).not.toBeNull();
      // Preserves primary product identity + secondary flavor
      const halfTag = mounted.findByTestId(`checkout-item-half-${craftedCartItem.id}`);
      expect(halfTag).not.toBeNull();
      expect(halfTag!.textContent).toContain(`Half & Half: ${pizza1.name} + ${pizza2.name}`);

      // Excludes HALF_AND_HALF_OPTION_ID from generic topping list while retaining real toppings
      const stage2Text = mounted.findByTestId('checkout-stage-2')!.textContent;
      expect(stage2Text).not.toContain('Half and Half Selection');
      expect(stage2Text).toContain(`+ ${extraCheese.name} (₦${extraCheese.price.toLocaleString()})`);

      // Authoritative surcharge pricing remains intact
      expect(calculateHalfAndHalfSurcharge('Regular')).toBe(1000);
      expect(calculateHalfAndHalfSurcharge('Large')).toBe(1500);
      expect(craftedCartItem.productId).toBe(pizza1.id);
      expect(craftedCartItem.halfSecondaryFlavor).toBe(pizza2.name);

      mounted.unmount();
    });
  });

  // =========================================================================
  // 5. CHECKOUT FLOW, DUPLICATE ORDER PREVENTION & PAYSTACK INTEGRITY
  // =========================================================================
  describe('5. Checkout Flow, Discrepancy & Paystack Server-Verification Integrity', () => {
    it('creates authoritative order once, advances to Stage 3 informational Paystack view, prevents duplicate order on Back->Proceed, and requires server verifyPayment before success', async () => {
      const pizza = SEEDED_PRODUCTS.find((p) => p.categorySlug === 'pizza')!;
      await cartStore.addItem(toCartItem(initializeCustomizerState(pizza)));
      await cartStore.setFulfillmentType('pickup');
      const state = cartStore.getState();

      const createOrderSpy = jest.spyOn(orderService, 'createAuthoritativeOrder').mockResolvedValue({
        success: true,
        orderId: 'ord-p4-100',
        orderNumber: 'AYP-P4-100',
        receiptToken: 'rcpt-p4-secret',
        subtotal: state.subtotal,
        deliveryFee: 0,
        total: state.estimatedTotal,
        totalInKobo: state.estimatedTotal * 100,
        status: 'PENDING_PAYMENT',
      });

      const initPaySpy = jest.spyOn(paymentService, 'initializePayment').mockResolvedValue({
        success: true,
        reference: 'ay_ref_p4_100',
        authorizationUrl: 'https://checkout.paystack.com/p4session100',
        accessCode: 'acc_p4_100',
        amount: state.estimatedTotal,
        amountInKobo: state.estimatedTotal * 100,
      });

      const verifyPaySpy = jest.spyOn(paymentService, 'verifyPayment').mockResolvedValue({
        success: true,
        outcome: 'SUCCESS',
        orderId: 'ord-p4-100',
        orderNumber: 'AYP-P4-100',
        status: 'CONFIRMED',
        paymentReference: 'ay_ref_p4_100',
      });

      const onPaymentSuccess = jest.fn(async () => true);

      const mounted = mountElement(
        React.createElement(CheckoutModal, {
          visible: true,
          cartState: state,
          customerProfile: {
            id: 'cust-p4',
            fullName: 'Tunde Adeyemi',
            phone: '08123456789',
            email: 'tunde@unilag.edu.ng',
            role: 'customer',
            isPhoneVerified: true,
            createdAt: '2026-01-01T00:00:00Z',
            updatedAt: '2026-01-01T00:00:00Z',
          },
          onClose: jest.fn(),
          onPaymentSuccess,
        })
      );

      // Step 1 -> Stage 3
      await act(async () => {
        await getProps(mounted.findByTestId('btn-proceed-to-payment')).onPress();
      });

      expect(createOrderSpy).toHaveBeenCalledTimes(1);
      expect(initPaySpy).toHaveBeenCalledTimes(1);
      expect(onPaymentSuccess).not.toHaveBeenCalled();

      const stage3 = mounted.findByTestId('checkout-stage-3');
      expect(stage3).not.toBeNull();
      expect(stage3!.textContent).toContain('SUPPORTED PAYSTACK CHANNELS');
      expect(stage3!.textContent).toContain('Card');
      expect(stage3!.textContent).toContain('Bank Transfer');
      expect(stage3!.textContent).toContain('USSD');
      expect(stage3!.textContent).toContain('External Authorisation Required');

      // Back to Review -> Proceed again must reuse existing createdOrderParams (NO duplicate order!)
      act(() => {
        getProps(mounted.findByTestId('btn-back-to-review')).onPress();
      });
      expect(mounted.findByTestId('checkout-stage-1')).not.toBeNull();

      await act(async () => {
        await getProps(mounted.findByTestId('btn-proceed-to-payment')).onPress();
      });
      expect(createOrderSpy).toHaveBeenCalledTimes(1);

      // Only clicking Check Payment Status & getting verified settlement invokes onPaymentSuccess
      await act(async () => {
        await getProps(mounted.findByTestId('btn-check-payment-status')).onPress();
      });
      expect(verifyPaySpy).toHaveBeenCalledTimes(1);
      expect(onPaymentSuccess).toHaveBeenCalledWith(
        expect.objectContaining({
          orderId: 'ord-p4-100',
          orderNumber: 'AYP-P4-100',
          paymentReference: 'ay_ref_p4_100',
          receiptToken: 'rcpt-p4-secret',
        })
      );

      mounted.unmount();
    });

    it('renders price discrepancy acceptance UI when server calculation differs', async () => {
      const pizza = SEEDED_PRODUCTS.find((p) => p.categorySlug === 'pizza')!;
      await cartStore.addItem(toCartItem(initializeCustomizerState(pizza)));
      await cartStore.setFulfillmentType('pickup');
      const state = cartStore.getState();

      jest.spyOn(orderService, 'createAuthoritativeOrder').mockRejectedValueOnce(
        new AuthoritativePriceDiscrepancyError({
          clientEstimated: state.estimatedTotal,
          serverAuthoritative: state.estimatedTotal + 500,
          variance: 500,
          clientSubtotal: state.subtotal,
          serverSubtotal: state.subtotal + 500,
          clientDeliveryFee: 0,
          serverDeliveryFee: 0,
          orderId: 'ord-disc-1',
          orderNumber: 'AYP-DISC-1',
          receiptToken: 'rcpt-disc-1',
          totalInKobo: (state.estimatedTotal + 500) * 100,
          status: 'PENDING_PAYMENT',
        })
      );

      const mounted = mountElement(
        React.createElement(CheckoutModal, {
          visible: true,
          cartState: state,
          customerProfile: {
            id: 'cust-1',
            fullName: 'Ada Obi',
            phone: '08098765432',
            email: 'ada@unilag.edu.ng',
            role: 'customer',
            isPhoneVerified: true,
            createdAt: '2026-01-01T00:00:00Z',
            updatedAt: '2026-01-01T00:00:00Z',
          },
          onClose: jest.fn(),
        })
      );

      await act(async () => {
        await getProps(mounted.findByTestId('btn-proceed-to-payment')).onPress();
      });

      expect(mounted.findByTestId('discrepancy-card')).not.toBeNull();
      expect(mounted.findByTestId('btn-accept-price-update')).not.toBeNull();
      expect(mounted.findByTestId('btn-reject-price-update')).not.toBeNull();
      expect(mounted.findByTestId('btn-proceed-to-payment')).toBeNull();

      mounted.unmount();
    });
  });

  // =========================================================================
  // 6. ORDER TRACKING CONFIRMATION HERO (#3E2723 CONFIRMED vs ACCEPTED)
  // =========================================================================
  describe('6. OrderTrackingModal Stitch #3E2723 CONFIRMED Hero & Status Distinction', () => {
    it('renders dark chocolate #3E2723 confirmation hero on CONFIRMED and switches cleanly on ACCEPTED', () => {
      let emitTracking: ((s: any) => void) | null = null;
      jest.spyOn(orderTrackingService, 'startTracking').mockImplementation((_id, _tok, cb) => {
        emitTracking = cb || null;
        return () => {};
      });

      const baseOrder: Order = {
        id: 'ord-track-1',
        orderNumber: 'AYP-20261205-777',
        idempotencyKey: 'idem-track-1',
        customerId: null,
        guestName: 'Kemi Balogun',
        guestPhone: '08111112222',
        guestEmail: 'kemi@unilag.edu.ng',
        fulfillmentType: 'pickup',
        landmarkName: 'King Jaja Hall',
        deliveryAddress: null,
        deliveryNotes: null,
        subtotal: 7000,
        deliveryFee: 0,
        discountAmount: 0,
        total: 7000,
        status: 'CONFIRMED',
        refundStatus: 'NOT_APPLICABLE',
        paymentReference: 'ay_ref_777',
        deliveryVerificationCode: '4829',
        deliveryCodeStatus: 'ACTIVE',
        acceptedAt: null,
        preparedAt: null,
        readyAt: null,
        inTransitAt: null,
        completedAt: null,
        createdAt: '2026-12-05T12:00:00Z',
        updatedAt: '2026-12-05T12:00:00Z',
        items: [],
        events: [],
      };

      const mounted = mountElement(
        React.createElement(OrderTrackingModal, {
          visible: true,
          orderId: baseOrder.id,
          receiptToken: 'rcpt-track-1',
          onClose: jest.fn(),
        })
      );

      act(() => {
        emitTracking!({
          order: baseOrder,
          isLoading: false,
          isRealtimeConnected: true,
          trackingMode: 'realtime',
          error: null,
        });
      });

      const confirmedHero = mounted.findByTestId('confirmed-hero-card');
      expect(confirmedHero).not.toBeNull();
      expect(flattenStyle(getProps(confirmedHero).style).backgroundColor).toBe('#3E2723');
      expect(confirmedHero!.textContent).toContain('PAYSTACK SETTLEMENT CONFIRMED');
      expect(confirmedHero!.textContent).toContain('Your Order is in the Kitchen');
      expect(confirmedHero!.textContent).toContain('#AYP-20261205-777');
      // Self-cancellation still permitted strictly on CONFIRMED
      expect(mounted.container.textContent).toContain('Cancel Order');

      // Transition to ACCEPTED -> standard white heroCard + cancellation disabled
      act(() => {
        emitTracking!({
          order: { ...baseOrder, status: 'ACCEPTED', acceptedAt: '2026-12-05T12:02:00Z' },
          isLoading: false,
          isRealtimeConnected: true,
          trackingMode: 'realtime',
          error: null,
        });
      });

      expect(mounted.findByTestId('confirmed-hero-card')).toBeNull();
      expect(mounted.container.textContent).toContain('KITCHEN ACCEPTED');
      expect(mounted.container.textContent).toContain('Kitchen Confirmed Order');
      expect(mounted.container.textContent).not.toContain('Change of Plans?');

      mounted.unmount();
    });
  });

  // =========================================================================
  // 7. SANITY CHECK: EXPORTED TOKENS & TABULAR VARIANTS
  // =========================================================================
  describe('7. Theme Token Availability', () => {
    it('exports expected Phase 4 palette and tabular font tokens', () => {
      expect(Palette.cardWarmIvory).toBe('#FFFBF2');
      expect(Palette.chocolateBrown).toBe('#3E2723');
      expect(Palette.hairlineWarm).toBe('#D3C3C0');
      expect(FontFamilies.tabularVariant).toEqual(['tabular-nums']);
    });
  });
});
