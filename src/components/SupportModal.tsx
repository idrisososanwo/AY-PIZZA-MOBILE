import React, { useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  Modal,
  TouchableOpacity,
  ScrollView,
  Linking,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FontFamilies, Palette, Radius, Spacing, Typography } from '../theme';
import { Brand } from '../constants/brand';
import { AYIcon } from './ui';
import { AYModalCloseButton } from './common/AYModalCloseButton';

interface SupportModalProps {
  visible: boolean;
  onClose: () => void;
  orderNumber?: string;
}

interface FAQItem {
  id: string;
  question: string;
  answer: string;
}

const FAQS: FAQItem[] = [
  {
    id: 'how-to-order',
    question: 'How do I place an order?',
    answer:
      'Browse our catalog, customize your pizzas with sizes, toppings, or Half-and-Half split options, and add items to your cart. Tap "Proceed to Checkout", select either King Jaja Hall pickup or UNILAG campus delivery, enter your contact information, and pay securely via Paystack.',
  },
  {
    id: 'delivery-and-pickup',
    question: 'How do Delivery and Pickup work?',
    answer:
      `• Counter Pickup (₦0 Free): Collect your hot pizza directly from the AY Pizza counter opposite King Jaja Hall, UNILAG Main Campus.\n• Campus Delivery (₦${Brand.fulfillment.campusDeliveryFee} Flat): Our couriers deliver to all UNILAG hostels, faculties, and verified campus zones. Enter your landmark and room number for seamless handover.`,
  },
  {
    id: 'payment-troubleshooting',
    question: 'What if I was debited but my order shows pending?',
    answer:
      'Do not pay twice! Bank networks occasionally delay confirmation signals. Tap "Re-check Status" on the payment modal. Our server automatically reconciles with Paystack via webhooks. If your account was debited, your order will confirm automatically once verified.',
  },
  {
    id: 'cancellation-policy',
    question: 'Can I cancel an order after placing it?',
    answer:
      'Yes. You can cancel your order directly from the My Orders list, the live tracking screen, or your digital receipt while it remains in "Confirmed" status (before our kitchen team accepts it). Once kitchen preparation begins ("Accepted" or "In Pizza Oven"), ingredients are in the oven and the order can no longer be self-cancelled.',
  },
  {
    id: 'refund-policy',
    question: 'How do refunds work for cancelled orders?',
    answer:
      'When an order is cancelled, it is immediately flagged in our database for refund ("REFUND_REQUIRED"). Our store manager verifies the transaction and triggers a Paystack refund directly to your original payment card or bank account. Actual bank crediting depends on your financial institution\'s settlement cycle.',
  },
  {
    id: 'saved-addresses',
    question: 'How do I save and manage delivery addresses?',
    answer:
      'In the Account tab, tap "Saved Delivery Addresses". You can add new campus locations with hostel and room details, set a default address for 1-tap checkout, or edit and delete saved locations. Guest users have addresses saved safely to their device, while logged-in customers have addresses synchronized to their profile.',
  },
];

