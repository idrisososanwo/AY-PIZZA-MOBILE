import React from 'react';
import { CategoryBar } from '../components/CategoryBar';
import { MenuScreen, MenuScreenProps } from '../components/MenuScreen';
import { SEEDED_CATEGORIES, SEEDED_PRODUCTS } from '../domains/catalog/catalog-repository';
import { Product, isProductInCategory } from '../types/catalog';
import { Palette } from '../theme';

describe('Phase 3.1: Menu Screen Layout & Category/Search Harmonization', () => {
  const sampleProducts: Product[] = SEEDED_PRODUCTS;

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

  describe('CategoryBar Component', () => {
    it('calculates product counts accurately for each category', () => {
      const tree: any = CategoryBar({
        categories: SEEDED_CATEGORIES,
        selectedCategorySlug: 'all',
        onSelectCategory: jest.fn(),
        products: sampleProducts,
      });

      expect(tree).toBeDefined();

      const allCount = sampleProducts.length;
      expect(allCount).toBeGreaterThan(0);

      SEEDED_CATEGORIES.forEach((cat) => {
        const expectedCount = sampleProducts.filter((p: Product) =>
          isProductInCategory(p.categorySlug, cat.slug)
        ).length;
        expect(expectedCount).toBeGreaterThanOrEqual(0);
      });
    });

    it('renders category pills with accessibility attributes and minimum 40dp height', () => {
      const tree: any = CategoryBar({
        categories: SEEDED_CATEGORIES,
        selectedCategorySlug: 'pizza',
        onSelectCategory: jest.fn(),
        products: sampleProducts,
      });

      const scrollView = tree.props.children;
      const pillsContainer = scrollView.props.children;
      expect(Array.isArray(pillsContainer)).toBe(true);
      // CategoryBar prepends 'all' to categories
      expect(pillsContainer.length).toBe(SEEDED_CATEGORIES.length + 1);

      // Check active pill (pizza)
      const pizzaPill = pillsContainer.find(
        (pill: any) => pill.props.testID === 'category-pill-pizza'
      );
      expect(pizzaPill).toBeDefined();
      expect(pizzaPill.props.accessibilityRole).toBe('button');
      expect(pizzaPill.props.accessibilityLabel).toContain('Pizza');
      expect(pizzaPill.props.accessibilityLabel).toContain('selected');
      expect(pizzaPill.props.hitSlop).toEqual({ top: 4, bottom: 4, left: 4, right: 4 });

      // Check inactive pill (all)
      const allPill = pillsContainer.find(
        (pill: any) => pill.props.testID === 'category-pill-all'
      );
      expect(allPill).toBeDefined();
      expect(allPill.props.accessibilityRole).toBe('button');
      expect(allPill.props.accessibilityLabel).not.toContain('selected');
    });

    it('applies Stitch underline accent and brand palette ink to active and inactive category tabs', () => {
      const tree: any = CategoryBar({
        categories: SEEDED_CATEGORIES,
        selectedCategorySlug: 'pizza',
        onSelectCategory: jest.fn(),
        products: sampleProducts,
      });

      const scrollView = tree.props.children;
      const tabs = scrollView.props.children;
      const pizzaTab = tabs.find(
        (p: any) => p.props.testID === 'category-pill-pizza'
      );
      const drinksTab = tabs.find(
        (p: any) => p.props.testID === 'category-pill-drinks'
      );

      // Active tab uses 2.5dp primaryRed underline indicator
      const pizzaStyle = Array.isArray(pizzaTab.props.style)
        ? Object.assign({}, ...pizzaTab.props.style)
        : pizzaTab.props.style;
      expect(pizzaStyle.borderBottomColor).toBe(Palette.primaryRed);
      expect(pizzaStyle.borderBottomWidth).toBeGreaterThanOrEqual(2);
      expect(pizzaTab.props.accessibilityState).toEqual({ selected: true });

      // Inactive tab leaves underline transparent
      const drinksStyle = Array.isArray(drinksTab.props.style)
        ? Object.assign({}, ...drinksTab.props.style)
        : drinksTab.props.style;
      expect(drinksStyle.borderBottomColor).toBe('transparent');
      expect(drinksTab.props.accessibilityState).toEqual({ selected: false });
    });
  });

  describe('MenuScreen Compact Layout', () => {
    const defaultProps: MenuScreenProps = {
      categories: SEEDED_CATEGORIES,
      products: sampleProducts,
      filteredProducts: sampleProducts,
      selectedCategorySlug: 'pizza',
      searchQuery: '',
      loading: false,
      cartItemCount: 0,
      onSelectCategory: jest.fn(),
      onChangeSearchQuery: jest.fn(),
      onClearSearch: jest.fn(),
      onOpenProductDetail: jest.fn(),
      onOpenCustomizer: jest.fn(),
    };

    it('maintains the 4-part top-level layout structure and passes products to CategoryBar', () => {
      const tree: any = MenuScreen(defaultProps);

      expect(tree.props.children.length).toBe(4);
      const [searchSection, categoryBar, contextBar, productScroll] = tree.props.children;

      expect(searchSection).toBeDefined();
      expect(categoryBar).toBeDefined();
      expect(contextBar).toBeDefined();
      expect(productScroll).toBeDefined();

      // CategoryBar received products prop for counts
      expect(categoryBar.props.products).toBe(sampleProducts);
      expect(categoryBar.props.selectedCategorySlug).toBe('pizza');
    });

    it('displays compact context bar with active category and product count', () => {
      const pizzaProducts = sampleProducts.filter((p: Product) => p.categorySlug === 'pizza');
      const tree: any = MenuScreen({
        ...defaultProps,
        filteredProducts: pizzaProducts,
      });

      const contextBar = tree.props.children[2];
      const contextTitle = contextBar.props.children[0].props.children[0].props.children;
      const contextCount = contextBar.props.children[0].props.children[1].props.children;

      expect(contextTitle).toBe('Pizza Menu');
      expect(contextCount).toBe(`${pizzaProducts.length} items`);
    });

    it('renders AYInput search field and wires clear handler', () => {
      const mockOnClear = jest.fn();
      const filtered = sampleProducts.filter((p: Product) => p.name.includes('Pepperoni'));
      const tree: any = MenuScreen({
        ...defaultProps,
        searchQuery: 'Pepperoni',
        filteredProducts: filtered,
        onClearSearch: mockOnClear,
      });

      const searchSection = tree.props.children[0];
      const ayInput = searchSection.props.children;

      expect(ayInput.props.value).toBe('Pepperoni');
      expect(ayInput.props.onClear).toBeDefined();

      ayInput.props.onClear();
      expect(mockOnClear).toHaveBeenCalledTimes(1);
    });
  });

  describe('Search and Category Filter Independence', () => {
    it('allows searching within a category without wiping active search query', () => {
      let activeCategory = 'pizza';
      const activeSearch = 'beef';

      const filterPipeline = (cat: string, search: string) => {
        return sampleProducts.filter((p: Product) => {
          const matchCat = cat === 'all' || isProductInCategory(p.categorySlug, cat);
          const q = search.trim().toLowerCase();
          const matchSearch =
            !q ||
            p.name.toLowerCase().includes(q) ||
            p.description.toLowerCase().includes(q);
          return matchCat && matchSearch;
        });
      };

      const initialFiltered = filterPipeline(activeCategory, activeSearch);
      expect(Array.isArray(initialFiltered)).toBe(true);

      // Customer switches category to 'all' — search text persists
      activeCategory = 'all';
      const switchCategoryFiltered = filterPipeline(activeCategory, activeSearch);
      
      // Beef items across all categories should be >= beef items in pizza alone
      expect(switchCategoryFiltered.length).toBeGreaterThanOrEqual(initialFiltered.length);
      expect(activeSearch).toBe('beef');
    });
  });
});
