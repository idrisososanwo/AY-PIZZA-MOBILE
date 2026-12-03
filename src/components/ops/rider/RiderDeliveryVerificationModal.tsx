/**
 * AY Pizza Operations — Rider Delivery Verification Code Modal
 *
 * Prompts an assigned courier to enter the customer's 4-digit
 * DELIVERY VERIFICATION CODE (supporting legacy 6-digit active codes during rollout)
 * before completing delivery handover.
 *
 * Security & Reliability:
 * - Never performs client-side code matching; delegates strictly to `verifyDeliveryCode`.
 * - Enforces single in-flight submission to prevent accidental duplicate taps.
 * - Preserves pending IN_TRANSIT state cleanly on network errors or wrong codes.
 */

import React, { useState, useRef } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Palette, Radius, Spacing, Typography, Shadows } from '../../../theme';
import { AYButton } from '../../ui/AYButton';
import { AYModalCloseButton } from '../../common/AYModalCloseButton';
import {
  RiderDelivery,
  verifyDeliveryCode,
  VerifyDeliveryCodeResult,
} from '../../../domains/rider/rider-service';

interface RiderDeliveryVerificationModalProps {
  visible: boolean;
  delivery: RiderDelivery | null;
  onClose: () => void;
  onVerified: (delivery: RiderDelivery, result: VerifyDeliveryCodeResult) => void;
}

