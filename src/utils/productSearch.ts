import { Product, normalizeCategorySlug, isProductInCategory } from '../types/catalog';
import { getCulinaryBadge } from '../components/ProductCard';

/**
 * Builds an authentic, rich searchable text corpus for a product using
 * its database record, category mapping, sizes, customization options,
 * and culinary badges.
 */
export function getProductSearchableText(product: Product): string {
  const parts: string[] = [
    product.name,
    product.description,
    product.categorySlug,
  ];

  // Category synonyms & common food discovery keywords
  const normCat = normalizeCategorySlug(product.categorySlug);
  if (normCat === 'pizza') {
    parts.push('pizza artisan pizzas crust dough pie');
  } else if (normCat === 'icecream') {
    parts.push('ice cream icecream shake milkshake milkshakes dessert desserts sweet cup dairy soft-serve');
  } else if (normCat === 'fastfood') {
    parts.push('fast food fastfood sides wings chicken burger burgers chips fries snack snacks sides');
  } else if (normCat === 'drinks') {
    parts.push('drinks beverages cold drink soda water beverage juice bottle can');
  }

  // Sizes available on this product
  if (product.sizes && product.sizes.length > 0) {
    for (const size of product.sizes) {
      parts.push(size.name);
    }
  }

  // Customization groups & option names
  if (product.customizationGroups && product.customizationGroups.length > 0) {
    for (const group of product.customizationGroups) {
      parts.push(group.name);
      if (group.options && group.options.length > 0) {
        for (const opt of group.options) {
          parts.push(opt.name);
        }
      }
    }
  }

  // Authentic culinary badge keywords
  const culinary = getCulinaryBadge(product);
  if (culinary) {
    parts.push(culinary.label);
    if (culinary.label === 'Spicy') {
      parts.push('spicy hot chili pepper tikka suya fiery');
    } else if (culinary.label === 'Vegetarian') {
      parts.push('veggie vegetarian plant meatless green healthy');
    } else if (culinary.label === 'Real Dairy') {
      parts.push('dairy milk cream');
    }
  }

  // Availability keywords
  if (product.isAvailable) {
    parts.push('in stock available order ready');
  } else {
    parts.push('out of stock unavailable sold out');
  }

  return parts.join(' ').toLowerCase();
}

/**
 * Matches a product against a search query.
 * Supports:
 * - Empty query / whitespace: returns true (no filtering).
 * - Multi-token conjunction: every token must be found in the searchable corpus.
 * - Partial-word matching: "pepp" -> "pepperoni", "chick" -> "chicken".
 * - Case-insensitive matching.
 */
export function matchProductSearch(product: Product, query: string): boolean {
  if (!query) return true;
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return true;

  const tokens = trimmed.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;

  const corpus = getProductSearchableText(product);

  return tokens.every((token) => corpus.includes(token));
}

export interface FilterProductsOptions {
  inStockOnly?: boolean;
}

/**
 * Filters a product catalog by category, search query, and optional availability filters.
 * Category and search filter operate as an independent intersection (Category AND Search).
 */
export function filterProducts(
  products: Product[],
  categorySlug: string,
  searchQuery: string,
  options?: FilterProductsOptions
): Product[] {
  let result = products;

  // 1. Category filter
  if (normalizeCategorySlug(categorySlug) !== 'all') {
    result = result.filter((p) => isProductInCategory(p.categorySlug, categorySlug));
  }

  // 2. Search query filter
  if (searchQuery && searchQuery.trim().length > 0) {
    result = result.filter((p) => matchProductSearch(p, searchQuery));
  }

  // 3. Optional in-stock filter
  if (options?.inStockOnly) {
    result = result.filter((p) => p.isAvailable);
  }

  return result;
}

export interface DiscoveryShortcut {
  id: string;
  label: string;
  icon: string;
  query?: string;
  categorySlug?: string;
  accessibilityLabel: string;
}

/**
 * Authentic discovery shortcuts backed by actual AY Pizza catalog data.
 */
export const AUTHENTIC_DISCOVERY_SHORTCUTS: DiscoveryShortcut[] = [
  {
    id: 'pizza',
    label: 'All Pizzas',
    icon: '🍕',
    categorySlug: 'pizza',
    accessibilityLabel: 'Explore all artisan pizzas',
  },
  {
    id: 'spicy',
    label: 'Spicy Favorites',
    icon: '🌶️',
    query: 'Spicy',
    accessibilityLabel: 'Search spicy pizza options',
  },
  {
    id: 'veggie',
    label: 'Vegetarian',
    icon: '🌱',
    query: 'Veggie',
    accessibilityLabel: 'Search vegetarian pizzas',
  },
  {
    id: 'dessert',
    label: 'Desserts & Shakes',
    icon: '🍨',
    categorySlug: 'icecream',
    accessibilityLabel: 'Explore ice cream cups and thick milkshakes',
  },
  {
    id: 'drinks',
    label: 'Cold Drinks',
    icon: '🥤',
    categorySlug: 'drinks',
    accessibilityLabel: 'Explore cold beverages and water',
  },
];
