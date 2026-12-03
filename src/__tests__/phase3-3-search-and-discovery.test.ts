import {
  getProductSearchableText,
  matchProductSearch,
  filterProducts,
  AUTHENTIC_DISCOVERY_SHORTCUTS,
} from '../utils/productSearch';
import { SEEDED_PRODUCTS, SEEDED_CATEGORIES } from '../domains/catalog/catalog-repository';
import { MenuScreen, MenuScreenProps } from '../components/MenuScreen';
import { Product } from '../types/catalog';

describe('Phase 3.3: Search & Product Discovery Polish', () => {
  const allProducts: Product[] = SEEDED_PRODUCTS;

  describe('1. Expanded Keyword Matching', () => {
    it('matches products by authentic category synonyms and common food terms', () => {
      // "pie" / "crust" matches pizzas
      const crustMatches = allProducts.filter((p) => matchProductSearch(p, 'crust'));
      expect(crustMatches.length).toBeGreaterThanOrEqual(13);

      // "shakes" matches milkshakes
      const shakeMatches = allProducts.filter((p) => matchProductSearch(p, 'shake'));
      expect(shakeMatches.some((p) => p.name === 'Milkshake')).toBe(true);

      // "wings" / "snack" matches fast food items
      const wingsMatches = allProducts.filter((p) => matchProductSearch(p, 'wings'));
      expect(wingsMatches.length).toBeGreaterThan(0);
    });

    it('matches products by available sizes in product metadata', () => {
      // Pizzas define Queen / King / Large sizes
      const kingMatches = allProducts.filter((p) => matchProductSearch(p, 'king'));
      expect(kingMatches.length).toBeGreaterThan(0);
      expect(kingMatches.every((p) => p.categorySlug === 'pizza')).toBe(true);
    });

    it('matches products by customization options and toppings', () => {
      // Products with extra cheese or specific toppings
      const extraCheeseMatches = allProducts.filter((p) => matchProductSearch(p, 'extra cheese'));
      expect(extraCheeseMatches.length).toBeGreaterThan(0);

      // Products with beef options
      const beefMatches = allProducts.filter((p) => matchProductSearch(p, 'beef'));
      expect(beefMatches.some((p) => p.name === 'BBQ Beef Pizza')).toBe(true);
    });

    it('matches products by dietary and culinary badge keywords (Spicy, Vegetarian, Dairy)', () => {
      // Spicy items
      const spicyMatches = allProducts.filter((p) => matchProductSearch(p, 'spicy'));
      expect(spicyMatches.some((p) => p.name === 'Chicken Tikka Pizza')).toBe(true);
      expect(spicyMatches.some((p) => p.name === 'Sweet Chili Chicken Pizza')).toBe(true);

      // Vegetarian items
      const veggieMatches = allProducts.filter((p) => matchProductSearch(p, 'vegetarian'));
      expect(veggieMatches.some((p) => p.name === 'Veggie Deluxe Pizza')).toBe(true);
      expect(veggieMatches.some((p) => p.name === 'Margherita Pizza')).toBe(true);

      // Dairy items
      const dairyMatches = allProducts.filter((p) => matchProductSearch(p, 'dairy'));
      expect(dairyMatches.some((p) => p.name === 'Milkshake')).toBe(true);
      expect(dairyMatches.some((p) => p.name === 'Ice Cream Cup')).toBe(true);
    });

    it('matches products by availability keywords (in stock / available)', () => {
      const inStockMatches = allProducts.filter((p) => matchProductSearch(p, 'in stock'));
      const actualInStock = allProducts.filter((p) => p.isAvailable);
      expect(inStockMatches.length).toBe(actualInStock.length);
    });
  });

  describe('2. Partial-Word, Multi-Token & Case-Insensitive Matching', () => {
    it('supports partial-word matching on names, descriptions, and toppings', () => {
      // "pepp" matches "Cheese Pepperoni Pizza"
      const peppMatches = allProducts.filter((p) => matchProductSearch(p, 'pepp'));
      expect(peppMatches.some((p) => p.name === 'Cheese Pepperoni Pizza')).toBe(true);

      // "mush" matches "Chicken and Mushroom Pizza"
      const mushMatches = allProducts.filter((p) => matchProductSearch(p, 'mush'));
      expect(mushMatches.some((p) => p.name === 'Chicken and Mushroom Pizza')).toBe(true);

      // "chick" matches chicken pizzas
      const chickMatches = allProducts.filter((p) => matchProductSearch(p, 'chick'));
      expect(chickMatches.some((p) => p.name.includes('Chicken'))).toBe(true);
    });

    it('supports multi-token queries regardless of word order (conjunction matching)', () => {
      const results1 = allProducts.filter((p) => matchProductSearch(p, 'chicken bbq'));
      const results2 = allProducts.filter((p) => matchProductSearch(p, 'bbq chicken'));

      expect(results1.length).toBe(results2.length);
      expect(results1.some((p) => p.name === 'BBQ Chicken Pizza')).toBe(true);
    });

    it('handles uppercase, lowercase, and mixed-case queries identically', () => {
      const lower = allProducts.filter((p) => matchProductSearch(p, 'pepperoni'));
      const upper = allProducts.filter((p) => matchProductSearch(p, 'PEPPERONI'));
      const mixed = allProducts.filter((p) => matchProductSearch(p, 'PePpErOnI'));

      expect(lower.length).toBe(upper.length);
      expect(lower.length).toBe(mixed.length);
      expect(lower.length).toBeGreaterThan(0);
    });
  });

  describe('3. Whitespace & Empty Query Robustness', () => {
    it('treats empty query or whitespace-only queries as matching all products', () => {
      expect(allProducts.filter((p) => matchProductSearch(p, '')).length).toBe(allProducts.length);
      expect(allProducts.filter((p) => matchProductSearch(p, '   ')).length).toBe(allProducts.length);
      expect(allProducts.filter((p) => matchProductSearch(p, '\t\n  ')).length).toBe(allProducts.length);
    });

    it('trims leading, trailing, and internal redundant whitespace', () => {
      const clean = allProducts.filter((p) => matchProductSearch(p, 'tikka'));
      const padded = allProducts.filter((p) => matchProductSearch(p, '   tikka   '));
      const multiSpace = allProducts.filter((p) => matchProductSearch(p, 'chicken   tikka'));

      expect(padded.length).toBe(clean.length);
      expect(multiSpace.some((p) => p.name === 'Chicken Tikka Pizza')).toBe(true);
    });
  });

  describe('4. Category & Search Intersections (Filter Independence)', () => {
    it('evaluates logical intersection of category and search query correctly', () => {
      // Searching "chicken" in "pizza" category returns only chicken pizzas
      const pizzaChicken = filterProducts(allProducts, 'pizza', 'chicken');
      expect(pizzaChicken.length).toBeGreaterThan(0);
      expect(pizzaChicken.every((p) => p.categorySlug === 'pizza')).toBe(true);

      // Searching "chicken" in "all" category returns chicken pizzas AND fast food items
      const allChicken = filterProducts(allProducts, 'all', 'chicken');
      expect(allChicken.length).toBeGreaterThanOrEqual(pizzaChicken.length);
    });

    it('switching category with active search maintains search criteria without clearing', () => {
      let activeCategory = 'pizza';
      const activeQuery = 'spicy';

      const initialResults = filterProducts(allProducts, activeCategory, activeQuery);
      expect(initialResults.length).toBeGreaterThan(0);

      // Switch to 'all' — search remains 'spicy'
      activeCategory = 'all';
      const broadenedResults = filterProducts(allProducts, activeCategory, activeQuery);
      expect(broadenedResults.length).toBeGreaterThanOrEqual(initialResults.length);
    });
  });

  describe('5. Empty Results Recovery & Authentic Discovery Shortcuts', () => {
    it('returns empty array when search query matches no products in catalog', () => {
      const noMatch = filterProducts(allProducts, 'all', 'xyz999nonexistentitem');
      expect(noMatch).toEqual([]);
    });

    it('provides authentic discovery shortcuts with valid categories and search tags', () => {
      expect(AUTHENTIC_DISCOVERY_SHORTCUTS.length).toBe(5);

      AUTHENTIC_DISCOVERY_SHORTCUTS.forEach((shortcut) => {
        expect(shortcut.label).toBeDefined();
        expect(shortcut.icon).toBeDefined();
        expect(shortcut.accessibilityLabel).toBeDefined();

        if (shortcut.categorySlug) {
          const catMatches = allProducts.filter((p) => p.categorySlug === shortcut.categorySlug);
          expect(catMatches.length).toBeGreaterThan(0);
        } else if (shortcut.query) {
          const queryMatches = allProducts.filter((p) => matchProductSearch(p, shortcut.query!));
          expect(queryMatches.length).toBeGreaterThan(0);
        }
      });
    });

    it('renders empty state with icon, title, subtitle, reset button, and discovery shortcuts', () => {
      const onClearSearch = jest.fn();
      const onSelectCategory = jest.fn();
      const onChangeSearchQuery = jest.fn();

      const defaultProps: MenuScreenProps = {
        categories: SEEDED_CATEGORIES,
        products: allProducts,
        filteredProducts: [],
        selectedCategorySlug: 'all',
        searchQuery: 'NonExistentDish',
        loading: false,
        cartItemCount: 0,
        onSelectCategory,
        onChangeSearchQuery,
        onClearSearch,
        onOpenProductDetail: jest.fn(),
        onOpenCustomizer: jest.fn(),
      };

      const tree: any = MenuScreen(defaultProps);

      // Child 3 is emptyContainer
      const emptyView = tree.props.children[3];
      expect(emptyView).toBeDefined();

      const [emptyIcon, emptyTitle, emptySubtitle, resetBtn, discoverySection] = emptyView.props.children;

      expect(emptyIcon).toBeDefined();
      expect(emptyTitle.props.children).toBe('No matching items');
      expect(emptySubtitle.props.children).toContain('NonExistentDish');

      // Reset button resets search and switches to all menu
      expect(resetBtn.props.accessibilityLabel).toBe('View All Menu items');
      resetBtn.props.onPress();
      expect(onClearSearch).toHaveBeenCalledTimes(1);
      expect(onSelectCategory).toHaveBeenCalledWith('all');

      // Discovery section renders authentic shortcuts
      expect(discoverySection).toBeDefined();
      const [discoveryTitle, discoveryGrid] = discoverySection.props.children;
      expect(discoveryTitle.props.children).toBe('Popular Categories & Filters:');

      const chips = discoveryGrid.props.children;
      expect(chips.length).toBe(AUTHENTIC_DISCOVERY_SHORTCUTS.length);

      // Pressing a query-based discovery shortcut calls onChangeSearchQuery
      const spicyChip = chips.find((c: any) => c.key === 'spicy');
      spicyChip.props.onPress();
      expect(onChangeSearchQuery).toHaveBeenCalledWith('Spicy');

      // Pressing a category-based discovery shortcut clears search and calls onSelectCategory
      const pizzaChip = chips.find((c: any) => c.key === 'pizza');
      pizzaChip.props.onPress();
      expect(onClearSearch).toHaveBeenCalledTimes(2);
      expect(onSelectCategory).toHaveBeenCalledWith('pizza');
    });
  });
});