export const SupportModal: React.FC<SupportModalProps> = ({
  visible,
  onClose,
  orderNumber,
}) => {
  const insets = useSafeAreaInsets();
  const [expandedFaqId, setExpandedFaqId] = useState<string | null>(null);

  const toggleFaq = (id: string) => {
    setExpandedFaqId((prev) => (prev === id ? null : id));
  };

  const handleCall = () => {
    if (!Brand.contact.isPhoneVerified) {
      Alert.alert(
        'Phone Line Verification Pending',
        `The telephone hotline (${Brand.contact.phone}) is currently awaiting restaurant owner verification. For immediate assistance, please visit our counter opposite King Jaja Hall or email ${Brand.contact.email}.`
      );
      return;
    }
    Linking.openURL(`tel:${Brand.contact.phone.replace(/\s+/g, '')}`);
  };

  const handleWhatsApp = () => {
    if (!Brand.contact.isWhatsAppVerified) {
      Alert.alert(
        'WhatsApp Verification Pending',
        `AY Pizza management is currently verifying the official WhatsApp support line. To ensure your request is securely handled, please visit our counter opposite King Jaja Hall or email ${Brand.contact.email}.`
      );
      return;
    }
    const text = orderNumber
      ? `Hello AY Pizza, I need support regarding Order #${orderNumber}.`
      : 'Hello AY Pizza, I need assistance with my order.';
    const url = `${Brand.contact.whatsappUrl}?text=${encodeURIComponent(text)}`;
    Linking.openURL(url);
  };

  const handleEmail = () => {
    const subject = orderNumber
      ? `Support Request - Order #${orderNumber}`
      : 'AY Pizza Customer Support';
    Linking.openURL(`mailto:${Brand.contact.email}?subject=${encodeURIComponent(subject)}`);
  };

  const closeHourDisplay =
    Brand.operatingHours.closeHour > 12
      ? Brand.operatingHours.closeHour - 12
      : Brand.operatingHours.closeHour;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={[styles.sheetContainer, { paddingBottom: Math.max(insets.bottom, 20) }]}>
          {/* Stitch Contextual Header */}
          <View style={styles.sheetHeader}>
            <View style={styles.headerTitleCol}>
              <Text style={styles.headerEyebrow}>AY PIZZA HELP</Text>
              <Text style={styles.title} numberOfLines={1}>Customer Support & FAQs</Text>
              <Text style={styles.subtitle} numberOfLines={1}>
                Direct assistance for UNILAG campus orders
              </Text>
            </View>
            <AYModalCloseButton
              onPress={onClose}
              variant="neutral"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel="Close support"
              testID="support-close-btn"
            />
          </View>

          <ScrollView
            style={styles.scrollBody}
            contentContainerStyle={{ paddingBottom: Math.max(insets.bottom + 12, 28) }}
            showsVerticalScrollIndicator={false}
          >
            {/* Dark Chocolate Overview Hero Card */}
            <View style={styles.heroOverviewCard}>
              <Text style={styles.heroEyebrow}>WE ARE HERE TO HELP</Text>
              <Text style={styles.heroTitle}>Questions about an order or delivery?</Text>
              <Text style={styles.heroSubtitle}>
                Reach the AY Pizza team directly with your order reference for help with active orders, receipts, or UNILAG pickup and delivery.
              </Text>
            </View>

            {orderNumber && (
              <View style={styles.orderContextCard}>
                <Text style={styles.orderContextLabel}>Inquiry Regarding</Text>
                <Text style={styles.orderContextNumber}>Order #{orderNumber}</Text>
              </View>
            )}

            {/* Physical Counter Location & Operating Hours */}
            <View style={styles.infoCard}>
              <View style={styles.infoTitleRow}>
                <View style={styles.infoTitleLeft}>
                  <AYIcon name="storefront" size={16} color={Palette.primaryRed} />
                  <Text style={styles.infoSectionTitle}>Physical Counter Location</Text>
                </View>
                <View style={styles.verifiedBadge}>
                  <Text style={styles.verifiedBadgeText}>VERIFIED</Text>
                </View>
              </View>
              <Text style={styles.infoText}>{Brand.location.address}</Text>
              <Text style={styles.infoSubtext}>
                Opposite King Jaja Hall, UNILAG Main Campus, Akoka. Visit our counter for hot collections, in-person assistance, or manager escalation.
              </Text>

              <View style={styles.divider} />

              <View style={styles.infoTitleLeft}>
                <AYIcon name="hourglass_top" size={16} color={Palette.chocolateBrown} />
                <Text style={styles.infoSectionTitle}>Operating Hours</Text>
              </View>
              <Text style={styles.hoursValueText}>
                Monday – Sunday: {Brand.operatingHours.openHour}:00 AM – {closeHourDisplay}:00 PM WAT
              </Text>
              <Text style={styles.infoSubtext}>
                Kitchen oven fires up daily at 10 AM for hot pickups and hostel delivery.
              </Text>
            </View>

            {/* 3-Step Payment & Order Issue Escalation Box */}
            <View style={styles.escalationCard}>
              <View style={styles.escalationHeaderRow}>
                <AYIcon name="error_outline" size={16} color={Palette.tertiaryText} />
                <Text style={styles.escalationTitle}>Payment & Order Issue Escalation</Text>
              </View>
              <Text style={styles.escalationStep}>
                1. <Text style={styles.boldText}>Re-check Status:</Text> If your bank debited but your order is pending, tap &ldquo;Re-check Status&rdquo; on the payment screen.
              </Text>
              <Text style={styles.escalationStep}>
                2. <Text style={styles.boldText}>Gather Reference:</Text> Note your Order Number and Paystack Reference code.
              </Text>
              <Text style={styles.escalationStep}>
                3. <Text style={styles.boldText}>Escalate Directly:</Text> Email {Brand.contact.email} or speak directly with our Counter Manager opposite King Jaja Hall with your bank alert.
              </Text>
            </View>

            {/* Contact Channels */}
            <Text style={styles.sectionHeader}>Direct Contact Channels</Text>

            {/* Email Support (Verified) */}
            <TouchableOpacity style={styles.channelCard} onPress={handleEmail} activeOpacity={0.85}>
              <View style={styles.channelIconBox}>
                <AYIcon name="mail" size={19} color={Palette.primaryRed} />
              </View>
              <View style={styles.channelInfo}>
                <View style={styles.channelTitleRow}>
                  <Text style={styles.channelTitle}>Email Support</Text>
                  <View style={styles.verifiedBadge}>
                    <Text style={styles.verifiedBadgeText}>VERIFIED</Text>
                  </View>
                </View>
                <Text style={styles.channelSubtitle} numberOfLines={1}>
                  {Brand.contact.email}
                </Text>
              </View>
              <View style={styles.actionPillDefault}>
                <AYIcon name="send" size={12} color="#FFFFFF" />
                <Text style={styles.actionPillTextDefault}>Email</Text>
              </View>
            </TouchableOpacity>

            {/* WhatsApp Live Chat (Owner Verification Pending) */}
            <TouchableOpacity style={styles.channelCard} onPress={handleWhatsApp} activeOpacity={0.85}>
              <View style={styles.channelIconBox}>
                <AYIcon name="support_agent" size={19} color={Palette.chocolateBrown} />
              </View>
              <View style={styles.channelInfo}>
                <View style={styles.channelTitleRow}>
                  <Text style={styles.channelTitle}>WhatsApp Live Chat</Text>
                  <View style={styles.pendingBadge}>
                    <Text style={styles.pendingBadgeText}>VERIFICATION PENDING</Text>
                  </View>
                </View>
                <Text style={styles.channelSubtitle}>
                  {Brand.contact.isWhatsAppVerified
                    ? 'Chat directly with counter team'
                    : 'Awaiting restaurant owner verification'}
                </Text>
              </View>
              <View
                style={
                  Brand.contact.isWhatsAppVerified
                    ? styles.actionPillWhatsApp
                    : styles.actionPillPending
                }
              >
                <Text
                  style={
                    Brand.contact.isWhatsAppVerified
                      ? styles.actionPillTextWhatsApp
                      : styles.actionPillTextPending
                  }
                >
                  {Brand.contact.isWhatsAppVerified ? 'Chat' : 'Pending'}
                </Text>
              </View>
            </TouchableOpacity>

            {/* Phone Hotline (Owner Verification Pending) */}
            <TouchableOpacity style={styles.channelCard} onPress={handleCall} activeOpacity={0.85}>
              <View style={styles.channelIconBox}>
                <AYIcon name="call" size={19} color={Palette.chocolateBrown} />
              </View>
              <View style={styles.channelInfo}>
                <View style={styles.channelTitleRow}>
                  <Text style={styles.channelTitle}>Phone Hotline</Text>
                  <View style={styles.pendingBadge}>
                    <Text style={styles.pendingBadgeText}>VERIFICATION PENDING</Text>
                  </View>
                </View>
                <Text style={styles.channelSubtitle}>
                  {Brand.contact.isPhoneVerified
                    ? Brand.contact.phone
                    : 'Awaiting restaurant owner verification'}
                </Text>
              </View>
              <View
                style={
                  Brand.contact.isPhoneVerified
                    ? styles.actionPillPhone
                    : styles.actionPillPending
                }
              >
                <Text
                  style={
                    Brand.contact.isPhoneVerified
                      ? styles.actionPillTextPhone
                      : styles.actionPillTextPending
                  }
                >
                  {Brand.contact.isPhoneVerified ? 'Call' : 'Pending'}
                </Text>
              </View>
            </TouchableOpacity>

            {/* FAQs Section */}
            <Text style={styles.sectionHeader}>Frequently Asked Questions (FAQs)</Text>
            {FAQS.map((faq) => {
              const isExpanded = expandedFaqId === faq.id;
              return (
                <View key={faq.id} style={styles.faqCard}>
                  <TouchableOpacity
                    style={styles.faqHeader}
                    onPress={() => toggleFaq(faq.id)}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: isExpanded }}
                  >
                    <Text style={styles.faqQuestion}>{faq.question}</Text>
                    <AYIcon
                      name={isExpanded ? 'remove' : 'add'}
                      size={18}
                      color={Palette.primaryRed}
                      strokeWidth={2.2}
                    />
                  </TouchableOpacity>
                  {isExpanded && (
                    <View style={styles.faqBody}>
                      <Text style={styles.faqAnswer}>{faq.answer}</Text>
                    </View>
                  )}
                </View>
              );
            })}

            <View style={{ height: 24 }} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: Palette.surfaceScrim,
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    backgroundColor: Palette.canvasCream,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '90%',
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    overflow: 'hidden',
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Palette.cardWarmIvory,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Palette.hairlineWarm,
    gap: Spacing.sm,
  },
  headerTitleCol: {
    flex: 1,
    minWidth: 0,
  },
  headerEyebrow: {
    ...Typography.labelSm,
    color: Palette.primaryRed,
    marginBottom: 1,
  },
  title: {
    ...Typography.headlineMd,
    fontSize: 19,
    lineHeight: 24,
    color: Palette.chocolateBrown,
  },
  subtitle: {
    fontSize: 11.5,
    color: Palette.textSecondary,
    marginTop: 1,
  },
  scrollBody: {
    padding: Spacing.lg,
  },
  heroOverviewCard: {
    backgroundColor: Palette.chocolateBrown,
    borderRadius: Radius.md,
    padding: Spacing.lg,
    marginBottom: Spacing.md,
    gap: 4,
  },
  heroEyebrow: {
    fontSize: 9.5,
    fontWeight: '800',
    color: Palette.goldenOrange,
    letterSpacing: 0.6,
  },
  heroTitle: {
    ...Typography.headlineMd,
    fontSize: 18,
    lineHeight: 24,
    color: Palette.warmCream,
  },
  heroSubtitle: {
    fontSize: 12,
    lineHeight: 17,
    color: 'rgba(255, 247, 230, 0.85)',
    marginTop: 2,
  },
  orderContextCard: {
    backgroundColor: Palette.cardWarmIvory,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  orderContextLabel: {
    fontSize: 12,
    color: Palette.textSecondary,
    fontWeight: '600',
  },
  orderContextNumber: {
    fontSize: 14,
    fontWeight: '800',
    color: Palette.primaryRed,
    fontVariant: FontFamilies.tabularVariant,
  },
  infoCard: {
    backgroundColor: Palette.cardWarmIvory,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
  },
  infoTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 4,
  },
  infoTitleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  infoSectionTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: Palette.chocolateBrown,
  },
  infoText: {
    fontSize: 13,
    fontWeight: '700',
    color: Palette.primaryRed,
    marginTop: 4,
  },
  hoursValueText: {
    fontSize: 13,
    fontWeight: '700',
    color: Palette.chocolateBrown,
    marginTop: 4,
    fontVariant: FontFamilies.tabularVariant,
  },
  infoSubtext: {
    fontSize: 12,
    color: Palette.textSecondary,
    marginTop: 2,
    lineHeight: 17,
  },
  divider: {
    height: 1,
    backgroundColor: Palette.hairlineWarm,
    marginVertical: Spacing.sm + 4,
  },
  escalationCard: {
    backgroundColor: Palette.amberSoft,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Palette.borderGold,
  },
  escalationHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  escalationTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: Palette.tertiaryText,
  },
  escalationStep: {
    fontSize: 12,
    color: Palette.chocolateBrown,
    lineHeight: 18,
    marginBottom: 4,
  },
  boldText: {
    fontWeight: '700',
  },
  sectionHeader: {
    ...Typography.headlineMd,
    fontSize: 17,
    lineHeight: 22,
    color: Palette.chocolateBrown,
    marginTop: Spacing.xs + 2,
    marginBottom: Spacing.sm + 2,
  },
  channelCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.cardWarmIvory,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.sm + 2,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    minHeight: 52,
    gap: Spacing.sm + 2,
  },
  channelIconBox: {
    width: 38,
    height: 38,
    borderRadius: Radius.sm,
    backgroundColor: Palette.surfaceContainer,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  channelInfo: {
    flex: 1,
    minWidth: 0,
  },
  channelTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  channelTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: Palette.chocolateBrown,
  },
  channelSubtitle: {
    fontSize: 11.5,
    color: Palette.textSecondary,
    marginTop: 2,
    fontVariant: FontFamilies.tabularVariant,
  },
  verifiedBadge: {
    backgroundColor: Palette.statusSuccessBg,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: Radius.xs,
  },
  verifiedBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: Palette.statusSuccess,
  },
  pendingBadge: {
    backgroundColor: Palette.primaryRedSoft,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: Radius.xs,
  },
  pendingBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: Palette.primaryRed,
  },
  actionPillDefault: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: Palette.primaryRed,
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
    borderRadius: Radius.smTight,
    minHeight: 36,
    flexShrink: 0,
  },
  actionPillTextDefault: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  actionPillWhatsApp: {
    backgroundColor: '#25D366',
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
    borderRadius: Radius.smTight,
    minHeight: 36,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  actionPillTextWhatsApp: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  actionPillPhone: {
    backgroundColor: Palette.primaryRed,
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
    borderRadius: Radius.smTight,
    minHeight: 36,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  actionPillTextPhone: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  actionPillPending: {
    backgroundColor: Palette.surfaceContainer,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: Radius.smTight,
    minHeight: 36,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  actionPillTextPending: {
    color: Palette.textSecondary,
    fontSize: 11,
    fontWeight: '700',
  },
  faqCard: {
    backgroundColor: Palette.cardWarmIvory,
    borderRadius: Radius.md,
    marginBottom: Spacing.sm,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    overflow: 'hidden',
  },
  faqHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: Spacing.md,
    minHeight: 48,
    gap: Spacing.sm,
  },
  faqQuestion: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: Palette.chocolateBrown,
  },
  faqBody: {
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Palette.hairlineWarm,
    paddingTop: Spacing.sm + 2,
  },
  faqAnswer: {
    fontSize: 12,
    color: Palette.textSecondary,
    lineHeight: 18,
  },
});
