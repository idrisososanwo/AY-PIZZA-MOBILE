import React from 'react';
import { ProductCard, getCulinaryBadge } from '../components/ProductCard';
import { SEEDED_PRODUCTS } from '../domains/catalog/catalog-repository';
import { Product } from '../types/catalog';

describe('Phase 3.2: Product Card & Item Listing Redesign', () => {
  const samplePizza = SEEDED_PRODUCTS.find((p) => p.name === 'Cheese Pepperoni Pizza')!;
  const sampleShake = SEEDED_PRODUCTS.find((p) => p.name === 'Milkshake')!;
  const longNamePizza = SEEDED_PRODUCTS.find((p) => p.name === 'Chicken and Mushroom Pizza')!;
  const spicyPizza = SEEDED_PRODUCTS.find((p) => p.name === 'Chicken Tikka Pizza')!;

  describe('1. Product Card Rendering', () => {
    it('renders authentic product image, title, stock indicator, price, and action button', () => {
      const onCardPress = jest.fn();
      const onActionPress = jest.fn();

      const tree: any = ProductCard({
        product: samplePizza,
        onPress: onCardPress,
        onPressCustomize: onActionPress,
      });

      expect(tree).toBeDefined();
      expect(tree.props.testID).toBe(`product-card-${samplePizza.id}`);

      // Inspect AYCard structure
      const cardHeader = tree.props.children;
      expect(cardHeader).toBeDefined();
      const [imageContainer, headerInfo] = cardHeader.props.children;

      // Image container
      expect(imageContainer).toBeDefined();
      const image = imageContainer.props.children[0];
      expect(image.props.resizeMode).toBe('cover');
      expect(image.props.source).toBeDefined();

      // Header info children: [titleContainer, description, cardFooter]
      expect(headerInfo).toBeDefined();
      const [titleContainer, description, cardFooter] = headerInfo.props.children;

      const [productName, stockRow] = titleContainer.props.children;
      expect(productName.props.children).toBe('Cheese Pepperoni Pizza');
      expect(stockRow).toBeDefined();
      expect(description.props.children).toBe(samplePizza.description);
      expect(cardFooter).toBeDefined();
    });
  });

  describe('2. Long Product Names Horizontal Space & 2-Line Wrapping', () => {
    it('allows long product names to wrap up to 2 lines without horizontal competition', () => {
      const tree: any = ProductCard({
        product: longNamePizza,
        onPress: jest.fn(),
        onPressCustomize: jest.fn(),
      });

      const cardHeader = tree.props.children;
      const [, headerInfo] = cardHeader.props.children;
      const [titleContainer] = headerInfo.props.children;
      const [productName, stockRow] = titleContainer.props.children;

      // Product name is rendered as its own element with 2-line wrapping
      expect(productName.props.children).toBe('Chicken and Mushroom Pizza');
      expect(productName.props.numberOfLines).toBe(2);
      expect(productName.props.ellipsizeMode).toBe('tail');

      // Stock indicator is rendered on a separate row below, not sharing horizontal width
      expect(stockRow).toBeDefined();
      const stockBadge = stockRow.props.children;
      expect(stockBadge.props.label).toBe('In Stock');
    });
  });

  describe('3. Product Descriptions Presentation', () => {
    it('renders single-line product description with 1-line truncation on narrow screens', () => {
      const tree: any = ProductCard({
        product: samplePizza,
        onPress: jest.fn(),
        onPressCustomize: jest.fn(),
      });

      const cardHeader = tree.props.children;
      const [, headerInfo] = cardHeader.props.children;
      const [, description] = headerInfo.props.children;

      expect(description.props.numberOfLines).toBe(1);
      expect(description.props.ellipsizeMode).toBe('tail');
      expect(description.props.children).toBe(samplePizza.description);
    });
  });

  describe('4. Pricing & Action Alignment in Card Footer', () => {
    it('displays "From" prefix for customizable products with sizes/groups', () => {
      const tree: any = ProductCard({
        product: samplePizza,
        onPress: jest.fn(),
        onPressCustomize: jest.fn(),
      });

      const cardHeader = tree.props.children;
      const [, headerInfo] = cardHeader.props.children;
      const [, , cardFooter] = headerInfo.props.children;
      const [priceContainer, actionButton] = cardFooter.props.children;

      // Price container has "From" label and price value
      const [fromLabel, priceValue] = priceContainer.props.children;
      expect(fromLabel).toBeDefined();
      expect(fromLabel.props.children).toBe('From');
      expect(priceValue.props.children).toContain(`₦${samplePizza.basePrice.toLocaleString()}`);

      // Action button
      expect(actionButton.props.title).toBe('Customize');
      expect(actionButton.props.variant).toBe('primary');
    });

    it('displays direct price without "From" prefix for non-customizable products', () => {
      const simpleProduct: Product = {
        ...sampleShake,
        sizes: [],
        customizationGroups: [],
      };

      const tree: any = ProductCard({
        product: simpleProduct,
        onPress: jest.fn(),
        onPressCustomize: jest.fn(),
      });

      const cardHeader = tree.props.children;
      const [, headerInfo] = cardHeader.props.children;
      const [, , cardFooter] = headerInfo.props.children;
      const [priceContainer, actionButton] = cardFooter.props.children;

      const [fromLabel, priceValue] = priceContainer.props.children;
      expect(fromLabel).toBeFalsy();
      expect(priceValue.props.children).toContain(`₦${simpleProduct.basePrice.toLocaleString()}`);

      expect(actionButton.props.title).toBe('+ Add');
      expect(actionButton.props.variant).toBe('gold');
    });
  });

  describe('5. Stock States: Available vs Unavailable Handling', () => {
    it('renders available product with in-stock badge, enabled CTA, and normal opacity', () => {
      const tree: any = ProductCard({
        product: samplePizza,
        onPress: jest.fn(),
        onPressCustomize: jest.fn(),
      });

      // Normal card style
      const cardStyle = Array.isArray(tree.props.style)
        ? Object.assign({}, ...tree.props.style)
        : tree.props.style;
      expect(cardStyle.opacity).toBeUndefined();

      // In stock badge
      const cardHeader = tree.props.children;
      const [imageContainer, headerInfo] = cardHeader.props.children;
      const [titleContainer] = headerInfo.props.children;
      const [, stockRow] = titleContainer.props.children;
      const stockBadge = stockRow.props.children;

      expect(stockBadge.props.label).toBe('In Stock');
      expect(stockBadge.props.variant).toBe('stock');

      // Unavailable overlay on image should NOT be present
      const overlay = imageContainer.props.children[1];
      expect(overlay).toBeFalsy();

      // CTA button enabled
      const [, , cardFooter] = headerInfo.props.children;
      const [, actionButton] = cardFooter.props.children;
      expect(actionButton.props.disabled).toBe(false);
    });

    it('renders unavailable product with out-of-stock badge, muted card, image overlay, and disabled CTA', () => {
      const unavailablePizza: Product = {
        ...samplePizza,
        isAvailable: false,
      };

      const tree: any = ProductCard({
        product: unavailablePizza,
        onPress: jest.fn(),
        onPressCustomize: jest.fn(),
      });

      // Muted card opacity
      const cardStyle = Array.isArray(tree.props.style)
        ? Object.assign({}, ...tree.props.style)
        : tree.props.style;
      expect(cardStyle.opacity).toBe(0.65);

      // Unavailable overlay on image
      const cardHeader = tree.props.children;
      const [imageContainer, headerInfo] = cardHeader.props.children;
      const overlay = imageContainer.props.children[1];
      expect(overlay).toBeDefined();
      expect(overlay.props.children.props.children).toBe('Unavailable');

      // Out of Stock badge
      const [titleContainer] = headerInfo.props.children;
      const [, stockRow] = titleContainer.props.children;
      const stockBadge = stockRow.props.children;
      expect(stockBadge.props.label).toBe('Out of Stock');
      expect(stockBadge.props.variant).toBe('outOfStock');

      // CTA button disabled with Unavailable label
      const [, , cardFooter] = headerInfo.props.children;
      const [, actionButton] = cardFooter.props.children;
      expect(actionButton.props.disabled).toBe(true);
      expect(actionButton.props.title).toBe('Unavailable');
    });
  });

  describe('6. Interactions: Card Preview & Action Handling', () => {
    it('fires onPress with product when card body is pressed', () => {
      const onCardPress = jest.fn();
      const tree: any = ProductCard({
        product: samplePizza,
        onPress: onCardPress,
        onPressCustomize: jest.fn(),
      });

      tree.props.onPress();
      expect(onCardPress).toHaveBeenCalledTimes(1);
      expect(onCardPress).toHaveBeenCalledWith(samplePizza);
    });

    it('fires onPressCustomize with product when action button is pressed, stopping propagation', () => {
      const onCardPress = jest.fn();
      const onActionPress = jest.fn();
      const mockStopPropagation = jest.fn();

      const tree: any = ProductCard({
        product: samplePizza,
        onPress: onCardPress,
        onPressCustomize: onActionPress,
      });

      const cardHeader = tree.props.children;
      const [, headerInfo] = cardHeader.props.children;
      const [, , cardFooter] = headerInfo.props.children;
      const [, actionButton] = cardFooter.props.children;

      actionButton.props.onPress({ stopPropagation: mockStopPropagation });

      expect(mockStopPropagation).toHaveBeenCalledTimes(1);
      expect(onActionPress).toHaveBeenCalledTimes(1);
      expect(onActionPress).toHaveBeenCalledWith(samplePizza);
      // Card press must not fire
      expect(onCardPress).not.toHaveBeenCalled();
    });

    it('prevents onPressCustomize from firing when product is unavailable', () => {
      const onActionPress = jest.fn();
      const unavailablePizza: Product = {
        ...samplePizza,
        isAvailable: false,
      };

      const tree: any = ProductCard({
        product: unavailablePizza,
        onPress: jest.fn(),
        onPressCustomize: onActionPress,
      });

      const cardHeader = tree.props.children;
      const [, headerInfo] = cardHeader.props.children;
      const [, , cardFooter] = headerInfo.props.children;
      const [, actionButton] = cardFooter.props.children;

      // Disabled button action call is guarded
      actionButton.props.onPress({ stopPropagation: jest.fn() });
      expect(onActionPress).not.toHaveBeenCalled();
    });
  });

  describe('7. Accessibility, Touch Targets & Culinary Badges', () => {
    it('sets proper accessibility attributes on card and action button', () => {
      const tree: any = ProductCard({
        product: samplePizza,
        onPress: jest.fn(),
        onPressCustomize: jest.fn(),
      });

      expect(tree.props.accessible).toBe(true);
      expect(tree.props.accessibilityRole).toBe('button');
      expect(tree.props.accessibilityLabel).toContain(samplePizza.name);
      expect(tree.props.accessibilityLabel).toContain('In stock');

      const cardHeader = tree.props.children;
      const [, headerInfo] = cardHeader.props.children;
      const [, , cardFooter] = headerInfo.props.children;
      const [, actionButton] = cardFooter.props.children;

      expect(actionButton.props.hitSlop).toEqual({ top: 6, bottom: 6, left: 6, right: 6 });
    });

    it('displays culinary badge on spicy, vegetarian, and dairy items', () => {
      expect(getCulinaryBadge(spicyPizza)).toEqual({ label: 'Spicy', icon: '🌶️' });
      expect(getCulinaryBadge(sampleShake)).toEqual({ label: 'Real Dairy', icon: '🍨' });

      const tree: any = ProductCard({
        product: spicyPizza,
        onPress: jest.fn(),
        onPressCustomize: jest.fn(),
      });

      const cardHeader = tree.props.children;
      const [imageContainer] = cardHeader.props.children;
      const culinaryBadge = imageContainer.props.children[2]; // [image, overlay(falsy), culinaryBadge]

      expect(culinaryBadge).toBeDefined();
      expect(culinaryBadge.props.label).toBe('Spicy');
      expect(culinaryBadge.props.icon).toBe('🌶️');
    });

    it('enforces Phase 2 Stitch 2-column 4:3 card layout tokens and preserves optional row variant geometry', () => {
      // 1. Default 2-column 4:3 grid card
      const gridTree: any = ProductCard({
        product: samplePizza,
        onPress: jest.fn(),
        onPressCustomize: jest.fn(),
      });

      const gridCardStyles = [gridTree.props.style].flat(Infinity).filter(Boolean);
      const flattenedGridCard = Object.assign({}, ...gridCardStyles);
      expect(flattenedGridCard.padding).toBe(0);
      expect(flattenedGridCard.backgroundColor).toBe('#FFFBF2');
      expect(flattenedGridCard.borderColor).toBe('#D3C3C0');

      const gridHeader = gridTree.props.children;
      const [gridImageContainer, gridHeaderInfo] = gridHeader.props.children;
      const flattenedGridImg = Object.assign(
        {},
        ...[gridImageContainer.props.style].flat(Infinity).filter(Boolean)
      );
      expect(flattenedGridImg.width).toBe('100%');
      expect(flattenedGridImg.aspectRatio).toBe(4 / 3);

      const flattenedGridInfo = Object.assign(
        {},
        ...[gridHeaderInfo.props.style].flat(Infinity).filter(Boolean)
      );
      expect(flattenedGridInfo.padding).toBe(10);

      // 2. Preserved optional row variant dimensions
      const rowTree: any = ProductCard({
        product: samplePizza,
        variant: 'row',
        onPress: jest.fn(),
        onPressCustomize: jest.fn(),
      });
      const flattenedRowCard = Object.assign(
        {},
        ...[rowTree.props.style].flat(Infinity).filter(Boolean)
      );
      expect(flattenedRowCard.padding).toBe(12);
      const [rowImageContainer, rowHeaderInfo] = rowTree.props.children.props.children;
      const flattenedRowImg = Object.assign(
        {},
        ...[rowImageContainer.props.style].flat(Infinity).filter(Boolean)
      );
      expect(flattenedRowImg.width).toBe(88);
      expect(flattenedRowImg.height).toBe(88);
      expect(flattenedRowImg.marginRight).toBe(12);
      const flattenedRowInfo = Object.assign(
        {},
        ...[rowHeaderInfo.props.style].flat(Infinity).filter(Boolean)
      );
      expect(flattenedRowInfo.minHeight).toBe(88);
    });
  });
});
