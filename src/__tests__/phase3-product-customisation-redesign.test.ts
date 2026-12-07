/**
 * AY Pizza — Phase 3: Product Details & Customisation Redesign Tests
 *
 * Mounted UI, Half & Half, Unavailable-Option, Pricing Breakdown & End-to-End Cart Integration tests.
 */

import React, { act } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  SEEDED_PRODUCTS,
  HALF_AND_HALF_OPTION_ID,
  isProductDirectAddEligible,
} from '../domains/catalog/catalog-repository';
import {
  initializeCustomizerState,
  selectSize,
  toggleHalfAndHalf,
  setHalfSecondaryProduct,
  toCartItem,
} from '../domains/customizer/customizer-engine';
import { cartStore } from '../domains/cart/cart-store';
import { orderService } from '../domains/order/order-service';
import { supabase } from '../config/supabase';
import { Palette } from '../theme';
import { CustomizerModal } from '../components/CustomizerModal';
import { ProductDetailModal } from '../components/ProductDetailModal';
import { CustomerApp } from '../../App';
import { Product } from '../types/catalog';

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
    },
    Alert: { alert: jest.fn() },
    AccessibilityInfo: {
      isReduceMotionEnabled: jest.fn(async () => false),
      addEventListener: jest.fn(() => ({ remove: jest.fn() })),
    },
    Keyboard: {
      dismiss: jest.fn(),
      addListener: jest.fn(() => ({ remove: jest.fn() })),
    },
    PanResponder: { create: jest.fn(() => ({ panHandlers: {} })) },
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
      spring: () => ({ start: jest.fn(), stop: jest.fn() }),
      parallel: () => ({ start: jest.fn(), stop: jest.fn() }),
      sequence: () => ({ start: jest.fn(), stop: jest.fn() }),
      loop: () => ({ start: jest.fn(), stop: jest.fn() }),
    },
    Easing: { out: () => (v: number) => v, inOut: () => (v: number) => v, ease: (v: number) => v, cubic: (v: number) => v },
    TouchableWithoutFeedback: host('TouchableWithoutFeedback'),
    KeyboardAvoidingView: host('KeyboardAvoidingView'),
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
    Polyline: svgTag('polyline'),
    Polygon: svgTag('polygon'),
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

jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn(async () => true),
  hideAsync: jest.fn(async () => true),
}));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(async () => ({ status: 'denied' })),
  getCurrentPositionAsync: jest.fn(),
}));
jest.mock('expo-font', () => ({
  useFonts: jest.fn(() => [true, null]),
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
      order: jest.fn().mockResolvedValue({ data: [], error: null }),
    })),
    rpc: jest.fn(async () => ({ data: null, error: null })),
  })),
}));
jest.mock('react-native-webview', () => ({ WebView: () => null }));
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
jest.mock('../components/BrandedLaunchScreen', () => ({
  BrandedLaunchScreen: () => null,
}));

