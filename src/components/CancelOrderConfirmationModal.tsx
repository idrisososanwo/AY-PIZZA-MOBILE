import React, { useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  Modal,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Palette, Radius, Typography, FontFamilies } from '../theme';
import { AYModalCloseButton } from './common/AYModalCloseButton';
import { AYIcon } from './ui';

interface CancelOrderConfirmationModalProps {
  visible: boolean;
  orderNumber: string;
  orderTotal: number;
  isCancelling: boolean;
  onConfirm: (reason: string) => Promise<void>;
  onClose: () => void;
}

const CANCELLATION_REASONS = [
  'Ordered by mistake',
  'Delivery time too long',
  'Changed my mind',
  'Selected wrong address',
  'Other',
];

export const CancelOrderConfirmationModal: React.FC<CancelOrderConfirmationModalProps> = ({
  visible,
  orderNumber,
  orderTotal,
  isCancelling,
  onConfirm,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const [selectedReason, setSelectedReason] = useState<string>(CANCELLATION_REASONS[0]);
  const [customReason, setCustomReason] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleConfirm = async () => {
    try {
      setErrorMsg(null);
      const finalReason = selectedReason === 'Other' && customReason.trim()
        ? `Other: ${customReason.trim()}`
        : selectedReason;
      await onConfirm(finalReason);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to cancel order.');
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={() => {
        if (!isCancelling) onClose();
      }}
    >
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={[styles.sheetContainer, { paddingBottom: Math.max(insets.bottom, 24) }]}>
          {/* Header */}
          <View style={styles.sheetHeader}>
            <View style={styles.headerTextCol}>
              <View style={styles.titleRow}>
                <AYIcon name="block" size={20} color={Palette.primaryRed} />
                <Text style={styles.title}>Cancel Order?</Text>
              </View>
              <Text style={styles.subtitle}>Order #{orderNumber} • ₦{orderTotal.toLocaleString()}</Text>
            </View>
            <AYModalCloseButton
              onPress={onClose}
              variant="neutral"
              accessibilityLabel="Close cancel confirmation"
              disabled={isCancelling}
              testID="cancel-order-close-btn"
            />
          </View>

          <View style={styles.body}>
            {/* Warning Callout */}
            <View style={styles.warningBox}>
              <View style={styles.warningIconBox}>
                <AYIcon name="error_outline" size={18} color={Palette.tertiaryText} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.warningTitle}>Cancellation is Final</Text>
                <Text style={styles.warningText}>
                  Because your order was verified via Paystack, cancelling now will flag your payment for a manager refund review. Once confirmed, this action cannot be undone.
                </Text>
              </View>
            </View>

            {errorMsg && (
              <View style={styles.errorBanner}>
                <View style={styles.errorRow}>
                  <AYIcon name="error_outline" size={16} color={Palette.primaryRed} />
                  <Text style={styles.errorText}>{errorMsg}</Text>
                </View>
              </View>
            )}

            {/* Reason Selection */}
            <Text style={styles.fieldLabel}>Reason for cancellation:</Text>
            <View style={styles.reasonsContainer}>
              {CANCELLATION_REASONS.map((reason) => {
                const isSelected = selectedReason === reason;
                return (
                  <TouchableOpacity
                    key={reason}
                    style={[styles.reasonPill, isSelected && styles.reasonPillSelected]}
                    onPress={() => setSelectedReason(reason)}
                    activeOpacity={0.8}
                    disabled={isCancelling}
                    accessibilityRole="button"
                  >
                    <View style={styles.reasonInner}>
                      {isSelected && <AYIcon name="check" size={14} color={Palette.primaryRed} />}
                      <Text
                        style={[styles.reasonPillText, isSelected && styles.reasonPillTextSelected]}
                      >
                        {reason}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Custom reason input if 'Other' selected */}
            {selectedReason === 'Other' && (
              <TextInput
                style={styles.customInput}
                placeholder="Please describe why you are cancelling..."
                placeholderTextColor={Palette.textMuted}
                selectionColor={Palette.primaryRed}
                value={customReason}
                onChangeText={setCustomReason}
                maxLength={200}
                multiline
                numberOfLines={2}
                editable={!isCancelling}
              />
            )}

            {/* Actions */}
            <View style={styles.actionsRow}>
              <TouchableOpacity
                style={styles.keepOrderBtn}
                onPress={onClose}
                disabled={isCancelling}
                activeOpacity={0.85}
                accessibilityRole="button"
              >
                <AYIcon name="local_pizza" size={16} color={Palette.chocolateBrown} />
                <Text style={styles.keepOrderBtnText}>Keep Order</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.confirmCancelBtn, isCancelling && styles.btnDisabled]}
                onPress={handleConfirm}
                disabled={isCancelling}
                activeOpacity={0.85}
              >
                {isCancelling ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.confirmCancelBtnText}>Cancel Order</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(62, 39, 35, 0.55)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    backgroundColor: Palette.cardWarmIvory,
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    paddingBottom: 24,
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 18,
    borderBottomWidth: 1,
    borderBottomColor: Palette.hairlineWarm,
  },
  headerTextCol: {
    flex: 1,
    marginRight: 10,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    ...Typography.headlineMd,
    fontSize: 20,
    lineHeight: 26,
    color: Palette.chocolateBrown,
  },
  subtitle: {
    fontSize: 13,
    color: Palette.textSecondary,
    marginTop: 2,
    fontWeight: '600',
    fontVariant: FontFamilies.tabularVariant,
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Palette.surfaceContainer,
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeBtnText: {
    fontSize: 16,
    fontWeight: '700',
    color: Palette.chocolateBrown,
  },
  body: {
    padding: 20,
  },
  warningBox: {
    flexDirection: 'row',
    backgroundColor: Palette.amberSoft,
    borderRadius: Radius.md,
    padding: 14,
    borderWidth: 1,
    borderColor: Palette.borderGold,
    marginBottom: 16,
    alignItems: 'flex-start',
    gap: 10,
  },
  warningIconBox: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: Palette.cardWarmIvory,
    borderWidth: 1,
    borderColor: Palette.borderGold,
    justifyContent: 'center',
    alignItems: 'center',
  },
  warningTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: Palette.tertiaryText,
    marginBottom: 4,
  },
  warningText: {
    fontSize: 12,
    lineHeight: 17,
    color: Palette.chocolateBrown,
    fontWeight: '500',
  },
  errorBanner: {
    backgroundColor: Palette.primaryRedSoft,
    padding: 12,
    borderRadius: Radius.md,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: Palette.borderBrandRed,
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    color: Palette.primaryRed,
    fontWeight: '600',
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: Palette.chocolateBrown,
    marginBottom: 10,
  },
  reasonsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  reasonPill: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: Radius.pill,
    backgroundColor: Palette.canvasCream,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
  },
  reasonPillSelected: {
    backgroundColor: Palette.primaryRedSoft,
    borderColor: Palette.primaryRed,
  },
  reasonInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  reasonPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: Palette.chocolateBrown,
  },
  reasonPillTextSelected: {
    color: Palette.primaryRed,
    fontWeight: '800',
  },
  customInput: {
    backgroundColor: Palette.canvasCream,
    borderRadius: Radius.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 13,
    color: Palette.chocolateBrown,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    marginBottom: 16,
    minHeight: 56,
    textAlignVertical: 'top',
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 8,
  },
  keepOrderBtn: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    backgroundColor: Palette.surfaceContainer,
    paddingVertical: 14,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    minHeight: 48,
  },
  keepOrderBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: Palette.chocolateBrown,
  },
  confirmCancelBtn: {
    flex: 1,
    backgroundColor: Palette.primaryRed,
    paddingVertical: 14,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    shadowColor: Palette.primaryRed,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 2,
  },
  confirmCancelBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  btnDisabled: {
    opacity: 0.65,
  },
});

