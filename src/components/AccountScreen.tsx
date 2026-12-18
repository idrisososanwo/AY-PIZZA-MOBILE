import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Alert,
  Switch,
  ActivityIndicator,
} from 'react-native';
import { FontFamilies, Palette, Radius, Spacing, Typography } from '../theme';
import { CustomerProfile } from '../domains/customer/customer-types';
import { isStaffRole, signOutUser } from '../domains/auth/auth-service';
import { notificationService, NotificationPermissionState } from '../domains/notifications/notification-service';
import { AYIcon } from './ui';
import { AuthModal } from './AuthModal';
import { EditProfileModal } from './EditProfileModal';
import { SavedAddressesModal } from './SavedAddressesModal';
import { SupportModal } from './SupportModal';
import { TermsPrivacyModal } from './TermsPrivacyModal';
import { AccountDeletionModal } from './AccountDeletionModal';

interface AccountScreenProps {
  customer: CustomerProfile | null;
  onRefreshProfile: () => void;
  onAccountDeleted?: () => void | Promise<void>;
  onOpenKitchenDisplay: () => void;
  onNavigateToOrders: () => void;
  onNavigateToHome?: () => void;
  suppressAuthModal?: boolean;
  onRecoveryRequested?: () => void;
}

export const AccountScreen: React.FC<AccountScreenProps> = ({
  customer,
  onRefreshProfile,
  onAccountDeleted,
  onOpenKitchenDisplay,
  onNavigateToOrders,
  onNavigateToHome,
  suppressAuthModal = false,
  onRecoveryRequested,
}) => {
  // Modal states
  const [authModalVisible, setAuthModalVisible] = useState(false);
  const [prevSuppressAuthModal, setPrevSuppressAuthModal] = useState(suppressAuthModal);
  const [authModalMode, setAuthModalMode] = useState<'signin' | 'signup' | 'forgot'>('signin');
  const [authSessionKey, setAuthSessionKey] = useState(0);
  const [editProfileVisible, setEditProfileVisible] = useState(false);
  const [addressesVisible, setAddressesVisible] = useState(false);
  const [supportVisible, setSupportVisible] = useState(false);
  const [termsPrivacyVisible, setTermsPrivacyVisible] = useState(false);
  const [termsPrivacyType, setTermsPrivacyType] = useState<'terms' | 'privacy'>('terms');
  const [deletionVisible, setDeletionVisible] = useState(false);

  if (suppressAuthModal !== prevSuppressAuthModal) {
    setPrevSuppressAuthModal(suppressAuthModal);
    if (suppressAuthModal && authModalVisible) {
      setAuthModalVisible(false);
    }
  }

  // Notification status
  const [notifState, setNotifState] = useState<NotificationPermissionState>('undetermined');
  const [notifLoading, setNotifLoading] = useState(false);

  useEffect(() => {
    notificationService.checkPermissionStatus().then(setNotifState);
    if (!customer) {
      onRefreshProfile();
    }
  }, [customer, onRefreshProfile]);

  const handleToggleNotifications = async () => {
    if (notifState === 'granted') {
      Alert.alert(
        'Notifications Enabled',
        'Push notifications are currently active for order status updates. You can adjust permissions in device settings.'
      );
      return;
    }

    try {
      setNotifLoading(true);
      const res = await notificationService.requestPermissionAndRegister();
      setNotifState(res.status);
      if (res.success) {
        Alert.alert('Notifications Enabled', 'You will now receive instant alerts for baking and delivery milestones!');
      } else if (res.canAskAgain === false) {
        Alert.alert(
          'Permission Required',
          res.error || 'Please enable notifications in your device settings to receive order alerts.',
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Open Settings',
              onPress: () => notificationService.openDeviceSettings(),
            },
          ]
        );
      } else if (res.error) {
        Alert.alert('Notice', res.error);
      }
    } finally {
      setNotifLoading(false);
    }
  };

  const handleSignOut = () => {
    Alert.alert(
      'Sign Out of AY Pizza?',
      'You can still place guest orders and view guest receipts by order reference without signing in.',
      [
        { text: 'Stay Signed In', style: 'cancel' },
        {
          text: 'Sign Out',
          style: 'destructive',
          onPress: async () => {
            await notificationService.deactivateCurrentToken('User Logged Out');
            await signOutUser();
            onRefreshProfile();
          },
        },
      ]
    );
  };

  const openAuthInMode = (nextMode: 'signin' | 'signup' | 'forgot') => {
    setAuthModalMode(nextMode);
    setAuthSessionKey((prev) => prev + 1);
    setAuthModalVisible(true);
  };

  const isStaff = isStaffRole(customer?.role);

  return (
    <View style={styles.screenRoot}>
      {/* Contextual Screen Header matching sibling OrdersScreen */}
      <View style={styles.headerBlock}>
        <View style={styles.headerTitleGroup}>
          <Text style={styles.headerEyebrow}>PROFILE & SETTINGS</Text>
          <Text style={styles.headerTitle}>Account</Text>
        </View>
        <View style={styles.sessionStatusPill}>
          <Text style={styles.sessionStatusText}>
            {customer ? 'Signed In' : 'Guest Mode'}
          </Text>
        </View>
      </View>

      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* 1. OVERVIEW HEADER CARD (Stitch Dark Chocolate Session vs Guest Welcome) */}
        {customer ? (
          <View style={styles.profileOverviewCard}>
            <View style={styles.profileTopRow}>
              <View style={styles.avatarCircle}>
                {customer.fullName ? (
                  <Text style={styles.avatarText}>
                    {customer.fullName.charAt(0).toUpperCase()}
                  </Text>
                ) : (
                  <AYIcon name="person" size={24} color={Palette.chocolateBrown} />
                )}
              </View>
              <View style={styles.profileInfo}>
                <View style={styles.nameRow}>
                  <Text style={styles.customerName} numberOfLines={1}>
                    {customer.fullName || 'Valued Customer'}
                  </Text>
                  {isStaff && (
                    <View style={styles.staffBadge}>
                      <Text style={styles.staffBadgeText}>STAFF ({customer.role.toUpperCase()})</Text>
                    </View>
                  )}
                </View>
                <Text style={styles.customerEmail} numberOfLines={1}>
                  {customer.email || 'No email attached'}
                </Text>
                {customer.phone ? (
                  <Text style={styles.customerPhone}>{customer.phone}</Text>
                ) : null}
                <Text style={styles.memberSince}>
                  Member since {new Date(customer.createdAt).toLocaleDateString()}
                </Text>
              </View>
            </View>

            <View style={styles.profileSessionFooter}>
              <Text style={styles.sessionMetaText}>Signed-in Customer Session</Text>
              <TouchableOpacity
                style={styles.viewOrdersBtn}
                onPress={onNavigateToOrders}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel="View Orders"
              >
                <Text style={styles.viewOrdersBtnText}>View Orders</Text>
                <AYIcon name="arrow_forward" size={13} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <View style={styles.guestCard}>
            <View style={styles.guestIconBox}>
              <AYIcon name="local_pizza" size={28} color={Palette.primaryRed} />
            </View>
            <Text style={styles.guestTitle}>Welcome to AY Pizza</Text>
            <Text style={styles.guestSubtitle}>
              Sign in or create an account to save campus addresses, view order history, and reorder your favorites.
            </Text>
            <View style={styles.guestButtonsRow}>
              <TouchableOpacity
                style={styles.guestSignInBtn}
                onPress={() => openAuthInMode('signin')}
                activeOpacity={0.85}
              >
                <Text style={styles.guestSignInText}>Sign In</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.guestSignUpBtn}
                onPress={() => openAuthInMode('signup')}
                activeOpacity={0.85}
              >
                <Text style={styles.guestSignUpText}>Create Account</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* 2. ORDER HISTORY SHORTCUT */}
        <View style={styles.sectionContainer}>
          <Text style={styles.sectionTitle}>Orders & Activity</Text>
          <TouchableOpacity style={styles.menuRow} onPress={onNavigateToOrders} activeOpacity={0.75}>
            <View style={styles.menuRowLeft}>
              <View style={styles.rowIconBox}>
                <AYIcon name="receipt_long" size={18} color={Palette.chocolateBrown} />
              </View>
              <View style={styles.rowTextCol}>
                <Text style={styles.menuLabel}>My Orders & Receipts</Text>
                <Text style={styles.menuSubLabel}>Live tracking, history & digital receipts</Text>
              </View>
            </View>
            <AYIcon name="chevron_right" size={18} color={Palette.textMuted} />
          </TouchableOpacity>
        </View>

        {/* 3. ACCOUNT MANAGEMENT & DELIVERY */}
        <View style={styles.sectionContainer}>
          <Text style={styles.sectionTitle}>Account & Delivery</Text>

          {customer && (
            <TouchableOpacity
              style={styles.menuRow}
              onPress={() => setEditProfileVisible(true)}
              activeOpacity={0.75}
            >
              <View style={styles.menuRowLeft}>
                <View style={styles.rowIconBox}>
                  <AYIcon name="person" size={18} color={Palette.chocolateBrown} />
                </View>
                <View style={styles.rowTextCol}>
                  <Text style={styles.menuLabel}>Personal Information</Text>
                  <Text style={styles.menuSubLabel}>Name & phone used for rider contact</Text>
                </View>
              </View>
              <AYIcon name="chevron_right" size={18} color={Palette.textMuted} />
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={styles.menuRow}
            onPress={() => setAddressesVisible(true)}
            activeOpacity={0.75}
          >
            <View style={styles.menuRowLeft}>
              <View style={styles.rowIconBox}>
                <AYIcon name="location_on" size={18} color={Palette.primaryRed} />
              </View>
              <View style={styles.rowTextCol}>
                <Text style={styles.menuLabel}>Saved Delivery Addresses</Text>
                <Text style={styles.menuSubLabel}>Manage your hostel, room & delivery locations</Text>
              </View>
            </View>
            <AYIcon name="chevron_right" size={18} color={Palette.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.menuRow}
            onPress={() => openAuthInMode('forgot')}
            activeOpacity={0.75}
          >
            <View style={styles.menuRowLeft}>
              <View style={styles.rowIconBox}>
                <AYIcon name="lock_reset" size={18} color={Palette.chocolateBrown} />
              </View>
              <View style={styles.rowTextCol}>
                <Text style={styles.menuLabel}>Password & Recovery</Text>
                <Text style={styles.menuSubLabel}>Request a verified password recovery email</Text>
              </View>
            </View>
            <AYIcon name="chevron_right" size={18} color={Palette.textMuted} />
          </TouchableOpacity>
        </View>

        {/* 4. PREFERENCES */}
        <View style={styles.sectionContainer}>
          <Text style={styles.sectionTitle}>Preferences</Text>

          <TouchableOpacity
            style={styles.menuRow}
            onPress={handleToggleNotifications}
            activeOpacity={0.75}
          >
            <View style={styles.menuRowLeft}>
              <View style={styles.rowIconBox}>
                <AYIcon name="notifications" size={18} color={Palette.chocolateBrown} />
              </View>
              <View style={styles.rowTextCol}>
                <Text style={styles.menuLabel}>Order Push Alerts</Text>
                <Text style={styles.menuSubLabel}>
                  {notifState === 'granted'
                    ? 'Enabled (Milestone alerts active)'
                    : 'Tap to enable live baking & delivery alerts'}
                </Text>
              </View>
            </View>
            {notifLoading ? (
              <ActivityIndicator size="small" color={Palette.primaryRed} />
            ) : (
              <Switch
                value={notifState === 'granted'}
                onValueChange={handleToggleNotifications}
                trackColor={{ false: '#E0D8D0', true: Palette.primaryRed }}
                thumbColor="#FFFFFF"
              />
            )}
          </TouchableOpacity>
        </View>

        {/* 5. SUPPORT & RESTAURANT INFO */}
        <View style={styles.sectionContainer}>
          <Text style={styles.sectionTitle}>Support & Information</Text>

          <TouchableOpacity
            style={styles.menuRow}
            onPress={() => setSupportVisible(true)}
            activeOpacity={0.75}
          >
            <View style={styles.menuRowLeft}>
              <View style={styles.rowIconBox}>
                <AYIcon name="support_agent" size={18} color={Palette.chocolateBrown} />
              </View>
              <View style={styles.rowTextCol}>
                <Text style={styles.menuLabel}>Help & Customer Support</Text>
                <Text style={styles.menuSubLabel}>FAQs • Counter Location • Escalations</Text>
              </View>
            </View>
            <AYIcon name="chevron_right" size={18} color={Palette.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.menuRow}
            onPress={() => {
              setTermsPrivacyType('terms');
              setTermsPrivacyVisible(true);
            }}
            activeOpacity={0.75}
          >
            <View style={styles.menuRowLeft}>
              <View style={styles.rowIconBox}>
                <AYIcon name="description" size={18} color={Palette.chocolateBrown} />
              </View>
              <View style={styles.rowTextCol}>
                <Text style={styles.menuLabel}>Terms of Service</Text>
              </View>
            </View>
            <AYIcon name="chevron_right" size={18} color={Palette.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.menuRow}
            onPress={() => {
              setTermsPrivacyType('privacy');
              setTermsPrivacyVisible(true);
            }}
            activeOpacity={0.75}
          >
            <View style={styles.menuRowLeft}>
              <View style={styles.rowIconBox}>
                <AYIcon name="lock" size={18} color={Palette.chocolateBrown} />
              </View>
              <View style={styles.rowTextCol}>
                <Text style={styles.menuLabel}>Privacy Policy</Text>
              </View>
            </View>
            <AYIcon name="chevron_right" size={18} color={Palette.textMuted} />
          </TouchableOpacity>
        </View>

        {/* 6. STAFF ONLY ROUTE (Strictly gated) */}
        {isStaff && (
          <View style={styles.sectionContainer}>
            <Text style={styles.sectionTitle}>Internal Operations</Text>
            <TouchableOpacity
              style={[styles.menuRow, styles.staffMenuRow]}
              onPress={onOpenKitchenDisplay}
              activeOpacity={0.75}
            >
              <View style={styles.menuRowLeft}>
                <View style={[styles.rowIconBox, styles.staffIconBox]}>
                  <AYIcon name="restaurant_menu" size={18} color={Palette.statusSuccess} />
                </View>
                <View style={styles.rowTextCol}>
                  <Text style={styles.staffMenuLabel}>Kitchen Display System (KDS)</Text>
                  <Text style={styles.menuSubLabel}>Manage live kitchen tickets & oven queues</Text>
                </View>
              </View>
              <AYIcon name="chevron_right" size={18} color={Palette.statusSuccess} />
            </TouchableOpacity>
          </View>
        )}

        {/* 7. ACCOUNT ACTIONS (Sign Out & Approved RPC-Backed Account Deletion) */}
        {customer && (
          <View style={styles.accountActionsGroup}>
            <TouchableOpacity style={styles.signOutBtn} onPress={handleSignOut} activeOpacity={0.8}>
              <AYIcon name="logout" size={17} color={Palette.chocolateBrown} />
              <Text style={styles.signOutText}>Sign Out</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.deleteAccountBtn}
              onPress={() => setDeletionVisible(true)}
              activeOpacity={0.75}
            >
              <AYIcon name="delete_forever" size={17} color={Palette.primaryRed} />
              <Text style={styles.deleteAccountText}>Request Account Deletion</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* App Version Info */}
        <View style={styles.versionContainer}>
          <Text style={styles.versionText}>AY Pizza Mobile • UNILAG Campus</Text>
          <Text style={styles.copyrightText}>Opposite King Jaja Hall, UNILAG, Akoka</Text>
        </View>

        <View style={{ height: 32 }} />
      </ScrollView>

      {/* Modals */}
      <AuthModal
        key={`account-auth-${authModalMode}-${authSessionKey}`}
        visible={authModalVisible}
        initialMode={authModalMode}
        onClose={() => setAuthModalVisible(false)}
        onSuccess={async () => {
          await onRefreshProfile();
        }}
        onRecoveryRequested={onRecoveryRequested}
        onNavigateHome={onNavigateToHome}
      />

      {customer && (
        <EditProfileModal
          visible={editProfileVisible}
          profile={customer}
          onClose={() => setEditProfileVisible(false)}
          onProfileUpdated={() => onRefreshProfile()}
        />
      )}

      <SavedAddressesModal
        visible={addressesVisible}
        userId={customer?.id}
        onClose={() => setAddressesVisible(false)}
      />

      <SupportModal
        visible={supportVisible}
        onClose={() => setSupportVisible(false)}
      />

      <TermsPrivacyModal
        visible={termsPrivacyVisible}
        type={termsPrivacyType}
        onClose={() => setTermsPrivacyVisible(false)}
      />

      {customer && (
        <AccountDeletionModal
          visible={deletionVisible}
          userId={customer.id}
          onClose={() => setDeletionVisible(false)}
          onSuccess={async () => {
            if (onAccountDeleted) {
              await onAccountDeleted();
            } else {
              await onRefreshProfile();
            }
          }}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  screenRoot: {
    flex: 1,
    backgroundColor: Palette.canvasCream,
  },
  headerBlock: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Palette.cardWarmIvory,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Palette.hairlineWarm,
    gap: Spacing.sm,
  },
  headerTitleGroup: {
    flex: 1,
    minWidth: 0,
  },
  headerEyebrow: {
    ...Typography.labelSm,
    color: Palette.primaryRed,
    marginBottom: 2,
  },
  headerTitle: {
    ...Typography.headlineMd,
    fontSize: 22,
    lineHeight: 28,
    color: Palette.chocolateBrown,
  },
  sessionStatusPill: {
    backgroundColor: Palette.surfaceContainer,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    borderRadius: Radius.smTight,
    paddingHorizontal: 10,
    paddingVertical: 5,
    flexShrink: 0,
  },
  sessionStatusText: {
    fontSize: 11,
    fontWeight: '700',
    color: Palette.chocolateBrown,
  },
  container: {
    flex: 1,
    backgroundColor: Palette.canvasCream,
  },
  scrollContent: {
    padding: Spacing.lg,
    paddingBottom: 88,
  },
  profileOverviewCard: {
    backgroundColor: Palette.chocolateBrown,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    marginBottom: Spacing.lg,
    gap: Spacing.md,
  },
  profileTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  avatarCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: Palette.surfaceContainer,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  avatarText: {
    fontFamily: FontFamilies.displaySemiBold,
    color: Palette.chocolateBrown,
    fontSize: 22,
    includeFontPadding: false,
  },
  profileInfo: {
    flex: 1,
    minWidth: 0,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  customerName: {
    ...Typography.headlineMd,
    fontSize: 19,
    lineHeight: 24,
    color: Palette.warmCream,
  },
  staffBadge: {
    backgroundColor: Palette.statusSuccessBg,
    borderWidth: 1,
    borderColor: 'rgba(40, 122, 75, 0.35)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radius.xs,
  },
  staffBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#DCFCE7',
  },
  customerEmail: {
    fontSize: 12,
    color: Palette.goldenOrange,
    marginTop: 2,
    fontWeight: '600',
  },
  customerPhone: {
    fontSize: 11.5,
    color: 'rgba(255, 247, 230, 0.85)',
    marginTop: 2,
    fontVariant: FontFamilies.tabularVariant,
  },
  memberSince: {
    fontSize: 10.5,
    color: 'rgba(255, 247, 230, 0.68)',
    marginTop: 3,
    fontVariant: FontFamilies.tabularVariant,
  },
  profileSessionFooter: {
    paddingTop: Spacing.sm + 2,
    borderTopWidth: 1,
    borderTopColor: 'rgba(211, 195, 192, 0.25)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  sessionMetaText: {
    fontSize: 11.5,
    color: 'rgba(255, 247, 230, 0.88)',
    fontWeight: '500',
  },
  viewOrdersBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Palette.primaryRed,
    paddingHorizontal: Spacing.md,
    minHeight: 40,
    borderRadius: Radius.smTight,
  },
  viewOrdersBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  guestCard: {
    backgroundColor: Palette.cardWarmIvory,
    borderRadius: Radius.lg,
    padding: Spacing.xl,
    marginBottom: Spacing.lg,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
  },
  guestIconBox: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Palette.surfaceContainer,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.sm + 2,
  },
  guestTitle: {
    ...Typography.headlineMd,
    fontSize: 20,
    lineHeight: 26,
    color: Palette.chocolateBrown,
    marginBottom: 4,
    textAlign: 'center',
  },
  guestSubtitle: {
    fontSize: 13,
    color: Palette.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: Spacing.lg,
    maxWidth: 290,
  },
  guestButtonsRow: {
    flexDirection: 'row',
    gap: Spacing.md,
    width: '100%',
  },
  guestSignInBtn: {
    flex: 1,
    backgroundColor: Palette.surfaceContainer,
    paddingVertical: 12,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
  },
  guestSignInText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: Palette.chocolateBrown,
  },
  guestSignUpBtn: {
    flex: 1,
    backgroundColor: Palette.primaryRed,
    paddingVertical: 12,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
  },
  guestSignUpText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  sectionContainer: {
    backgroundColor: Palette.cardWarmIvory,
    borderRadius: Radius.lg,
    marginBottom: Spacing.md + 2,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    overflow: 'hidden',
  },
  sectionTitle: {
    ...Typography.labelSm,
    color: Palette.primaryRed,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md + 2,
    paddingBottom: Spacing.xs + 2,
  },
  menuRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    minHeight: 52,
    borderTopWidth: 1,
    borderTopColor: Palette.hairlineWarm,
    gap: Spacing.sm,
  },
  menuRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    minWidth: 0,
    gap: Spacing.md,
  },
  rowIconBox: {
    width: 34,
    height: 34,
    borderRadius: Radius.smTight,
    backgroundColor: Palette.surfaceContainer,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  rowTextCol: {
    flex: 1,
    minWidth: 0,
  },
  menuLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: Palette.chocolateBrown,
  },
  menuSubLabel: {
    fontSize: 11.5,
    color: Palette.textSecondary,
    marginTop: 1.5,
  },
  staffMenuRow: {
    backgroundColor: '#F6FFF8',
  },
  staffIconBox: {
    backgroundColor: Palette.statusSuccessBg,
  },
  staffMenuLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: Palette.statusSuccess,
  },
  accountActionsGroup: {
    gap: Spacing.sm + 2,
    marginTop: Spacing.xs,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Palette.hairlineWarm,
  },
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    backgroundColor: Palette.cardWarmIvory,
    borderWidth: 1,
    borderColor: Palette.chocolateBrown,
    borderRadius: Radius.sm,
    paddingVertical: 12,
    minHeight: 48,
  },
  signOutText: {
    fontSize: 14,
    fontWeight: '700',
    color: Palette.chocolateBrown,
  },
  deleteAccountBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    backgroundColor: Palette.canvasCream,
    borderWidth: 1,
    borderColor: Palette.borderBrandRed,
    borderRadius: Radius.sm,
    paddingVertical: 11,
    minHeight: 44,
  },
  deleteAccountText: {
    fontSize: 13,
    fontWeight: '700',
    color: Palette.primaryRed,
  },
  versionContainer: {
    alignItems: 'center',
    paddingVertical: Spacing.lg,
  },
  versionText: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.textSecondary,
  },
  copyrightText: {
    fontSize: 11,
    color: Palette.textMuted,
    marginTop: 2,
  },
});
