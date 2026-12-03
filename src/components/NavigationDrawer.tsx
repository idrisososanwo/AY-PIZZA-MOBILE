import React, { useEffect, useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  Modal,
  TouchableOpacity,
  ScrollView,
  Animated,
  useWindowDimensions,
  Platform,
  BackHandler,
  Image,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Palette, Radius, Spacing } from '../theme';
import { Brand } from '../constants/brand';
import { CustomerProfile } from '../domains/customer/customer-types';
import { isStaffRole } from '../domains/auth/auth-service';
import { CustomerTab } from './BottomTabBar';
import { AYModalCloseButton } from './common/AYModalCloseButton';

const BrandLogo = require('../../assets/brand-logo.png');

export interface NavigationDrawerProps {
  visible: boolean;
  onClose: () => void;
  customer: CustomerProfile | null;
  activeTab: CustomerTab;
  onNavigateHome: () => void;
  onNavigateMenu: () => void;
  onNavigateOrders: () => void;
  onNavigateAccount: () => void;
  onOpenAddresses: () => void;
  onOpenSupport: () => void;
  onOpenPromotions?: () => void;
  onOpenAuth: (mode: 'signin' | 'signup') => void;
  onSignOut: () => void;
  onOpenKitchenDisplay?: () => void;
  activeOrdersCount?: number;
}

