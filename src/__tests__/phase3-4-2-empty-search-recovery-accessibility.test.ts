import { MenuScreen, MenuScreenProps } from '../components/MenuScreen';
import { SEEDED_PRODUCTS, SEEDED_CATEGORIES } from '../domains/catalog/catalog-repository';
import { AUTHENTIC_DISCOVERY_SHORTCUTS, matchProductSearch } from '../utils/productSearch';
import { Product } from '../types/catalog';

describe('Phase 3.4.2: Empty-Search Recovery Accessibility & Keyboard Scrollability', () => {
  const allProducts: Product[] = SEEDED_PRODUCTS;

  const createDefaultProps = (overrides?: Partial<MenuScreenProps>): MenuScreenProps => ({
    categories: SEEDED_CATEGORIES,
    products: allProducts,
    filteredProducts: [],
    selectedCategorySlug: 'all',
    searchQuery: 'NonExistentDishXYZ',
    loading: false,
    cartItemCount: 0,
    onSelectCategory: jest.fn(),
    onChangeSearchQuery: jest.fn(),
    onClearSearch: jest.fn(),
    onOpenProductDetail: jest.fn(),
    onOpenCustomizer: jest.fn(),
    ...overrides,
  });

  describe('1. Scrollable Container & Keyboard Handling Architecture', () => {
    it('renders a vertical ScrollView as Child 3 when filteredProducts is empty', () => {
      const props = createDefaultProps();
      const tree: any = MenuScreen(props);

      expect(tree.props.children.length).toBe(4);
      const emptyScrollView = tree.props.children[3];
      expect(emptyScrollView).toBeDefined();

      // Verified as ScrollView with flex: 1
      expect(emptyScrollView.props.showsVerticalScrollIndicator).toBe(false);
      expect(emptyScrollView.props.style).toEqual(expect.objectContaining({ flex: 1 }));
    });

    it('configures keyboardShouldPersistTaps="handled" to allow immediate tap interactions during active typing', () => {
      const props = createDefaultProps();
      const tree: any = MenuScreen(props);
      const emptyScrollView = tree.props.children[3];

      expect(emptyScrollView.props.keyboardShouldPersistTaps).toBe('handled');
    });

    it('configures keyboardDismissMode="on-drag" enabling natural keyboard dismissal via touch scrolling', () => {
      const props = createDefaultProps();
      const tree: any = MenuScreen(props);
      const emptyScrollView = tree.props.children[3];

      expect(emptyScrollView.props.keyboardDismissMode).toBe('on-drag');
    });

    it('adjusts content container bottom padding to 110dp when cart items exist to clear floating cart bar', () => {
      const propsWithCart = createDefaultProps({ cartItemCount: 3 });
      const tree: any = MenuScreen(propsWithCart);
      const emptyScrollView = tree.props.children[3];

      const stylesArray = emptyScrollView.props.contentContainerStyle;
      expect(Array.isArray(stylesArray)).toBe(true);

      const cartPaddingStyle = stylesArray.find(
        (s: any) => s && typeof s === 'object' && s.paddingBottom === 110
      );
      expect(cartPaddingStyle).toBeDefined();
    });
  });

  describe('2. Empty State Hierarchy Preservation', () => {
    it('preserves the 5-element child array in emptyScrollView for backward compatibility with previous suites', () => {
      const props = createDefaultProps();
      const tree: any = MenuScreen(props);
      const emptyScrollView = tree.props.children[3];

      expect(emptyScrollView.props.children.length).toBe(5);
      const [emptyIcon, emptyTitle, emptySubtitle, resetBtn, discoverySection] = emptyScrollView.props.children;

      expect(emptyIcon).toBeDefined();
      expect(emptyTitle.props.children).toBe('No matching items');
      expect(emptySubtitle.props.children).toContain('NonExistentDishXYZ');
      expect(resetBtn).toBeDefined();
      expect(discoverySection).toBeDefined();
    });

    it('wires reset button to clear search and select "all" category', () => {
      const onClearSearch = jest.fn();
      const onSelectCategory = jest.fn();
      const props = createDefaultProps({ onClearSearch, onSelectCategory });
      const tree: any = MenuScreen(props);
      const emptyScrollView = tree.props.children[3];
      const resetBtn = emptyScrollView.props.children[3];

      expect(resetBtn.props.accessible).toBe(true);
      expect(resetBtn.props.accessibilityRole).toBe('button');
      expect(resetBtn.props.accessibilityLabel).toBe('View All Menu items');

      resetBtn.props.onPress();
      expect(onClearSearch).toHaveBeenCalledTimes(1);
      expect(onSelectCategory).toHaveBeenCalledWith('all');
    });
  });

  describe('3. Discovery Shortcut Chips Execution & Catalog Validation', () => {
    it('renders all 5 authentic discovery shortcut chips inside the scrollable container', () => {
      const props = createDefaultProps();
      const tree: any = MenuScreen(props);
      const emptyScrollView = tree.props.children[3];
      const discoverySection = emptyScrollView.props.children[4];

      const [discoveryTitle, discoveryGrid] = discoverySection.props.children;
      expect(discoveryTitle.props.children).toBe('Popular Categories & Filters:');

      const chips = discoveryGrid.props.children;
      expect(chips.length).toBe(5);

      const labels = chips.map((c: any) => c.props.children[1].props.children);
      expect(labels).toEqual([
        'All Pizzas',
        'Spicy Favorites',
        'Vegetarian',
        'Desserts & Shakes',
        'Cold Drinks',
      ]);
    });

    it('verifies "All Pizzas" chip clears search and navigates to pizza category matching real products', () => {
      const onClearSearch = jest.fn();
      const onSelectCategory = jest.fn();
      const props = createDefaultProps({ onClearSearch, onSelectCategory });
      const tree: any = MenuScreen(props);
      const chips = tree.props.children[3].props.children[4].props.children[1].props.children;

      const pizzaChip = chips.find((c: any) => c.key === 'pizza');
      pizzaChip.props.onPress();

      expect(onClearSearch).toHaveBeenCalledTimes(1);
      expect(onSelectCategory).toHaveBeenCalledWith('pizza');

      const pizzaProducts = allProducts.filter((p) => p.categorySlug === 'pizza');
      expect(pizzaProducts.length).toBeGreaterThanOrEqual(13);
    });

    it('verifies "Spicy Favorites" chip updates search query and matches authentic spicy items', () => {
      const onChangeSearchQuery = jest.fn();
      const props = createDefaultProps({ onChangeSearchQuery });
      const tree: any = MenuScreen(props);
      const chips = tree.props.children[3].props.children[4].props.children[1].props.children;

      const spicyChip = chips.find((c: any) => c.key === 'spicy');
      spicyChip.props.onPress();

      expect(onChangeSearchQuery).toHaveBeenCalledWith('Spicy');

      const spicyMatches = allProducts.filter((p) => matchProductSearch(p, 'Spicy'));
      expect(spicyMatches.length).toBeGreaterThan(0);
      expect(spicyMatches.some((p) => p.name === 'Chicken Tikka Pizza')).toBe(true);
    });

    it('verifies "Vegetarian" chip updates search query and matches authentic vegetarian items', () => {
      const onChangeSearchQuery = jest.fn();
      const props = createDefaultProps({ onChangeSearchQuery });
      const tree: any = MenuScreen(props);
      const chips = tree.props.children[3].props.children[4].props.children[1].props.children;

      const veggieChip = chips.find((c: any) => c.key === 'veggie');
      veggieChip.props.onPress();

      expect(onChangeSearchQuery).toHaveBeenCalledWith('Veggie');

      const veggieMatches = allProducts.filter((p) => matchProductSearch(p, 'Veggie'));
      expect(veggieMatches.length).toBeGreaterThan(0);
      expect(veggieMatches.some((p) => p.name === 'Veggie Deluxe Pizza')).toBe(true);
    });

    it('verifies "Desserts & Shakes" chip clears search and navigates to icecream category', () => {
      const onClearSearch = jest.fn();
      const onSelectCategory = jest.fn();
      const props = createDefaultProps({ onClearSearch, onSelectCategory });
      const tree: any = MenuScreen(props);
      const chips = tree.props.children[3].props.children[4].props.children[1].props.children;

      const dessertChip = chips.find((c: any) => c.key === 'dessert');
      dessertChip.props.onPress();

      expect(onClearSearch).toHaveBeenCalledTimes(1);
      expect(onSelectCategory).toHaveBeenCalledWith('icecream');

      const dessertProducts = allProducts.filter((p) => p.categorySlug === 'icecream');
      expect(dessertProducts.length).toBeGreaterThan(0);
    });

    it('verifies "Cold Drinks" chip clears search and navigates to drinks category', () => {
      const onClearSearch = jest.fn();
      const onSelectCategory = jest.fn();
      const props = createDefaultProps({ onClearSearch, onSelectCategory });
      const tree: any = MenuScreen(props);
      const chips = tree.props.children[3].props.children[4].props.children[1].props.children;

      const drinksChip = chips.find((c: any) => c.key === 'drinks');
      drinksChip.props.onPress();

      expect(onClearSearch).toHaveBeenCalledTimes(1);
      expect(onSelectCategory).toHaveBeenCalledWith('drinks');

      const drinkProducts = allProducts.filter((p) => p.categorySlug === 'drinks');
      expect(drinkProducts.length).toBeGreaterThan(0);
    });
  });

  describe('4. Mutual Exclusion & Zero Nested Scroll Views', () => {
    function findFirstProductCard(node: any): any {
      if (!node) return null;
      if (Array.isArray(node)) {
        for (const child of node) {
          const found = findFirstProductCard(child);
          if (found) return found;
        }
        return null;
      }
      if (node.props?.product) return node;
      if (node.props?.children) return findFirstProductCard(node.props.children);
      return null;
    }

    it('renders standard catalog product scroll when filteredProducts has items', () => {
      const propsWithItems = createDefaultProps({ filteredProducts: allProducts });
      const tree: any = MenuScreen(propsWithItems);

      expect(tree.props.children.length).toBe(4);
      const productScroll = tree.props.children[3];

      // productScroll renders ProductCards inside 2-column grid rows, not empty view
      const firstCard = findFirstProductCard(productScroll.props.children);
      expect(firstCard).not.toBeNull();
      expect(firstCard.props.product).toBeDefined();
    });
  });
});
