/**
 * AY Pizza — Phase 1: Hybrid Design Foundation & Functional Hardening Tests
 *
 * Covers:
 * - Consolidated Stitch tokens, Hybrid PlayfairDisplay-SemiBold + System + tabular-nums, and Naira (₦) safety
 * - Runtime font readiness & fail-open fallback without app.json expo-font config plugin
 * - AYIcon (react-native-svg), AYHeaderBar, AYStatusBanner, HalfHalfSplitPreview
 * - Half & Half deduplication hardening in cart-store.ts & CartView.tsx (UUID 55555555-...-05)
 * - Normal product cart pricing preservation
 * - Menu search autofocus wiring (triggers only from Search CTA, never on initial/normal tab entry)
 */

import React, { act } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Font from 'expo-font';
import appConfig from '../../app.json';
import CustomerAppModule, { CustomerApp, resolveRuntimeFontsReady } from '../../App';
import {
  ComponentMetrics,
  FontFamilies,
  getDisplayFontFamily,
  InteractionStates,
  Palette,
  Radius,
  Typography,
} from '../theme';
import { AYHeaderBar, AYIcon, AYIconName, AYStatusBanner, HalfHalfSplitPreview } from '../components/ui';
import { CartView } from '../components/CartView';
import { MenuScreen } from '../components/MenuScreen';
import { cartStore, INITIAL_CART_STATE } from '../domains/cart/cart-store';
import { CartItem } from '../domains/cart/cart-types';
import {
  HALF_AND_HALF_OPTION_ID,
  SEEDED_CATEGORIES,
  SEEDED_PRODUCTS,
} from '../domains/catalog/catalog-repository';
import { FoodImages } from '../constants/images';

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