export const NavigationDrawer: React.FC<NavigationDrawerProps> = ({
  visible,
  onClose,
  customer,
  activeTab,
  onNavigateHome,
  onNavigateMenu,
  onNavigateOrders,
  onNavigateAccount,
  onOpenAddresses,
  onOpenSupport,
  onOpenPromotions,
  onOpenAuth,
  onSignOut,
  onOpenKitchenDisplay,
  activeOrdersCount = 0,
}) => {
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const screenWidth = windowWidth || 360;
  // Standard responsive width for 360dp phone viewports (leaves backdrop visible)
  const drawerWidth = Math.min(300, Math.max(280, screenWidth * 0.8));

  const [slideAnim] = useState(() => new Animated.Value(-drawerWidth));
  const [opacityAnim] = useState(() => new Animated.Value(0));

  // Handle slide-in / slide-out animations
  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.timing(slideAnim, {
          toValue: 0,
          duration: 220,
          useNativeDriver: true,
        }),
        Animated.timing(opacityAnim, {
          toValue: 1,
          duration: 220,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(slideAnim, {
          toValue: -drawerWidth,
          duration: 180,
          useNativeDriver: true,
        }),
        Animated.timing(opacityAnim, {
          toValue: 0,
          duration: 180,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [visible, drawerWidth, opacityAnim, slideAnim]);

  // Handle hardware / gesture back button on Android
  useEffect(() => {
    if (!visible) return;

    const backAction = () => {
      onClose();
      return true; // Prevents default back navigation
    };

    const backHandler = BackHandler.addEventListener('hardwareBackPress', backAction);
    return () => backHandler.remove();
  }, [visible, onClose]);

  if (!visible) return null;

  const isStaff = isStaffRole(customer?.role);
  const initials = customer?.fullName
    ? customer.fullName
        .trim()
        .split(/\s+/)
        .map((n) => n[0])
        .join('')
        .toUpperCase()
        .slice(0, 2)
    : 'AY';

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="none"
      onRequestClose={onClose}
      statusBarTranslucent={true}
    >
      <View style={styles.modalRoot}>
        {/* Backdrop overlay */}
        <Animated.View
          style={[styles.backdrop, { opacity: opacityAnim }]}
          testID="drawer-backdrop"
        >
          <TouchableOpacity
            style={styles.backdropTouchable}
            activeOpacity={1}
            onPress={onClose}
            accessibilityLabel="Close navigation drawer"
          />
        </Animated.View>

        {/* Sliding Drawer Panel */}
        <Animated.View
          style={[
            styles.drawerPanel,
            {
              width: drawerWidth,
              paddingTop: Math.max(insets.top, 16),
              paddingBottom: Math.max(insets.bottom, 16),
              transform: [{ translateX: slideAnim }],
            },
          ]}
          testID="navigation-drawer-panel"
        >
          {/* Header Brand Bar */}
          <View style={styles.drawerHeader}>
            <View style={styles.brandIdentityRow}>
              <Image source={BrandLogo} style={styles.brandLogoImage} resizeMode="contain" />
              <View style={styles.brandTitleWrap}>
                <Text style={styles.drawerBrandTitle}>{Brand.name}</Text>
                <View style={styles.unilagPill}>
                  <Text style={styles.unilagPillText}>UNILAG CAMPUS</Text>
                </View>
              </View>
            </View>

            <AYModalCloseButton
              onPress={onClose}
              variant="neutral"
              accessibilityLabel="Close drawer"
              testID="drawer-close-btn"
            />
          </View>

          {/* User Profile / Greeting Card */}
          <View style={styles.userSection}>
            {customer ? (
              <View style={styles.authenticatedProfileCard} testID="drawer-auth-profile">
                <View style={styles.avatarCircle}>
                  <Text style={styles.avatarText}>{initials}</Text>
                </View>
                <View style={styles.profileTextWrap}>
                  <View style={styles.nameBadgeRow}>
                    <Text style={styles.profileName} numberOfLines={1}>
                      {customer.fullName || 'Valued Customer'}
                    </Text>
                    {isStaff && (
                      <View style={styles.staffTag}>
                        <Text style={styles.staffTagText}>STAFF</Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.profileEmail} numberOfLines={1}>
                    {customer.email || 'No email attached'}
                  </Text>
                  {Boolean(customer.phone) && (
                    <Text style={styles.profilePhone} numberOfLines={1}>
                      📞 {customer.phone}
                    </Text>
                  )}
                </View>
              </View>
            ) : (
              <View style={styles.guestCard} testID="drawer-guest-profile">
                <View style={styles.guestGreetingRow}>
                  <View style={styles.guestAvatar}>
                    <Text style={styles.guestEmoji}>🍕</Text>
                  </View>
                  <View style={styles.guestTextWrap}>
                    <Text style={styles.guestTitle}>Welcome, Foodie!</Text>
                    <Text style={styles.guestSubtitle}>Sign in for addresses & order history</Text>
                  </View>
                </View>

                <View style={styles.guestActionButtons}>
                  <TouchableOpacity
                    style={styles.guestSignInBtn}
                    onPress={() => {
                      onClose();
                      onOpenAuth('signin');
                    }}
                    activeOpacity={0.85}
                    testID="drawer-signin-btn"
                  >
                    <Text style={styles.guestSignInText}>Sign In</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.guestSignUpBtn}
                    onPress={() => {
                      onClose();
                      onOpenAuth('signup');
                    }}
                    activeOpacity={0.85}
                    testID="drawer-signup-btn"
                  >
                    <Text style={styles.guestSignUpText}>Register</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </View>

          {/* Navigation Links ScrollBody */}
          <ScrollView
            style={styles.scrollNav}
            contentContainerStyle={styles.scrollNavContent}
            showsVerticalScrollIndicator={false}
          >
            <Text style={styles.navSectionLabel}>EXPLORE & ORDER</Text>

            {/* 1. Home */}
            <TouchableOpacity
              style={[styles.navItem, activeTab === 'home' && styles.navItemActive]}
              onPress={() => {
                onClose();
                onNavigateHome();
              }}
              activeOpacity={0.75}
              testID="drawer-nav-home"
            >
              <Text style={styles.navIcon}>🍕</Text>
              <Text style={[styles.navLabel, activeTab === 'home' && styles.navLabelActive]}>
                Home
              </Text>
              {activeTab === 'home' && <View style={styles.activeIndicator} />}
            </TouchableOpacity>

            {/* 2. Menu */}
            <TouchableOpacity
              style={[styles.navItem, activeTab === 'menu' && styles.navItemActive]}
              onPress={() => {
                onClose();
                onNavigateMenu();
              }}
              activeOpacity={0.75}
              testID="drawer-nav-menu"
            >
              <Text style={styles.navIcon}>📖</Text>
              <Text style={[styles.navLabel, activeTab === 'menu' && styles.navLabelActive]}>
                Explore Menu
              </Text>
              {activeTab === 'menu' && <View style={styles.activeIndicator} />}
            </TouchableOpacity>

            {/* 3. My Orders */}
            <TouchableOpacity
              style={[styles.navItem, activeTab === 'orders' && styles.navItemActive]}
              onPress={() => {
                onClose();
                onNavigateOrders();
              }}
              activeOpacity={0.75}
              testID="drawer-nav-orders"
            >
              <Text style={styles.navIcon}>🧾</Text>
              <Text style={[styles.navLabel, activeTab === 'orders' && styles.navLabelActive]}>
                My Orders
              </Text>
              {activeOrdersCount > 0 && (
                <View style={styles.orderCountBadge} testID="drawer-orders-badge">
                  <Text style={styles.orderCountBadgeText}>{String(activeOrdersCount)}</Text>
                </View>
              )}
              {activeTab === 'orders' && <View style={styles.activeIndicator} />}
            </TouchableOpacity>

            {/* 4. Promotions & Offers */}
            <TouchableOpacity
              style={styles.navItem}
              onPress={() => {
                onClose();
                onOpenPromotions?.();
              }}
              activeOpacity={0.75}
              testID="drawer-nav-promotions"
            >
              <Text style={styles.navIcon}>🏷️</Text>
              <Text style={styles.navLabel}>Promotions & Offers</Text>
            </TouchableOpacity>

            <View style={styles.divider} />
            <Text style={styles.navSectionLabel}>ACCOUNT & PREFERENCES</Text>

            {/* 4. Saved Addresses */}
            <TouchableOpacity
              style={styles.navItem}
              onPress={() => {
                onClose();
                onOpenAddresses();
              }}
              activeOpacity={0.75}
              testID="drawer-nav-addresses"
            >
              <Text style={styles.navIcon}>📍</Text>
              <Text style={styles.navLabel}>Saved Addresses</Text>
            </TouchableOpacity>

            {/* 5. My Account */}
            <TouchableOpacity
              style={[styles.navItem, activeTab === 'account' && styles.navItemActive]}
              onPress={() => {
                onClose();
                onNavigateAccount();
              }}
              activeOpacity={0.75}
              testID="drawer-nav-account"
            >
              <Text style={styles.navIcon}>👤</Text>
              <Text style={[styles.navLabel, activeTab === 'account' && styles.navLabelActive]}>
                My Account
              </Text>
              {activeTab === 'account' && <View style={styles.activeIndicator} />}
            </TouchableOpacity>

            {/* 6. Help & Support */}
            <TouchableOpacity
              style={styles.navItem}
              onPress={() => {
                onClose();
                onOpenSupport();
              }}
              activeOpacity={0.75}
              testID="drawer-nav-support"
            >
              <Text style={styles.navIcon}>💬</Text>
              <Text style={styles.navLabel}>Help & Support</Text>
            </TouchableOpacity>

            {/* 7. Staff KDS (Strictly visible only if staff) */}
            {isStaff && (
              <TouchableOpacity
                style={[styles.navItem, styles.staffNavItem]}
                onPress={() => {
                  onClose();
                  onOpenKitchenDisplay?.();
                }}
                activeOpacity={0.75}
                testID="drawer-nav-staff-kds"
              >
                <Text style={styles.navIcon}>👨‍🍳</Text>
                <Text style={styles.staffNavLabel}>Kitchen Display (Staff)</Text>
              </TouchableOpacity>
            )}
          </ScrollView>

          {/* Drawer Footer */}
          <View style={styles.drawerFooter}>
            {customer && (
              <TouchableOpacity
                style={styles.signOutBtn}
                onPress={() => {
                  onClose();
                  onSignOut();
                }}
                activeOpacity={0.8}
                testID="drawer-signout-btn"
              >
                <Text style={styles.signOutIcon}>🚪</Text>
                <Text style={styles.signOutText}>Sign Out</Text>
              </TouchableOpacity>
            )}

            <View style={styles.footerBrandNote}>
              <Text style={styles.footerBrandTitle}>AY Pizza & Ice Cream</Text>
              <Text style={styles.footerBrandDesc}>Opposite King Jaja Hall, UNILAG Main Campus</Text>
            </View>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalRoot: {
    flex: 1,
    flexDirection: 'row',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(31, 20, 15, 0.58)',
  },
  backdropTouchable: {
    flex: 1,
  },
  drawerPanel: {
    height: '100%',
    backgroundColor: Palette.cardWhite,
    borderTopRightRadius: Radius.xl,
    borderBottomRightRadius: Radius.xl,
    ...Platform.select({
      ios: {
        shadowColor: Palette.chocolateBrown,
        shadowOffset: { width: 4, height: 0 },
        shadowOpacity: 0.22,
        shadowRadius: 18,
      },
      android: {
        elevation: 16,
      },
    }),
  },
  drawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Palette.borderSubtle,
  },
  brandIdentityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  brandLogoImage: {
    width: 40,
    height: 40,
    borderRadius: Radius.sm,
    marginRight: Spacing.sm + 2,
  },
  brandTitleWrap: {
    flex: 1,
  },
  drawerBrandTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: Palette.chocolateBrown,
    letterSpacing: 0.3,
  },
  unilagPill: {
    alignSelf: 'flex-start',
    backgroundColor: Palette.surfaceCream,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radius.xs,
    borderWidth: 1,
    borderColor: Palette.borderGold,
    marginTop: 3,
  },
  unilagPillText: {
    fontSize: 9,
    fontWeight: '900',
    color: Palette.textGold,
    letterSpacing: 0.5,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: Radius.pill,
    backgroundColor: Palette.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: Spacing.sm,
    borderWidth: 1,
    borderColor: Palette.borderSubtle,
  },
  closeBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: Palette.brandCharcoal,
  },
  userSection: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    backgroundColor: Palette.surfaceMuted,
    borderBottomWidth: 1,
    borderBottomColor: Palette.borderSubtle,
  },
  authenticatedProfileCard: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: Palette.primaryRed,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.md,
    shadowColor: Palette.primaryRed,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 4,
  },
  avatarText: {
    fontSize: 16,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  profileTextWrap: {
    flex: 1,
  },
  nameBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  profileName: {
    fontSize: 15,
    fontWeight: '800',
    color: Palette.brandCharcoal,
  },
  staffTag: {
    backgroundColor: Palette.chocolateBrown,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: Radius.xs,
  },
  staffTagText: {
    fontSize: 9,
    fontWeight: '900',
    color: Palette.goldenOrange,
    letterSpacing: 0.5,
  },
  profileEmail: {
    fontSize: 12,
    color: Palette.textSecondary,
    marginTop: 2,
  },
  profilePhone: {
    fontSize: 11,
    color: Palette.textMuted,
    marginTop: 2,
  },
  guestCard: {
    paddingVertical: 4,
  },
  guestGreetingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  guestAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: Palette.surfaceCream,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Palette.borderGold,
    marginRight: Spacing.md,
  },
  guestEmoji: {
    fontSize: 22,
  },
  guestTextWrap: {
    flex: 1,
  },
  guestTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: Palette.brandCharcoal,
  },
  guestSubtitle: {
    fontSize: 11,
    color: Palette.textSecondary,
    marginTop: 2,
  },
  guestActionButtons: {
    flexDirection: 'row',
    gap: 8,
  },
  guestSignInBtn: {
    flex: 1,
    minHeight: 42,
    backgroundColor: Palette.primaryRed,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: Palette.primaryRed,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 2,
  },
  guestSignInText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  guestSignUpBtn: {
    flex: 1,
    minHeight: 42,
    backgroundColor: Palette.cardWhite,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: Palette.chocolateBrown,
  },
  guestSignUpText: {
    fontSize: 13,
    fontWeight: '800',
    color: Palette.chocolateBrown,
  },
  scrollNav: {
    flex: 1,
  },
  scrollNavContent: {
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.lg,
  },
  navSectionLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: Palette.textMuted,
    letterSpacing: 0.8,
    marginBottom: 6,
    marginTop: 4,
    paddingHorizontal: Spacing.sm,
  },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    borderRadius: Radius.md,
    marginBottom: 4,
  },
  navItemActive: {
    backgroundColor: Palette.surfaceCream,
    borderWidth: 1,
    borderColor: Palette.borderBrandRed,
  },
  navIcon: {
    fontSize: 18,
    width: 28,
    textAlign: 'center',
    marginRight: Spacing.sm + 2,
  },
  navLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: Palette.brandCharcoal,
    flex: 1,
  },
  navLabelActive: {
    color: Palette.primaryRed,
    fontWeight: '800',
  },
  activeIndicator: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Palette.primaryRed,
    marginLeft: 6,
  },
  orderCountBadge: {
    backgroundColor: Palette.primaryRed,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radius.pill,
    marginRight: 4,
  },
  orderCountBadgeText: {
    fontSize: 11,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  staffNavItem: {
    backgroundColor: 'rgba(62, 39, 35, 0.05)',
    borderWidth: 1,
    borderColor: Palette.borderMedium,
    marginTop: 6,
  },
  staffNavLabel: {
    fontSize: 14,
    fontWeight: '800',
    color: Palette.chocolateBrown,
    flex: 1,
  },
  divider: {
    height: 1,
    backgroundColor: Palette.borderSubtle,
    marginVertical: 10,
    marginHorizontal: Spacing.sm,
  },
  drawerFooter: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Palette.borderSubtle,
    backgroundColor: Palette.cardWhite,
  },
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.borderBrandRed,
    backgroundColor: Palette.statusDangerBg,
    marginBottom: Spacing.md,
  },
  signOutIcon: {
    fontSize: 16,
    marginRight: 6,
  },
  signOutText: {
    fontSize: 13,
    fontWeight: '800',
    color: Palette.primaryRed,
  },
  footerBrandNote: {
    alignItems: 'center',
    paddingBottom: 4,
  },
  footerBrandTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: Palette.chocolateBrown,
  },
  footerBrandDesc: {
    fontSize: 10,
    color: Palette.textMuted,
    marginTop: 1,
    textAlign: 'center',
  },
});
