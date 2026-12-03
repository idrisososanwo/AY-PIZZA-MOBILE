/**
 * AY Pizza Operations — Staff Landing Screen (Phase 2.3.2)
 *
 * Displays the verified staff identity, assigned operational role, and
 * a clear preparation status until dedicated role workspaces are activated.
 */

import React, { useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Palette, Radius, Spacing, Typography, Shadows } from '../../theme';
import { AYButton } from '../ui/AYButton';
import { AYBadge, type AYBadgeVariant } from '../ui/AYBadge';
import { AYCard } from '../ui/AYCard';
import { StaffProfile, signOutStaff } from '../../domains/auth/ops-auth-service';
import { canAccessKitchenDisplay } from '../../domains/auth/auth-service';

interface StaffLandingScreenProps {
  staff: StaffProfile;
  onSignOut: () => void;
  onOpenKds?: () => void;
}

export const StaffLandingScreen: React.FC<StaffLandingScreenProps> = ({ staff, onSignOut, onOpenKds }) => {
  const insets = useSafeAreaInsets();
  const [signingOut, setSigningOut] = useState(false);

  const handleSignOut = async () => {
    try {
      setSigningOut(true);
      await signOutStaff();
      onSignOut();
    } finally {
      setSigningOut(false);
    }
  };

  const getRoleMetadata = (): {
    emoji: string;
    badgeVariant: AYBadgeVariant;
    roleTitle: string;
    welcomeText: string;
    workspaceStatus: string;
  } => {
    switch (staff.role) {
      case 'rider':
        return {
          emoji: '🛵',
          badgeVariant: 'culinary',
          roleTitle: 'Delivery Courier',
          welcomeText:
            'Welcome to Courier Dispatch. Your delivery pickup and navigation workspace is currently being prepared for Phase 2.3.4.',
          workspaceStatus: 'Pending Phase 2.3.4 Dispatch Module',
        };
      case 'kitchen':
        return {
          emoji: '👨‍🍳',
          badgeVariant: 'promo',
          roleTitle: 'Kitchen Chef / Oven Staff',
          welcomeText:
            'Welcome to the Kitchen Display System. Your live preparation and baking queue is integrated into the Operations root.',
          workspaceStatus: 'KDS Workspace Wired into Operations App',
        };
      case 'counter':
        return {
          emoji: '🛎️',
          badgeVariant: 'neutral',
          roleTitle: 'Counter Operations Clerk',
          welcomeText:
            'Welcome to Front Counter Operations. Order intake, counter pickup handover, and courier assignment workspaces are being prepared.',
          workspaceStatus: 'Pending Phase 2.3.5 Counter Module',
        };
      case 'manager':
        return {
          emoji: '📋',
          badgeVariant: 'stock',
          roleTitle: 'Store Operations Manager',
          welcomeText:
            'Welcome to Store Management. Operational oversight, audit logs, courier dispatch monitoring, and cancellation overrides are being prepared.',
          workspaceStatus: 'Pending Phase 2.3.6 Management Module',
        };
      case 'admin':
        return {
          emoji: '⚙️',
          badgeVariant: 'promo',
          roleTitle: 'System Administrator',
          welcomeText:
            'Welcome to System Administration. Store settings, staff role management, and operational diagnostics are being prepared.',
          workspaceStatus: 'Pending Phase 2.3.6 Admin Module',
        };
    }
  };

  const meta = getRoleMetadata();

  return (
    <View style={[styles.container, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Top Header */}
        <View style={styles.header}>
          <View style={styles.brandRow}>
            <Text style={styles.logoEmoji}>🍕</Text>
            <Text style={styles.brandTitle}>AY PIZZA</Text>
            <AYBadge label="OPERATIONS" variant="promo" />
          </View>
          <Text style={styles.storeSub}>UNILAG Campus Store — King Jaja Hall</Text>
        </View>

        {/* Profile Card */}
        <AYCard style={styles.profileCard}>
          <View style={styles.profileHeader}>
            <View style={styles.roleIconCircle}>
              <Text style={styles.roleEmoji}>{meta.emoji}</Text>
            </View>
            <View style={styles.profileInfo}>
              <Text style={styles.staffName} numberOfLines={1}>
                {staff.fullName || 'Authorized Staff Member'}
              </Text>
              <Text style={styles.staffEmail} numberOfLines={1}>
                {staff.email || 'No email associated'}
              </Text>
              <View style={styles.badgeWrap}>
                <AYBadge label={meta.roleTitle.toUpperCase()} variant={meta.badgeVariant} />
              </View>
            </View>
          </View>

          <View style={styles.divider} />

          {/* Role Welcome Notice */}
          <View style={styles.welcomeContainer}>
            <Text style={styles.welcomeHeader}>Role Verification Confirmed</Text>
            <Text style={styles.welcomeBody}>{meta.welcomeText}</Text>
          </View>

          {/* Development Status Indicator */}
          <View style={styles.statusBox}>
            <View style={styles.statusDot} />
            <View style={styles.statusTextWrap}>
              <Text style={styles.statusTitle}>Workspace Status</Text>
              <Text style={styles.statusDesc}>{meta.workspaceStatus}</Text>
            </View>
          </View>
        </AYCard>

        {/* Authorized KDS Navigation Bridge (Phase 2.4.7) */}
        {canAccessKitchenDisplay(staff.role) && (
          <View style={styles.kdsActionBox}>
            <AYButton
              title="Open Kitchen Display & Dispatch Queue"
              onPress={onOpenKds}
              variant="primary"
              size="lg"
              testID="open-kds-btn"
            />
          </View>
        )}

        {/* Information Box */}
        <View style={styles.securityBox}>
          <Text style={styles.securityTitle}>🔒 Security & Session Partitioning</Text>
          <Text style={styles.securityDesc}>
            Your staff session is stored under dedicated partition{' '}
            <Text style={styles.codeText}>sb-ay-pizza-ops-auth-token</Text>. It is completely
            isolated from customer shopping sessions.
          </Text>
        </View>

        {/* Sign Out Button */}
        <View style={styles.actionContainer}>
          <AYButton
            title={signingOut ? 'Signing Out...' : 'Sign Out of Operations'}
            onPress={handleSignOut}
            loading={signingOut}
            disabled={signingOut}
            variant="outline"
            size="lg"
            testID="staff-signout-btn"
          />
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Palette.canvasCream,
  },
  scrollContent: {
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.xl,
  },
  header: {
    alignItems: 'center',
    marginBottom: Spacing.xl,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginBottom: Spacing.xs,
  },
  logoEmoji: {
    fontSize: 28,
  },
  brandTitle: {
    ...Typography.sectionTitle,
    color: Palette.primaryRed,
    letterSpacing: 0.5,
  },
  storeSub: {
    ...Typography.caption,
    color: Palette.textMuted,
  },
  profileCard: {
    marginBottom: Spacing.xl,
    padding: Spacing.lg,
  },
  profileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  roleIconCircle: {
    width: 64,
    height: 64,
    borderRadius: Radius.pill,
    backgroundColor: Palette.statusDangerBg,
    borderWidth: 1,
    borderColor: Palette.borderBrandRed,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleEmoji: {
    fontSize: 32,
  },
  profileInfo: {
    flex: 1,
  },
  staffName: {
    ...Typography.cardTitle,
    color: Palette.textPrimary,
    marginBottom: 2,
  },
  staffEmail: {
    ...Typography.caption,
    color: Palette.textMuted,
    marginBottom: Spacing.xs,
  },
  badgeWrap: {
    flexDirection: 'row',
  },
  divider: {
    height: 1,
    backgroundColor: Palette.borderLight,
    marginVertical: Spacing.lg,
  },
  welcomeContainer: {
    marginBottom: Spacing.md,
  },
  welcomeHeader: {
    ...Typography.cardTitle,
    color: Palette.textPrimary,
    marginBottom: Spacing.xs,
  },
  welcomeBody: {
    ...Typography.body,
    color: Palette.textMuted,
    lineHeight: 20,
  },
  statusBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.surfaceMuted,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  statusDot: {
    width: 10,
    height: 10,
    borderRadius: Radius.pill,
    backgroundColor: Palette.goldenOrange,
  },
  statusTextWrap: {
    flex: 1,
  },
  statusTitle: {
    ...Typography.cardTitle,
    fontSize: 12,
    color: Palette.textPrimary,
  },
  statusDesc: {
    ...Typography.caption,
    color: Palette.textMuted,
    marginTop: 2,
  },
  securityBox: {
    backgroundColor: Palette.cardWhite,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.xxl,
    borderWidth: 1,
    borderColor: Palette.borderLight,
    ...Shadows.card,
  },
  securityTitle: {
    ...Typography.cardTitle,
    fontSize: 12,
    color: Palette.textPrimary,
    marginBottom: 4,
  },
  securityDesc: {
    ...Typography.caption,
    color: Palette.textMuted,
    lineHeight: 18,
  },
  codeText: {
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    color: Palette.primaryRed,
    fontWeight: '700',
  },
  kdsActionBox: {
    marginBottom: Spacing.xl,
  },
  actionContainer: {
    marginTop: Spacing.md,
  },
});