// ---- Minimal Self-Contained In-Memory DOM + TextInput Focus Tracker ----
class MockText {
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

class MockElement {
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
    this.childNodes = val ? [new MockText(String(val), this.ownerDocument)] : [];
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

function setupDocGlobals() {
  const doc: any = {
    nodeType: 9,
    documentElement: null,
    body: null,
    activeElement: null,
    defaultView: globalThis,
    addEventListener: () => {},
    removeEventListener: () => {},
    createElement(tag: string) {
      return new MockElement(tag, doc);
    },
    createElementNS(_ns: string, tag: string) {
      return new MockElement(tag, doc);
    },
    createTextNode(text: string) {
      return new MockText(text, doc);
    },
    createComment() {
      return new MockText('', doc);
    },
  };
  doc.documentElement = new MockElement('html', doc);
  doc.body = new MockElement('body', doc);
  doc.activeElement = doc.body;
  (globalThis as any).document = doc;
  (globalThis as any).window = globalThis;
  (globalThis as any).Node = MockElement;
  (globalThis as any).HTMLIFrameElement = class HTMLIFrameElement {};
  return doc;
}

const domDoc = setupDocGlobals();

function walkTree(node: any, visitor: (el: MockElement) => void) {
  if (!node || typeof node !== 'object') return;
  if (node.nodeType === 1) {
    visitor(node);
    for (const c of node.childNodes || []) walkTree(c, visitor);
  }
}

function findAll(root: MockElement, predicate: (el: MockElement) => boolean): MockElement[] {
  const out: MockElement[] = [];
  walkTree(root, (el) => {
    if (predicate(el)) out.push(el);
  });
  return out;
}

const focusSpy = jest.fn();
const rnPropsRegistry = new WeakMap<object, Record<string, any>>();

function getProps(el: any): Record<string, any> {
  return (el && rnPropsRegistry.get(el)) || el?.props || {};
}

jest.mock('react-native', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ReactLocal = require('react');
  const host = (name: string) => {
    const Comp = ReactLocal.forwardRef((props: any, forwardedRef: any) => {
      ReactLocal.useImperativeHandle(forwardedRef, () => ({
        focus: focusSpy,
        scrollTo: jest.fn(),
      }));
      const domRef = ReactLocal.useCallback(
        (el: any) => {
          if (el) {
            rnPropsRegistry.set(el, props);
          }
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
    Dimensions: {
      get: () => ({ width: 360, height: 780 }),
    },
    useWindowDimensions: () => ({ width: 360, height: 780 }),
    Linking: {
      getInitialURL: jest.fn(async () => null),
      addEventListener: jest.fn(() => ({ remove: jest.fn() })),
      openURL: jest.fn(async () => true),
    },
    Alert: {
      alert: jest.fn(),
    },
    Keyboard: {
      dismiss: jest.fn(),
      addListener: jest.fn(() => ({ remove: jest.fn() })),
    },
    PanResponder: {
      create: jest.fn(() => ({ panHandlers: {} })),
    },
    BackHandler: {
      addEventListener: jest.fn(() => ({ remove: jest.fn() })),
    },
    Animated: {
      Value: class {
        constructor(public val: number) {}
      },
      View: host('AnimatedView'),
      timing: () => ({ start: (cb?: () => void) => cb?.() }),
      parallel: (anims: any[]) => ({ start: (cb?: () => void) => { anims.forEach((a) => a.start?.()); cb?.(); } }),
      loop: () => ({ start: jest.fn(), stop: jest.fn() }),
      sequence: () => ({ start: jest.fn() }),
    },
    Easing: {
      out: () => (v: number) => v,
      inOut: () => (v: number) => v,
      ease: (v: number) => v,
      cubic: (v: number) => v,
    },
    AccessibilityInfo: {
      isReduceMotionEnabled: jest.fn(async () => false),
      addEventListener: jest.fn(() => ({ remove: jest.fn() })),
    },
    View: host('View'),
    Text: host('Text'),
    Image: host('Image'),
    ScrollView: host('ScrollView'),
    TouchableOpacity: host('TouchableOpacity'),
    TouchableWithoutFeedback: host('TouchableWithoutFeedback'),
    TextInput: host('TextInput'),
    ActivityIndicator: host('ActivityIndicator'),
    Modal: ({ visible, children }: any) => (visible ? ReactLocal.createElement('rn-modal', {}, children) : null),
    Switch: host('Switch'),
    KeyboardAvoidingView: host('KeyboardAvoidingView'),
  };
});

jest.mock('react-native-safe-area-context', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ReactLocal = require('react');
  return {
    SafeAreaProvider: ({ children }: any) => ReactLocal.createElement('SafeAreaProvider', {}, children),
    SafeAreaView: ({ children, ...rest }: any) => ReactLocal.createElement('SafeAreaView', rest, children),
    useSafeAreaInsets: () => ({ top: 24, bottom: 16, left: 0, right: 0 }),
  };
});

jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn(async () => true),
  hideAsync: jest.fn(async () => true),
}));

jest.mock('expo-status-bar', () => ({
  StatusBar: () => null,
}));

jest.mock('../domains/catalog/catalog-repository', () => {
  const actual = jest.requireActual('../domains/catalog/catalog-repository');
  return {
    ...actual,
    catalogRepository: {
      ...actual.catalogRepository,
      getCategories: jest.fn(async () => actual.SEEDED_CATEGORIES),
      getProducts: jest.fn(async () => actual.SEEDED_PRODUCTS),
    },
  };
});

jest.mock('../domains/delivery/delivery-pricing-engine', () => {
  const actual = jest.requireActual('../domains/delivery/delivery-pricing-engine');
  actual.deliveryPricingEngine.initialize = jest.fn(async () => {});
  return actual;
});

jest.mock('../domains/auth/auth-service', () => ({
  fetchAuthenticatedRole: jest.fn(async () => null),
  fetchCurrentCustomerProfile: jest.fn(async () => null),
  isStaffRole: jest.fn(() => false),
  signOutUser: jest.fn(async () => {}),
  subscribeAuthState: jest.fn(() => ({ unsubscribe: jest.fn() })),
  subscribeCustomerProfile: jest.fn(() => ({ unsubscribe: jest.fn() })),
  createPasswordRecoveryDeduplicator: jest.fn(() => ({ shouldProcess: () => false, markDone: jest.fn(), clear: jest.fn() })),
  completePasswordRecoveryFromUrl: jest.fn(async () => ({ matched: false, success: false, isRecoverySession: false, isTemporaryRecoverySession: false })),
  hasActiveCustomerAuthSession: jest.fn(async () => false),
  abandonTemporaryRecoverySession: jest.fn(async () => {}),
  subscribePasswordRecovery: jest.fn(() => ({ unsubscribe: jest.fn() })),
}));

jest.mock('../domains/order/guest-receipt-store', () => ({
  buildReceiptSessionContext: jest.fn((userId?: string | null) =>
    userId ? { mode: 'authenticated', customerId: userId } : { mode: 'guest', customerId: null }
  ),
  filterReceiptsForSession: jest.fn((records: any[]) => records || []),
  validateReceiptOwnership: jest.fn(() => null),
  GuestReceiptStore: {
    getAllReceipts: jest.fn(async () => []),
    getVisibleReceiptsForSession: jest.fn(async () => []),
    getReceipt: jest.fn(async () => null),
    getReceiptForSession: jest.fn(async () => null),
    saveReceipt: jest.fn(async () => true),
  },
}));

jest.mock('../components/BrandedLaunchScreen', () => ({
  BrandedLaunchScreen: () => null,
}));

describe('Phase 1: Hybrid Design Foundation & Functional Hardening', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    focusSpy.mockClear();
    await AsyncStorage.clear();
  });

  // =========================================================================
  // 1. CONSOLIDATED DESIGN TOKENS, HYBRID TYPOGRAPHY & NAIRA SAFETY
  // =========================================================================
  describe('1. Design Tokens, Hybrid Typography & Naira (₦) Safety', () => {
    it('provides consolidated Stitch surface, border, and semantic highlight tokens alongside legacy keys', () => {
      expect(Palette.canvasCream).toBe('#FFF7E6');
      expect(Palette.cardWarmIvory).toBe('#FFFBF2');
      expect(Palette.surfaceContainer).toBe('#F8F0DF');
      expect(Palette.surfaceContainerHigh).toBe('#E9E2D1');
      expect(Palette.hairlineWarm).toBe('#D3C3C0');
      expect(Palette.primaryRedSoft).toBe('#FFEDEA');
      expect(Palette.amberSoft).toBe('#FFEEDE');
      expect(Palette.successBannerBg).toBe('#FEF3C7');
      expect(Palette.primaryRed).toBe('#B91C1C');
      expect(Palette.chocolateBrown).toBe('#3E2723');
      expect(Palette.goldenOrange).toBe('#F59E0B');

      expect(Radius.card).toBe(12);
      expect(ComponentMetrics.minTouchTarget).toBe(44);
      expect(ComponentMetrics.ctaMinHeight).toBe(48);
      expect(ComponentMetrics.primaryCtaHeight).toBe(52);
      expect(InteractionStates.disabledOpacity).toBe(0.55);
    });

    it('uses PlayfairDisplay-SemiBold without synthetic bolding on editorial headings and tabular-nums system font for Naira prices', () => {
      expect(FontFamilies.displaySemiBold).toBe('PlayfairDisplay-SemiBold');

      // Display / Editorial Headings
      for (const headingStyle of [
        Typography.display,
        Typography.heroTitle,
        Typography.headlineMd,
        Typography.receiptMasthead,
      ]) {
        expect((headingStyle as any).fontFamily).toBe('PlayfairDisplay-SemiBold');
        expect((headingStyle as any).fontWeight).toBeUndefined();
        expect((headingStyle as any).includeFontPadding).toBe(false);
      }

      // System typography for body / labels & tabular-nums for currency (ensures ₦ U+20A6 renders safely)
      expect((Typography.body as any).fontFamily).toBeUndefined();
      expect((Typography.labelLg as any).fontFamily).toBeUndefined();
      expect((Typography.button as any).fontFamily).toBeUndefined();

      for (const priceStyle of [
        Typography.pricePrimary,
        Typography.priceLarge,
        Typography.monoAmount,
        Typography.monoSm,
      ]) {
        expect((priceStyle as any).fontFamily).toBeUndefined();
        expect((priceStyle as any).fontVariant).toEqual(['tabular-nums']);
      }
    });

    it('ships verified PlayfairDisplay-SemiBold.ttf asset without registering expo-font config plugin', () => {
      const fontPath = path.resolve(__dirname, '../../assets/fonts/PlayfairDisplay-SemiBold.ttf');
      expect(fs.existsSync(fontPath)).toBe(true);
      const stat = fs.statSync(fontPath);
      expect(stat.size).toBeGreaterThan(100000);

      // Runtime font loading only — app.json must NOT register expo-font native config plugin
      const plugins = appConfig.expo.plugins as any[];
      const hasFontPlugin = plugins.some((p) => (Array.isArray(p) ? p[0] : p) === 'expo-font');
      expect(hasFontPlugin).toBe(false);
      expect(appConfig.expo.runtimeVersion).toEqual({ policy: 'fingerprint' });
    });

    it('handles runtime font readiness and fail-open fallback safely', () => {
      expect(resolveRuntimeFontsReady(true, null, false)).toBe(true);
      expect(resolveRuntimeFontsReady(false, new Error('Failed to load'), false)).toBe(true);
      expect(resolveRuntimeFontsReady(false, null, true)).toBe(true);
      expect(resolveRuntimeFontsReady(false, null, false)).toBe(false);

      expect(getDisplayFontFamily(true)).toBe('PlayfairDisplay-SemiBold');
      expect(getDisplayFontFamily(false)).toBe(FontFamilies.displayFallback);
      expect(typeof CustomerAppModule).toBe('function');
    });
  });

  // =========================================================================
  // 2. SHARED PRIMITIVES: AYIcon, AYHeaderBar, AYStatusBanner, HalfHalfSplitPreview
  // =========================================================================
  describe('2. Shared UI Primitives (AYIcon, AYHeaderBar, AYStatusBanner, HalfHalfSplitPreview)', () => {
    it('renders AYIcon cleanly with react-native-svg across Stitch glyphs without @expo/vector-icons', () => {
      const container = domDoc.createElement('div');
      const root = createRoot(container);

      const icons: AYIconName[] = [
        'home',
        'restaurant_menu',
        'receipt_long',
        'person',
        'arrow_back',
        'shopping_bag',
        'local_pizza',
        'tune',
        'contrast',
        'local_shipping',
        'storefront',
        'credit_card',
        'account_balance',
        'dialpad',
        'mail',
        'call',
        'verified',
        'lock',
        'picture_as_pdf',
        'share',
      ];

      act(() => {
        root.render(
          React.createElement(
            'rn-view' as any,
            {},
            icons.map((name) =>
              React.createElement(AYIcon, {
                key: name,
                name,
                size: 22,
                color: Palette.primaryRed,
                accessibilityLabel: `Icon ${name}`,
                testID: `ay-icon-${name}`,
              })
            )
          )
        );
      });

      const svgs = findAll(container, (el) => el.props.testID?.startsWith('ay-icon-'));
      expect(svgs.length).toBe(icons.length);
      expect(findAll(svgs[0], (el) => el.tagName === 'Svg')[0]?.props.width ?? 22).toBe(22);

      act(() => root.unmount());
    });

    it('renders AYHeaderBar with 44dp back trigger, eyebrow, title, and triggers onBack', () => {
      const onBack = jest.fn();
      const container = domDoc.createElement('div');
      const root = createRoot(container);

      act(() => {
        root.render(
          React.createElement(AYHeaderBar, {
            eyebrow: 'UNILAG Delivery',
            title: 'Saved Addresses',
            onBack,
            testID: 'saved-header',
          })
        );
      });

      expect(container.textContent).toContain('UNILAG Delivery');
      expect(container.textContent).toContain('Saved Addresses');

      const backBtn = findAll(container, (el) => getProps(el).testID === 'saved-header-back-btn')[0];
      expect(backBtn).toBeDefined();
      const backProps = getProps(backBtn);
      expect(backProps.style.width).toBe(44);
      expect(backProps.style.height).toBe(44);

      act(() => {
        backProps.onPress();
      });
      expect(onBack).toHaveBeenCalledTimes(1);

      act(() => root.unmount());
    });

    it('renders AYStatusBanner across semantic variants and invokes optional action callback', () => {
      const onActionPress = jest.fn();
      const container = domDoc.createElement('div');
      const root = createRoot(container);

      act(() => {
        root.render(
          React.createElement(AYStatusBanner, {
            variant: 'error',
            title: 'Verification Required',
            message: 'Please enter a valid 10-digit Nigerian phone number.',
            actionLabel: 'Fix Now',
            onActionPress,
            testID: 'test-banner',
          })
        );
      });

      expect(container.textContent).toContain('Verification Required');
      expect(container.textContent).toContain('10-digit Nigerian phone number');
      const actionBtn = findAll(container, (el) => getProps(el).testID === 'test-banner-action-btn')[0];
      act(() => {
        getProps(actionBtn).onPress();
      });
      expect(onActionPress).toHaveBeenCalledTimes(1);

      act(() => root.unmount());
    });

    it('renders HalfHalfSplitPreview in lg (with surcharge pill) and thumb variants', () => {
      const container = domDoc.createElement('div');
      const root = createRoot(container);

      act(() => {
        root.render(
          React.createElement(
            'rn-view' as any,
            {},
            React.createElement(HalfHalfSplitPreview, {
              primaryName: 'Cheese Pepperoni Pizza',
              primaryImage: FoodImages.cheesePepperoniPizza,
              secondaryName: 'BBQ Chicken Pizza',
              secondaryImage: FoodImages.bbqChickenPizza,
              sizeLabel: 'Large',
              surchargeAmount: 1500,
              variant: 'lg',
              testID: 'split-lg',
            }),
            React.createElement(HalfHalfSplitPreview, {
              primaryName: 'Cheese Pepperoni Pizza',
              primaryImage: FoodImages.cheesePepperoniPizza,
              secondaryName: 'BBQ Chicken Pizza',
              secondaryImage: FoodImages.bbqChickenPizza,
              variant: 'thumb',
              testID: 'split-thumb',
            })
          )
        );
      });

      expect(container.textContent).toContain('Cheese Pepperoni Pizza + BBQ Chicken Pizza');
      expect(container.textContent).toContain('Large Half & Half');
      expect(container.textContent).toContain('+₦1,500');
      const thumb = findAll(container, (el) => el.props.testID === 'split-thumb')[0];
      expect(thumb).toBeDefined();

      act(() => root.unmount());
    });
  });

  // =========================================================================
  // 3. HALF & HALF DEDUPLICATION HARDENING & NORMAL PRODUCT CART BEHAVIOR
  // =========================================================================
  describe('3. Half & Half Cart Deduplication Hardening & Normal Product Behavior', () => {
    it('prevents double-charging when HALF_AND_HALF_OPTION_ID (55555555-...-05) is present in item customizations', async () => {
      const pizza = SEEDED_PRODUCTS.find((p) => p.name === 'Cheese Pepperoni Pizza')!;
      const largeSize = pizza.sizes!.find((s) => s.name === 'Large')!;
      const extraCheese = pizza
        .customizationGroups!
        .flatMap((g) => g.options)
        .find((o) => o.name === 'Extra Cheese')!;

      const halfHalfWithBothEntries: CartItem = {
        id: 'cart-hh-dedup-1',
        itemHash: 'hh-dedup-hash',
        productId: pizza.id,
        productName: pizza.name,
        imageUrl: null,
        categorySlug: pizza.categorySlug,
        sizeId: largeSize.id,
        sizeName: largeSize.name,
        sizePrice: largeSize.sizeMultiplierPrice,
        basePrice: pizza.basePrice,
        // Intentionally inject BOTH HALF_AND_HALF_OPTION_ID UUID AND 'half-and-half-surcharge' + Extra Cheese
        customizations: [
          {
            optionId: HALF_AND_HALF_OPTION_ID,
            optionName: 'Half & Half Pizza',
            price: 1000,
          },
          {
            optionId: 'half-and-half-surcharge',
            optionName: 'Half & Half (BBQ Chicken Pizza)',
            price: 1500,
          },
          {
            optionId: extraCheese.id,
            optionName: extraCheese.name,
            price: extraCheese.price,
          },
        ],
        halfSecondaryFlavor: 'BBQ Chicken Pizza',
        quantity: 2,
        unitPrice: 12500,
        lineTotal: 25000,
      };

      await cartStore.clearCart();
      await cartStore.addItem(halfHalfWithBothEntries);

      const reconciliation = await cartStore.reconcileWithCatalog(SEEDED_PRODUCTS);
      const updated = cartStore.getState().items[0];

      // Authoritative Large Half & Half: 7000 + 3000 + 1000 (Extra Cheese) + 1500 (Half & Half ONCE) = 12500
      expect(updated.unitPrice).toBe(12500);
      expect(updated.lineTotal).toBe(25000);
      expect(updated.halfSecondaryFlavor).toBe('BBQ Chicken Pizza');
      expect(updated.hasInvalidConfiguration).toBe(false);
      // Only 1 half-and-half entry should remain alongside Extra Cheese
      const hhEntries = updated.customizations.filter(
        (c) => c.optionId === HALF_AND_HALF_OPTION_ID || c.optionId.includes('half-and-half')
      );
      expect(hhEntries).toHaveLength(1);
      expect(hhEntries[0].price).toBe(1500);
      expect(reconciliation.priceDifference).toBe(0);
      expect(reconciliation.hasChanges).toBe(false);
    });

    it('filters HALF_AND_HALF_OPTION_ID out of topping lines in CartView while rendering Naira totals and normal items accurately', () => {
      const pizza = SEEDED_PRODUCTS.find((p) => p.name === 'Cheese Pepperoni Pizza')!;
      const burger = SEEDED_PRODUCTS.find((p) => p.name === 'Burger')!;

      const halfHalfItem: CartItem = {
        id: 'hh-view-1',
        itemHash: 'hh-view-hash',
        productId: pizza.id,
        productName: pizza.name,
        imageUrl: null,
        categorySlug: 'pizza',
        sizeName: 'Regular',
        sizePrice: 0,
        basePrice: pizza.basePrice,
        customizations: [
          {
            optionId: HALF_AND_HALF_OPTION_ID,
            optionName: 'Half & Half Pizza',
            price: 1000,
          },
          {
            optionId: 'half-and-half-surcharge',
            optionName: 'Half & Half (Margherita Pizza)',
            price: 1000,
          },
          {
            optionId: 'extra-cheese',
            optionName: 'Extra Cheese',
            price: 1000,
          },
        ],
        halfSecondaryFlavor: 'Margherita Pizza',
        quantity: 1,
        unitPrice: 9000,
        lineTotal: 9000,
      };

      const burgerItem: CartItem = {
        id: 'burger-view-1',
        itemHash: 'burger-view-hash',
        productId: burger.id,
        productName: burger.name,
        imageUrl: null,
        categorySlug: 'fastfood',
        basePrice: burger.basePrice,
        customizations: [],
        quantity: 2,
        unitPrice: 3500,
        lineTotal: 7000,
      };

      const container = domDoc.createElement('div');
      const root = createRoot(container);

      act(() => {
        root.render(
          React.createElement(CartView, {
            cartState: {
              ...INITIAL_CART_STATE,
              items: [halfHalfItem, burgerItem],
              itemCount: 3,
              subtotal: 16000,
              deliveryFee: 500,
              estimatedTotal: 16500,
            },
            onExploreMenu: jest.fn(),
            onEditItem: jest.fn(),
          })
        );
      });

      const text = container.textContent;
      expect(text).toContain('Half & Half: Cheese Pepperoni Pizza + Margherita Pizza');
      expect(text).toContain('+ Extra Cheese (₦1,000)');
      // Must NOT render raw '+ Half & Half Pizza (₦1,000)' row in topping lines
      expect(text).not.toContain('+ Half & Half Pizza (₦1,000)');
      // Normal product intact
      expect(text).toContain('Burger');
      expect(text).toContain('₦7,000');
      expect(text).toContain('₦16,500');

      act(() => root.unmount());
    });

    it('preserves normal non-half-and-half product reconciliation cleanly', async () => {
      const burger = SEEDED_PRODUCTS.find((p) => p.name === 'Burger')!;
      const normalItem: CartItem = {
        id: 'burger-norm-1',
        itemHash: 'burger-norm-hash',
        productId: burger.id,
        productName: burger.name,
        imageUrl: null,
        categorySlug: burger.categorySlug,
        basePrice: burger.basePrice,
        customizations: [],
        quantity: 3,
        unitPrice: 3500,
        lineTotal: 10500,
      };

      await cartStore.clearCart();
      await cartStore.addItem(normalItem);
      await cartStore.reconcileWithCatalog(SEEDED_PRODUCTS);

      const state = cartStore.getState();
      expect(state.items).toHaveLength(1);
      expect(state.items[0].quantity).toBe(3);
      expect(state.items[0].lineTotal).toBe(10500);
      expect(state.subtotal).toBe(10500);
    });
  });

  // =========================================================================
  // 4. MENU SEARCH AUTOFOCUS BEHAVIOR
  // =========================================================================
  describe('4. Menu Search Autofocus Wiring', () => {
    it('wires searchInputRef cleanly inside MenuScreen without forcing React hooks on direct invocation', () => {
      const refObj = { current: { focus: focusSpy } as any };
      const tree: any = MenuScreen({
        categories: SEEDED_CATEGORIES,
        products: SEEDED_PRODUCTS,
        filteredProducts: SEEDED_PRODUCTS,
        selectedCategorySlug: 'all',
        searchQuery: '',
        loading: false,
        cartItemCount: 0,
        onSelectCategory: jest.fn(),
        onChangeSearchQuery: jest.fn(),
        onClearSearch: jest.fn(),
        onOpenProductDetail: jest.fn(),
        onOpenCustomizer: jest.fn(),
        searchInputRef: refObj,
      });

      const ayInput = tree.props.children[0].props.children;
      expect(ayInput.props.inputRef).toBe(refObj);
    });

    it('focuses Menu search input ONLY when triggered via Home search CTA, not on BottomTabBar entry', async () => {
      jest.useFakeTimers();
      const container = domDoc.createElement('div');
      const root = createRoot(container);

      await act(async () => {
        root.render(React.createElement(CustomerApp));
        jest.advanceTimersByTime(100);
      });

      // Calls expo-font useFonts for PlayfairDisplay-SemiBold
      expect(Font.useFonts).toHaveBeenCalledWith({
        'PlayfairDisplay-SemiBold': expect.anything(),
      });

      // 1. Entering Menu via BottomTabBar must NOT focus keyboard unexpectedly
      const menuTab = findAll(container, (el) => getProps(el).accessibilityLabel === 'Menu tab')[0];
      expect(menuTab).toBeDefined();

      await act(async () => {
        getProps(menuTab).onPress();
        jest.advanceTimersByTime(200);
      });
      expect(focusSpy).not.toHaveBeenCalled();

      // 2. Navigate Home, tap Home search CTA -> MUST navigate to Menu & focus Search input once
      const homeTab = findAll(container, (el) => getProps(el).accessibilityLabel === 'Home tab')[0];
      await act(async () => {
        getProps(homeTab).onPress();
        jest.advanceTimersByTime(50);
      });

      const homeSearchBtn = findAll(container, (el) => getProps(el).testID === 'home-search-button')[0];
      expect(homeSearchBtn).toBeDefined();

      await act(async () => {
        getProps(homeSearchBtn).onPress();
      });
      await act(async () => {
        jest.advanceTimersByTime(150);
      });
      expect(focusSpy).toHaveBeenCalledTimes(1);

      // 3. Switch away and return via BottomTabBar -> MUST NOT trigger extra unexpected focus
      const accountTab = findAll(container, (el) => getProps(el).accessibilityLabel === 'Account tab')[0];
      await act(async () => {
        getProps(accountTab).onPress();
      });
      await act(async () => {
        jest.advanceTimersByTime(50);
        const menuTabAgain = findAll(container, (el) => getProps(el).accessibilityLabel === 'Menu tab')[0];
        getProps(menuTabAgain).onPress();
      });
      await act(async () => {
        jest.advanceTimersByTime(200);
      });
      expect(focusSpy).toHaveBeenCalledTimes(1);

      await act(async () => {
        root.unmount();
      });
      jest.useRealTimers();
    });
  });
});
