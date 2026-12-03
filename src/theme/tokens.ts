/**
 * AY Pizza & Ice Cream — Unified Design Foundation Tokens
 * 
 * Approved Master Palette:
 * - Primary Pizza Red: #B91C1C
 * - Chocolate Brown:   #3E2723
 * - Warm Cream:        #FFF7E6
 * - Golden Orange:     #F59E0B
 * - Brand Charcoal:    #1F1F1F
 * 
 * Benchmarked for the Xiaomi Redmi 13C (360dp logical viewport, Android 13/HyperOS).
 * Reusable across Customer Mobile and future Kitchen/Rider/Manager Operations apps.
 */

import { StyleSheet, Platform } from 'react-native';

export const Palette = {
  // Brand Core
  primaryRed: '#B91C1C',
  chocolateBrown: '#3E2723',
  warmCream: '#FFF7E6',
  goldenOrange: '#F59E0B',
  brandCharcoal: '#1F1F1F',

  // Standard Brand Aliases
  brandRed: '#B91C1C',
  chocolate: '#3E2723',
  cream: '#FFF7E6',
  gold: '#F59E0B',
  accentGold: '#F59E0B',
  charcoal: '#1F1F1F',

  // Surfaces & Backgrounds
  canvasCream: '#FFF7E6',
  cardWhite: '#FFFFFF',
  surfaceCream: '#FFF3DD',
  surfaceMuted: '#F8F6F2',
  surfaceDark: '#1F1F1F',
  surfaceScrim: 'rgba(31, 31, 31, 0.72)',

  // Typography
  textPrimary: '#1F1F1F',
  textSecondary: '#5C4E4B',
  textMuted: '#8D7D77',
  textLight: '#FFFFFF',
  textBrandRed: '#B91C1C',
  textChocolate: '#3E2723',
  textGold: '#996500',

  // Borders & Dividers
  borderSubtle: 'rgba(62, 39, 35, 0.08)',
  borderLight: 'rgba(62, 39, 35, 0.12)',
  borderMedium: 'rgba(62, 39, 35, 0.20)',
  borderBrandRed: 'rgba(185, 28, 28, 0.25)',
  borderGold: 'rgba(245, 158, 11, 0.35)',

  // Semantic Status
  statusSuccess: '#287A4B',
  statusSuccessBg: 'rgba(40, 122, 75, 0.10)',
  statusWarning: '#D97706',
  statusWarningBg: 'rgba(217, 119, 6, 0.12)',
  statusDanger: '#B91C1C',
  statusDangerBg: 'rgba(185, 28, 28, 0.10)',
  statusInfo: '#2563EB',
  statusInfoBg: 'rgba(37, 99, 235, 0.10)',
} as const;

export const Spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 40,
} as const;

export const Radius = {
  xs: 4,
  sm: 8,
  button: 10,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 28,
  pill: 9999,
} as const;

export const Shadows = StyleSheet.create({
  subtle: {
    ...Platform.select({
      ios: {
        shadowColor: Palette.chocolateBrown,
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.04,
        shadowRadius: 6,
      },
      android: {
        elevation: 2,
      },
      web: {
        boxShadow: '0 2px 8px rgba(62, 39, 35, 0.04)',
      } as any,
    }),
  },
  card: {
    ...Platform.select({
      ios: {
        shadowColor: Palette.chocolateBrown,
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.08,
        shadowRadius: 12,
      },
      android: {
        elevation: 3,
      },
      web: {
        boxShadow: '0 4px 16px rgba(62, 39, 35, 0.08)',
      } as any,
    }),
  },
  elevated: {
    ...Platform.select({
      ios: {
        shadowColor: Palette.primaryRed,
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.14,
        shadowRadius: 14,
      },
      android: {
        elevation: 6,
      },
      web: {
        boxShadow: '0 6px 20px rgba(185, 28, 28, 0.15)',
      } as any,
    }),
  },
  floating: {
    ...Platform.select({
      ios: {
        shadowColor: Palette.brandCharcoal,
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.18,
        shadowRadius: 20,
      },
      android: {
        elevation: 8,
      },
      web: {
        boxShadow: '0 8px 24px rgba(31, 31, 31, 0.18)',
      } as any,
    }),
  },
  modal: {
    ...Platform.select({
      ios: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 12 },
        shadowOpacity: 0.24,
        shadowRadius: 28,
      },
      android: {
        elevation: 12,
      },
      web: {
        boxShadow: '0 12px 36px rgba(0, 0, 0, 0.22)',
      } as any,
    }),
  },
});

export const Typography = StyleSheet.create({
  display: {
    fontSize: 26,
    fontWeight: '900',
    color: Palette.brandCharcoal,
    letterSpacing: -0.5,
  },
  pageTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: Palette.brandCharcoal,
    letterSpacing: -0.3,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: Palette.brandCharcoal,
    letterSpacing: -0.2,
  },
  sectionSubtitle: {
    fontSize: 12,
    fontWeight: '500',
    color: Palette.textSecondary,
    marginTop: 2,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: Palette.brandCharcoal,
  },
  productName: {
    fontSize: 15,
    fontWeight: '800',
    color: Palette.brandCharcoal,
    letterSpacing: -0.1,
  },
  body: {
    fontSize: 13,
    fontWeight: '400',
    color: Palette.textSecondary,
    lineHeight: 18,
  },
  caption: {
    fontSize: 11,
    fontWeight: '500',
    color: Palette.textMuted,
    lineHeight: 15,
  },
  pricePrimary: {
    fontSize: 16,
    fontWeight: '900',
    color: Palette.primaryRed,
  },
  priceLarge: {
    fontSize: 22,
    fontWeight: '900',
    color: Palette.primaryRed,
  },
  pricePrefix: {
    fontSize: 10,
    fontWeight: '700',
    color: Palette.textMuted,
    textTransform: 'uppercase',
  },
  badge: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  button: {
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 0.2,
    color: '#FFFFFF',
  },
});

/**
 * Mobile-first geometry and ergonomics constants
 * Calibrated for Xiaomi Redmi 13C (360dp logical width)
 */
export const LayoutMetrics = {
  minTouchTarget: 44,
  screenPadding: 14,
  horizontalShelfCardWidth: 232,
  heroBannerMaxHeight: 138,
} as const;

