import React from 'react';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { Palette, Radius, Shadows, Spacing, Typography, LayoutMetrics } from '../theme';
import { Product, ProductCategory } from '../types/catalog';
import { CategoryBar } from './CategoryBar';
import { ProductCard } from './ProductCard';
import { AYInput } from './ui/AYInput';
import { AUTHENTIC_DISCOVERY_SHORTCUTS } from '../utils/productSearch';

export interface MenuScreenProps {
  categories: ProductCategory[];
  products: Product[];
  filteredProducts: Product[];
  selectedCategorySlug: string;
  searchQuery: string;
  loading: boolean;
  cartItemCount: number;
  onSelectCategory: (slug: string) => void;
  onChangeSearchQuery: (query: string) => void;
  onClearSearch: () => void;
  onOpenProductDetail: (product: Product) => void;
  onOpenCustomizer: (product: Product) => void;
  scrollViewRef?: React.RefObject<any>;
}

export const MenuScreen: React.FC<MenuScreenProps> = ({
  categories,
  products,
  filteredProducts,
  selectedCategorySlug,
  searchQuery,
  loading,
  cartItemCount,
  onSelectCategory,
  onChangeSearchQuery,
  onClearSearch,
  onOpenProductDetail,
  onOpenCustomizer,
  scrollViewRef,
}) => {
  const activeCategory = categories.find((c) => c.slug === selectedCategorySlug);
  const isSearchActive = searchQuery.trim().length > 0;

  return (
    <View style={styles.container}>
      {/* 1. Sleek Search Header */}
      <View style={styles.searchSection}>
        <AYInput
          value={searchQuery}
          onChangeText={onChangeSearchQuery}
          onClear={onClearSearch}
          placeholder="Search pizzas, shakes, toppings, burgers..."
          placeholderTextColor={Palette.textSecondary}
          selectionColor={Palette.primaryRed}
          returnKeyType="search"
          leftIcon={<Text style={styles.searchIcon}>🔍</Text>}
          containerStyle={styles.searchInputContainer}
          style={styles.searchInputText}
          accessible={true}
          accessibilityLabel="Search pizzas, shakes, toppings, burgers"
          accessibilityHint="Filters the menu catalog below in real-time"
        />
      </View>

      {/* 2. Interactive Category Navigation */}
      <CategoryBar
        categories={categories}
        selectedCategorySlug={selectedCategorySlug}
        onSelectCategory={onSelectCategory}
        products={products}
      />

      {/* 3. Catalog Context Bar */}
      <View style={styles.contextBar}>
        <View style={styles.contextLeft}>
          <Text style={styles.contextTitle}>
            {isSearchActive
              ? `Search Results for "${searchQuery}"`
              : activeCategory?.name || 'All Menu'}
          </Text>
          <Text style={styles.contextCount}>
            {loading ? '...' : `${filteredProducts.length} ${filteredProducts.length === 1 ? 'item' : 'items'}`}
          </Text>
        </View>

        {isSearchActive && (
          <TouchableOpacity
            style={styles.clearSearchPill}
            onPress={onClearSearch}
            activeOpacity={0.8}
            accessible={true}
            accessibilityRole="button"
            accessibilityLabel="Clear search filter"
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          >
            <Text style={styles.clearSearchPillText}>Clear Search ✕</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* 4. Product Listing Body */}
      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={Palette.primaryRed} />
          <Text style={styles.loadingText}>Loading AY Pizza catalog...</Text>
        </View>
      ) : filteredProducts.length === 0 ? (
        <ScrollView
          style={styles.emptyScrollView}
          contentContainerStyle={[
            styles.emptyContainer,
            cartItemCount > 0 && styles.emptyContainerWithCart,
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          <View style={styles.emptyIconCircle}>
            <Text style={styles.emptyIconEmoji}>{isSearchActive ? '🔍' : '🍽️'}</Text>
          </View>
          <Text style={styles.emptyTitle}>
            {isSearchActive ? 'No matching items' : 'No items in this category'}
          </Text>
          <Text style={styles.emptySubtitle}>
            {isSearchActive
              ? `No items found matching "${searchQuery}". Check your spelling or browse our full menu.`
              : 'There are currently no items available in this section. Discover more delicious meals below.'}
          </Text>
          <TouchableOpacity
            style={styles.resetBtn}
            onPress={() => {
              onClearSearch();
              onSelectCategory('all');
              scrollViewRef?.current?.scrollTo({ y: 0, animated: false });
            }}
            activeOpacity={0.85}
            accessible={true}
            accessibilityRole="button"
            accessibilityLabel="View All Menu items"
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          >
            <Text style={styles.resetBtnText}>View All Menu 🍕</Text>
          </TouchableOpacity>

          {/* 5. Authentic Discovery Shortcuts for Rapid Recovery */}
          <View style={styles.discoverySection}>
            <Text style={styles.discoveryTitle}>Popular Categories & Filters:</Text>
            <View style={styles.discoveryGrid}>
              {AUTHENTIC_DISCOVERY_SHORTCUTS.map((shortcut) => (
                <TouchableOpacity
                  key={shortcut.id}
                  style={styles.discoveryChip}
                  onPress={() => {
                    if (shortcut.categorySlug) {
                      onClearSearch();
                      onSelectCategory(shortcut.categorySlug);
                    } else if (shortcut.query) {
                      onChangeSearchQuery(shortcut.query);
                    }
                  }}
                  activeOpacity={0.8}
                  accessible={true}
                  accessibilityRole="button"
                  accessibilityLabel={shortcut.accessibilityLabel}
                  hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                >
                  <Text style={styles.discoveryChipIcon}>{shortcut.icon}</Text>
                  <Text style={styles.discoveryChipLabel}>{shortcut.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </ScrollView>
      ) : (
        <ScrollView
          ref={scrollViewRef}
          contentContainerStyle={[
            styles.listContent,
            cartItemCount > 0 && styles.listContentWithCart,
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {filteredProducts.map((prod) => (
            <ProductCard
              key={prod.id}
              product={prod}
              onPress={onOpenProductDetail}
              onPressCustomize={onOpenCustomizer}
            />
          ))}
        </ScrollView>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Palette.canvasCream,
  },
  searchSection: {
    paddingHorizontal: Spacing.md + 2,
    paddingTop: Spacing.xs + 2,
    paddingBottom: 2,
    backgroundColor: Palette.canvasCream,
  },
  searchInputContainer: {
    marginBottom: 0,
  },
  searchIcon: {
    fontSize: 15,
  },
  searchInputText: {
    fontSize: 13,
    color: Palette.brandCharcoal,
  },
  contextBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.md + 2,
    paddingVertical: 6,
    backgroundColor: Palette.canvasCream,
    borderBottomWidth: 1,
    borderBottomColor: Palette.borderSubtle,
  },
  contextLeft: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: Spacing.xs + 2,
    flex: 1,
  },
  contextTitle: {
    ...Typography.sectionTitle,
    fontSize: 13.5,
    color: Palette.brandCharcoal,
  },
  contextCount: {
    ...Typography.caption,
    fontSize: 11.5,
    color: Palette.textSecondary,
    fontWeight: '700',
  },
  clearSearchPill: {
    backgroundColor: Palette.surfaceCream,
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: 3,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: Palette.borderBrandRed,
    minHeight: LayoutMetrics.minTouchTarget,
    justifyContent: 'center',
    alignItems: 'center',
  },
  clearSearchPillText: {
    ...Typography.caption,
    fontSize: 11,
    fontWeight: '800',
    color: Palette.primaryRed,
  },
  listContent: {
    paddingHorizontal: Spacing.md + 2,
    paddingTop: Spacing.sm,
    paddingBottom: 80,
  },
  listContentWithCart: {
    paddingBottom: 100, // 100dp clearance for floating cart bar
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.xxxl,
  },
  loadingText: {
    ...Typography.body,
    color: Palette.brandCharcoal,
    fontSize: 13,
    marginTop: Spacing.md,
    fontWeight: '600',
  },
  emptyScrollView: {
    flex: 1,
  },
  emptyContainer: {
    alignItems: 'center',
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.xl,
    paddingBottom: 80,
  },
  emptyContainerWithCart: {
    paddingBottom: 110,
  },
  emptyIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: Palette.surfaceCream,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: Spacing.sm + 2,
    borderWidth: 1,
    borderColor: Palette.borderLight,
  },
  emptyIconEmoji: {
    fontSize: 28,
  },
  emptyTitle: {
    ...Typography.cardTitle,
    fontSize: 16,
    color: Palette.brandCharcoal,
    marginBottom: Spacing.xs,
    textAlign: 'center',
  },
  emptySubtitle: {
    ...Typography.body,
    fontSize: 12,
    lineHeight: 17,
    color: Palette.textSecondary,
    textAlign: 'center',
    maxWidth: 280,
    marginBottom: Spacing.md,
  },
  resetBtn: {
    backgroundColor: Palette.primaryRed,
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.sm + 2,
    minHeight: LayoutMetrics.minTouchTarget,
    borderRadius: Radius.pill,
    justifyContent: 'center',
    alignItems: 'center',
    ...Shadows.card,
  },
  resetBtnText: {
    ...Typography.button,
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  discoverySection: {
    marginTop: Spacing.lg,
    width: '100%',
    alignItems: 'center',
    paddingTop: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Palette.borderLight,
  },
  discoveryTitle: {
    ...Typography.caption,
    fontWeight: '800',
    color: Palette.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: Spacing.sm,
  },
  discoveryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
  },
  discoveryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.cardWhite,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: Palette.borderSubtle,
    ...Shadows.card,
    minHeight: 36,
  },
  discoveryChipIcon: {
    fontSize: 13,
    marginRight: 4,
  },
  discoveryChipLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.brandCharcoal,
  },
});