export const RiderDeliveryVerificationModal: React.FC<RiderDeliveryVerificationModalProps> = ({
  visible,
  delivery,
  onClose,
  onVerified,
}) => {
  const insets = useSafeAreaInsets();
  const [codeInput, setCodeInput] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [remainingAttempts, setRemainingAttempts] = useState<number | null>(null);
  const isSubmittingRef = useRef(false);

  const handleCodeChange = (raw: string) => {
    const digitsOnly = raw.replace(/\D/g, '').slice(0, 6);
    setCodeInput(digitsOnly);
    if (errorMessage) {
      setErrorMessage(null);
    }
  };

  const handleSubmit = async () => {
    if (!delivery || isSubmittingRef.current) return;

    const cleanCode = codeInput.replace(/\D/g, '');
    if (cleanCode.length !== 4 && cleanCode.length !== 6) {
      setErrorMessage(
        "Please enter the customer's 4-digit numeric delivery code (or 6-digit legacy code)."
      );
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const result = await verifyDeliveryCode(delivery.id, cleanCode, delivery.status);

      if (result.success) {
        onVerified(delivery, result);
        return;
      }

      setRemainingAttempts(
        typeof result.remainingAttempts === 'number' ? result.remainingAttempts : null
      );
      setErrorMessage(
        result.message || 'Verification failed. Confirm the verification code with the customer.'
      );
    } catch (err: any) {
      setErrorMessage(
        err?.message ||
          'Network error during verification. Delivery was not completed — please try again.'
      );
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleProtectedClose = () => {
    if (isSubmittingRef.current || isSubmitting) return;
    setCodeInput('');
    setErrorMessage(null);
    setRemainingAttempts(null);
    onClose();
  };

  const isCodeComplete = codeInput.length === 4 || codeInput.length === 6;

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent
      onRequestClose={handleProtectedClose}
      testID="rider-verify-delivery-modal"
    >
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View
          style={[
            styles.card,
            { marginBottom: Math.max(insets.bottom, Spacing.md) },
          ]}
        >
          <View style={styles.headerRow}>
            <View style={{ flex: 1, marginRight: Spacing.sm }}>
              <Text style={styles.eyebrow}>HANDOVER SECURITY CHECK</Text>
              <Text style={styles.title}>Verify Delivery Code</Text>
            </View>
            <AYModalCloseButton
              onPress={handleProtectedClose}
              variant="neutral"
              accessibilityLabel="Close delivery code verification"
              testID="rider-verify-close-btn"
            />
          </View>

          {delivery ? (
            <View style={styles.orderSummaryBox}>
              <Text style={styles.orderNumber}>Order #{delivery.orderNumber}</Text>
              <Text style={styles.recipientText}>
                {delivery.guestName || 'Valued Customer'} •{' '}
                {delivery.landmarkName || 'Campus Delivery'}
              </Text>
            </View>
          ) : null}

          <Text style={styles.instructions}>
            Ask the customer to share their 4-digit Delivery Verification Code shown in their order
            tracking screen (or 6 digits for earlier orders).
          </Text>

          <TextInput
            style={styles.codeInput}
            value={codeInput}
            onChangeText={handleCodeChange}
            keyboardType="number-pad"
            maxLength={6}
            placeholder="0000"
            placeholderTextColor={Palette.textMuted}
            editable={!isSubmitting}
            autoFocus
            textAlign="center"
            accessibilityLabel="Delivery verification code (4 digits, or 6 digits for legacy orders)"
            testID="rider-verify-code-input"
          />

          <Text style={styles.digitCounter}>
            {codeInput.length > 4
              ? `${codeInput.length} / 6 digits (legacy code)`
              : `${codeInput.length} / 4 digits`}
          </Text>

          {errorMessage ? (
            <View style={styles.errorBanner} testID="rider-verify-error-banner">
              <Text style={styles.errorText}>{errorMessage}</Text>
              {remainingAttempts !== null && remainingAttempts > 0 ? (
                <Text style={styles.attemptsText}>
                  {remainingAttempts} attempt{remainingAttempts === 1 ? '' : 's'} remaining
                </Text>
              ) : null}
            </View>
          ) : null}

          <View style={styles.actionsColumn}>
            <AYButton
              title={isSubmitting ? 'Verifying Code...' : 'Confirm & Complete Delivery'}
              variant="primary"
              size="lg"
              onPress={handleSubmit}
              loading={isSubmitting}
              disabled={!isCodeComplete || isSubmitting}
              testID="rider-verify-submit-btn"
            />

            <AYButton
              title="Cancel"
              variant="outline"
              size="md"
              onPress={handleProtectedClose}
              disabled={isSubmitting}
              testID="rider-verify-cancel-btn"
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(31, 31, 31, 0.58)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: Palette.cardWhite,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: Palette.borderLight,
    ...Shadows.card,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  eyebrow: {
    ...Typography.caption,
    fontWeight: '800',
    color: Palette.primaryRed,
    letterSpacing: 0.7,
    marginBottom: 2,
  },
  title: {
    ...Typography.sectionTitle,
    color: Palette.textPrimary,
  },
  orderSummaryBox: {
    backgroundColor: Palette.surfaceCream,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Palette.borderLight,
    marginBottom: Spacing.md,
  },
  orderNumber: {
    ...Typography.cardTitle,
    color: Palette.primaryRed,
  },
  recipientText: {
    ...Typography.caption,
    color: Palette.textSecondary,
    marginTop: 2,
  },
  instructions: {
    ...Typography.body,
    color: Palette.textSecondary,
    lineHeight: 20,
    marginBottom: Spacing.md,
  },
  codeInput: {
    backgroundColor: Palette.canvasCream,
    borderWidth: 1.5,
    borderColor: Palette.chocolateBrown,
    borderRadius: Radius.md,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
    fontSize: 28,
    fontWeight: '900',
    color: Palette.textPrimary,
    letterSpacing: 10,
  },
  digitCounter: {
    ...Typography.caption,
    color: Palette.textMuted,
    textAlign: 'center',
    marginTop: Spacing.xs,
    marginBottom: Spacing.md,
  },
  errorBanner: {
    backgroundColor: Palette.statusDangerBg,
    borderLeftWidth: 4,
    borderLeftColor: Palette.primaryRed,
    borderRadius: Radius.sm,
    padding: Spacing.md,
    marginBottom: Spacing.md,
  },
  errorText: {
    ...Typography.caption,
    color: Palette.primaryRed,
    fontWeight: '700',
    lineHeight: 18,
  },
  attemptsText: {
    ...Typography.caption,
    color: Palette.textPrimary,
    fontWeight: '600',
    marginTop: 4,
  },
  actionsColumn: {
    gap: Spacing.sm,
  },
});
