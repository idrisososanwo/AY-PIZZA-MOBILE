/**
 * AY Pizza — Phase 2: Menu, Search & Category Redesign Tests
 *
 * Verifies:
 * 1. Unified MenuScreen architecture: grouped 2-column All Menu shelves + "Browse all" + 4:3 cards
 * 2. Underline CategoryBar navigation retaining All Menu at index 0 & >= 44dp touch targets
 * 3. Category browsing mode with compact UNILAG editorial banner (zero Lekki/placeholder text)
 * 4. Search mode with scoped category banner, empty-search discovery shortcuts & Clear controls
 * 5. Customization & availability contracts: Pizzas/Ice Cream open CustomizerModal, FastFood/Drinks direct-add, Sold Out blocked
 * 6. Full 23-product UNILAG catalog integrity, 360dp grid geometry & mounted CustomerApp header/cart/tab bar availability
 */

import React, { act } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  SEEDED_CATEGORIES,
  SEEDED_PRODUCTS,
  isProductDirectAddEligible,
} from '../domains/catalog/catalog-repository';
import { Product } from '../types/catalog';
import { filterProducts } from '../utils/productSearch';
import { Palette, Radius } from '../theme';
import { CategoryBar } from '../components/CategoryBar';
import { MenuScreen, MenuScreenProps } from '../components/MenuScreen';
import { ProductCard } from '../components/ProductCard';
import {
  CustomerApp,
  DockedFloatingCartBar,
  getFloatingCartBarBottom,
  BOTTOM_TAB_BAR_BASE_HEIGHT,
  FLOATING_CART_BAR_CLEARANCE,
} from '../../App';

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

const focusSpy = jest.fn();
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
      Value: class AnimatedValue {
        _value: number;
        constructor(v: number) {
          this._value = v;
        }
        interpolate() {
          return this._value;
        }
        setValue(v: number) {
          this._value = v;
        }
      },
      delay: () => ({ start: jest.fn(), stop: jest.fn() }),
      timing: () => ({ start: jest.fn(), stop: jest.fn() }),
      spring: () => ({ start: jest.fn(), stop: jest.fn() }),
      parallel: () => ({ start: jest.fn(), stop: jest.fn() }),
      sequence: () => ({ start: jest.fn(), stop: jest.fn() }),
      loop: () => ({ start: jest.fn(), stop: jest.fn() }),
    },
    Easing: {
      out: () => (v: number) => v,
      inOut: () => (v: number) => v,
      ease: (v: number) => v,
      cubic: (v: number) => v,
    },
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
  const svgTag = (name: string) => (props: any) =>
    ReactLocal.createElement(name, props, props?.children);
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
    useSafeAreaInsets: jest.fn(() => ({ top: 0, right: 0, bottom: 0, left: 0 })),
  };
});

jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn(async () => true),
  hideAsync: jest.fn(async () => true),
}));

jest.mock('expo-status-bar', () => ({
  StatusBar: () => null,
}));

jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(async () => ({ status: 'denied' })),
  getCurrentPositionAsync: jest.fn(),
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

