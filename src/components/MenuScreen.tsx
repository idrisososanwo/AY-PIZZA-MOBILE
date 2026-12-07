import React from 'react';
import {
  StyleSheet,
  View,
  Text,
  Image,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import {
  Palette,
  Radius,
  Spacing,
  Typography,
  LayoutMetrics,
  ComponentMetrics,
} from '../theme';
import {
  Product,
  ProductCategory,
  normalizeCategorySlug,
  isProductInCategory,
} from '../types/catalog';
import { CATEGORY_FALLBACK_IMAGES, getProductImage } from '../constants/images';
import { CategoryBar } from './CategoryBar';
import { ProductCard } from './ProductCard';
import { AYIcon, AYInput } from './ui';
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
  searchInputRef?: React.RefObject<any>;
}

function chunkIntoPairs<T>(items: T[]): [T, T | null][] {
  const rows: [T, T | null][] = [];
  for (let i = 0; i < items.length; i += 2) {
    rows.push([items[i], items[i + 1] ?? null]);
  }
  return rows;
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
  searchInputRef,
}) => {
  const activeNormalized = normalizeCategorySlug(selectedCategorySlug);
  const activeCategory = categories.find(
    (c) => normalizeCategorySlug(c.slug) === activeNormalized
  );
  const isSearchActive = searchQuery.trim().length > 0;
  const isGroupedShowcase = !isSearchActive && activeNormalized === 'all';
  const isFilteredCategoryView = !isSearchActive && activeNormalized !== 'all';

  const renderGridRows = (list: Product[], keyPrefix: string) =>
    chunkIntoPairs(list).map((pair, rowIndex) => (
      <View key={`${keyPrefix}-row-${rowIndex}`} style={styles.gridRow}>
        <View style={styles.gridCol}>
          <ProductCard
            product={pair[0]}
            onPress={onOpenProductDetail}
            onPressCustomize={onOpenCustomizer}
          />
        </View>
        {pair[1] ? (
          <View style={styles.gridCol}>
            <ProductCard
              product={pair[1]}
              onPress={onOpenProductDetail}
              onPressCustomize={onOpenCustomizer}
            />
          </View>
        ) : (
          <View style={styles.gridColSpacer} />
        )}
      </View>
    ));

  const showcaseSections = (() => {
    const sections: { id: string; slug: string; name: string; items: Product[] }[] = [];
    const matchedIds = new Set<string>();

    for (const cat of categories) {
      const catItems = filteredProducts.filter((p) =>
        isProductInCategory(p.categorySlug, cat.slug)
      );
      if (catItems.length > 0) {
        catItems.forEach((p) => matchedIds.add(p.id));
        sections.push({
          id: cat.id,
          slug: cat.slug,
          name: cat.name,
          items: catItems,
        });
      }
    }

    const uncategorized = filteredProducts.filter((p) => !matchedIds.has(p.id));
    if (uncategorized.length > 0) {
      sections.push({
        id: 'other',
        slug: 'all',
        name: 'More Items',
        items: uncategorized,
      });
    }

    return sections;
  })();

  const renderCategoryBanner = () => {
    const bannerImage =
      CATEGORY_FALLBACK_IMAGES[activeNormalized] ||
      (filteredProducts[0] ? getProductImage(filteredProducts[0]) : CATEGORY_FALLBACK_IMAGES.pizza);

    return (
      <View
        style={styles.categoryBanner}
        testID={`category-banner-${activeNormalized}`}
      >
        <View style={styles.categoryBannerTextCol}>
          <Text style={styles.categoryBannerEyebrow}>AY PIZZA • UNILAG</Text>
          <Text style={styles.categoryBannerTitle} numberOfLines={1}>
            {activeCategory?.name || 'Menu Selection'}
          </Text>
          <Text style={styles.categoryBannerSubtitle} numberOfLines={2}>
            Crafted fresh to order at our UNILAG, Akoka kitchen.
          </Text>
        </View>
        <View style={styles.categoryBannerImageWrap}>
          <Image source={bannerImage} style={styles.categoryBannerImage} resizeMode="cover" />
        </View>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      {/* 1. Integrated Search Header */}
      <View style={styles.searchSection}>
        <AYInput
          inputRef={searchInputRef}
          value={searchQuery}
          onChangeText={onChangeSearchQuery}
          onClear={onClearSearch}
          placeholder="Search pizzas, shakes, toppings, burgers..."
          placeholderTextColor={Palette.textSecondary}
          selectionColor={Palette.primaryRed}
          returnKeyType="search"
          leftIcon={<AYIcon name="search" size={17} color={Palette.chocolateBrown} />}
          containerStyle={styles.searchInputContainer}
          style={styles.searchInputText}
          accessible={true}
          accessibilityLabel="Search pizzas, shakes, toppings, burgers"
          accessibilityHint="Filters the menu catalog below in real-time"
        />
      </View>

      {/* 2. Underline Category Navigation */}
      <CategoryBar
        categories={categories}
        selectedCategorySlug={selectedCategorySlug}
        onSelectCategory={onSelectCategory}
        products={products}
      />

      {/* 3. Catalog Context Header */}
      <View style={styles.contextBar}>
        <View style={styles.contextLeft}>
          <Text style={styles.contextTitle} numberOfLines={1}>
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
            <AYIcon name="close" size={12} color={Palette.primaryRed} />
            <Text style={styles.clearSearchPillText}>Clear Search</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* 4. Product Listing / Recovery Body */}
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
            <AYIcon
              name={isSearchActive ? 'search_off' : 'menu_book'}
              size={26}
              color={isSearchActive ? Palette.primaryRed : Palette.chocolateBrown}
            />
          </View>
          <Text style={styles.emptyTitle}>
            {isSearchActive ? 'No matching items' : 'No items in this category'}
          </Text>
          <Text style={styles.emptySubtitle}>
            {isSearchActive
              ? `No items found matching "${searchQuery}". Check your spelling or browse our full UNILAG menu.`
              : 'There are currently no items available in this section. Discover more delicious meals below.'}
          </Text>
          <TouchableOpacity
            style={styles.resetBtn}
            onPress={() => {
              onClearSearch();
              onSelectCategory('all');
              scrollViewRef?.current?.scrollTo?.({ y: 0, animated: false });
            }}
            activeOpacity={0.85}
            accessible={true}
            accessibilityRole="button"
            accessibilityLabel="View All Menu items"
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          >
            <Text style={styles.resetBtnText}>View All Menu</Text>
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
          keyboardDismissMode="on-drag"
        >
          {isFilteredCategoryView && renderCategoryBanner()}

          {isSearchActive && activeNormalized !== 'all' && (
            <View style={styles.searchScopeBanner}>
              <Text style={styles.searchScopeText}>
                Filtered in {activeCategory?.name || activeNormalized}
              </Text>
              <TouchableOpacity
                style={styles.searchScopeBtn}
                onPress={() => onSelectCategory('all')}
                activeOpacity={0.8}
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel="Search all menu categories"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Text style={styles.searchScopeBtnText}>Search all menu</Text>
              </TouchableOpacity>
            </View>
          )}

          {isGroupedShowcase
            ? showcaseSections.map((section, idx) => (
                <View
                  key={section.id}
                  style={[styles.categorySection, idx > 0 && styles.categorySectionBordered]}
                  testID={`menu-section-${section.slug}`}
                >
                  <View style={styles.sectionHeaderRow}>
                    <View style={styles.sectionHeaderLeft}>
                      <Text style={styles.sectionHeading}>{section.name}</Text>
                      <Text style={styles.sectionCount}>{section.items.length}</Text>
                    </View>

                    {section.slug !== 'all' && (
                      <TouchableOpacity
                        style={styles.browseAllBtn}
                        onPress={() => onSelectCategory(section.slug)}
                        activeOpacity={0.78}
                        accessible={true}
                        accessibilityRole="button"
                        accessibilityLabel={`Browse all ${section.name}`}
                        hitSlop={{ top: 4, bottom: 4, left: 6, right: 6 }}
                        testID={`browse-all-${section.slug}`}
                      >
                        <Text style={styles.browseAllText}>Browse all</Text>
                        <AYIcon name="arrow_forward" size={13} color={Palette.primaryRed} />
                      </TouchableOpacity>
                    )}
                  </View>

                  {renderGridRows(section.items, `sec-${section.slug}`)}
                </View>
              ))
            : renderGridRows(filteredProducts, isSearchActive ? 'search' : `cat-${activeNormalized}`)}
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
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.xs,
    backgroundColor: Palette.canvasCream,
  },
  searchInputContainer: {
    marginBottom: 0,
  },
  searchInputText: {
    ...Typography.body,
    fontSize: 13.5,
    color: Palette.brandCharcoal,
  },
  contextBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    backgroundColor: Palette.canvasCream,
    borderBottomWidth: 1,
    borderBottomColor: Palette.hairlineWarm,
    gap: Spacing.sm,
  },
  contextLeft: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: Spacing.sm,
    flex: 1,
    minWidth: 0,
  },
  contextTitle: {
    ...Typography.headlineMd,
    fontSize: 18,
    lineHeight: 23,
    color: Palette.chocolateBrown,
    flexShrink: 1,
  },
  contextCount: {
    ...Typography.monoSm,
    fontSize: 11.5,
    color: Palette.textSecondary,
    fontWeight: '600',
  },
  clearSearchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Palette.primaryRedSoft,
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: 4,
    borderRadius: Radius.smTight,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    minHeight: LayoutMetrics.minTouchTarget,
    justifyContent: 'center',
  },
  clearSearchPillText: {
    ...Typography.labelMd,
    fontSize: 11,
    fontWeight: '700',
    color: Palette.primaryRed,
  },
  listContent: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    paddingBottom: 80,
  },
  listContentWithCart: {
    paddingBottom: 100, // >= 100dp clearance for compact docked cart bar
  },
  categorySection: {
    marginBottom: Spacing.xl,
  },
  categorySectionBordered: {
    paddingTop: Spacing.lg,
    borderTopWidth: 1,
    borderTopColor: Palette.hairlineWarm,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  sectionHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: Spacing.sm,
    flex: 1,
  },
  sectionHeading: {
    ...Typography.headlineMd,
    fontSize: 19,
    lineHeight: 24,
    color: Palette.chocolateBrown,
  },
  sectionCount: {
    ...Typography.monoSm,
    color: Palette.textSecondary,
    fontSize: 11,
  },
  browseAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 36,
    paddingHorizontal: Spacing.xs,
    justifyContent: 'center',
  },
  browseAllText: {
    ...Typography.labelLg,
    fontSize: 12.5,
    color: Palette.primaryRed,
    fontWeight: '600',
  },
  gridRow: {
    flexDirection: 'row',
    gap: Spacing.md,
    marginBottom: Spacing.md,
    alignItems: 'stretch',
  },
  gridCol: {
    flex: 1,
    minWidth: 0,
  },
  gridColSpacer: {
    flex: 1,
  },
  categoryBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Palette.chocolateBrown,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.lg,
    gap: Spacing.md,
  },
  categoryBannerTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  categoryBannerEyebrow: {
    ...Typography.labelSm,
    color: Palette.goldenOrange,
    letterSpacing: 0.7,
  },
  categoryBannerTitle: {
    ...Typography.headlineMd,
    fontSize: 19,
    lineHeight: 24,
    color: Palette.canvasCream,
  },
  categoryBannerSubtitle: {
    ...Typography.bodySm,
    fontSize: 11.5,
    lineHeight: 15.5,
    color: 'rgba(255, 247, 230, 0.85)',
  },
  categoryBannerImageWrap: {
    width: 72,
    height: 60,
    borderRadius: Radius.smTight,
    overflow: 'hidden',
    backgroundColor: Palette.surfaceContainer,
    borderWidth: 1,
    borderColor: 'rgba(255, 247, 230, 0.2)',
  },
  categoryBannerImage: {
    width: '100%',
    height: '100%',
  },
  searchScopeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Palette.surfaceContainer,
    borderRadius: Radius.smTight,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs + 2,
    marginBottom: Spacing.md,
  },
  searchScopeText: {
    ...Typography.labelMd,
    color: Palette.chocolateBrown,
    fontSize: 12,
  },
  searchScopeBtn: {
    minHeight: 30,
    justifyContent: 'center',
    paddingHorizontal: Spacing.xs,
  },
  searchScopeBtnText: {
    ...Typography.labelMd,
    color: Palette.primaryRed,
    fontWeight: '700',
    fontSize: 12,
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
    width: 56,
    height: 56,
    borderRadius: Radius.md,
    backgroundColor: Palette.cardWarmIvory,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
  },
  emptyTitle: {
    ...Typography.headlineMd,
    fontSize: 20,
    lineHeight: 26,
    color: Palette.chocolateBrown,
    marginBottom: Spacing.xs,
    textAlign: 'center',
  },
  emptySubtitle: {
    ...Typography.body,
    fontSize: 12.5,
    lineHeight: 18,
    color: Palette.textSecondary,
    textAlign: 'center',
    maxWidth: 280,
    marginBottom: Spacing.lg,
  },
  resetBtn: {
    backgroundColor: Palette.primaryRed,
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.sm + 2,
    minHeight: ComponentMetrics.minTouchTarget,
    borderRadius: Radius.smTight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  resetBtnText: {
    ...Typography.button,
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  discoverySection: {
    marginTop: Spacing.xl,
    width: '100%',
    alignItems: 'center',
    paddingTop: Spacing.lg,
    borderTopWidth: 1,
    borderTopColor: Palette.hairlineWarm,
  },
  discoveryTitle: {
    ...Typography.labelSm,
    color: Palette.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: Spacing.md,
  },
  discoveryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: Spacing.sm,
  },
  discoveryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.cardWarmIvory,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    minHeight: 38,
  },
  discoveryChipIcon: {
    fontSize: 13,
    marginRight: 5,
  },
  discoveryChipLabel: {
    ...Typography.labelMd,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.chocolateBrown,
  },
});