describe('Phase 3: Product Details & Customisation Redesign', () => {
  const pizzaPrimary = SEEDED_PRODUCTS.find((p) => p.name === 'Cheese Pepperoni Pizza')!;
  const pizzaSecondary = SEEDED_PRODUCTS.find((p) => p.name === 'BBQ Chicken Pizza')!;
  const allPizzas = SEEDED_PRODUCTS.filter((p) => p.categorySlug === 'pizza');
  const milkshake = SEEDED_PRODUCTS.find((p) => p.name === 'Milkshake')!;
  const iceCream = SEEDED_PRODUCTS.find((p) => p.name === 'Ice Cream Cup')!;
  const burger = SEEDED_PRODUCTS.find((p) => p.name === 'Burger')!;

  beforeEach(async () => {
    jest.restoreAllMocks();
    await AsyncStorage.clear();
    await cartStore.clearCart();
  });

  describe('1. Stitch Compliance & Unsupported Field Omission', () => {
    it('contains zero Stitch Crust selectors, Dietary/Allergens slots, placeholder copy, or Playfair faux-bold fontWeights', () => {
      const componentsDir = path.resolve(__dirname, '../components');
      const customizerSrc = fs.readFileSync(path.join(componentsDir, 'CustomizerModal.tsx'), 'utf-8');
      const detailSrc = fs.readFileSync(path.join(componentsDir, 'ProductDetailModal.tsx'), 'utf-8');

      for (const src of [customizerSrc, detailSrc]) {
        expect(src).not.toContain('Select Crust');
        expect(src).not.toContain('Shared Crust');
        expect(src).not.toContain('Crust Slot');
        expect(src).not.toContain('Dietary & Allergens');
        expect(src).not.toContain('Lagos Suya Special');
        expect(src).not.toContain('Margherita Classica');
        expect(src).not.toContain('₦—');
        expect(src).not.toContain('lh3.googleusercontent.com');
      }

      // productTitle & sectionTitle use Typography.headlineMd without synthetic fontWeight
      const matchProductTitleBlock = customizerSrc.match(/productTitle:\s*\{[^}]+\}/)?.[0] || '';
      expect(matchProductTitleBlock).toContain('...Typography.headlineMd');
      expect(matchProductTitleBlock).not.toContain('fontWeight');

      const matchSectionTitleBlock = customizerSrc.match(/sectionTitle:\s*\{[^}]+\}/)?.[0] || '';
      expect(matchSectionTitleBlock).toContain('...Typography.headlineMd');
      expect(matchSectionTitleBlock).not.toContain('fontWeight');
    });
  });

  describe('2. Unified CustomizerModal: Sizes, Unavailable Options, Breakdown & Sticky Footer', () => {
    it('renders Stitch size active #3E2723 / #F59E0B card, disabled unavailable toppings, 200-char notes, inline breakdown, and saves accurate CartItem', () => {
      const toppingsGroup = pizzaPrimary.customizationGroups![0];
      const availableTopping = toppingsGroup.options[0];
      const unavailableTopping = { ...toppingsGroup.options[1], isAvailable: false };
      const productWithUnavailable: Product = {
        ...pizzaPrimary,
        customizationGroups: [
          {
            ...toppingsGroup,
            options: [availableTopping, unavailableTopping, ...toppingsGroup.options.slice(2)],
          },
          pizzaPrimary.customizationGroups![1],
        ],
      };

      const onSave = jest.fn();
      const onClose = jest.fn();
      const container = domDoc.createElement('div');
      const root = createRoot(container);

      act(() => {
        root.render(
          React.createElement(CustomizerModal, {
            product: productWithUnavailable,
            visible: true,
            onClose,
            onSave,
            allPizzaProducts: allPizzas,
          })
        );
      });

      // All 5 pizza sizes rendered cleanly
      for (const sz of productWithUnavailable.sizes!) {
        const sizeBtn = findAll(container, (el) => getProps(el).testID === `size-option-${sz.id}`)[0];
        expect(sizeBtn).toBeDefined();
        expect(flattenStyle(getProps(sizeBtn).style).minHeight).toBeGreaterThanOrEqual(44);
      }

      // Switch size to Large (+₦3,000) -> selected dark chocolate #3E2723
      const largeSize = productWithUnavailable.sizes!.find((s) => s.name === 'Large')!;
      const largeBtn = findAll(container, (el) => getProps(el).testID === `size-option-${largeSize.id}`)[0];
      act(() => {
        getProps(largeBtn).onPress();
      });
      const updatedLargeBtn = findAll(container, (el) => getProps(el).testID === `size-option-${largeSize.id}`)[0];
      expect(flattenStyle(getProps(updatedLargeBtn).style).backgroundColor).toBe(Palette.chocolateBrown);

      // Unavailable topping is visually marked & disabled, click has zero effect on breakdown
      const unavailBtn = findAll(
        container,
        (el) => getProps(el).testID === `topping-option-${unavailableTopping.id}`
      )[0];
      expect(unavailBtn).toBeDefined();
      expect(getProps(unavailBtn).disabled).toBe(true);
      expect(getProps(unavailBtn).accessibilityState.disabled).toBe(true);
      expect(unavailBtn.textContent).toContain('Unavailable');
      act(() => {
        getProps(unavailBtn).onPress?.();
      });

      // Toggle available topping (+₦1,000)
      const availBtn = findAll(
        container,
        (el) => getProps(el).testID === `topping-option-${availableTopping.id}`
      )[0];
      act(() => {
        getProps(availBtn).onPress();
      });

      // Enter over-long special instructions (> 200 chars clamped to 200)
      const notesInput = findAll(container, (el) => getProps(el).testID === 'special-instructions-input')[0];
      expect(getProps(notesInput).maxLength).toBe(200);
      act(() => {
        getProps(notesInput).onChangeText('B'.repeat(240));
      });
      expect(container.textContent).toContain('200/200');

      // Increment quantity to 2 (44dp steppers)
      const plusBtn = findAll(container, (el) => getProps(el).testID === 'customizer-qty-plus')[0];
      expect(flattenStyle(getProps(plusBtn).style).minHeight ?? flattenStyle(getProps(plusBtn).style).height).toBeGreaterThanOrEqual(44);
      act(() => {
        getProps(plusBtn).onPress();
      });

      // Inline Price Breakdown shows Base + Large + Extras = ₦11,000 * 2 = ₦22,000
      const breakdown = findAll(container, (el) => getProps(el).testID === 'customizer-price-breakdown')[0];
      expect(breakdown).toBeDefined();
      expect(breakdown.textContent).toContain('₦7,000');
      expect(breakdown.textContent).toContain('+₦3,000');
      expect(breakdown.textContent).toContain('+₦1,000');
      expect(breakdown.textContent).toContain('₦11,000 × 2');
      expect(breakdown.textContent).toContain('₦22,000');

      // Sticky Save CTA shows exact live total and emits clean CartItem excluding unavailable option
      const saveBtn = findAll(container, (el) => getProps(el).testID === 'customizer-save-btn')[0];
      expect(flattenStyle(getProps(saveBtn).style).minHeight).toBeGreaterThanOrEqual(48);
      expect(saveBtn.textContent).toContain('Add to Cart • ₦22,000');
      act(() => {
        getProps(saveBtn).onPress();
      });

      expect(onSave).toHaveBeenCalledTimes(1);
      const savedItem = onSave.mock.calls[0][0];
      expect(savedItem.productId).toBe(pizzaPrimary.id);
      expect(savedItem.quantity).toBe(2);
      expect(savedItem.unitPrice).toBe(11000);
      expect(savedItem.lineTotal).toBe(22000);
      expect(savedItem.specialInstructions).toHaveLength(200);
      expect(savedItem.customizations.map((c: any) => c.optionId)).toEqual([availableTopping.id]);
      expect(onClose).toHaveBeenCalledTimes(1);

      act(() => root.unmount());
    });
  });

  describe('3. Half & Half Identity, Dynamic Sizing, 48x48 Thumbnail Rows & Cart Parity', () => {
    it('anchors Left Half on primary pizza, updates HalfHalfSplitPreview and size surcharge (+₦1,000 / +₦1,500), and persists cleanly through Cart & RPC', async () => {
      const onSave = jest.fn();
      const container = domDoc.createElement('div');
      const root = createRoot(container);

      act(() => {
        root.render(
          React.createElement(CustomizerModal, {
            product: pizzaPrimary,
            visible: true,
            onClose: jest.fn(),
            onSave,
            allPizzaProducts: allPizzas,
          })
        );
      });

      // Enable Half & Half toggle
      const toggle = findAll(container, (el) => getProps(el).testID === 'half-and-half-toggle')[0];
      expect(toggle).toBeDefined();
      act(() => {
        getProps(toggle).onValueChange(true);
      });

      // HalfHalfSplitPreview mounted & Save disabled until Right Half chosen
      const preview = findAll(container, (el) => getProps(el).testID === 'pizza-split-preview')[0];
      expect(preview).toBeDefined();
      expect(preview.textContent).toContain(pizzaPrimary.name);
      expect(findAll(container, (el) => getProps(el).testID === 'customizer-validation-banner')).toHaveLength(1);
      const disabledSave = findAll(container, (el) => getProps(el).testID === 'customizer-save-btn')[0];
      expect(getProps(disabledSave).disabled).toBe(true);

      // Select Right Half via 48x48 thumbnail row (primary pizza NOT listed inside Right Half rows)
      expect(findAll(container, (el) => getProps(el).testID === `sec-flavor-${pizzaPrimary.id}`)).toHaveLength(0);
      const secRow = findAll(container, (el) => getProps(el).testID === `sec-flavor-${pizzaSecondary.id}`)[0];
      expect(secRow).toBeDefined();
      const thumbImg = findAll(secRow, (el) => getProps(el).resizeMode === 'cover')[0];
      expect(flattenStyle(getProps(thumbImg).style).width).toBe(48);
      expect(flattenStyle(getProps(thumbImg).style).height).toBe(48);

      act(() => {
        getProps(secRow).onPress();
      });

      // Regular size (default): 7,000 + 1,000 = ₦8,000
      expect(container.textContent).toContain(`${pizzaPrimary.name} + ${pizzaSecondary.name}`);
      expect(findAll(container, (el) => getProps(el).testID === 'customizer-save-btn')[0].textContent).toContain(
        'Add to Cart • ₦8,000'
      );

      // Interactive Size Change preserved inside Half & Half: switch to Large (+₦3,000 + ₦1,500 = ₦11,500)
      const largeSize = pizzaPrimary.sizes!.find((s) => s.name === 'Large')!;
      const largeBtn = findAll(container, (el) => getProps(el).testID === `size-option-${largeSize.id}`)[0];
      act(() => {
        getProps(largeBtn).onPress();
      });
      expect(findAll(container, (el) => getProps(el).testID === 'pizza-split-preview')[0].textContent).toContain('+₦1,500');
      expect(findAll(container, (el) => getProps(el).testID === 'customizer-save-btn')[0].textContent).toContain(
        'Add to Cart • ₦11,500'
      );

      // Save -> verify CartItem keeps primary productId + adds single half surcharge -> persists & sends single UUID
      act(() => {
        getProps(findAll(container, (el) => getProps(el).testID === 'customizer-save-btn')[0]).onPress();
      });

      expect(onSave).toHaveBeenCalledTimes(1);
      const createdItem = onSave.mock.calls[0][0];
      expect(createdItem.productId).toBe(pizzaPrimary.id);
      expect(createdItem.halfSecondaryFlavor).toBe(pizzaSecondary.name);
      expect(createdItem.unitPrice).toBe(11500);
      expect(createdItem.customizerSnapshot?.selectedOptionIds).not.toContain(HALF_AND_HALF_OPTION_ID);

      await cartStore.addItem(createdItem);
      await cartStore.setFulfillmentType('pickup');
      const rpcSpy = jest.spyOn(supabase, 'rpc').mockResolvedValueOnce({
        data: {
          success: true,
          order_id: 'ord-p3-hh',
          order_number: 'AYP-20261205-3001',
          receipt_token: 'rcpt-p3-hh',
          subtotal: 11500,
          delivery_fee: 0,
          total: 11500,
          total_in_kobo: 1150000,
          status: 'PENDING_PAYMENT',
        },
        error: null,
      } as any);

      const res = await orderService.createAuthoritativeOrder(cartStore.getState(), {
        customerName: 'Amaka Okafor',
        customerPhone: '08098765432',
      });
      expect(res.total).toBe(11500);
      const rpcCustomizations = (rpcSpy.mock.calls[0][1] as any).p_items[0].customizations;
      expect(rpcCustomizations).toEqual([{ option_id: HALF_AND_HALF_OPTION_ID }]);

      act(() => root.unmount());
    });

    it('restores Half & Half, Size, Notes and Save Changes when editing an existing cart item', () => {
      let state = initializeCustomizerState(pizzaPrimary);
      state = selectSize(state, pizzaPrimary.sizes![2]); // Large
      state = toggleHalfAndHalf(state, true);
      state = setHalfSecondaryProduct(state, pizzaSecondary);
      const existingItem = toCartItem(state, 'existing_hh_edit_1');

      const onSave = jest.fn();
      const container = domDoc.createElement('div');
      const root = createRoot(container);

      act(() => {
        root.render(
          React.createElement(CustomizerModal, {
            product: pizzaPrimary,
            visible: true,
            existingCartItem: existingItem,
            onClose: jest.fn(),
            onSave,
            allPizzaProducts: allPizzas,
          })
        );
      });

      expect(container.textContent).toContain('EDIT ORDER ITEM');
      expect(findAll(container, (el) => getProps(el).testID === 'pizza-split-preview')[0].textContent).toContain(
        pizzaSecondary.name
      );
      const saveBtn = findAll(container, (el) => getProps(el).testID === 'customizer-save-btn')[0];
      expect(saveBtn.textContent).toContain('Save Changes • ₦11,500');
      act(() => {
        getProps(saveBtn).onPress();
      });

      expect(onSave.mock.calls[0][0].id).toBe('existing_hh_edit_1');
      act(() => root.unmount());
    });
  });

  describe('4. Dessert Flavor Rules, Direct-Add Eligibility & CustomerApp Integration', () => {
    it('enforces Milkshake 1-2 required flavors, shows flavorLimitBanner on 3rd tap, and disables unavailable flavors', () => {
      const flavorGroup = milkshake.customizationGroups!.find((g) => g.name.toLowerCase().includes('flavor'))!;
      const unavailFlavor = { ...flavorGroup.options[3], isAvailable: false };
      const shakeWithUnavail: Product = {
        ...milkshake,
        customizationGroups: [
          {
            ...flavorGroup,
            options: [...flavorGroup.options.slice(0, 3), unavailFlavor],
          },
          milkshake.customizationGroups![1],
        ],
      };

      const container = domDoc.createElement('div');
      const root = createRoot(container);

      act(() => {
        root.render(
          React.createElement(CustomizerModal, {
            product: shakeWithUnavail,
            visible: true,
            onClose: jest.fn(),
            onSave: jest.fn(),
            allPizzaProducts: allPizzas,
          })
        );
      });

      // Initially 0/2 flavors -> Save disabled
      expect(getProps(findAll(container, (el) => getProps(el).testID === 'customizer-save-btn')[0]).disabled).toBe(true);

      // Unavailable 4th flavor disabled
      const unavailBtn = findAll(container, (el) => getProps(el).testID === `flavor-option-${unavailFlavor.id}`)[0];
      expect(getProps(unavailBtn).disabled).toBe(true);
      expect(unavailBtn.textContent).toContain('Unavailable');

      // Select 2 flavors -> valid; tap 3rd -> flavorLimitBanner appears
      for (let i = 0; i < 3; i++) {
        const opt = flavorGroup.options[i];
        const btn = findAll(container, (el) => getProps(el).testID === `flavor-option-${opt.id}`)[0];
        act(() => {
          getProps(btn).onPress();
        });
      }

      expect(container.textContent).toContain('2 / 2 Selected');
      const banner = findAll(container, (el) => getProps(el).testID === 'flavor-limit-banner')[0];
      expect(banner).toBeDefined();
      expect(banner.textContent).toContain('You can choose up to 2 flavours. Remove one to select another.');
      expect(getProps(findAll(container, (el) => getProps(el).testID === 'customizer-save-btn')[0]).disabled).toBe(false);

      act(() => root.unmount());
    });

    it('synchronizes ProductDetailModal cleanly with Stitch tokens and handles Ice Cream / Direct-Add rules', () => {
      const detailContainer = domDoc.createElement('div');
      const root = createRoot(detailContainer);

      act(() => {
        root.render(
          React.createElement(ProductDetailModal, {
            product: iceCream,
            visible: true,
            onClose: jest.fn(),
            onCustomize: jest.fn(),
          })
        );
      });
      expect(detailContainer.textContent).toContain(iceCream.name);
      expect(detailContainer.textContent).toContain('Configure & Customize');
      act(() => root.unmount());

      expect(isProductDirectAddEligible(burger)).toBe(true);
      expect(isProductDirectAddEligible(iceCream)).toBe(false);
      expect(isProductDirectAddEligible(pizzaPrimary)).toBe(false);
    });

    it('preserves Menu -> Customizer -> Add to Cart -> Cart Edit flow in mounted CustomerApp', async () => {
      jest.useFakeTimers();
      try {
        const container = domDoc.createElement('div');
        const root = createRoot(container);

        await act(async () => {
          root.render(React.createElement(CustomerApp));
        });
        await act(async () => {
          jest.advanceTimersByTime(150);
        });

        // Switch to Menu
        const menuTab = findAll(container, (el) => getProps(el).accessibilityLabel === 'Menu tab')[0];
        await act(async () => {
          getProps(menuTab).onPress();
        });
        await act(async () => {
          jest.advanceTimersByTime(150);
        });

        // Open Cheese Pepperoni Pizza customizer, configure Large + Add to Cart
        const pepCard = findAll(
          container,
          (el) => getProps(el).testID === `product-card-${pizzaPrimary.id}`
        )[0];
        expect(pepCard).toBeDefined();
        await act(async () => {
          getProps(pepCard).onPress();
        });

        const largeSize = pizzaPrimary.sizes!.find((s) => s.name === 'Large')!;
        const largeBtn = findAll(container, (el) => getProps(el).testID === `size-option-${largeSize.id}`)[0];
        act(() => {
          getProps(largeBtn).onPress();
        });

        await act(async () => {
          await getProps(findAll(container, (el) => getProps(el).testID === 'customizer-save-btn')[0]).onPress();
        });

        expect(cartStore.getState().items).toHaveLength(1);
        expect(cartStore.getState().items[0].sizeName).toBe('Large');
        expect(cartStore.getState().subtotal).toBe(10000);

        // Open Cart and edit the item -> Customizer opens in EDIT ORDER ITEM mode
        await act(async () => {
          getProps(findAll(container, (el) => getProps(el).testID === 'cart-header-btn')[0]).onPress();
        });
        const editBtn = findAll(
          container,
          (el) => getProps(el).accessibilityLabel === `Edit ${pizzaPrimary.name}`
        )[0];
        expect(editBtn).toBeDefined();
        await act(async () => {
          getProps(editBtn).onPress();
        });

        expect(container.textContent).toContain('EDIT ORDER ITEM');
        expect(findAll(container, (el) => getProps(el).testID === 'customizer-save-btn')[0].textContent).toContain(
          'Save Changes • ₦10,000'
        );

        await act(async () => {
          root.unmount();
        });
      } finally {
        jest.useRealTimers();
      }
    });
  });
});