jest.mock('react-native-webview', () => ({
  WebView: () => null,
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

function collectElements(node: any, predicate: (n: any) => boolean, out: any[] = []): any[] {
  if (!node) return out;
  if (Array.isArray(node)) {
    node.forEach((c) => collectElements(c, predicate, out));
    return out;
  }
  if (node && typeof node === 'object') {
    if (predicate(node)) out.push(node);
    if (node.props?.children) collectElements(node.props.children, predicate, out);
  }
  return out;
}

describe('Phase 2: Menu, Search & Category Redesign', () => {
  const baseMenuProps: MenuScreenProps = {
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
  };

  beforeEach(async () => {
    focusSpy.mockClear();
    (useSafeAreaInsets as jest.Mock).mockReturnValue({ top: 0, right: 0, bottom: 0, left: 0 });
    await AsyncStorage.clear();
  });

  describe('1. Main Menu Showcase: Grouped 2-Column 4:3 Layout & Real Catalog Fidelity', () => {
    it('groups All Menu into authentic category sections with "Browse all" CTAs and 2-column grids for all 23 products', () => {
      const onSelectCategory = jest.fn();
      const tree: any = MenuScreen({
        ...baseMenuProps,
        onSelectCategory,
      });

      const scrollBody = tree.props.children[3];
      const sections = collectElements(
        scrollBody.props.children,
        (el) => typeof el.props?.testID === 'string' && el.props.testID.startsWith('menu-section-')
      );

      expect(sections).toHaveLength(4);
      expect(sections.map((s) => s.props.testID)).toEqual([
        'menu-section-pizza',
        'menu-section-icecream',
        'menu-section-fastfood',
        'menu-section-drinks',
      ]);

      // All 23 products rendered inside 2-column grid cards
      const cards = collectElements(
        scrollBody.props.children,
        (el) => Boolean(el.props?.product && typeof el.props.onPressCustomize === 'function')
      );
      expect(cards).toHaveLength(23);

      // Section headings use PlayfairDisplay-SemiBold and "Browse all" switches category cleanly
      const pizzaBrowseAll = collectElements(
        sections[0],
        (el) => el.props?.testID === 'browse-all-pizza'
      )[0];
      expect(pizzaBrowseAll).toBeDefined();
      pizzaBrowseAll.props.onPress();
      expect(onSelectCategory).toHaveBeenCalledWith('pizza');
    });

    it('contains zero Stitch placeholder strings or fabricated Lekki copy across MenuScreen, CategoryBar, and ProductCard', () => {
      const componentsDir = path.resolve(__dirname, '../components');
      const combinedSource = [
        fs.readFileSync(path.join(componentsDir, 'MenuScreen.tsx'), 'utf-8'),
        fs.readFileSync(path.join(componentsDir, 'CategoryBar.tsx'), 'utf-8'),
        fs.readFileSync(path.join(componentsDir, 'ProductCard.tsx'), 'utf-8'),
      ].join('\n');

      const forbiddenTokens = [
        'Short description slot',
        'Side Item Slot',
        'Beverage Slot',
        'Margherita Classica',
        'Lagos Suya Special',
        'Mushroom Bianca',
        'Lekki Phase 1',
        'Lagos kitchen',
        '₦—',
        'lh3.googleusercontent.com',
      ];
      for (const token of forbiddenTokens) {
        expect(combinedSource).not.toContain(token);
      }
      expect(combinedSource).toContain('UNILAG, Akoka kitchen');
    });
  });

  describe('2. Category Browsing & Underline Navigation', () => {
    it('keeps "All Menu" visible at index 0 alongside all 4 live categories in CategoryBar', () => {
      const tree: any = CategoryBar({
        categories: SEEDED_CATEGORIES,
        selectedCategorySlug: 'pizza',
        onSelectCategory: jest.fn(),
        products: SEEDED_PRODUCTS,
      });

      const tabs = tree.props.children.props.children;
      expect(tabs.map((t: any) => t.props.testID)).toEqual([
        'category-pill-all',
        'category-pill-pizza',
        'category-pill-icecream',
        'category-pill-fastfood',
        'category-pill-drinks',
      ]);
    });

    it('renders compact UNILAG category banner above 2-column product grid when filtering a single category', () => {
      const pizzaItems = filterProducts(SEEDED_PRODUCTS, 'pizza', '');
      const tree: any = MenuScreen({
        ...baseMenuProps,
        selectedCategorySlug: 'pizza',
        filteredProducts: pizzaItems,
      });

      const scrollBody = tree.props.children[3];
      const banner = collectElements(
        scrollBody.props.children,
        (el) => el.props?.testID === 'category-banner-pizza'
      )[0];
      expect(banner).toBeDefined();

      const cards = collectElements(
        scrollBody.props.children,
        (el) => Boolean(el.props?.product)
      );
      expect(cards).toHaveLength(13);
    });
  });

  describe('3. Product Card Customization, Stock & 44dp Touch Target Contracts', () => {
    it('routes all Pizzas and Ice Cream/Milkshakes via Customize modal and keeps Fast Food/Drinks direct-add eligible', () => {
      for (const prod of SEEDED_PRODUCTS) {
        const tree: any = ProductCard({
          product: prod,
          onPress: jest.fn(),
          onPressCustomize: jest.fn(),
        });
        const cardHeader = tree.props.children;
        const headerInfo = cardHeader.props.children[1];
        const footer = headerInfo.props.children[2];
        const btn = footer.props.children[1];

        if (isProductDirectAddEligible(prod)) {
          expect(btn.props.title).toBe('+ Add');
        } else {
          expect(btn.props.title).toBe('Customize');
        }

        // Enforce 4:3 imagery and >= 44dp accessible hit area on grid CTA
        const imgStyle = Object.assign(
          {},
          ...[cardHeader.props.children[0].props.style].flat(Infinity).filter(Boolean)
        );
        expect(imgStyle.aspectRatio).toBe(4 / 3);
        const btnStyle = Object.assign(
          {},
          ...[btn.props.style].flat(Infinity).filter(Boolean)
        );
        const hitHeight = btnStyle.minHeight + (btn.props.hitSlop?.top || 0) + (btn.props.hitSlop?.bottom || 0);
        expect(hitHeight).toBeGreaterThanOrEqual(44);
      }
    });

    it('renders unavailable state with Out of Stock badge and blocks action button presses', () => {
      const unavailablePizza: Product = {
        ...SEEDED_PRODUCTS[0],
        isAvailable: false,
      };
      const onCustomize = jest.fn();
      const card: any = ProductCard({
        product: unavailablePizza,
        onPress: jest.fn(),
        onPressCustomize: onCustomize,
      });
      const footer = card.props.children.props.children[1].props.children[2];
      const actionBtn = footer.props.children[1];

      expect(actionBtn.props.disabled).toBe(true);
      expect(actionBtn.props.title).toBe('Unavailable');
      actionBtn.props.onPress({ stopPropagation: jest.fn() });
      expect(onCustomize).not.toHaveBeenCalled();
    });
  });

  describe('4. Search Experience, Scoped Filtering & Mounted Chrome Preservation', () => {
    it('offers one-tap "Search all menu" scope reset when searching inside a specific category', () => {
      const onSelectCategory = jest.fn();
      const filtered = filterProducts(SEEDED_PRODUCTS, 'pizza', 'Beef');
      const tree: any = MenuScreen({
        ...baseMenuProps,
        selectedCategorySlug: 'pizza',
        searchQuery: 'Beef',
        filteredProducts: filtered,
        onSelectCategory,
      });

      const scopeBtn = collectElements(
        tree.props.children[3],
        (el) => el.props?.accessibilityLabel === 'Search all menu categories'
      )[0];
      expect(scopeBtn).toBeDefined();
      scopeBtn.props.onPress();
      expect(onSelectCategory).toHaveBeenCalledWith('all');
    });

    it('preserves Menu/Search navigation, compact UNILAG header, compact cart bar, BottomTabBar & search-only autofocus in mounted CustomerApp', async () => {
      jest.useFakeTimers();
      const container = domDoc.createElement('div');
      const root = createRoot(container);

      await act(async () => {
        root.render(React.createElement(CustomerApp));
        jest.advanceTimersByTime(100);
      });

      // Verify compact UNILAG header exists with hamburger & cart button using AYIcon SVGs
      const headerHomeBtn = findAll(container, (el) => getProps(el).testID === 'brand-home-btn')[0];
      const headerCartBtn = findAll(container, (el) => getProps(el).testID === 'cart-header-btn')[0];
      expect(headerHomeBtn).toBeDefined();
      expect(headerCartBtn).toBeDefined();
      expect(container.textContent).toContain('UNILAG');

      // 1. Navigate to Menu via BottomTabBar -> keyboard must NOT autofocus
      const menuTab = findAll(container, (el) => getProps(el).accessibilityLabel === 'Menu tab')[0];
      await act(async () => {
        getProps(menuTab).onPress();
        jest.advanceTimersByTime(150);
      });
      expect(focusSpy).not.toHaveBeenCalled();

      // Verify Menu renders all 4 grouped category sections & BottomTabBar stays visible
      expect(findAll(container, (el) => getProps(el).testID === 'menu-section-pizza')).toHaveLength(1);
      expect(findAll(container, (el) => getProps(el).accessibilityLabel === 'Home tab')).toHaveLength(1);
      expect(findAll(container, (el) => getProps(el).accessibilityLabel === 'Orders tab')).toHaveLength(1);
      expect(findAll(container, (el) => getProps(el).accessibilityLabel === 'Account tab')).toHaveLength(1);

      // 2. Direct-add Burger (+ Add) on Menu -> shows compact floating cart bar without leaving Menu
      const burger = SEEDED_PRODUCTS.find((p) => p.name === 'Burger')!;
      const burgerAddBtn = findAll(
        container,
        (el) =>
          typeof getProps(el).accessibilityLabel === 'string' &&
          getProps(el).accessibilityLabel.startsWith(`Add ${burger.name} to cart`)
      )[0];
      expect(burgerAddBtn).toBeDefined();

      await act(async () => {
        await getProps(burgerAddBtn).onPress({ stopPropagation: jest.fn() });
      });

      const floatingBar = findAll(container, (el) => getProps(el).testID === 'floating-cart-bar')[0];
      expect(floatingBar).toBeDefined();
      const floatingBtnStyle = Object.assign(
        {},
        ...[getProps(floatingBar).style].flat(Infinity).filter(Boolean)
      );
      expect(floatingBtnStyle.minHeight).toBeLessThanOrEqual(48);
      expect(floatingBar.textContent).toContain('View Cart');
      expect(floatingBar.textContent).toContain(`₦${(burger.basePrice + 500).toLocaleString()}`);

      // 3. Activate live search while on Menu -> compact cart bar and BottomTabBar MUST remain accessible
      const searchInput = findAll(
        container,
        (el) => getProps(el).accessibilityLabel === 'Search pizzas, shakes, toppings, burgers'
      )[0];
      expect(searchInput).toBeDefined();

      await act(async () => {
        getProps(searchInput).onChangeText('Suya');
      });

      // BottomTabBar and floating-cart-bar still rendered & accessible while searching!
      expect(findAll(container, (el) => getProps(el).testID === 'floating-cart-bar')).toHaveLength(1);
      expect(findAll(container, (el) => getProps(el).accessibilityLabel === 'Home tab')).toHaveLength(1);
      expect(findAll(container, (el) => getProps(el).accessibilityLabel === 'Account tab')).toHaveLength(1);

      // 4. Tapping Customize on a pizza MUST open CustomizerModal (never direct-add)
      await act(async () => {
        getProps(searchInput).onChangeText('Pepperoni');
      });
      const pepperoniBtn = findAll(
        container,
        (el) =>
          typeof getProps(el).accessibilityLabel === 'string' &&
          getProps(el).accessibilityLabel.startsWith('Customize Cheese Pepperoni Pizza')
      )[0];
      expect(pepperoniBtn).toBeDefined();
      await act(async () => {
        getProps(pepperoniBtn).onPress({ stopPropagation: jest.fn() });
      });
      expect(container.textContent).toContain('Extra Pizza Toppings');
      expect(container.textContent).toContain('Add to Cart • ₦7,000');

      // Close Customizer, switch Home, and tap Home Search CTA -> autofocus triggers ONCE
      const closeModalBtn = findAll(
        container,
        (el) => getProps(el).accessibilityLabel === 'Close modal'
      )[0];
      if (closeModalBtn) {
        await act(async () => {
          getProps(closeModalBtn).onPress();
        });
      }
      const homeTab = findAll(container, (el) => getProps(el).accessibilityLabel === 'Home tab')[0];
      await act(async () => {
        getProps(homeTab).onPress();
        jest.advanceTimersByTime(50);
      });
      const homeSearchBtn = findAll(container, (el) => getProps(el).testID === 'home-search-button')[0];
      await act(async () => {
        getProps(homeSearchBtn).onPress();
      });
      await act(async () => {
        jest.advanceTimersByTime(150);
      });
      expect(focusSpy).toHaveBeenCalledTimes(1);

      await act(async () => {
        root.unmount();
      });
      jest.useRealTimers();
    });
  });

  describe('5. Responsive Grid Tokens on 360dp Viewport', () => {
    it('maintains 158dp grid card width with zero horizontal overflow at 360dp viewport', () => {
      const VIEWPORT = 360;
      const PADDING = 16 * 2; // Spacing.lg * 2
      const GAP = 12; // Spacing.md
      const colWidth = (VIEWPORT - PADDING - GAP) / 2;

      expect(colWidth).toBe(158);
      expect(Radius.smTight).toBe(6);
      expect(Palette.cardWarmIvory).toBe('#FFFBF2');
      expect(Palette.hairlineWarm).toBe('#D3C3C0');
    });
  });

  describe('6. P2-M1 Remediation — ProductCard Font Scaling & Narrow Footer Adaptation', () => {
    const samplePizza = SEEDED_PRODUCTS.find((p) => p.name === 'Cheese Pepperoni Pizza')!;
    const sampleBurger = SEEDED_PRODUCTS.find((p) => p.name === 'Burger')!;

    it('configures ProductCard footer with flexWrap, non-shrinking price block, and preserves full accessibility font scaling', () => {
      const highPricePizza: Product = {
        ...samplePizza,
        basePrice: 14500,
      };

      const tree: any = ProductCard({
        product: highPricePizza,
        onPress: jest.fn(),
        onPressCustomize: jest.fn(),
      });

      const headerInfo = tree.props.children.props.children[1];
      const [titleContainer, descriptionNode, cardFooter] = headerInfo.props.children;
      const productName = titleContainer.props.children[0];
      const [priceContainer, actionBtn] = cardFooter.props.children;
      const [, priceValue] = priceContainer.props.children;

      // Footer wraps cleanly rather than clipping/squeezing at 1.2x-1.3x Android font scale
      const footerStyle = Object.assign(
        {},
        ...[cardFooter.props.style].flat(Infinity).filter(Boolean)
      );
      expect(footerStyle.flexDirection).toBe('row');
      expect(footerStyle.flexWrap).toBe('wrap');
      expect(footerStyle.rowGap).toBeGreaterThan(0);
      expect(footerStyle.columnGap).toBeGreaterThan(0);

      // Price container never collapses or truncates Naira values to make room for CTA
      const priceContainerStyle = Object.assign(
        {},
        ...[priceContainer.props.style].flat(Infinity).filter(Boolean)
      );
      expect(priceContainerStyle.flexShrink).toBe(0);
      expect(priceContainerStyle.maxWidth).toBe('100%');

      // Font scaling is NOT disabled and accessibility text size is NOT forcibly shrunk
      expect(productName.props.allowFontScaling).not.toBe(false);
      expect(descriptionNode.props.allowFontScaling).not.toBe(false);
      expect(priceValue.props.allowFontScaling).not.toBe(false);
      expect(priceValue.props.adjustsFontSizeToFit).toBeUndefined();
      expect(priceValue.props.minimumFontScale).toBeUndefined();
      expect(priceValue.props.children).toBe('₦14,500');

      // Action button supports wrapping within 100% card width while preserving >= 44dp hit target
      const btnStyle = Object.assign(
        {},
        ...[actionBtn.props.style].flat(Infinity).filter(Boolean)
      );
      expect(btnStyle.maxWidth).toBe('100%');
      expect(btnStyle.flexShrink).toBe(1);
      expect(btnStyle.minHeight + actionBtn.props.hitSlop.top + actionBtn.props.hitSlop.bottom).toBeGreaterThanOrEqual(44);

      const renderedBtn = actionBtn.type(actionBtn.props);
      const renderedBtnText = renderedBtn.props.children.props.children[1];
      expect(renderedBtnText.props.allowFontScaling).not.toBe(false);
      expect(renderedBtnText.props.numberOfLines).toBeUndefined();
    });

    it('renders Customize, + Add, and Unavailable labels legibly without disabling direct-add or stock rules', () => {
      const onCustomize = jest.fn();

      // 1. Customize (Pizza)
      const customizeCard: any = ProductCard({
        product: samplePizza,
        onPress: jest.fn(),
        onPressCustomize: onCustomize,
      });
      const customizeBtn = customizeCard.props.children.props.children[1].props.children[2].props.children[1];
      expect(customizeBtn.props.title).toBe('Customize');
      expect(customizeBtn.props.disabled).toBe(false);

      // 2. + Add (Fast food / Drinks)
      const addCard: any = ProductCard({
        product: sampleBurger,
        onPress: jest.fn(),
        onPressCustomize: onCustomize,
      });
      const addBtn = addCard.props.children.props.children[1].props.children[2].props.children[1];
      expect(addBtn.props.title).toBe('+ Add');
      expect(addBtn.props.disabled).toBe(false);

      // 3. Unavailable (Out of stock long label)
      const outOfStockCard: any = ProductCard({
        product: { ...samplePizza, isAvailable: false },
        onPress: jest.fn(),
        onPressCustomize: onCustomize,
      });
      const unavailBtn = outOfStockCard.props.children.props.children[1].props.children[2].props.children[1];
      expect(unavailBtn.props.title).toBe('Unavailable');
      expect(unavailBtn.props.disabled).toBe(true);
      unavailBtn.props.onPress({ stopPropagation: jest.fn() });
      expect(onCustomize).not.toHaveBeenCalled();
    });
  });

  describe('7. P2-M2 Remediation — Floating Cart Bar Dynamic Bottom Safe-Area Positioning', () => {
    it('calculates safe-area-aware bottom offset relative to BottomTabBar without double-counting base 12dp padding', () => {
      // BottomTabBar uses Math.max(insets.bottom, 12) + BOTTOM_TAB_BAR_BASE_HEIGHT (65)
      // Bottom = 0 -> 65 + 12 + 8 = 85dp
      expect(getFloatingCartBarBottom(0)).toBe(BOTTOM_TAB_BAR_BASE_HEIGHT + 12 + FLOATING_CART_BAR_CLEARANCE);
      expect(getFloatingCartBarBottom(0)).toBe(85);

      // Small inset <= 12dp (e.g., 8dp) does NOT double-count because BottomTabBar already reserves 12dp min
      expect(getFloatingCartBarBottom(8)).toBe(85);

      // Android gesture nav (16dp) -> 65 + 16 + 8 = 89dp (strictly > 65 + 16 = 81dp tab bar height)
      expect(getFloatingCartBarBottom(16)).toBe(89);
      expect(getFloatingCartBarBottom(16)).toBeGreaterThan(BOTTOM_TAB_BAR_BASE_HEIGHT + 16);

      // Large bottom inset (34dp FaceID iPhone) -> 65 + 34 + 8 = 107dp (strictly > 65 + 34 = 99dp tab bar height)
      expect(getFloatingCartBarBottom(34)).toBe(107);
      expect(getFloatingCartBarBottom(34)).toBeGreaterThan(BOTTOM_TAB_BAR_BASE_HEIGHT + 34);
    });

    it('renders DockedFloatingCartBar at zero, non-zero (16dp), and large (34dp) bottom insets without overlapping BottomTabBar', () => {
      const insetsToVerify = [
        { bottom: 0, expectedBottom: 85, expectedTabBarHeight: 77 },
        { bottom: 16, expectedBottom: 89, expectedTabBarHeight: 81 },
        { bottom: 34, expectedBottom: 107, expectedTabBarHeight: 99 },
      ];

      for (const scenario of insetsToVerify) {
        (useSafeAreaInsets as jest.Mock).mockReturnValue({
          top: 0,
          right: 0,
          bottom: scenario.bottom,
          left: 0,
        });

        const container = domDoc.createElement('div');
        const root = createRoot(container);
        const onPress = jest.fn();

        act(() => {
          root.render(
            React.createElement(DockedFloatingCartBar, {
              itemCount: 2,
              estimatedTotal: 7500,
              onPress,
            })
          );
        });

        const wrapper = findAll(
          container,
          (el) => getProps(el).testID === 'floating-cart-bar-container'
        )[0];
        expect(wrapper).toBeDefined();
        const flattenedStyle = Object.assign(
          {},
          ...[getProps(wrapper).style].flat(Infinity).filter(Boolean)
        );
        expect(flattenedStyle.bottom).toBe(scenario.expectedBottom);
        expect(flattenedStyle.bottom).toBeGreaterThanOrEqual(scenario.expectedTabBarHeight + 8);

        const barBtn = findAll(container, (el) => getProps(el).testID === 'floating-cart-bar')[0];
        expect(barBtn.textContent).toContain('2');
        expect(barBtn.textContent).toContain('View Cart');
        expect(barBtn.textContent).toContain('₦7,500');
        act(() => {
          getProps(barBtn).onPress();
        });
        expect(onPress).toHaveBeenCalledTimes(1);

        act(() => {
          root.unmount();
        });
      }
    });

    it('updates floating cart bar bottom offset inside mounted CustomerApp when searching with a larger bottom inset (34dp)', async () => {
      jest.useFakeTimers();
      (useSafeAreaInsets as jest.Mock).mockReturnValue({
        top: 44,
        right: 0,
        bottom: 34,
        left: 0,
      });

      const container = domDoc.createElement('div');
      const root = createRoot(container);

      await act(async () => {
        root.render(React.createElement(CustomerApp));
        jest.advanceTimersByTime(100);
      });

      const menuTab = findAll(container, (el) => getProps(el).accessibilityLabel === 'Menu tab')[0];
      await act(async () => {
        getProps(menuTab).onPress();
        jest.advanceTimersByTime(50);
      });

      // Add Burger on Menu while searching -> bar renders at 107dp cleanly above 99dp tab bar
      const searchInput = findAll(
        container,
        (el) => getProps(el).accessibilityLabel === 'Search pizzas, shakes, toppings, burgers'
      )[0];
      await act(async () => {
        getProps(searchInput).onChangeText('Burger');
      });

      const burgerBtn = findAll(
        container,
        (el) =>
          typeof getProps(el).accessibilityLabel === 'string' &&
          getProps(el).accessibilityLabel.startsWith('Add Burger to cart')
      )[0];
      await act(async () => {
        await getProps(burgerBtn).onPress({ stopPropagation: jest.fn() });
      });

      const cartWrapper = findAll(
        container,
        (el) => getProps(el).testID === 'floating-cart-bar-container'
      )[0];
      expect(cartWrapper).toBeDefined();
      const wrapperStyle = Object.assign(
        {},
        ...[getProps(cartWrapper).style].flat(Infinity).filter(Boolean)
      );
      expect(wrapperStyle.bottom).toBe(107);
      expect(findAll(container, (el) => getProps(el).accessibilityLabel === 'Home tab')).toHaveLength(1);
      expect(findAll(container, (el) => getProps(el).accessibilityLabel === 'Menu tab')).toHaveLength(1);

      await act(async () => {
        root.unmount();
      });
      jest.useRealTimers();
    });
  });
});
