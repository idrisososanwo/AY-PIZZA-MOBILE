import React, { useState, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  Modal,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '../constants/colors';
import { Palette, Radius, Spacing, Typography, FontFamilies } from '../theme';
import { DeliveryLandmark } from '../types/delivery';
import { PROVISIONAL_LANDMARKS, deliveryPricingEngine } from '../domains/delivery/delivery-service';
import { locationService } from '../domains/delivery/location-service';
import { AYModalCloseButton } from './common/AYModalCloseButton';
import { AYIcon } from './ui';

export interface LandmarkPickerModalProps {
  visible: boolean;
  selectedLandmark: DeliveryLandmark | null;
  onSelectLandmark: (landmark: DeliveryLandmark) => void;
  onClose: () => void;
}

export const LANDMARK_CATEGORIES = [
  { id: 'all', label: 'All Areas (19)' },
  { id: 'zone-campus', label: 'UNILAG Campus (Hostels & Faculties)' },
  { id: 'zone-near', label: 'Inner Environs (Akoka/Bariga)' },
  { id: 'zone-mid', label: 'Mid Environs (Yaba/Shomolu)' },
  { id: 'zone-far', label: 'Outer Environs (Surulere/Gbagada)' },
];

export const LandmarkPickerModal: React.FC<LandmarkPickerModalProps> = ({
  visible,
  selectedLandmark,
  onSelectLandmark,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [locating, setLocating] = useState(false);
  const [gpsResult, setGpsResult] = useState<{
    suggestedLandmark?: DeliveryLandmark;
    distanceFromStoreKm?: number;
    source?: 'fresh' | 'last_known';
    isLastKnown?: boolean;
    ageSeconds?: number;
    error?: string;
  } | null>(null);
  const activeRequestId = useRef(0);

  const allLandmarks = deliveryPricingEngine.getActiveLandmarks();
  const baseLandmarks = allLandmarks.length > 0 ? allLandmarks : PROVISIONAL_LANDMARKS;

  const filtered = baseLandmarks.filter((l) => {
    const matchesSearch = l.name.toLowerCase().includes(search.toLowerCase());
    const matchesCategory = selectedCategory === 'all' || l.zoneId === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  const handleClose = () => {
    activeRequestId.current++;
    onClose();
  };

  const handleDetectLocation = async () => {
    const reqId = ++activeRequestId.current;
    try {
      setLocating(true);
      setGpsResult(null);
      const result = await locationService.assistAddressSelection(baseLandmarks);

      if (reqId !== activeRequestId.current) {
        return; // User cancelled, closed, selected a landmark manually, or retried
      }

      if (result.success && result.suggestedLandmark) {
        setGpsResult({
          suggestedLandmark: result.suggestedLandmark,
          distanceFromStoreKm: result.distanceFromStoreKm,
          source: result.source,
          isLastKnown: result.isLastKnown,
          ageSeconds: result.ageSeconds,
        });
      } else {
        setGpsResult({
          error: result.error || 'Could not determine GPS location. Please select your landmark below.',
        });
      }
    } catch {
      if (reqId !== activeRequestId.current) return;
      setGpsResult({
        error: 'Location services encountered an error. Please select your landmark below.',
      });
    } finally {
      if (reqId === activeRequestId.current) {
        setLocating(false);
      }
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={handleClose}>
      <View style={styles.overlay}>
        <View style={[styles.content, { paddingBottom: Math.max(insets.bottom, 20) }]}>
          {/* Header */}
          <View style={styles.header}>
            <View style={{ flex: 1, marginRight: 12 }}>
              <Text style={styles.title}>Select Delivery Landmark</Text>
              <Text style={styles.subtitle}>UNILAG Campus & Surrounding Lagos Mainland</Text>
            </View>
            <AYModalCloseButton
              onPress={handleClose}
              variant="neutral"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel="Close landmark picker"
              testID="landmark-picker-close-btn"
            />
          </View>

          {/* 1. GPS LOCATION ASSIST CARD (Distinct from manual search) */}
          <View style={styles.gpsSection}>
            {locating ? (
              <View style={styles.gpsLoadingCard}>
                <ActivityIndicator size="small" color={Colors.brandRed} />
                <Text style={styles.gpsLoadingText}>Acquiring GPS coordinates & calculating distance...</Text>
              </View>
            ) : gpsResult?.suggestedLandmark ? (
              <View style={styles.gpsSuccessCard}>
                <View style={styles.gpsSuccessHeader}>
                  <View style={styles.gpsSuccessTagRow}>
                    <AYIcon name="my_location" size={13} color={Palette.statusSuccess} />
                    <Text style={styles.gpsSuccessTag}>
                      {gpsResult.isLastKnown
                        ? `RECENT LOCATION (~${gpsResult.ageSeconds ?? 0}s ago)`
                        : 'GPS DETECTED'}
                    </Text>
                  </View>
                  <Text style={styles.gpsDistanceText}>
                    ~{gpsResult.distanceFromStoreKm} km from UNILAG kitchen
                  </Text>
                </View>

                <View style={styles.gpsSuggestedRow}>
                  <View style={{ flex: 1, minWidth: 0, marginRight: 10 }}>
                    <Text style={styles.gpsSuggestedTitle}>
                      {gpsResult.suggestedLandmark.name}
                    </Text>
                    <Text style={styles.gpsSuggestedFee}>
                      ₦{gpsResult.suggestedLandmark.fee.toLocaleString()} Delivery Fee •{' '}
                      {gpsResult.suggestedLandmark.isCampus ? 'UNILAG Campus' : 'Lagos Mainland'}
                    </Text>
                  </View>

                  <TouchableOpacity
                    style={styles.gpsConfirmBtn}
                    onPress={() => {
                      activeRequestId.current++;
                      onSelectLandmark(gpsResult.suggestedLandmark!);
                      onClose();
                    }}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    accessibilityLabel={`Select detected landmark ${gpsResult.suggestedLandmark.name}`}
                  >
                    <AYIcon name="check" size={14} color="#FFFFFF" />
                    <Text style={styles.gpsConfirmBtnText}>Select Landmark</Text>
                  </TouchableOpacity>
                </View>

                <TouchableOpacity
                  style={styles.gpsResetBtn}
                  onPress={() => setGpsResult(null)}
                  accessibilityRole="button"
                  accessibilityLabel="Clear GPS suggestion"
                >
                  <Text style={styles.gpsResetBtnText}>Clear GPS suggestion</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View>
                <TouchableOpacity
                  style={styles.gpsActionBtn}
                  onPress={handleDetectLocation}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel="Use Current Location GPS Assist"
                >
                  <View style={styles.gpsActionIconBox}>
                    <AYIcon name="my_location" size={18} color={Palette.primaryRed} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.gpsActionTitle}>Use Current Location (GPS Assist)</Text>
                    <Text style={styles.gpsActionSubtitle}>
                      Auto-detects closest landmark & calculates official delivery tariff
                    </Text>
                  </View>
                  <AYIcon name="chevron_right" size={18} color={Palette.primaryRed} />
                </TouchableOpacity>

                {gpsResult?.error && (
                  <View style={styles.gpsErrorBanner}>
                    <AYIcon name="info" size={15} color={Palette.tertiaryText} />
                    <Text style={styles.gpsErrorText}>{gpsResult.error}</Text>
                    <TouchableOpacity
                      style={styles.gpsRetryBtn}
                      onPress={handleDetectLocation}
                      activeOpacity={0.8}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                      accessibilityRole="button"
                      accessibilityLabel="Retry GPS location detection"
                    >
                      <AYIcon name="sync" size={13} color={Palette.tertiaryText} />
                      <Text style={styles.gpsRetryBtnText}>Retry</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            )}
          </View>

          {/* 2. MANUAL LANDMARK SEARCH (High-contrast input) */}
          <View style={styles.searchSection}>
            <Text style={styles.searchSectionLabel}>Or Search Landmark Manually:</Text>
            <View style={styles.searchContainer}>
              <View style={styles.searchIconBox}>
                <AYIcon name="search" size={16} color={Palette.textSecondary} />
              </View>
              <TextInput
                style={styles.searchInput}
                placeholder="Search landmark (e.g. Akoka, Yaba, Jaja, Surulere)..."
                placeholderTextColor="#85746E"
                selectionColor={Colors.brandRed}
                value={search}
                onChangeText={setSearch}
                autoCapitalize="none"
                autoCorrect={false}
              />
              {search.length > 0 && (
                <TouchableOpacity
                  onPress={() => setSearch('')}
                  style={styles.clearBtn}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityRole="button"
                  accessibilityLabel="Clear landmark search"
                >
                  <AYIcon name="close" size={16} color={Palette.textSecondary} />
                </TouchableOpacity>
              )}
            </View>

            {/* Logical Category Chips based on verified zones */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.categoryChipsRow}
            >
              {LANDMARK_CATEGORIES.map((cat) => {
                const isActive = selectedCategory === cat.id;
                return (
                  <TouchableOpacity
                    key={cat.id}
                    style={[styles.categoryChip, isActive && styles.categoryChipActive]}
                    onPress={() => setSelectedCategory(cat.id)}
                    activeOpacity={0.8}
                    hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                  >
                    <Text
                      style={[
                        styles.categoryChipText,
                        isActive && styles.categoryChipTextActive,
                      ]}
                    >
                      {cat.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          {/* 3. LANDMARKS LIST */}
          <ScrollView
            style={styles.scrollList}
            contentContainerStyle={{ paddingBottom: Math.max(insets.bottom + 16, 28) }}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {filtered.length === 0 ? (
              <View style={styles.emptyContainer}>
                <View style={styles.emptyIconCircle}>
                  <AYIcon name="location_on" size={28} color={Palette.primaryRed} />
                </View>
                <Text style={styles.emptyTitle}>No matching landmark found</Text>
                <Text style={styles.emptySubtitle}>
                  {`No delivery area matches "${search}" in this category. Reset filters to view all areas:`}
                </Text>
                <TouchableOpacity
                  style={styles.resetBtn}
                  onPress={() => {
                    setSearch('');
                    setSelectedCategory('all');
                  }}
                  activeOpacity={0.8}
                >
                  <Text style={styles.resetBtnText}>View All 19 Supported Landmarks</Text>
                </TouchableOpacity>
              </View>
            ) : (
              filtered.map((landmark) => {
                const isSelected = selectedLandmark?.id === landmark.id;
                return (
                  <TouchableOpacity
                    key={landmark.id}
                    style={[styles.landmarkCard, isSelected && styles.landmarkCardSelected]}
                    onPress={() => {
                      activeRequestId.current++;
                      onSelectLandmark(landmark);
                      onClose();
                    }}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    accessibilityLabel={`${landmark.name}, delivery fee ₦${landmark.fee.toLocaleString()}`}
                  >
                    <View style={styles.landmarkInfo}>
                      <View style={styles.landmarkTitleRow}>
                        <Text
                          style={[
                            styles.landmarkName,
                            isSelected && styles.landmarkNameSelected,
                          ]}
                        >
                          {landmark.name}
                        </Text>
                        {landmark.isCampus && (
                          <View style={[styles.campusBadge, isSelected && styles.campusBadgeSelected]}>
                            <Text
                              style={[
                                styles.campusBadgeText,
                                isSelected && styles.campusBadgeTextSelected,
                              ]}
                            >
                              CAMPUS
                            </Text>
                          </View>
                        )}
                      </View>
                      <Text style={[styles.rateNote, isSelected && styles.rateNoteSelected]}>
                        {landmark.isCampus
                          ? 'UNILAG Campus delivery • Est. 15–25 mins'
                          : 'Lagos Mainland delivery • Est. 25–45 mins'}
                      </Text>
                    </View>

                    <View style={styles.feeContainer}>
                      <Text
                        style={[
                          styles.landmarkFee,
                          isSelected && styles.landmarkFeeSelected,
                        ]}
                      >
                        ₦{landmark.fee.toLocaleString()}
                      </Text>
                      {isSelected && (
                        <View style={styles.selectedPill}>
                          <Text style={styles.selectedPillText}>SELECTED</Text>
                        </View>
                      )}
                    </View>
                  </TouchableOpacity>
                );
              })
            )}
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
  content: {
    backgroundColor: Palette.canvasCream,
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    maxHeight: '90%',
    paddingBottom: 24,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.md,
    backgroundColor: Palette.cardWarmIvory,
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    borderBottomWidth: 1,
    borderBottomColor: Palette.hairlineWarm,
  },
  title: {
    ...Typography.headlineMd,
    color: Palette.chocolateBrown,
  },
  subtitle: {
    fontSize: 12,
    color: Palette.textSecondary,
    marginTop: 2,
  },
  gpsSection: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.xs,
  },
  gpsActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.cardWarmIvory,
    borderWidth: 1,
    borderColor: Palette.primaryRed,
    borderRadius: Radius.md,
    padding: Spacing.md,
    minHeight: 54,
    gap: 10,
  },
  gpsActionIconBox: {
    width: 34,
    height: 34,
    borderRadius: Radius.sm,
    backgroundColor: Palette.primaryRedSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gpsActionTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: Palette.primaryRed,
  },
  gpsActionSubtitle: {
    fontSize: 11,
    color: Palette.textSecondary,
    marginTop: 1,
  },
  gpsLoadingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.cardWarmIvory,
    borderRadius: Radius.md,
    padding: 14,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
  },
  gpsLoadingText: {
    marginLeft: 10,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.chocolateBrown,
  },
  gpsSuccessCard: {
    backgroundColor: Palette.cardWarmIvory,
    borderRadius: Radius.md,
    padding: 14,
    borderWidth: 1.5,
    borderColor: Palette.statusSuccess,
  },
  gpsSuccessHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 8,
  },
  gpsSuccessTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Palette.statusSuccessBg,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.smTight,
  },
  gpsSuccessTag: {
    fontSize: 10,
    fontWeight: '800',
    color: Palette.statusSuccess,
  },
  gpsDistanceText: {
    fontSize: 11,
    color: Palette.textSecondary,
    fontWeight: '600',
  },
  gpsSuggestedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  gpsSuggestedTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: Palette.chocolateBrown,
  },
  gpsSuggestedFee: {
    fontSize: 12,
    color: Palette.statusSuccess,
    fontWeight: '700',
    marginTop: 2,
    fontVariant: FontFamilies.tabularVariant,
  },
  gpsConfirmBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Palette.primaryRed,
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: 44,
    borderRadius: Radius.button,
  },
  gpsConfirmBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  gpsResetBtn: {
    alignSelf: 'center',
    marginTop: 8,
    minHeight: 44,
    minWidth: 44,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  gpsResetBtnText: {
    fontSize: 11,
    color: Palette.textSecondary,
    textDecorationLine: 'underline',
  },
  gpsErrorBanner: {
    backgroundColor: Palette.amberSoft,
    padding: 10,
    borderRadius: Radius.sm,
    marginTop: 8,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  gpsErrorText: {
    flex: 1,
    fontSize: 11,
    color: Palette.chocolateBrown,
    lineHeight: 16,
  },
  gpsRetryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Palette.cardWarmIvory,
    paddingVertical: 6,
    paddingHorizontal: 10,
    minHeight: 36,
    borderRadius: Radius.smTight,
    borderWidth: 1,
    borderColor: Palette.goldenOrange,
  },
  gpsRetryBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: Palette.tertiaryText,
  },
  searchSection: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.sm,
  },
  searchSectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.chocolateBrown,
    marginBottom: 6,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.cardWhite,
    borderRadius: Radius.md,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
  },
  searchIconBox: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    minHeight: 44,
    color: '#1F1F1F',
    backgroundColor: '#FFFFFF',
    fontSize: 13,
    fontWeight: '500',
  },
  clearBtn: {
    padding: 6,
    minHeight: 44,
    minWidth: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  categoryChipsRow: {
    flexDirection: 'row',
    gap: 8,
    paddingTop: 10,
    paddingBottom: 2,
  },
  categoryChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radius.pill,
    backgroundColor: Palette.cardWarmIvory,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    minHeight: 38,
    justifyContent: 'center',
    alignItems: 'center',
  },
  categoryChipActive: {
    backgroundColor: Palette.chocolateBrown,
    borderColor: Palette.chocolateBrown,
  },
  categoryChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: Palette.chocolateBrown,
  },
  categoryChipTextActive: {
    color: Palette.warmCream,
  },
  scrollList: {
    paddingHorizontal: Spacing.lg,
    paddingTop: 4,
  },
  landmarkCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Palette.cardWarmIvory,
    padding: 14,
    borderRadius: Radius.md,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    minHeight: 60,
  },
  landmarkCardSelected: {
    backgroundColor: Palette.chocolateBrown,
    borderColor: Palette.chocolateBrown,
  },
  landmarkInfo: {
    flex: 1,
    minWidth: 0,
    marginRight: 10,
  },
  landmarkTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  landmarkName: {
    fontSize: 14,
    fontWeight: '700',
    color: Palette.brandCharcoal,
  },
  landmarkNameSelected: {
    color: Palette.warmCream,
    fontWeight: '800',
  },
  campusBadge: {
    backgroundColor: Palette.statusSuccessBg,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: Radius.smTight,
    borderWidth: 1,
    borderColor: 'rgba(40, 122, 75, 0.25)',
  },
  campusBadgeSelected: {
    backgroundColor: 'rgba(255, 247, 230, 0.14)',
    borderColor: 'rgba(255, 247, 230, 0.35)',
  },
  campusBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: Palette.statusSuccess,
  },
  campusBadgeTextSelected: {
    color: Palette.goldenOrange,
  },
  rateNote: {
    fontSize: 11,
    color: Palette.textSecondary,
    marginTop: 3,
    lineHeight: 15,
  },
  rateNoteSelected: {
    color: Palette.surfaceContainer,
  },
  feeContainer: {
    alignItems: 'flex-end',
    flexShrink: 0,
  },
  landmarkFee: {
    fontSize: 15,
    fontWeight: '800',
    color: Palette.primaryRed,
    fontVariant: FontFamilies.tabularVariant,
  },
  landmarkFeeSelected: {
    color: Palette.goldenOrange,
  },
  selectedPill: {
    backgroundColor: Palette.goldenOrange,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: Radius.xs,
    marginTop: 4,
  },
  selectedPillText: {
    fontSize: 8,
    fontWeight: '900',
    color: Palette.chocolateBrown,
  },
  emptyContainer: {
    paddingVertical: 36,
    alignItems: 'center',
  },
  emptyIconCircle: {
    width: 60,
    height: 60,
    borderRadius: Radius.md,
    backgroundColor: Palette.primaryRedSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.md,
  },
  emptyTitle: {
    ...Typography.headlineMd,
    color: Palette.chocolateBrown,
    marginBottom: 4,
  },
  emptySubtitle: {
    fontSize: 12,
    color: Palette.textSecondary,
    textAlign: 'center',
    paddingHorizontal: 20,
    marginBottom: 16,
    lineHeight: 17,
  },
  resetBtn: {
    backgroundColor: Palette.primaryRed,
    paddingHorizontal: 16,
    paddingVertical: 10,
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: Radius.button,
  },
  resetBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
});
