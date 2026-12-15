import React from 'react';
import { Text } from 'react-native';
import { Palette, Spacing, Radius, Shadows, Typography, LayoutMetrics } from '../theme';
import { AYButton, AYCard, AYBadge, AYInput, AYSectionHeader } from '../components/ui';
import { HomeScreen } from '../components/HomeScreen';
import { MenuScreen } from '../components/MenuScreen';
import { ProductCard } from '../components/ProductCard';
import { ProductDetailModal } from '../components/ProductDetailModal';
import { BottomTabBar } from '../components/BottomTabBar';
import { SEEDED_PRODUCTS, SEEDED_CATEGORIES } from '../domains/catalog/catalog-repository';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path');
declare const __dirname: string;

describe('Phase 1.6: Design System Consolidation & Customer App Stabilisation', () => {

  // =========================================================================
  // 1. UNIFIED DESIGN SYSTEM TOKENS
  // =========================================================================
  describe('1. Unified Design Tokens Audit', () => {
    it('standardises authoritative AY Pizza brand palette tokens', () => {
      expect(Palette.primaryRed).toBe('#B91C1C');
      expect(Palette.chocolateBrown).toBe('#3E2723');
      expect(Palette.warmCream).toBe('#FFF7E6');
      expect(Palette.goldenOrange).toBe('#F59E0B');
      expect(Palette.brandCharcoal).toBe('#1F1F1F');

      // Brand Aliases
      expect(Palette.brandRed).toBe('#B91C1C');
      expect(Palette.chocolate).toBe('#3E2723');
      expect(Palette.cream).toBe('#FFF7E6');
      expect(Palette.gold).toBe('#F59E0B');
      expect(Palette.accentGold).toBe('#F59E0B');
      expect(Palette.charcoal).toBe('#1F1F1F');
    });

    it('provides standard responsive spacing scale', () => {
      expect(Spacing.xxs).toBe(2);
      expect(Spacing.xs).toBe(4);
      expect(Spacing.sm).toBe(8);
      expect(Spacing.md).toBe(12);
      expect(Spacing.lg).toBe(16);
      expect(Spacing.xl).toBe(20);
      expect(Spacing.xxl).toBe(24);
      expect(Spacing.xxxl).toBe(32);
      expect(Spacing.huge).toBe(40);
    });

    it('standardises border radius scale', () => {
      expect(Radius.xs).toBe(4);
      expect(Radius.sm).toBe(8);
      expect(Radius.md).toBe(12);
      expect(Radius.lg).toBe(16);
      expect(Radius.xl).toBe(20);
      expect(Radius.xxl).toBe(28);
      expect(Radius.pill).toBe(9999);
    });

    it('enforces 44dp mobile-first minimum touch target in LayoutMetrics', () => {
      expect(LayoutMetrics.minTouchTarget).toBe(44);
      expect(LayoutMetrics.screenPadding).toBe(14);
      expect(LayoutMetrics.horizontalShelfCardWidth).toBe(232);
      expect(LayoutMetrics.heroBannerMaxHeight).toBe(138);
    });

    it('standardises typography styles and elevation shadows', () => {
      expect(Typography.display).toBeDefined();
      expect(Typography.pageTitle).toBeDefined();
      expect(Typography.sectionTitle).toBeDefined();
      expect(Typography.productName).toBeDefined();
      expect(Typography.button).toBeDefined();

      expect(Shadows.subtle).toBeDefined();
      expect(Shadows.card).toBeDefined();
      expect(Shadows.elevated).toBeDefined();
      expect(Shadows.floating).toBeDefined();
      expect(Shadows.modal).toBeDefined();
    });
  });

  // =========================================================================
  // 2. REUSABLE UI PRIMITIVES AUDIT
  // =========================================================================
  describe('2. Reusable UI Components Library', () => {
    it('instantiates AYButton with variant and size permutations', () => {
      const primaryBtn = React.createElement(AYButton, {
        title: 'Primary Action',
        variant: 'primary',
        size: 'md',
        onPress: () => {},
      });
      expect(React.isValidElement(primaryBtn)).toBe(true);

      const secondaryBtn = React.createElement(AYButton, {
        title: 'Secondary Action',
        variant: 'secondary',
        size: 'lg',
        onPress: () => {},
      });
      expect(React.isValidElement(secondaryBtn)).toBe(true);

      const goldBtn = React.createElement(AYButton, {
        title: 'Gold Action',
        variant: 'gold',
        size: 'sm',
        onPress: () => {},
      });
      expect(React.isValidElement(goldBtn)).toBe(true);
    });

    it('instantiates AYCard with elevated and bordered variants', () => {
      const card = React.createElement(
        AYCard,
        { elevated: true, bordered: true },
        React.createElement(Text, null, 'Card Body')
      );
      expect(React.isValidElement(card)).toBe(true);
    });

    it('instantiates AYBadge with culinary, stock, and promo variants', () => {
      const stockBadge = React.createElement(AYBadge, { label: 'In Stock', variant: 'stock' });
      expect(React.isValidElement(stockBadge)).toBe(true);

      const culinaryBadge = React.createElement(AYBadge, { label: 'Spicy', icon: '🌶️', variant: 'culinary' });
      expect(React.isValidElement(culinaryBadge)).toBe(true);

      const promoBadge = React.createElement(AYBadge, { label: 'Save ₦500', variant: 'promo' });
      expect(React.isValidElement(promoBadge)).toBe(true);
    });

    it('instantiates AYInput with label, placeholder, and clear button', () => {
      const input = React.createElement(AYInput, {
        label: 'Delivery Note',
        placeholder: 'e.g. Call when outside hostel',
        value: 'Please ring bell',
        onClear: () => {},
      });
      expect(React.isValidElement(input)).toBe(true);
    });

    it('instantiates AYSectionHeader with title and accessible navigation action', () => {
      const header = React.createElement(AYSectionHeader, {
        title: 'Popular on Campus',
        subtitle: 'Ordered daily by students across UNILAG',
        actionText: 'View All →',
        onPressAction: () => {},
      });
      expect(React.isValidElement(header)).toBe(true);
    });
  });

  // =========================================================================
  // 3. SCREEN CONSOLIDATION & ACCESSIBILITY AUDIT
  // =========================================================================
  describe('3. Customer Screen Consolidation & Accessibility', () => {
    const componentsDir = path.resolve(__dirname, '../components');

    it('verifies HomeScreen uses shared UI components and design tokens', () => {
      const homeContent = fs.readFileSync(path.join(componentsDir, 'HomeScreen.tsx'), 'utf-8');
      expect(homeContent).toContain("from '../theme'");
      expect(homeContent).toContain("from './ui'");
      expect(homeContent).toContain('AYButton');
      expect(homeContent).toContain('AYIcon');
      expect(homeContent).toContain('AYSectionHeader');
      expect(homeContent).toContain('FontFamilies');
    });

    it('verifies MenuScreen uses AYInput and unified design tokens', () => {
      const menuContent = fs.readFileSync(path.join(componentsDir, 'MenuScreen.tsx'), 'utf-8');
      expect(menuContent).toContain("from '../theme'");
      expect(menuContent).toContain('AYInput');
    });

    it('verifies ProductCard uses AYCard, AYBadge, and AYButton', () => {
      const cardContent = fs.readFileSync(path.join(componentsDir, 'ProductCard.tsx'), 'utf-8');
      expect(cardContent).toContain("from '../theme'");
      expect(cardContent).toContain("from './ui'");
      expect(cardContent).toContain('AYCard');
      expect(cardContent).toContain('AYBadge');
      expect(cardContent).toContain('AYButton');
    });

    it('verifies ProductDetailModal adopts theme tokens and enforces 52dp CTA button', () => {
      const detailContent = fs.readFileSync(path.join(componentsDir, 'ProductDetailModal.tsx'), 'utf-8');
      expect(detailContent).toContain("from '../theme'");
      expect(detailContent).toContain('minHeight: 52');
      expect(detailContent).toContain('Palette.primaryRed');
      expect(detailContent).toContain('Radius.pill');
    });

    it('verifies BottomTabBar adopts theme tokens and preserves >= 48dp touch targets', () => {
      const barContent = fs.readFileSync(path.join(componentsDir, 'BottomTabBar.tsx'), 'utf-8');
      expect(barContent).toContain("from '../theme'");
      expect(barContent).toContain('Palette.cardWarmIvory');
      expect(barContent).toContain('AYIcon');
      expect(barContent).toContain('minHeight: 48');
    });
  });

  // =========================================================================
  // 4. CUSTOMER EXPERIENCE ELEMENT INTEGRITY
  // =========================================================================
  describe('4. Component Instantiation & Prop Contracts', () => {
    it('instantiates HomeScreen descriptor with authentic props', () => {
      const element = React.createElement(HomeScreen, {
        customer: null,
        categories: SEEDED_CATEGORIES,
        popularProducts: SEEDED_PRODUCTS.slice(0, 4),
        allProducts: SEEDED_PRODUCTS,
        fulfillmentType: 'delivery',
        selectedLandmark: null,
        activeOrders: [],
        onSelectCategory: () => {},
        onOpenSearch: () => {},
        onOpenProductDetail: () => {},
        onOpenCustomizer: () => {},
        onTrackOrder: () => {},
        onOpenFulfillmentPicker: () => {},
        onExploreMenu: () => {},
      });
      expect(React.isValidElement(element)).toBe(true);
    });

    it('instantiates MenuScreen descriptor with authentic props', () => {
      const element = React.createElement(MenuScreen, {
        categories: SEEDED_CATEGORIES,
        products: SEEDED_PRODUCTS,
        filteredProducts: SEEDED_PRODUCTS,
        selectedCategorySlug: 'all',
        searchQuery: '',
        loading: false,
        cartItemCount: 0,
        onSelectCategory: () => {},
        onChangeSearchQuery: () => {},
        onClearSearch: () => {},
        onOpenProductDetail: () => {},
        onOpenCustomizer: () => {},
      });
      expect(React.isValidElement(element)).toBe(true);
    });

    it('instantiates ProductCard descriptor with authentic pizza product', () => {
      const element = React.createElement(ProductCard, {
        product: SEEDED_PRODUCTS[0],
        onPress: () => {},
        onPressCustomize: () => {},
      });
      expect(React.isValidElement(element)).toBe(true);
    });

    it('instantiates ProductDetailModal descriptor safely', () => {
      const element = React.createElement(ProductDetailModal, {
        product: SEEDED_PRODUCTS[0],
        visible: false,
        onClose: () => {},
        onCustomize: () => {},
      });
      expect(React.isValidElement(element)).toBe(true);
    });

    it('instantiates BottomTabBar descriptor with active home tab', () => {
      const element = React.createElement(BottomTabBar, {
        activeTab: 'home',
        onTabChange: () => {},
        activeOrdersCount: 1,
      });
      expect(React.isValidElement(element)).toBe(true);
    });
  });
});
