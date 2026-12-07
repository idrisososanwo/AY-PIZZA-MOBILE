import React from 'react';
import { StyleSheet, Text, View, ScrollView, TouchableOpacity } from 'react-native';
import { Palette, Radius, Spacing, Typography } from '../theme';
import { ProductCategory, Product, normalizeCategorySlug, isProductInCategory } from '../types/catalog';

export interface CategoryBarProps {
  categories: ProductCategory[];
  selectedCategorySlug: string;
  onSelectCategory: (slug: string) => void;
  products?: Product[];
}

export const CategoryBar: React.FC<CategoryBarProps> = ({
  categories,
  selectedCategorySlug,
  onSelectCategory,
  products,
}) => {
  const allTab = { id: 'all', name: 'All Menu', slug: 'all' as any, displayOrder: 0, isActive: true, createdAt: '' };
  const displayList = [allTab, ...categories];
  const activeNormalized = normalizeCategorySlug(selectedCategorySlug);

  return (
    <View style={styles.container}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        {displayList.map((cat) => {
          const isSelected = activeNormalized === normalizeCategorySlug(cat.slug);
          const count = products
            ? normalizeCategorySlug(cat.slug) === 'all'
              ? products.length
              : products.filter((p) => isProductInCategory(p.categorySlug, cat.slug)).length
            : null;

          return (
            <TouchableOpacity
              key={cat.id}
              style={[
                styles.tab,
                isSelected ? styles.tabActive : styles.tabInactive,
              ]}
              onPress={() => onSelectCategory(cat.slug)}
              activeOpacity={0.78}
              hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
              testID={`category-pill-${cat.slug}`}
              accessible={true}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={`${cat.name} category${count !== null ? `, ${count} items` : ''}${isSelected ? ', selected' : ''}`}
            >
              <Text
                style={[
                  styles.tabText,
                  isSelected ? styles.tabTextActive : styles.tabTextInactive,
                ]}
              >
                {cat.name}
              </Text>
              {count !== null && (
                <View
                  style={[
                    styles.countBadge,
                    isSelected ? styles.countBadgeActive : styles.countBadgeInactive,
                  ]}
                >
                  <Text
                    style={[
                      styles.countText,
                      isSelected ? styles.countTextActive : styles.countTextInactive,
                    ]}
                  >
                    {count}
                  </Text>
                </View>
              )}
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: Palette.canvasCream,
    borderBottomWidth: 1,
    borderBottomColor: Palette.hairlineWarm,
  },
  scrollContent: {
    paddingHorizontal: Spacing.lg,
    gap: Spacing.lg,
    alignItems: 'center',
  },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.sm,
    paddingHorizontal: 2,
    minHeight: 40, // 40dp + 4dp top/bottom hitSlop = 48dp accessible touch target
    borderBottomWidth: 2.5,
  },
  tabInactive: {
    borderBottomColor: 'transparent',
  },
  tabActive: {
    borderBottomColor: Palette.primaryRed,
  },
  tabText: {
    ...Typography.labelLg,
    fontSize: 13,
    letterSpacing: 0.1,
  },
  tabTextInactive: {
    color: Palette.textSecondary,
    fontWeight: '500',
  },
  tabTextActive: {
    color: Palette.chocolateBrown,
    fontWeight: '700',
  },
  countBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: Radius.pill,
    marginLeft: 6,
  },
  countBadgeInactive: {
    backgroundColor: Palette.surfaceContainer,
  },
  countBadgeActive: {
    backgroundColor: Palette.primaryRedSoft,
  },
  countText: {
    ...Typography.monoSm,
    fontSize: 10.5,
    fontWeight: '700',
    includeFontPadding: false,
  },
  countTextInactive: {
    color: Palette.textSecondary,
  },
  countTextActive: {
    color: Palette.primaryRed,
  },
});
