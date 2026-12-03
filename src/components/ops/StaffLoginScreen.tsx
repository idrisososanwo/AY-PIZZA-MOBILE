/**
 * AY Pizza Operations — Staff Login Screen
 *
 * Provides a dedicated, professional authentication screen for AY Pizza staff:
 * - Kitchen Staff
 * - Delivery Riders
 * - Counter Clerks
 * - Store Managers & Administrators
 *
 * Strictly blocks customer registration and consumer promotional content.
 */

import React, { useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Keyboard,
  TouchableOpacity,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Palette, Radius, Spacing, Typography, Shadows } from '../../theme';
import { AYButton } from '../ui/AYButton';
import { AYInput } from '../ui/AYInput';
import { AYBadge } from '../ui/AYBadge';
import { signInStaff, StaffProfile } from '../../domains/auth/ops-auth-service';

interface StaffLoginScreenProps {
  onLoginSuccess: (staff: StaffProfile) => void;
}

export const StaffLoginScreen: React.FC<StaffLoginScreenProps> = ({ onLoginSuccess }) => {
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSignIn = async () => {
    Keyboard.dismiss();
    setErrorMessage(null);

    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setErrorMessage('Please enter both your staff email and password.');
      return;
    }

    try {
      setLoading(true);
      const res = await signInStaff(cleanEmail, password);

      if (res.success && res.verification.status === 'AUTHORIZED') {
        onLoginSuccess(res.verification.staff);
      } else {
        const errorMsg =
          res.error ||
          (res.verification.status === 'CUSTOMER_REJECTED' ||
          res.verification.status === 'UNPROVISIONED' ||
          res.verification.status === 'ERROR'
            ? res.verification.message
            : 'Access denied. Please check your credentials.');
        setErrorMessage(errorMsg);
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'An unexpected error occurred during login.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.keyboardContainer}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingTop: insets.top + Spacing.xxl, paddingBottom: insets.bottom + Spacing.xxl },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        {/* Header & Branding */}
        <View style={styles.headerWrap}>
          <View style={styles.brandBadgeRow}>
            <Text style={styles.logoEmoji}>🍕</Text>
            <Text style={styles.brandTitle}>AY PIZZA</Text>
          </View>
          <View style={styles.badgeRow}>
            <AYBadge label="OPERATIONS PORTAL" variant="promo" />
            <AYBadge label="STAFF ONLY" variant="culinary" />
          </View>
          <Text style={styles.subTitle}>
            Authorized Personnel Access — UNILAG Campus Store
          </Text>
        </View>

        {/* Login Card */}
        <View style={styles.cardContainer}>
          <Text style={styles.cardHeader}>Staff Sign-In</Text>
          <Text style={styles.cardSub}>
            Sign in with your store-provisioned staff credentials.
          </Text>

          {/* Error Banner */}
          {errorMessage ? (
            <View style={styles.errorBanner} accessibilityRole="alert">
              <Text style={styles.errorIcon}>⚠️</Text>
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          ) : null}

          {/* Email Input */}
          <AYInput
            label="Staff Email"
            placeholder="e.g. staff.name@aypizza.ng"
            value={email}
            onChangeText={(text) => {
              setEmail(text);
              if (errorMessage) setErrorMessage(null);
            }}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            accessibilityLabel="Staff email input"
            testID="staff-email-input"
            containerStyle={styles.inputSpacing}
          />

          {/* Password Input with Visibility Control */}
          <AYInput
            label="Password"
            placeholder="••••••••••••"
            value={password}
            onChangeText={(text) => {
              setPassword(text);
              if (errorMessage) setErrorMessage(null);
            }}
            secureTextEntry={!showPassword}
            autoCapitalize="none"
            accessibilityLabel="Staff password input"
            testID="staff-password-input"
            rightIcon={
              <TouchableOpacity
                onPress={() => setShowPassword(!showPassword)}
                style={styles.toggleVisibilityBtn}
                accessibilityRole="button"
                accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
              >
                <Text style={styles.toggleVisibilityText}>
                  {showPassword ? 'Hide' : 'Show'}
                </Text>
              </TouchableOpacity>
            }
            containerStyle={styles.inputSpacing}
          />

          {/* Sign In Button */}
          <AYButton
            title={loading ? 'Verifying Credentials...' : 'Sign In to Operations'}
            onPress={handleSignIn}
            loading={loading}
            disabled={loading}
            size="lg"
            variant="primary"
            style={styles.signInButton}
            testID="staff-signin-btn"
          />

          {/* Access Notice */}
          <View style={styles.noticeBox}>
            <Text style={styles.noticeTitle}>Notice for Customers</Text>
            <Text style={styles.noticeText}>
              This application is exclusively for store operations (kitchen staff, couriers, counter clerks, and store managers). To place pizza and ice cream orders, please download and use the AY Pizza Customer app.
            </Text>
          </View>
        </View>

        {/* Security Footer */}
        <View style={styles.footerWrap}>
          <Text style={styles.footerSecurity}>
            🔒 Secured with Enterprise Role-Based Access Control
          </Text>
          <Text style={styles.footerSub}>
            Staff accounts are strictly provisioned by store management. Public registration is disabled.
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  keyboardContainer: {
    flex: 1,
    backgroundColor: Palette.canvasCream,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: Spacing.xl,
    justifyContent: 'center',
  },
  headerWrap: {
    alignItems: 'center',
    marginBottom: Spacing.xl,
  },
  brandBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginBottom: Spacing.xs,
  },
  logoEmoji: {
    fontSize: 32,
  },
  brandTitle: {
    ...Typography.display,
    color: Palette.primaryRed,
    letterSpacing: 0.5,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginTop: Spacing.xs,
    marginBottom: Spacing.sm,
  },
  subTitle: {
    ...Typography.caption,
    color: Palette.textMuted,
    textAlign: 'center',
  },
  cardContainer: {
    backgroundColor: Palette.cardWhite,
    borderRadius: Radius.lg,
    padding: Spacing.xl,
    ...Shadows.card,
    borderWidth: 1,
    borderColor: Palette.borderLight,
  },
  cardHeader: {
    ...Typography.pageTitle,
    color: Palette.textPrimary,
    marginBottom: Spacing.xs,
  },
  cardSub: {
    ...Typography.body,
    color: Palette.textMuted,
    marginBottom: Spacing.lg,
  },
  inputSpacing: {
    marginBottom: Spacing.md,
  },
  toggleVisibilityBtn: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
    minHeight: 44,
    justifyContent: 'center',
  },
  toggleVisibilityText: {
    ...Typography.caption,
    fontWeight: '700',
    color: Palette.primaryRed,
  },
  signInButton: {
    marginTop: Spacing.sm,
    marginBottom: Spacing.lg,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: Palette.statusDangerBg,
    borderWidth: 1,
    borderColor: Palette.borderBrandRed,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    gap: Spacing.sm,
  },
  errorIcon: {
    fontSize: 16,
    marginTop: 2,
  },
  errorText: {
    flex: 1,
    ...Typography.body,
    color: Palette.primaryRed,
    lineHeight: 20,
  },
  noticeBox: {
    backgroundColor: Palette.surfaceCream,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderLeftWidth: 3,
    borderLeftColor: Palette.goldenOrange,
  },
  noticeTitle: {
    ...Typography.cardTitle,
    fontSize: 13,
    color: Palette.textPrimary,
    marginBottom: 2,
  },
  noticeText: {
    ...Typography.caption,
    color: Palette.textSecondary,
    lineHeight: 18,
  },
  footerWrap: {
    marginTop: Spacing.xl,
    alignItems: 'center',
    gap: Spacing.xs,
  },
  footerSecurity: {
    ...Typography.caption,
    fontWeight: '700',
    color: Palette.textPrimary,
    textAlign: 'center',
  },
  footerSub: {
    ...Typography.caption,
    color: Palette.textMuted,
    textAlign: 'center',
    maxWidth: 320,
  },
});
