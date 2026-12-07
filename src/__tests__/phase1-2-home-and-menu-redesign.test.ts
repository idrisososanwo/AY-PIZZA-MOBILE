import React from 'react';
import { MenuScreen, MenuScreenProps } from '../components/MenuScreen';
import { SEEDED_CATEGORIES, SEEDED_PRODUCTS } from '../domains/catalog/catalog-repository';
import { Product } from '../types/catalog';
import { LayoutMetrics, Palette } from '../theme';

describe('Phase 1.2: Customer Home & Menu Redesign — MenuScreen & Product Discovery', () => {
  const defaultProps: MenuScreenProps = {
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

  const renderMenu = (overrides?: Partial<MenuScreenProps>): any => {
    return MenuScreen({ ...defaultProps, ...overrides });
  };

  beforeAll(() => {
    jest.spyOn(React, 'useState').mockImplementation(((initial: any) => [
      typeof initial === 'function' ? initial() : initial,
      jest.fn(),
    ]) as any);
    jest.spyOn(React, 'useEffect').mockImplementation(() => {});
  });

  afterAll(() => {
    jest.restoreAllMocks();
  });

  describe('1. Menu Screen Structure & Design System Alignment', () => {
    it('renders search input, category navigation bar, context header, and product scroll list', () => {
      const menu = renderMenu();
      const children = menu.props.children;

      // Children: [searchSection, categoryBar, contextBar, productList/empty/loading]
      expect(children).toHaveLength(4);

      // 1. Search Section
      const searchSection = children[0];
      expect(searchSection).toBeDefined();

      // 2. CategoryBar
      const categoryBar = children[1];
      expect(categoryBar).toBeDefined();

      // 3. Context Bar
      const contextBar = children[2];
      expect(contextBar).toBeDefined();

      // 4. Product list scroll
      const productScroll = children[3];
      expect(productScroll.type.displayName || productScroll.type.name || productScroll.type).toBe('ScrollView');
    });

    it('enforces Palette canvasCream background for consistent visual foundation', () => {
      const menu = renderMenu();
      const style = menu.props.style;
      expect(style.backgroundColor).toBe(Palette.canvasCream);
    });
  });

  describe('2. Real-Time Search & Clear Handling', () => {
    it('renders AYInput search field with proper accessibility properties and high-contrast styling', () => {
      const menu = renderMenu({ searchQuery: 'Chicken' });
      const searchSection = menu.props.children[0];
      const ayInput = searchSection.props.children;

      expect(ayInput.props.value).toBe('Chicken');
      expect(ayInput.props.accessible).toBe(true);
      expect(ayInput.props.accessibilityLabel).toBe('Search pizzas, shakes, toppings, burgers');
    });

    it('invokes onClearSearch when clear button is pressed in AYInput', () => {
      const onClearSearch = jest.fn();
      const menu = renderMenu({ searchQuery: 'Pizza', onClearSearch });
      const searchSection = menu.props.children[0];
      const ayInput = searchSection.props.children;

      expect(ayInput.props.onClear).toBeDefined();
      ayInput.props.onClear();
      expect(onClearSearch).toHaveBeenCalledTimes(1);
    });

    it('renders active search context title and clear pill in context bar when search is active', () => {
      const onClearSearch = jest.fn();
      const menu = renderMenu({
        searchQuery: 'Beef',
        filteredProducts: SEEDED_PRODUCTS.filter((p) => p.name.includes('Beef')),
        onClearSearch,
      });

      const contextBar = menu.props.children[2];
      const contextTitle = contextBar.props.children[0].props.children[0];
      expect(contextTitle.props.children).toBe('Search Results for "Beef"');

      const clearPill = contextBar.props.children[1];
      expect(clearPill).toBeDefined();
      expect(clearPill.props.accessible).toBe(true);
      expect(clearPill.props.accessibilityRole).toBe('button');
      expect(clearPill.props.hitSlop).toEqual({ top: 6, bottom: 6, left: 6, right: 6 });

      clearPill.props.onPress();
      expect(onClearSearch).toHaveBeenCalledTimes(1);
    });
  });

  describe('3. Category Filtering & Empty State Presentation', () => {
    it('displays active category name and product count in context bar', () => {
      const pizzaProducts = SEEDED_PRODUCTS.filter((p) => p.categorySlug === 'pizza');
      const menu = renderMenu({
        selectedCategorySlug: 'pizza',
        filteredProducts: pizzaProducts,
      });

      const contextBar = menu.props.children[2];
      const title = contextBar.props.children[0].props.children[0].props.children;
      const count = contextBar.props.children[0].props.children[1].props.children;

      expect(title).toBe('Pizza Menu');
      expect(count).toBe(`${pizzaProducts.length} items`);
    });

    it('displays branded empty state with reset button when no items match filter', () => {
      const onClearSearch = jest.fn();
      const onSelectCategory = jest.fn();

      const menu = renderMenu({
        searchQuery: 'NonExistentFoodItemXYZ',
        filteredProducts: [],
        onClearSearch,
        onSelectCategory,
      });

      const emptyView = menu.props.children[3];
      expect(emptyView.props.children[1].props.children).toBe('No matching items');

      const resetBtn = emptyView.props.children[3];
      expect(resetBtn.props.accessible).toBe(true);
      expect(resetBtn.props.accessibilityRole).toBe('button');
      expect(resetBtn.props.hitSlop).toEqual({ top: 6, bottom: 6, left: 6, right: 6 });

      resetBtn.props.onPress();
      expect(onClearSearch).toHaveBeenCalledTimes(1);
      expect(onSelectCategory).toHaveBeenCalledWith('all');
    });
  });

  describe('4. Floating Cart Bar Clearance & Ergonomics', () => {
    it('applies 100dp bottom scroll padding when items exist in the cart to clear floating bar', () => {
      const menu = renderMenu({ cartItemCount: 2 });
      const scrollView = menu.props.children[3];
      const flatList = [scrollView.props.contentContainerStyle].flat(Infinity).filter(Boolean);
      const style = Object.assign({}, ...flatList);

      expect(style.paddingBottom).toBeGreaterThanOrEqual(100);
    });

    it('applies standard 80dp bottom scroll padding when cart is empty', () => {
      const menu = renderMenu({ cartItemCount: 0 });
      const scrollView = menu.props.children[3];
      const flatList = [scrollView.props.contentContainerStyle].flat(Infinity).filter(Boolean);
      const style = Object.assign({}, ...flatList);

      expect(style.paddingBottom).toBe(80);
    });
  });

  describe('5. Product Card Callbacks & Catalog Integrity', () => {
    function collectProductCards(node: any, out: any[] = []): any[] {
      if (!node) return out;
      if (Array.isArray(node)) {
        node.forEach((child) => collectProductCards(child, out));
        return out;
      }
      if (node.props && node.props.product && typeof node.props.onPress === 'function') {
        out.push(node);
        return out;
      }
      if (node.props?.children) {
        collectProductCards(node.props.children, out);
      }
      return out;
    }

    it('renders all filtered products using ProductCard across 2-column grid sections with exact detail and customizer callbacks', () => {
      const onOpenProductDetail = jest.fn();
      const onOpenCustomizer = jest.fn();

      const sampleList = SEEDED_PRODUCTS.slice(0, 3);
      const menu = renderMenu({
        filteredProducts: sampleList,
        onOpenProductDetail,
        onOpenCustomizer,
      });

      const scrollView = menu.props.children[3];
      const renderedCards = collectProductCards(scrollView.props.children);

      expect(renderedCards).toHaveLength(3);

      // Verify product card props
      const firstCardProps = renderedCards[0].props;
      expect(firstCardProps.product.id).toBe(sampleList[0].id);
      expect(firstCardProps.product.name).toBe(sampleList[0].name);

      firstCardProps.onPress(sampleList[0]);
      expect(onOpenProductDetail).toHaveBeenCalledWith(sampleList[0]);

      firstCardProps.onPressCustomize(sampleList[0]);
      expect(onOpenCustomizer).toHaveBeenCalledWith(sampleList[0]);
    });
  });
});

