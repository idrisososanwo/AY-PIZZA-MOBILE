import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  StyleSheet,
  View,
  Text,
  Modal,
  TextInput,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Alert,
  Switch,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ComponentMetrics, FontFamilies, Palette, Radius, Spacing, Typography } from '../theme';
import { CustomerAddress, NewAddressInput } from '../domains/customer/customer-types';
import { customerService } from '../domains/customer/customer-service';
import { deliveryPricingEngine } from '../domains/delivery/delivery-pricing-engine';
import { locationService, Coordinates } from '../domains/delivery/location-service';
import { DeliveryLandmark } from '../types/delivery';
import { AYIcon, AYStatusBanner } from './ui';
import { AYModalCloseButton } from './common/AYModalCloseButton';
import { GUEST_ADDRESSES_STORAGE_KEY } from '../domains/auth/local-data-cleanup';

interface SavedAddressesModalProps {
  visible: boolean;
  userId?: string;
  onClose: () => void;
  onSelectAddress?: (address: CustomerAddress) => void;
}

const ADDRESS_TYPE_CHIPS = ['Hostel', 'Faculty / Dept', 'Staff Quarters', 'Off-Campus Home', 'Office'];

export const SavedAddressesModal: React.FC<SavedAddressesModalProps> = ({
  visible,
  userId,
  onClose,
  onSelectAddress,
}) => {
  const insets = useSafeAreaInsets();
  const [addresses, setAddresses] = useState<CustomerAddress[]>([]);
  const [landmarks, setLandmarks] = useState<DeliveryLandmark[]>([]);
  const [loading, setLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [editingAddressId, setEditingAddressId] = useState<string | null>(null);

  // Form State
  const [title, setTitle] = useState('Hostel');
  const [selectedLandmark, setSelectedLandmark] = useState<DeliveryLandmark>(
    deliveryPricingEngine.getActiveLandmarks()[0]
  );
  const [landmarkDropdownOpen, setLandmarkDropdownOpen] = useState(false);
  const [landmarkSearch, setLandmarkSearch] = useState('');
  const [estateOrHostel, setEstateOrHostel] = useState('');
  const [roomOrPlot, setRoomOrPlot] = useState('');
  const [streetAddress, setStreetAddress] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [deliveryNotes, setDeliveryNotes] = useState('');
  const [coords, setCoords] = useState<Coordinates | null>(null);
  const [isDefault, setIsDefault] = useState(false);
  const [saving, setSaving] = useState(false);
  const [mutatingAddressId, setMutatingAddressId] = useState<string | null>(null);
  const savingRef = useRef(false);
  const mutatingRef = useRef(false);
  const [locating, setLocating] = useState(false);
  const [locationAssistNote, setLocationAssistNote] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [trackedUserId, setTrackedUserId] = useState(userId);
  const requestIdRef = useRef(0);
  const isMountedRef = useRef(true);
  const activeUserIdRef = useRef(userId);

  if (trackedUserId !== userId) {
    setTrackedUserId(userId);
    setAddresses([]);
    setLoadError(false);
    setErrorMsg(null);
    setIsEditing(false);
    setEditingAddressId(null);
    setLoading(true);
  }

  useEffect(() => {
    activeUserIdRef.current = userId;
    requestIdRef.current += 1;
  }, [userId]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      requestIdRef.current += 1;
    };
  }, []);

  const loadData = useCallback(async () => {
    const targetUserId = userId;
    if (!isMountedRef.current || activeUserIdRef.current !== targetUserId) {
      return;
    }

    const requestId = ++requestIdRef.current;
    const isRequestCurrent = () =>
      isMountedRef.current &&
      requestId === requestIdRef.current &&
      activeUserIdRef.current === targetUserId;

    try {
      setLoading(true);
      setLoadError(false);
      setErrorMsg(null);
      await deliveryPricingEngine.initialize();
      if (!isRequestCurrent()) return;

      const activeLms = deliveryPricingEngine.getActiveLandmarks();
      setLandmarks(activeLms);
      if (activeLms.length > 0) {
        setSelectedLandmark((prev) => prev || activeLms[0]);
      }

      if (targetUserId) {
        const res = await customerService.getAddresses(targetUserId);
        if (!isRequestCurrent()) return;
        if (res.success) {
          setAddresses(res.addresses);
        } else {
          setLoadError(true);
          setErrorMsg(res.error || 'Could not load your saved addresses. Please try again.');
        }
      } else {
        try {
          const raw = await AsyncStorage.getItem(GUEST_ADDRESSES_STORAGE_KEY);
          if (!isRequestCurrent()) return;
          if (raw) {
            const parsed = JSON.parse(raw);
            setAddresses(Array.isArray(parsed) ? parsed : []);
          } else {
            setAddresses([]);
          }
        } catch (err: any) {
          if (!isRequestCurrent()) return;
          setAddresses([]);
          setLoadError(true);
          setErrorMsg(err?.message || 'Could not load guest addresses from device storage.');
        }
      }
    } catch (err: any) {
      if (!isRequestCurrent()) return;
      setLoadError(true);
      setErrorMsg(err?.message || 'Could not load your saved addresses. Please try again.');
    } finally {
      if (isRequestCurrent()) {
        setLoading(false);
      }
    }
  }, [userId]);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    void Promise.resolve().then(() => {
      if (active) {
        return loadData();
      }
      return undefined;
    });
    return () => {
      active = false;
    };
  }, [visible, loadData]);

  const openAddForm = () => {
    setEditingAddressId(null);
    const activeLms = deliveryPricingEngine.getActiveLandmarks();
    setSelectedLandmark(activeLms[0] || landmarks[0]);
    setTitle('Hostel');
    setEstateOrHostel('');
    setRoomOrPlot('');
    setStreetAddress('');
    setContactPhone('');
    setDeliveryNotes('');
    setCoords(null);
    setLocationAssistNote(null);
    setLandmarkDropdownOpen(false);
    setIsDefault(addresses.length === 0);
    setErrorMsg(null);
    setIsEditing(true);
  };

  const openEditForm = (addr: CustomerAddress) => {
    setEditingAddressId(addr.id);
    const activeLms = deliveryPricingEngine.getActiveLandmarks();
    const lm = activeLms.find((l) => l.id === addr.landmarkId) || activeLms[0];
    setSelectedLandmark(lm);
    setTitle(addr.title || 'Hostel');
    setEstateOrHostel(addr.estateOrHostel || '');
    setRoomOrPlot(addr.roomOrPlot || addr.detailedAddress || '');
    setStreetAddress(addr.streetAddress || '');
    setContactPhone(addr.contactPhone);
    setDeliveryNotes(addr.deliveryNotes || '');
    setCoords(
      addr.latitude && addr.longitude
        ? { latitude: addr.latitude, longitude: addr.longitude }
        : null
    );
    setLocationAssistNote(null);
    setLandmarkDropdownOpen(false);
    setIsDefault(addr.isDefault);
    setErrorMsg(null);
    setIsEditing(true);
  };

  const handleLocationAssist = async () => {
    try {
      setLocating(true);
      setErrorMsg(null);
      const result = await locationService.assistAddressSelection(landmarks);

      if (result.success && result.coordinates) {
        setCoords(result.coordinates);
        if (result.suggestedLandmark) {
          setSelectedLandmark(result.suggestedLandmark);
        }
        if (result.geocoded) {
          if (result.geocoded.street && !streetAddress) {
            setStreetAddress(result.geocoded.street);
          }
          if (result.geocoded.estateOrBuilding && !estateOrHostel) {
            setEstateOrHostel(result.geocoded.estateOrBuilding);
          }
        }
        setLocationAssistNote(
          `GPS detected (~${result.distanceFromStoreKm} km from AY Pizza). Closest landmark: ${result.suggestedLandmark?.name}`
        );
      } else {
        Alert.alert(
          'Location Optional',
          result.error || 'Device location is optional. You can enter your address manually.'
        );
      }
    } catch {
      Alert.alert('Location Notice', 'Could not get location. You can enter your address details manually.');
    } finally {
      setLocating(false);
    }
  };

  const handleSaveAddress = async () => {
    if (savingRef.current || mutatingRef.current || saving || mutatingAddressId) {
      return;
    }

    if (!estateOrHostel.trim() && !roomOrPlot.trim() && !streetAddress.trim()) {
      setErrorMsg('Please specify your hostel/estate name and room or building details.');
      return;
    }

    const cleanPhone = contactPhone.replace(/[^0-9]/g, '');
    if (cleanPhone.length < 10) {
      setErrorMsg('Please enter a valid phone number (at least 10 digits).');
      return;
    }

    if (!selectedLandmark) {
      setErrorMsg('Please select a delivery landmark.');
      return;
    }

    const addressParts: string[] = [];
    if (estateOrHostel.trim()) addressParts.push(estateOrHostel.trim());
    if (roomOrPlot.trim()) addressParts.push(roomOrPlot.trim());
    if (streetAddress.trim()) addressParts.push(streetAddress.trim());
    const composedDetailed = addressParts.join(', ');

    try {
      savingRef.current = true;
      setSaving(true);
      setErrorMsg(null);

      const input: NewAddressInput = {
        title: title.trim() || 'Saved Address',
        landmarkId: selectedLandmark.id,
        detailedAddress: composedDetailed,
        estateOrHostel: estateOrHostel.trim() || undefined,
        roomOrPlot: roomOrPlot.trim() || undefined,
        streetAddress: streetAddress.trim() || undefined,
        area: selectedLandmark.name,
        contactPhone: contactPhone.trim(),
        deliveryNotes: deliveryNotes.trim() || undefined,
        latitude: coords?.latitude,
        longitude: coords?.longitude,
        isDefault,
      };

      if (userId) {
        if (editingAddressId) {
          const res = await customerService.updateAddress(userId, editingAddressId, input);
          if (res.success) {
            setIsEditing(false);
            await loadData();
          } else {
            setErrorMsg(res.error || 'Failed to update address.');
          }
        } else {
          const res = await customerService.addAddress(userId, input);
          if (res.success) {
            setIsEditing(false);
            await loadData();
          } else {
            setErrorMsg(res.error || 'Failed to add address.');
          }
        }
      } else {
        try {
          let updatedList: CustomerAddress[] = [...addresses];
          if (editingAddressId) {
            updatedList = updatedList.map((a) => {
              if (a.id === editingAddressId) {
                return {
                  ...a,
                  ...input,
                  landmarkName: selectedLandmark.name,
                  updatedAt: new Date().toISOString(),
                };
              }
              return isDefault ? { ...a, isDefault: false } : a;
            });
          } else {
            if (isDefault) {
              updatedList = updatedList.map((a) => ({ ...a, isDefault: false }));
            }
            const newGuestAddr: CustomerAddress = {
              id: 'guest_addr_' + Date.now(),
              customerId: 'guest',
              landmarkId: selectedLandmark.id,
              landmarkName: selectedLandmark.name,
              title: input.title,
              detailedAddress: input.detailedAddress,
              estateOrHostel: input.estateOrHostel || null,
              roomOrPlot: input.roomOrPlot || null,
              streetAddress: input.streetAddress || null,
              area: input.area || null,
              contactPhone: input.contactPhone,
              deliveryNotes: input.deliveryNotes || null,
              latitude: input.latitude || null,
              longitude: input.longitude || null,
              isDefault,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            };
            updatedList.unshift(newGuestAddr);
          }
          await AsyncStorage.setItem(GUEST_ADDRESSES_STORAGE_KEY, JSON.stringify(updatedList));
          setAddresses(updatedList);
          setIsEditing(false);
        } catch (err: any) {
          setErrorMsg('Failed to save guest address: ' + (err?.message || 'Storage error'));
        }
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleDelete = (addr: CustomerAddress) => {
    if (savingRef.current || mutatingRef.current || saving || mutatingAddressId) {
      return;
    }

    Alert.alert(
      'Delete Address',
      `Are you sure you want to delete "${addr.title || addr.detailedAddress}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            if (savingRef.current || mutatingRef.current || saving || mutatingAddressId) {
              return;
            }
            try {
              mutatingRef.current = true;
              setMutatingAddressId(addr.id);
              setErrorMsg(null);
              if (userId) {
                const res = await customerService.deleteAddress(userId, addr.id);
                if (!res.success) {
                  setErrorMsg(res.error || 'Failed to delete address. Please try again.');
                  return;
                }
                await loadData();
              } else {
                const updated = addresses.filter((a) => a.id !== addr.id);
                await AsyncStorage.setItem(GUEST_ADDRESSES_STORAGE_KEY, JSON.stringify(updated));
                setAddresses(updated);
                await loadData();
              }
            } catch (err: any) {
              setErrorMsg(err?.message || 'Failed to delete address. Please try again.');
            } finally {
              mutatingRef.current = false;
              setMutatingAddressId(null);
            }
          },
        },
      ]
    );
  };

  const handleSetDefault = async (addrId: string) => {
    if (savingRef.current || mutatingRef.current || saving || mutatingAddressId) {
      return;
    }

    try {
      mutatingRef.current = true;
      setMutatingAddressId(addrId);
      setErrorMsg(null);
      if (userId) {
        const res = await customerService.setDefaultAddress(userId, addrId);
        if (!res.success) {
          setErrorMsg(res.error || 'Failed to set default address. Please try again.');
          return;
        }
        await loadData();
      } else {
        const updated = addresses.map((a) => ({
          ...a,
          isDefault: a.id === addrId,
        }));
        await AsyncStorage.setItem(GUEST_ADDRESSES_STORAGE_KEY, JSON.stringify(updated));
        setAddresses(updated);
        await loadData();
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to set default address. Please try again.');
    } finally {
      mutatingRef.current = false;
      setMutatingAddressId(null);
    }
  };

  const filteredLandmarks = landmarks.filter((lm) =>
    lm.name.toLowerCase().includes(landmarkSearch.toLowerCase())
  );

  const defaultAddress = addresses.find((a) => a.isDefault) || addresses[0] || null;
  const resolveLandmarkFee = (landmarkId: string) =>
    landmarks.find((l) => l.id === landmarkId)?.fee ?? null;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={[styles.sheetContainer, { paddingBottom: Math.max(insets.bottom, 20) }]}>
          {/* Stitch Contextual Sheet Header */}
          <View style={styles.sheetHeader}>
            <View style={styles.headerTitleCol}>
              <Text style={styles.headerEyebrow}>UNILAG DELIVERY</Text>
              <Text style={styles.title} numberOfLines={1}>
                {isEditing
                  ? editingAddressId
                    ? 'Edit Address'
                    : 'Add New Address'
                  : 'Saved Addresses'}
              </Text>
              <Text style={styles.subtitle} numberOfLines={1}>
                {isEditing
                  ? 'Hostels, faculties, and Lagos Mainland'
                  : 'Select or manage delivery drop-off points'}
              </Text>
            </View>
            <View style={styles.headerRightGroup}>
              {!isEditing && (
                <TouchableOpacity
                  style={styles.headerAddBtn}
                  onPress={openAddForm}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel="Add new address"
                >
                  <AYIcon name="add" size={16} color="#FFFFFF" strokeWidth={2.4} />
                  <Text style={styles.headerAddBtnText}>Add</Text>
                </TouchableOpacity>
              )}
              <AYModalCloseButton
                onPress={() => {
                  if (isEditing) {
                    setErrorMsg(null);
                    setIsEditing(false);
                  } else {
                    onClose();
                  }
                }}
                variant="neutral"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityLabel={isEditing ? 'Back to saved addresses' : 'Close addresses'}
                testID="saved-addresses-close-btn"
              />
            </View>
          </View>

          {isEditing ? (
            /* DEDICATED ADD/EDIT FORM (Preserved view switch for 360dp keyboard ergonomics) */
            <ScrollView
              style={styles.scrollBody}
              contentContainerStyle={{ paddingBottom: Math.max(insets.bottom + 16, 28) }}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {errorMsg && (
                <AYStatusBanner
                  variant="error"
                  message={errorMsg}
                  style={styles.statusBannerSpacing}
                />
              )}

              <View style={styles.formCard}>
                {/* Address Type Chips */}
                <Text style={styles.fieldLabel}>Address Label</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsRow}>
                  {ADDRESS_TYPE_CHIPS.map((chip) => (
                    <TouchableOpacity
                      key={chip}
                      style={[styles.chip, title === chip && styles.chipActive]}
                      onPress={() => setTitle(chip)}
                      activeOpacity={0.8}
                    >
                      <Text style={[styles.chipText, title === chip && styles.chipTextActive]}>
                        {chip}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>

                {/* Optional GPS Assistance Row */}
                <View style={styles.gpsAssistCard}>
                  <View style={styles.gpsAssistRow}>
                    <AYIcon name="my_location" size={18} color={Palette.primaryRed} />
                    <View style={styles.gpsCopyCol}>
                      <Text style={styles.gpsLabel}>Optional GPS Assistance</Text>
                      <Text style={styles.gpsSub}>
                        {locationAssistNote || 'Attach campus coordinates if on-site'}
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={styles.gpsBtn}
                      onPress={handleLocationAssist}
                      disabled={locating}
                      activeOpacity={0.8}
                    >
                      {locating ? (
                        <ActivityIndicator size="small" color={Palette.primaryRed} />
                      ) : (
                        <Text style={styles.gpsBtnText}>Locate</Text>
                      )}
                    </TouchableOpacity>
                  </View>
                </View>

                {/* 19-Landmark Searchable Selector */}
                <Text style={styles.fieldLabel}>Delivery Landmark & Zone *</Text>
                <TouchableOpacity
                  style={styles.dropdownBtn}
                  onPress={() => setLandmarkDropdownOpen(!landmarkDropdownOpen)}
                  activeOpacity={0.8}
                >
                  <AYIcon name="location_on" size={18} color={Palette.primaryRed} />
                  <View style={styles.dropdownCopyCol}>
                    <Text style={styles.dropdownBtnText} numberOfLines={1}>
                      {selectedLandmark ? selectedLandmark.name : 'Select Landmark'}
                    </Text>
                    <Text style={styles.dropdownSubtext}>
                      Delivery fee: ₦{selectedLandmark ? selectedLandmark.fee.toLocaleString() : '0'} •{' '}
                      {selectedLandmark?.isCampus ? 'UNILAG Campus' : 'Mainland'}
                    </Text>
                  </View>
                  <Text style={styles.caret}>{landmarkDropdownOpen ? '▴' : '▾'}</Text>
                </TouchableOpacity>

                {landmarkDropdownOpen && (
                  <View style={styles.dropdownList}>
                    <TextInput
                      style={styles.landmarkSearchInput}
                      placeholder="Search landmark (e.g. Akoka, Yaba, Jaja)..."
                      placeholderTextColor="#85746E"
                      selectionColor={Palette.primaryRed}
                      value={landmarkSearch}
                      onChangeText={setLandmarkSearch}
                    />
                    <ScrollView style={{ maxHeight: 200 }} nestedScrollEnabled>
                      {filteredLandmarks.map((lm) => {
                        const selected = lm.id === selectedLandmark?.id;
                        return (
                          <TouchableOpacity
                            key={lm.id}
                            style={[styles.dropdownItem, selected && styles.dropdownItemSelected]}
                            onPress={() => {
                              setSelectedLandmark(lm);
                              setLandmarkDropdownOpen(false);
                            }}
                          >
                            <Text
                              style={[
                                styles.dropdownItemText,
                                selected && styles.dropdownItemTextSelected,
                              ]}
                            >
                              {lm.name} • ₦{lm.fee.toLocaleString()}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  </View>
                )}

                <Text style={styles.fieldLabel}>Hostel, Hall, Estate or Building Name *</Text>
                <TextInput
                  style={styles.input}
                  placeholder="e.g. King Jaja Hall, Moremi, Fagunwa, Staff Quarters"
                  placeholderTextColor="#85746E"
                  selectionColor={Palette.primaryRed}
                  value={estateOrHostel}
                  onChangeText={setEstateOrHostel}
                />

                <Text style={styles.fieldLabel}>Room, Flat, Floor or Office Number *</Text>
                <TextInput
                  style={styles.input}
                  placeholder="e.g. Block B, Room 14 / Floor 2, Office 204"
                  placeholderTextColor="#85746E"
                  selectionColor={Palette.primaryRed}
                  value={roomOrPlot}
                  onChangeText={setRoomOrPlot}
                />

                <Text style={styles.fieldLabel}>Street Name / Area (Optional)</Text>
                <TextInput
                  style={styles.input}
                  placeholder="e.g. Commercial Avenue, St. Finbarr's Road"
                  placeholderTextColor="#85746E"
                  selectionColor={Palette.primaryRed}
                  value={streetAddress}
                  onChangeText={setStreetAddress}
                />

                <Text style={styles.fieldLabel}>Contact Phone (Rider Call / WhatsApp) *</Text>
                <TextInput
                  style={[styles.input, styles.tabularText]}
                  placeholder="e.g. 0812 345 6789"
                  placeholderTextColor="#85746E"
                  selectionColor={Palette.primaryRed}
                  value={contactPhone}
                  onChangeText={setContactPhone}
                  keyboardType="phone-pad"
                />

                <Text style={styles.fieldLabel}>Delivery Instructions (Optional)</Text>
                <TextInput
                  style={[styles.input, styles.notesInput]}
                  placeholder="e.g. Drop at porter's desk / Call when outside the hall gate"
                  placeholderTextColor="#85746E"
                  selectionColor={Palette.primaryRed}
                  value={deliveryNotes}
                  onChangeText={setDeliveryNotes}
                  multiline
                />

                <View style={styles.switchRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.switchLabel}>Set as Default Delivery Address</Text>
                    <Text style={styles.switchSubtext}>Use automatically for future deliveries</Text>
                  </View>
                  <Switch
                    value={isDefault}
                    onValueChange={setIsDefault}
                    trackColor={{ false: '#E0D8D0', true: Palette.primaryRed }}
                    thumbColor="#FFFFFF"
                  />
                </View>

                <TouchableOpacity
                  style={[styles.saveBtn, saving && styles.btnDisabled]}
                  onPress={handleSaveAddress}
                  disabled={saving}
                  activeOpacity={0.85}
                >
                  {saving ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <>
                      <AYIcon name="location_on" size={16} color="#FFFFFF" />
                      <Text style={styles.saveBtnText}>
                        {editingAddressId ? 'Update Delivery Address' : 'Save Delivery Address'}
                      </Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            </ScrollView>
          ) : (
            /* SAVED ADDRESSES LIST */
            <ScrollView
              style={styles.scrollBody}
              contentContainerStyle={{ paddingBottom: Math.max(insets.bottom + 12, 24) }}
              showsVerticalScrollIndicator={false}
            >
              {loading ? (
                <View style={styles.loadingBox}>
                  <ActivityIndicator size="large" color={Palette.primaryRed} />
                  <Text style={styles.loadingText}>Loading saved addresses...</Text>
                </View>
              ) : (
                <>
                  {errorMsg && (
                    <AYStatusBanner
                      variant="error"
                      message={errorMsg}
                      actionLabel={loadError ? 'Retry' : undefined}
                      onActionPress={loadError ? () => { void loadData(); } : undefined}
                      style={styles.statusBannerSpacing}
                      testID="saved-addresses-error-banner"
                    />
                  )}
                  {addresses.length === 0 ? (
                    <View style={styles.emptyBox}>
                      {!userId && (
                        <AYStatusBanner
                          variant="warning"
                          icon="info"
                          message="Guest Addresses: Saved on this device. Sign in from Account to sync across devices."
                          style={styles.statusBannerSpacing}
                        />
                      )}
                      <View style={styles.emptyIconCircle}>
                        <AYIcon name="location_on" size={28} color={Palette.primaryRed} />
                      </View>
                      <Text style={styles.emptyTitle}>
                        {loadError ? 'Unable to load saved addresses' : 'No saved addresses yet'}
                      </Text>
                      <Text style={styles.emptySubtitle}>
                        {loadError
                          ? 'Please retry loading your addresses or add a new delivery location.'
                          : 'Save your hostel room or UNILAG location for instant 1-touch checkout.'}
                      </Text>
                      <TouchableOpacity style={styles.addBtn} onPress={openAddForm} activeOpacity={0.85}>
                        <AYIcon name="add" size={16} color="#FFFFFF" strokeWidth={2.4} />
                        <Text style={styles.addBtnText}>Add New Address</Text>
                      </TouchableOpacity>
                    </View>
                  ) : (
                <View style={{ paddingBottom: 20 }}>
                  {!userId && (
                    <AYStatusBanner
                      variant="warning"
                      icon="info"
                      message="Guest Addresses: Saved on this device. Sign in from Account to sync across devices."
                      style={styles.statusBannerSpacing}
                    />
                  )}

                  {/* Stitch Selected Default Summary Banner */}
                  {defaultAddress && (
                    <View style={styles.selectedHeroBanner}>
                      <AYIcon name="location_on" size={20} color={Palette.goldenOrange} />
                      <View style={styles.selectedHeroCopy}>
                        <Text style={styles.selectedHeroEyebrow}>SELECTED DEFAULT ADDRESS</Text>
                        <Text style={styles.selectedHeroTitle} numberOfLines={1}>
                          {defaultAddress.title || 'Saved Address'} • {defaultAddress.landmarkName}
                        </Text>
                        <Text style={styles.selectedHeroSub} numberOfLines={2}>
                          {defaultAddress.detailedAddress}
                        </Text>
                      </View>
                    </View>
                  )}

                  <Text style={styles.listHeading}>Your Saved Locations</Text>

                  {addresses.map((addr) => {
                    const lmFee = resolveLandmarkFee(addr.landmarkId);
                    return (
                      <View
                        key={addr.id}
                        style={[styles.addressCard, addr.isDefault && styles.addressCardDefault]}
                      >
                        <View style={styles.cardHeader}>
                          <View style={styles.cardHeaderLeft}>
                            <View style={styles.titleRow}>
                              <Text style={styles.addressTitleText}>
                                {addr.title || 'Saved Address'}
                              </Text>
                              {addr.isDefault && (
                                <View style={styles.defaultBadge}>
                                  <Text style={styles.defaultBadgeText}>DEFAULT</Text>
                                </View>
                              )}
                            </View>
                            <View style={styles.landmarkBadge}>
                              <AYIcon name="near_me" size={12} color={Palette.primaryRed} />
                              <Text style={styles.landmarkBadgeText}>
                                {addr.landmarkName}
                                {lmFee !== null ? ` • ₦${lmFee.toLocaleString()}` : ''}
                              </Text>
                            </View>
                          </View>

                          <TouchableOpacity
                            style={[
                              styles.defaultSelectCircleBtn,
                              addr.isDefault && styles.defaultSelectCircleBtnActive,
                              Boolean(mutatingAddressId) && styles.btnDisabled,
                            ]}
                            onPress={() => {
                              if (!addr.isDefault) handleSetDefault(addr.id);
                            }}
                            disabled={Boolean(mutatingAddressId)}
                            activeOpacity={0.8}
                            accessibilityRole="button"
                            accessibilityLabel={
                              addr.isDefault ? 'Default delivery address' : 'Set as default address'
                            }
                            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                          >
                            <AYIcon
                              name={addr.isDefault ? 'check' : 'radio_button_unchecked'}
                              size={18}
                              color={addr.isDefault ? Palette.warmCream : Palette.chocolateBrown}
                            />
                          </TouchableOpacity>
                        </View>

                        <Text style={styles.addressDetailText}>{addr.detailedAddress}</Text>
                        <View style={styles.metaLine}>
                          <AYIcon name="call" size={13} color={Palette.textSecondary} />
                          <Text style={styles.addressPhoneText}>{addr.contactPhone}</Text>
                        </View>
                        {addr.deliveryNotes ? (
                          <View style={styles.metaLine}>
                            <AYIcon name="description" size={13} color={Palette.textSecondary} />
                            <Text style={styles.addressNotesText}>Note: {addr.deliveryNotes}</Text>
                          </View>
                        ) : null}

                        {/* Action Buttons (Wraps cleanly on 360dp viewports) */}
                        <View style={styles.actionRow}>
                          {onSelectAddress && (
                            <TouchableOpacity
                              style={styles.selectBtn}
                              onPress={() => {
                                onSelectAddress(addr);
                                onClose();
                              }}
                              activeOpacity={0.82}
                              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                            >
                              <AYIcon name="check" size={13} color="#FFFFFF" strokeWidth={2.4} />
                              <Text style={styles.selectBtnText}>Use for Order</Text>
                            </TouchableOpacity>
                          )}
                          <TouchableOpacity
                            style={[styles.editBtn, Boolean(mutatingAddressId) && styles.btnDisabled]}
                            onPress={() => openEditForm(addr)}
                            disabled={Boolean(mutatingAddressId)}
                            activeOpacity={0.8}
                            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                          >
                            <AYIcon name="edit" size={13} color={Palette.chocolateBrown} />
                            <Text style={styles.editBtnText}>Edit</Text>
                          </TouchableOpacity>
                          {!addr.isDefault && (
                            <TouchableOpacity
                              style={[styles.defaultBtn, Boolean(mutatingAddressId) && styles.btnDisabled]}
                              onPress={() => handleSetDefault(addr.id)}
                              disabled={Boolean(mutatingAddressId)}
                              activeOpacity={0.8}
                              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                            >
                              <Text style={styles.defaultBtnText}>Make Default</Text>
                            </TouchableOpacity>
                          )}
                          <TouchableOpacity
                            style={[styles.deleteBtn, Boolean(mutatingAddressId) && styles.btnDisabled]}
                            onPress={() => handleDelete(addr)}
                            disabled={Boolean(mutatingAddressId)}
                            activeOpacity={0.8}
                            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                          >
                            <AYIcon name="delete_outline" size={13} color={Palette.primaryRed} />
                            <Text style={styles.deleteBtnText}>Delete</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}
                </>
              )}
            </ScrollView>
          )}
        </View>
      </KeyboardAvoidingView>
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
    maxHeight: '92%',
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
    paddingTop: Spacing.md + 2,
    paddingBottom: Spacing.md,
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
  headerRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flexShrink: 0,
  },
  headerAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: Palette.primaryRed,
    borderRadius: Radius.smTight,
    paddingHorizontal: Spacing.md,
    minHeight: ComponentMetrics.minTouchTarget,
  },
  headerAddBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },
  scrollBody: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
  },
  statusBannerSpacing: {
    marginBottom: Spacing.md,
  },
  selectedHeroBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.md,
    backgroundColor: Palette.chocolateBrown,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.md,
  },
  selectedHeroCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  selectedHeroEyebrow: {
    fontSize: 9.5,
    fontWeight: '800',
    color: Palette.goldenOrange,
    letterSpacing: 0.6,
  },
  selectedHeroTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: Palette.warmCream,
  },
  selectedHeroSub: {
    fontSize: 11.5,
    color: 'rgba(255, 247, 230, 0.85)',
    lineHeight: 16,
  },
  listHeading: {
    ...Typography.headlineMd,
    fontSize: 18,
    lineHeight: 24,
    color: Palette.chocolateBrown,
    marginBottom: Spacing.sm + 2,
  },
  formCard: {
    backgroundColor: Palette.cardWarmIvory,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    padding: Spacing.md,
    marginBottom: Spacing.lg,
  },
  chipsRow: {
    flexDirection: 'row',
    marginBottom: Spacing.md,
  },
  chip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    minHeight: 38,
    justifyContent: 'center',
    borderRadius: Radius.sm,
    backgroundColor: Palette.surfaceContainer,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    marginRight: 8,
  },
  chipActive: {
    backgroundColor: Palette.chocolateBrown,
    borderColor: Palette.chocolateBrown,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
    color: Palette.chocolateBrown,
  },
  chipTextActive: {
    color: Palette.warmCream,
    fontWeight: '700',
  },
  gpsAssistCard: {
    backgroundColor: Palette.surfaceContainer,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    padding: Spacing.sm + 2,
    marginBottom: Spacing.md,
  },
  gpsAssistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  gpsCopyCol: {
    flex: 1,
    minWidth: 0,
  },
  gpsLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.chocolateBrown,
  },
  gpsSub: {
    fontSize: 11,
    color: Palette.textSecondary,
    marginTop: 1,
  },
  gpsBtn: {
    backgroundColor: Palette.cardWarmIvory,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    borderRadius: Radius.smTight,
    paddingHorizontal: Spacing.md,
    minHeight: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  gpsBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.chocolateBrown,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.chocolateBrown,
    marginBottom: 6,
    marginTop: 4,
  },
  input: {
    backgroundColor: Palette.canvasCream,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.md + 2,
    paddingVertical: 11,
    minHeight: ComponentMetrics.inputMinHeight,
    fontSize: 14,
    color: Palette.brandCharcoal,
    marginBottom: Spacing.md,
  },
  tabularText: {
    fontVariant: FontFamilies.tabularVariant,
  },
  notesInput: {
    minHeight: 68,
    textAlignVertical: 'top',
  },
  dropdownBtn: {
    backgroundColor: Palette.canvasCream,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginBottom: Spacing.md,
  },
  dropdownCopyCol: {
    flex: 1,
    minWidth: 0,
  },
  dropdownBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: Palette.chocolateBrown,
  },
  dropdownSubtext: {
    fontSize: 11.5,
    color: Palette.textSecondary,
    marginTop: 2,
    fontVariant: FontFamilies.tabularVariant,
  },
  caret: {
    fontSize: 14,
    color: Palette.textSecondary,
  },
  dropdownList: {
    backgroundColor: Palette.canvasCream,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    borderRadius: Radius.sm,
    padding: Spacing.sm,
    marginBottom: Spacing.md,
  },
  landmarkSearchInput: {
    backgroundColor: Palette.cardWarmIvory,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    borderRadius: Radius.smTight,
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: 8,
    minHeight: 42,
    fontSize: 13,
    color: Palette.brandCharcoal,
    marginBottom: Spacing.sm,
  },
  dropdownItem: {
    paddingVertical: 10,
    paddingHorizontal: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Palette.surfaceContainer,
  },
  dropdownItemSelected: {
    backgroundColor: Palette.primaryRedSoft,
  },
  dropdownItemText: {
    fontSize: 13,
    color: Palette.chocolateBrown,
    fontVariant: FontFamilies.tabularVariant,
  },
  dropdownItemTextSelected: {
    fontWeight: '700',
    color: Palette.primaryRed,
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    marginBottom: Spacing.md,
  },
  switchLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: Palette.chocolateBrown,
  },
  switchSubtext: {
    fontSize: 11,
    color: Palette.textSecondary,
    marginTop: 2,
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Palette.primaryRed,
    paddingVertical: 13,
    minHeight: ComponentMetrics.ctaMinHeight,
    borderRadius: Radius.sm,
    marginTop: 4,
  },
  btnDisabled: {
    opacity: 0.6,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '700',
  },
  loadingBox: {
    paddingVertical: 40,
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 10,
    fontSize: 13,
    color: Palette.textSecondary,
  },
  emptyBox: {
    paddingVertical: 32,
    alignItems: 'center',
  },
  emptyIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: Palette.cardWarmIvory,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.md,
  },
  emptyTitle: {
    ...Typography.headlineMd,
    fontSize: 18,
    color: Palette.chocolateBrown,
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: 13,
    color: Palette.textSecondary,
    textAlign: 'center',
    paddingHorizontal: 24,
    marginBottom: 20,
    lineHeight: 18,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Palette.primaryRed,
    paddingHorizontal: Spacing.xl,
    paddingVertical: 12,
    minHeight: ComponentMetrics.ctaMinHeight,
    borderRadius: Radius.sm,
  },
  addBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
  addressCard: {
    backgroundColor: Palette.cardWarmIvory,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
  },
  addressCardDefault: {
    borderColor: Palette.chocolateBrown,
    borderWidth: 1.5,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: Spacing.sm,
    gap: Spacing.sm,
  },
  cardHeaderLeft: {
    flex: 1,
    minWidth: 0,
    gap: 5,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  addressTitleText: {
    fontSize: 14,
    fontWeight: '700',
    color: Palette.chocolateBrown,
  },
  defaultBadge: {
    backgroundColor: Palette.amberSoft,
    borderWidth: 1,
    borderColor: Palette.borderGold,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radius.xs,
  },
  defaultBadgeText: {
    color: Palette.tertiaryText,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  landmarkBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    backgroundColor: Palette.surfaceContainer,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.xs + 2,
  },
  landmarkBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: Palette.chocolateBrown,
    fontVariant: FontFamilies.tabularVariant,
  },
  defaultSelectCircleBtn: {
    width: ComponentMetrics.minTouchTarget,
    height: ComponentMetrics.minTouchTarget,
    borderRadius: Radius.smTight,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    backgroundColor: Palette.canvasCream,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  defaultSelectCircleBtnActive: {
    backgroundColor: Palette.chocolateBrown,
    borderColor: Palette.chocolateBrown,
  },
  addressDetailText: {
    fontSize: 13,
    color: Palette.brandCharcoal,
    lineHeight: 18,
    marginBottom: 6,
  },
  metaLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 3,
  },
  addressPhoneText: {
    fontSize: 12,
    color: Palette.textSecondary,
    fontVariant: FontFamilies.tabularVariant,
  },
  addressNotesText: {
    flex: 1,
    fontSize: 11.5,
    color: Palette.textSecondary,
    fontStyle: 'italic',
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.sm,
    marginTop: Spacing.sm + 2,
    paddingTop: Spacing.sm + 2,
    borderTopWidth: 1,
    borderTopColor: Palette.hairlineWarm,
  },
  selectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: Palette.primaryRed,
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
    borderRadius: Radius.smTight,
    minHeight: 36,
  },
  selectBtnText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: Palette.canvasCream,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    borderRadius: Radius.smTight,
    paddingHorizontal: Spacing.md - 2,
    paddingVertical: 7,
    minHeight: 36,
  },
  editBtnText: {
    fontSize: 12,
    color: Palette.chocolateBrown,
    fontWeight: '700',
  },
  defaultBtn: {
    backgroundColor: Palette.canvasCream,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    borderRadius: Radius.smTight,
    paddingHorizontal: Spacing.md - 2,
    paddingVertical: 7,
    minHeight: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  defaultBtnText: {
    fontSize: 12,
    color: Palette.chocolateBrown,
    fontWeight: '700',
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: Palette.canvasCream,
    borderWidth: 1,
    borderColor: Palette.borderBrandRed,
    borderRadius: Radius.smTight,
    paddingHorizontal: Spacing.md - 2,
    paddingVertical: 7,
    minHeight: 36,
    marginLeft: 'auto',
  },
  deleteBtnText: {
    fontSize: 12,
    color: Palette.primaryRed,
    fontWeight: '700',
  },
});
