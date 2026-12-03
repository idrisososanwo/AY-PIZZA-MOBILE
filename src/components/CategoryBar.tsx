import React from 'react';
import { StyleSheet, Text, View, ScrollView, TouchableOpacity } from 'react-native';
import { Palette, Radius, Shadows } from '../theme';
import { ProductCategory, Product, normalizeCategorySlug, isProductInCategory } from '../types/catalog';

export interface CategoryBarProps {
  categories: ProductCategory[];
  selectedCategorySlug: string;
  onSelectCategory: (slug: string) => void;
  products?: Product[];
}

const CATEGORY_ICONS: Record<string, string> = {
  all: '🍽️',
  pizza: '🍕',
  icecream: '🍦',
  fastfood: '🍔',
  sides: '🍟',
  drinks: '🥤',
  beverages: '🥤',
};

function getCategoryIcon(slug: string, name?: string): string {
  const norm = normalizeCategorySlug(slug);
  if (CATEGORY_ICONS[norm]) return CATEGORY_ICONS[norm];
  if (CATEGORY_ICONS[slug]) return CATEGORY_ICONS[slug];
  if (name) {
    const n = name.toLowerCase();
    if (n.includes('pizza')) return '🍕';
    if (n.includes('ice') || n.includes('shake')) return '🍦';
    if (n.includes('side') || n.includes('burger') || n.includes('fast') || n.includes('wing')) return '🍔';
    if (n.includes('drink') || n.includes('beverage') || n.includes('water')) return '🥤';
  }
  return '🍽️';
}

export const CategoryBar: React.FC<CategoryBarProps> = ({
  categories,
  selectedCategorySlug,
  onSelectCategory,
  products,
}) => {
  const allPill = { id: 'all', name: 'All Menu', slug: 'all' as any, displayOrder: 0, isActive: true, createdAt: '' };
  const displayList = [allPill, ...categories];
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
          const icon = getCategoryIcon(cat.slug, cat.name);
          const count = products
            ? normalizeCategorySlug(cat.slug) === 'all'
              ? products.length
              : products.filter((p) => isProductInCategory(p.categorySlug, cat.slug)).length
            : null;

          return (
            <TouchableOpacity
              key={cat.id}
              style={[
                styles.pill,
                isSelected ? styles.pillActive : styles.pillInactive,
              ]}
              onPress={() => onSelectCategory(cat.slug)}
              activeOpacity={0.8}
              hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
              testID={`category-pill-${cat.slug}`}
              accessible={true}
              accessibilityRole="button"
              accessibilityLabel={`${cat.name} category${count !== null ? `, ${count} items` : ''}${isSelected ? ', selected' : ''}`}
            >
              <Text style={styles.icon}>{icon}</Text>
              <Text style={[styles.pillText, isSelected ? styles.pillTextActive : styles.pillTextInactive]}>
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
    paddingVertical: 6,
    backgroundColor: Palette.canvasCream,
    borderBottomWidth: 1,
    borderBottomColor: Palette.borderLight,
  },
  scrollContent: {
    paddingHorizontal: 14,
    gap: 6,
    alignItems: 'center',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    minHeight: 40,
    borderRadius: Radius.pill,
    ...Shadows.card,
  },
  pillInactive: {
    backgroundColor: Palette.cardWhite,
    borderWidth: 1,
    borderColor: Palette.borderSubtle,
  },
  pillActive: {
    backgroundColor: Palette.primaryRed,
    borderWidth: 1,
    borderColor: Palette.primaryRed,
  },
  icon: {
    fontSize: 14,
    marginRight: 5,
  },
  pillText: {
    fontSize: 12.5,
  },
  pillTextInactive: {
    color: Palette.brandCharcoal,
    fontWeight: '700',
  },
  pillTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  countBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: Radius.pill,
    marginLeft: 6,
  },
  countBadgeInactive: {
    backgroundColor: Palette.surfaceCream,
  },
  countBadgeActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
  },
  countText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  countTextInactive: {
    color: Palette.textSecondary,
  },
  countTextActive: {
    color: '#FFFFFF',
  },
});
