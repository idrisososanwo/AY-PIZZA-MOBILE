import React from 'react';
import { ProductCard } from '../components/ProductCard';
import { AYButton } from '../components/ui/AYButton';
import { AYCard } from '../components/ui/AYCard';
import { AYBadge } from '../components/ui/AYBadge';
import { AYInput } from '../components/ui/AYInput';
import { AYSectionHeader } from '../components/ui/AYSectionHeader';
import { LayoutMetrics, Palette } from '../theme';
import { SEEDED_PRODUCTS } from '../domains/catalog/catalog-repository';
import { Product } from '../types/catalog';

describe('Phase 1.1.2 & 1.1.3 — Accessibility and Interaction Corrections', () => {
  const sampleProduct: Product = SEEDED_PRODUCTS[0]; // Sweet and Sour Pizza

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

  describe('1. Touch Targets & Minimum Visible Heights (>= 44dp)', () => {
    it('ensures AYButton sm size enforces compact visual height (38-42dp) and >=44dp touch target via hitSlop', () => {
      expect(LayoutMetrics.minTouchTarget).toBeGreaterThanOrEqual(44);

      const button = AYButton({
        title: 'Add to Cart',
        size: 'sm',
        onPress: jest.fn(),
      }) as any;

      // Extract styles from the returned TouchableOpacity: [getContainerStyle(), style]
      // getContainerStyle() returns [styles.base, styles.sizeSm, styles.variantPrimary, ...]
      const containerStyles = button.props.style;
      const flatList = containerStyles.flat(Infinity).filter(Boolean);
      const flattenedStyle = Object.assign({}, ...flatList);

      expect(flattenedStyle.minHeight).toBeGreaterThanOrEqual(38);
      const totalTouchTarget = flattenedStyle.minHeight + (button.props.hitSlop?.top || 0) + (button.props.hitSlop?.bottom || 0);
      expect(totalTouchTarget).toBeGreaterThanOrEqual(44);
    });

    it('ensures ProductCard action button meets the 44dp minimum height requirement', () => {
      const card = ProductCard({
        product: sampleProduct,
        onPress: jest.fn(),
        onPressCustomize: jest.fn(),
      }) as any;

      // The card header has cardHeader -> headerInfo -> cardFooter -> AYButton
      const cardHeader = card.props.children;
      const headerInfo = cardHeader.props.children[1];
      const cardFooter = headerInfo.props.children[2];
      const button = cardFooter.props.children[1];

      // AYButton is rendered with size="sm" which has minHeight 38-42dp with hitSlop >= 44dp
      expect(button.props.size).toBe('sm');
      expect(button.props.hitSlop).toEqual({ top: 6, bottom: 6, left: 6, right: 6 });

      // When rendered, the AYButton output itself enforces minHeight >= 38 and total touch target >= 44
      const renderedButton = button.type(button.props);
      const renderedFlatList = renderedButton.props.style.flat(Infinity).filter(Boolean);
      const buttonStyles = Object.assign({}, ...renderedFlatList);
      expect(buttonStyles.minHeight).toBeGreaterThanOrEqual(38);
      const totalTouchTarget = buttonStyles.minHeight + 6 + 6;
      expect(totalTouchTarget).toBeGreaterThanOrEqual(44);
    });

    it('ensures AYSectionHeader action button provides >= 44dp touch target', () => {
      const header = AYSectionHeader({
        title: 'Bestsellers',
        actionText: 'View All →',
        onPressAction: jest.fn(),
      }) as any;

      const actionBtn = header.props.children[1];
      expect(actionBtn).not.toBeNull();
      expect(actionBtn.props.accessible).toBe(true);
      expect(actionBtn.props.accessibilityRole).toBe('button');
      expect(actionBtn.props.accessibilityLabel).toBe('View All');
      expect(actionBtn.props.hitSlop).toEqual({ top: 8, bottom: 8, left: 8, right: 8 });

      const btnStyles = Array.isArray(actionBtn.props.style)
        ? Object.assign({}, ...actionBtn.props.style.filter(Boolean))
        : actionBtn.props.style;
      expect(btnStyles.minHeight).toBeGreaterThanOrEqual(44);
    });
  });

  describe('2. Nested Touchables & Interaction Decoupling', () => {
    it('executes stopPropagation in AYButton before invoking consumer onPress', () => {
      const callOrder: string[] = [];
      const stopPropagationMock = jest.fn(() => {
        callOrder.push('stopPropagation');
      });
      const consumerOnPress = jest.fn(() => {
        callOrder.push('consumerOnPress');
      });

      const button = AYButton({
        title: 'Order Now',
        onPress: consumerOnPress,
      }) as any;

      const mockEvent: any = {
        stopPropagation: stopPropagationMock,
      };

      // Call the internal onPress registered on the returned TouchableOpacity
      button.props.onPress(mockEvent);

      expect(stopPropagationMock).toHaveBeenCalledTimes(1);
      expect(consumerOnPress).toHaveBeenCalledTimes(1);
      expect(callOrder).toEqual(['stopPropagation', 'consumerOnPress']);
    });

    it('prevents consumer props from overriding AYButton internal event interceptor', () => {
      const stopPropagationMock = jest.fn();
      const directOnPress = jest.fn();
      const rogueOnPress = jest.fn();

      // Simulate consumer passing rest props containing an onPress
      const rogueProps: any = {
        testID: 'btn-test',
        onPress: rogueOnPress,
      };

      const button = AYButton({
        title: 'Test Override',
        ...rogueProps,
        onPress: directOnPress,
      }) as any;

      const mockEvent: any = {
        stopPropagation: stopPropagationMock,
      };

      // Ensure that button.props.onPress is the internal interceptor, NOT rogueOnPress
      expect(button.props.onPress).not.toBe(rogueOnPress);

      button.props.onPress(mockEvent);

      expect(stopPropagationMock).toHaveBeenCalledTimes(1);
      expect(directOnPress).toHaveBeenCalledTimes(1);
      expect(rogueOnPress).not.toHaveBeenCalled();
    });

    it('pressing Customize/Add triggers onPressCustomize and DOES NOT trigger parent onPress', () => {
      const onPressCard = jest.fn();
      const onPressCustomize = jest.fn();

      const card = ProductCard({
        product: sampleProduct,
        onPress: onPressCard,
        onPressCustomize: onPressCustomize,
      }) as any;

      // Navigate down to the child AYButton
      const cardHeader = card.props.children;
      const headerInfo = cardHeader.props.children[1];
      const cardFooter = headerInfo.props.children[2];
      const button = cardFooter.props.children[1];

      // Simulate tapping the action button with event stopPropagation
      const stopPropagationMock = jest.fn();
      const mockEvent: any = {
        stopPropagation: stopPropagationMock,
      };

      button.props.onPress(mockEvent);

      // Verify that onPressCustomize was called
      expect(onPressCustomize).toHaveBeenCalledTimes(1);
      expect(onPressCustomize).toHaveBeenCalledWith(sampleProduct);
      expect(stopPropagationMock).toHaveBeenCalledTimes(1);

      // Crucial verification: parent card onPress was NOT called
      expect(onPressCard).not.toHaveBeenCalled();
    });

    it('pressing the card body triggers onPress and DOES NOT trigger onPressCustomize', () => {
      const onPressCard = jest.fn();
      const onPressCustomize = jest.fn();

      const card = ProductCard({
        product: sampleProduct,
        onPress: onPressCard,
        onPressCustomize: onPressCustomize,
      }) as any;

      // Simulate tapping the parent AYCard
      card.props.onPress();

      // Verify that card onPress was called
      expect(onPressCard).toHaveBeenCalledTimes(1);
      expect(onPressCard).toHaveBeenCalledWith(sampleProduct);

      // Crucial verification: child onPressCustomize was NOT called
      expect(onPressCustomize).not.toHaveBeenCalled();
    });
  });

  describe('3. Accessibility Labels and Semantics', () => {
    it('ensures ProductCard provides unified semantic card label for screen readers', () => {
      const card = ProductCard({
        product: sampleProduct,
        onPress: jest.fn(),
        onPressCustomize: jest.fn(),
      }) as any;

      expect(card.props.accessible).toBe(true);
      expect(card.props.accessibilityRole).toBe('button');
      expect(card.props.accessibilityLabel).toContain(sampleProduct.name);
      expect(card.props.accessibilityLabel).toContain('₦');
      expect(card.props.accessibilityLabel).toContain('In stock');
      expect(card.props.accessibilityHint).toBe('Opens product details');
    });

    it('ensures ProductCard action button provides descriptive action label', () => {
      const card = ProductCard({
        product: sampleProduct,
        onPress: jest.fn(),
        onPressCustomize: jest.fn(),
      }) as any;

      const cardHeader = card.props.children;
      const headerInfo = cardHeader.props.children[1];
      const cardFooter = headerInfo.props.children[2];
      const button = cardFooter.props.children[1];

      expect(button.props.accessibilityLabel).toContain(sampleProduct.name);
      expect(button.props.accessibilityHint).toBeDefined();
    });

    it('ensures AYCard supports accessibility properties', () => {
      const card = AYCard({
        children: null,
        onPress: jest.fn(),
        accessibilityLabel: 'Delivery address card',
        accessibilityHint: 'Tap to edit delivery address',
      }) as any;

      expect(card.props.accessible).toBe(true);
      expect(card.props.accessibilityRole).toBe('button');
      expect(card.props.accessibilityLabel).toBe('Delivery address card');
      expect(card.props.accessibilityHint).toBe('Tap to edit delivery address');
    });

    it('ensures AYBadge defaults to accessible=false when purely decorative inside cards', () => {
      const badge = AYBadge({ label: 'Spicy', icon: '🌶️' }) as any;
      expect(badge.props.accessible).toBe(false);
    });

    it('ensures AYBadge respects explicit accessible=true when informational', () => {
      const badge = AYBadge({ label: 'In Stock', accessible: true, accessibilityLabel: 'Item is in stock' }) as any;
      expect(badge.props.accessible).toBe(true);
      expect(badge.props.accessibilityLabel).toBe('Item is in stock');
    });
  });

  describe('4. AYInput Accessibility and Ergonomics', () => {
    it('provides high contrast placeholder color and minHeight of 44dp', () => {
      const input = AYInput({
        placeholder: 'Search for pizza...',
        value: 'Pepperoni',
        onClear: jest.fn(),
      }) as any;

      // Wrapper contains label, inputContainer, and optional error
      const inputContainer = input.props.children[1];
      const textInput = inputContainer.props.children[1];
      const clearBtn = inputContainer.props.children[2];

      expect(textInput.props.placeholderTextColor).toBe(Palette.textSecondary);
      expect(textInput.props.accessible).toBe(true);
      expect(textInput.props.accessibilityLabel).toBe('Search for pizza...');

      expect(clearBtn.props.accessible).toBe(true);
      expect(clearBtn.props.accessibilityRole).toBe('button');
      expect(clearBtn.props.accessibilityLabel).toBe('Clear input');

      // Verify clear button has >= 44dp minWidth and minHeight
      const clearBtnStyle = clearBtn.props.style;
      expect(clearBtnStyle.minHeight).toBeGreaterThanOrEqual(44);
      expect(clearBtnStyle.minWidth).toBeGreaterThanOrEqual(44);

      // Verify inputContainer has minHeight >= 44dp
      const containerStyle = Array.isArray(inputContainer.props.style)
        ? Object.assign({}, ...inputContainer.props.style.filter(Boolean))
        : inputContainer.props.style;
      expect(containerStyle.minHeight).toBeGreaterThanOrEqual(44);
    });

    it('correctly manages internal focus state and invokes consumer onFocus/onBlur callbacks', () => {
      const mockSetIsFocused = jest.fn();
      jest.spyOn(React, 'useState').mockReturnValueOnce([false, mockSetIsFocused]);

      const onFocusConsumer = jest.fn();
      const onBlurConsumer = jest.fn();

      const input = AYInput({
        placeholder: 'Enter delivery note',
        label: 'Delivery Note',
        error: 'Too short',
        onFocus: onFocusConsumer,
        onBlur: onBlurConsumer,
      }) as any;

      const inputContainer = input.props.children[1];
      const textInput = inputContainer.props.children[1];

      // Verify accessibility label and hint
      expect(textInput.props.accessible).toBe(true);
      expect(textInput.props.accessibilityLabel).toBe('Delivery Note');
      expect(textInput.props.accessibilityHint).toBe('Error: Too short');

      // Focus event
      const focusEvent: any = { nativeEvent: { text: '' } };
      textInput.props.onFocus(focusEvent);
      expect(mockSetIsFocused).toHaveBeenCalledWith(true);
      expect(onFocusConsumer).toHaveBeenCalledTimes(1);
      expect(onFocusConsumer).toHaveBeenCalledWith(focusEvent);

      // Blur event
      const blurEvent: any = { nativeEvent: { text: '' } };
      textInput.props.onBlur(blurEvent);
      expect(mockSetIsFocused).toHaveBeenCalledWith(false);
      expect(onBlurConsumer).toHaveBeenCalledTimes(1);
      expect(onBlurConsumer).toHaveBeenCalledWith(blurEvent);
    });

    it('prevents consumer props from overriding internal onFocus/onBlur and protects accessibility defaults', () => {
      const mockSetIsFocused = jest.fn();
      jest.spyOn(React, 'useState').mockReturnValueOnce([false, mockSetIsFocused]);

      const directOnFocus = jest.fn();
      const rogueFocus = jest.fn();

      const rogueProps: any = {
        onFocus: rogueFocus,
        onBlur: rogueFocus,
      };

      const input = AYInput({
        placeholder: 'Address',
        ...rogueProps,
        onFocus: directOnFocus,
      }) as any;

      const inputContainer = input.props.children[1];
      const textInput = inputContainer.props.children[1];

      // Ensure that textInput.props.onFocus is internal handler and NOT rogueFocus directly
      expect(textInput.props.onFocus).not.toBe(rogueFocus);

      textInput.props.onFocus({} as any);
      expect(mockSetIsFocused).toHaveBeenCalledWith(true);
      expect(directOnFocus).toHaveBeenCalledTimes(1);
      expect(rogueFocus).not.toHaveBeenCalled();

      // Ensure accessibility default holds when no label provided
      expect(textInput.props.accessibilityLabel).toBe('Address');
      expect(textInput.props.accessible).toBe(true);
    });
  });
});
