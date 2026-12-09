import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Check, ChevronDown, ChevronUp, CreditCard, Glasses, LoaderCircle, LockKeyhole, MapPin, Pencil, Plus, ShieldCheck, Store, Trash2, Truck } from 'lucide-react';
import Navbar from '../components/layout/Navbar';
import Footer from '../components/layout/Footer';
import { useShop, type CartItem } from '../context/ShopContext';
import { getCartItemKey } from '../utils/cart';
import { formatINR } from '../utils/currency';
import { useAuth } from '../context/useAuth';
import { addressService, AddressApiError, type CustomerAddress, type CustomerAddressRequest } from '../services/addressService';
import { orderService, OrderApiError, type CheckoutQuoteResponse } from '../services/orderService';
import {
  LoyaltyApiError,
  loyaltyService,
  parseLoyaltyPointsInput,
  validateLoyaltyRedemption,
  type LoyaltySettings,
  type RedemptionPreview,
} from '../services/loyaltyService';
import { paymentService } from '../services/paymentService';
import CustomerLocationPicker from '../components/addresses/CustomerLocationPicker';
import { isValidCoordinates, normalizeCoordinates, type Coordinates } from '../utils/deliveryNavigation';
import { addressChanged } from '../utils/checkoutAddress';
import { mergeReverseGeocodedAddress, reverseGeocodeCoordinates } from '../services/reverseGeocodeService';
import GstBreakdown from '../components/ui/GstBreakdown';
import { toGstBreakdown } from '../utils/gst';
import { useFranchiseLocation } from '../context/FranchiseLocationContext';
import { franchiseStoreService, type StorefrontAvailability } from '../services/franchiseStoreService';
import { useMaintenance } from '../context/MaintenanceContext';
import { profileService } from '../services/profileService';
import { formatPhoneInput, phoneCountries, phoneInputFromSavedPhone } from '../utils/customerAddressPhone';

const CHECKOUT_ATTEMPT_STORAGE_KEY = 'dream-spex-checkout-attempt';

type CheckoutAttempt = {
  userId: string;
  idempotencyKey: string;
  signature: string;
  cartFingerprint: string;
  addressId: string;
  fulfillmentType: 'DELIVERY' | 'PICKUP';
  selectedLocationId: string;
  appliedCouponCode: string | null;
  couponInput: string;
  loyaltyPointsInput: string;
  shippingOption: string;
};

function isCheckoutAttempt(value: unknown): value is CheckoutAttempt {
  if (!value || typeof value !== 'object') return false;
  const attempt = value as Record<string, unknown>;
  return typeof attempt.userId === 'string'
    && typeof attempt.idempotencyKey === 'string'
    && typeof attempt.signature === 'string'
    && typeof attempt.cartFingerprint === 'string'
    && typeof attempt.addressId === 'string'
    && (attempt.fulfillmentType === 'DELIVERY' || attempt.fulfillmentType === 'PICKUP')
    && typeof attempt.selectedLocationId === 'string'
    && (typeof attempt.appliedCouponCode === 'string' || attempt.appliedCouponCode === null)
    && typeof attempt.couponInput === 'string'
    && typeof attempt.loyaltyPointsInput === 'string'
    && typeof attempt.shippingOption === 'string';
}

function readCheckoutAttempt(): CheckoutAttempt | null {
  try {
    const stored = localStorage.getItem(CHECKOUT_ATTEMPT_STORAGE_KEY);
    if (!stored) return null;
    const parsed: unknown = JSON.parse(stored);
    if (isCheckoutAttempt(parsed)) return parsed;
    localStorage.removeItem(CHECKOUT_ATTEMPT_STORAGE_KEY);
  } catch (reason) {
    console.error('Unable to restore the pending checkout attempt.', reason);
  }
  return null;
}

function clearCheckoutAttempt() {
  try {
    localStorage.removeItem(CHECKOUT_ATTEMPT_STORAGE_KEY);
  } catch (reason) {
    console.error('Unable to clear the completed checkout attempt.', reason);
  }
}

function getCartFingerprint(cart: CartItem[]) {
  return JSON.stringify(cart.map((item) => ({
    variantId: item.backendVariantId ?? String(item.variantId),
    quantity: item.quantity,
    unitPrice: item.backendUnitPrice ?? item.price + (item.lensSelection?.additionalPrice ?? 0),
    prescriptionId: item.prescriptionId ?? null,
    lensCodes: item.lensSelection?.codes ?? [],
  })).sort((first, second) => first.variantId.localeCompare(second.variantId)));
}

function formatPrescriptionValue(value: number | null, digits = 2) {
  return value == null ? '—' : value.toFixed(digits);
}

function emptyAddressDraft(): CustomerAddressRequest {
  return {
    label: '', recipientName: '', phone: '', line1: '', line2: '', city: '', state: '',
    postalCode: '', countryCode: 'IN', defaultAddress: false, latitude: null, longitude: null,
  };
}

function addressDraftFrom(address: CustomerAddress): CustomerAddressRequest {
  return {
    label: address.label ?? '',
    recipientName: address.recipientName,
    phone: address.phone,
    line1: address.line1,
    line2: address.line2 ?? '',
    city: address.city,
    state: address.state,
    postalCode: address.postalCode,
    countryCode: address.countryCode,
    defaultAddress: address.defaultAddress,
    latitude: address.latitude,
    longitude: address.longitude,
  };
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on?: (event: string, handler: (response: { error?: { description?: string } }) => void) => void;
    };
  }
}

function loadRazorpay() {
  return new Promise<void>((resolve, reject) => {
    if (window.Razorpay) { resolve(); return; }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Razorpay Checkout could not be loaded.'));
    document.body.appendChild(script);
  });
}

export default function CheckoutPage() {
  const { status: maintenanceStatus } = useMaintenance();
  const { cart, cartLoading, cartReady, appliedCoupon, applyCoupon, removeCoupon, subtotal, discount, clearCart } = useShop();
  const { user, refreshSession } = useAuth();
  const { locations, selectedLocationId, selectLocation } = useFranchiseLocation();
  const navigate = useNavigate();
  const [storedCheckoutAttempt] = useState<CheckoutAttempt | null>(() => readCheckoutAttempt());
  const pendingCheckoutAttempt = useRef<CheckoutAttempt | null>(storedCheckoutAttempt);
  const checkoutAttemptRestored = useRef(false);
  const [couponCode, setCouponCode] = useState(storedCheckoutAttempt?.couponInput ?? '');
  const [couponError, setCouponError] = useState('');
  const [couponLoading, setCouponLoading] = useState(false);
  const [addresses, setAddresses] = useState<CustomerAddress[]>([]);
  const [addressId, setAddressId] = useState('');
  const [addressEditorOpen, setAddressEditorOpen] = useState(false);
  const [addressDeletingId, setAddressDeletingId] = useState<string | null>(null);
  const [addressDraft, setAddressDraft] = useState<CustomerAddressRequest>(emptyAddressDraft);
  const [registeredPhone, setRegisteredPhone] = useState<string | null>(user?.phone ?? null);
  const [registeredPhoneError, setRegisteredPhoneError] = useState('');
  const [deliveryPhoneCountry, setDeliveryPhoneCountry] = useState('IN');
  const [deliveryPhoneNational, setDeliveryPhoneNational] = useState('');
  const [useRegisteredPhone, setUseRegisteredPhone] = useState(false);
  const [locationDraft, setLocationDraft] = useState<Coordinates | null>(null);
  const [locationSaving, setLocationSaving] = useState(false);
  const [reverseGeocoding, setReverseGeocoding] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [locationNotice, setLocationNotice] = useState('');
  const [locationFieldErrors, setLocationFieldErrors] = useState<Record<string, string>>({});
  const [shippingOption, setShippingOption] = useState(storedCheckoutAttempt?.shippingOption ?? 'standard');
  const [fulfillmentType, setFulfillmentType] = useState<'DELIVERY' | 'PICKUP'>(
    storedCheckoutAttempt?.fulfillmentType ?? 'DELIVERY',
  );
  const [storeAvailability, setStoreAvailability] = useState<StorefrontAvailability[]>([]);
  const [storeAvailabilityError, setStoreAvailabilityError] = useState('');
  const [checkoutQuote, setCheckoutQuote] = useState<CheckoutQuoteResponse | null>(null);
  const [loyaltySettings, setLoyaltySettings] = useState<LoyaltySettings | null>(null);
  const [loyaltyAvailablePoints, setLoyaltyAvailablePoints] = useState<number | null>(null);
  const [loyaltyPointsInput, setLoyaltyPointsInput] = useState(storedCheckoutAttempt?.loyaltyPointsInput ?? '');
  const [redemptionPreview, setRedemptionPreview] = useState<{
    value: RedemptionPreview;
    eligibleAmount: number;
  } | null>(null);
  const [redemptionPreviewError, setRedemptionPreviewError] = useState('');
  const [redemptionPreviewLoading, setRedemptionPreviewLoading] = useState(false);
  const [redemptionPreviewRetry, setRedemptionPreviewRetry] = useState(0);
  const [loyaltySettingsError, setLoyaltySettingsError] = useState('');
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState('');
  const [paymentLoading, setPaymentLoading] = useState(false);
  const [paymentError, setPaymentError] = useState('');
  const [paymentState, setPaymentState] = useState('');
  const [orderSummaryExpanded, setOrderSummaryExpanded] = useState(false);
  const [loyaltyExpanded, setLoyaltyExpanded] = useState(false);
  const checkoutGst = toGstBreakdown(checkoutQuote?.gstSnapshot);
  const currentCartFingerprint = useMemo(() => getCartFingerprint(cart), [cart]);

  useEffect(() => {
    if (!user?.accessToken) {
      setRegisteredPhone(user?.phone ?? null);
      setRegisteredPhoneError('');
      return;
    }
    let active = true;
    profileService.get(user.accessToken).then((profile) => {
      if (active) {
        setRegisteredPhone(profile.phone);
        setRegisteredPhoneError('');
      }
    }).catch(() => {
      if (!active) return;
      setRegisteredPhone(user.phone ?? null);
      setRegisteredPhoneError('Account mobile number could not be loaded. You can still enter a delivery number.');
    });
    return () => { active = false; };
  }, [user?.accessToken, user?.phone]);

  useEffect(() => {
    if (!user?.id || cartLoading || !cartReady || checkoutAttemptRestored.current) return;
    const attempt = pendingCheckoutAttempt.current ?? readCheckoutAttempt();
    checkoutAttemptRestored.current = true;
    if (!attempt) return;
    if (attempt.userId !== user.id || attempt.cartFingerprint !== currentCartFingerprint) {
      clearCheckoutAttempt();
      pendingCheckoutAttempt.current = null;
      setCouponCode('');
      setLoyaltyPointsInput('');
      setShippingOption('standard');
      setFulfillmentType('DELIVERY');
      return;
    }

    pendingCheckoutAttempt.current = attempt;
    setCouponCode(attempt.couponInput);
    setLoyaltyPointsInput(attempt.loyaltyPointsInput);
    setShippingOption(attempt.shippingOption);
    setFulfillmentType(attempt.fulfillmentType);
    if (attempt.addressId && addresses.some((address) => address.id === attempt.addressId)) {
      setAddressId(attempt.addressId);
    }
    if (attempt.selectedLocationId && locations.some((location) => location.id === attempt.selectedLocationId)) {
      selectLocation(attempt.selectedLocationId);
    }
    if (attempt.appliedCouponCode && appliedCoupon?.code !== attempt.appliedCouponCode) {
      void applyCoupon(attempt.appliedCouponCode).catch((reason) => {
        setCouponError(reason instanceof Error ? reason.message : 'Unable to restore the applied coupon.');
      });
    }
  }, [addresses, appliedCoupon?.code, applyCoupon, cartLoading, cartReady, currentCartFingerprint, locations, selectLocation, user?.id]);

  useEffect(() => {
    if (!user?.accessToken) return;
    addressService.list(user.accessToken).then((items) => {
      setAddresses(items);
      const attempt = pendingCheckoutAttempt.current;
      const savedSelection = attempt?.userId === user.id
        ? items.find((item) => item.id === attempt.addressId)
        : undefined;
      const selected = savedSelection ?? items.find((item) => item.defaultAddress) ?? items[0];
      setAddressId(selected?.id ?? '');
      if (selected) {
        setAddressDraft(addressDraftFrom(selected));
      } else {
        setAddressDraft(emptyAddressDraft());
      }
    }).catch(() => setPaymentError('Unable to load your saved addresses.'));
  }, [user?.accessToken, user?.id]);

  const selectedAddress = addresses.find((address) => address.id === addressId) ?? null;
  const savedAddressCoordinates = useMemo(
    () => normalizeCoordinates(selectedAddress),
    [selectedAddress],
  );

  useEffect(() => {
    if (!user?.accessToken) {
      setLoyaltySettings(null);
      setLoyaltyAvailablePoints(null);
      setLoyaltySettingsError('');
      return;
    }

    let active = true;
    setLoyaltySettingsError('');
    const loadLoyaltySettings = async () => {
      try {
        let token = user.accessToken!;
        try {
          const dashboard = await loyaltyService.dashboard(token);
          if (active) {
            setLoyaltySettings(dashboard.settings);
            setLoyaltyAvailablePoints(dashboard.availablePoints);
          }
        } catch (reason) {
          if (!(reason instanceof LoyaltyApiError) || reason.status !== 401 || !(await refreshSession())) throw reason;
          const stored = JSON.parse(localStorage.getItem('dream-spex-auth-session') ?? '{}') as { accessToken?: string };
          token = stored.accessToken ?? token;
          const dashboard = await loyaltyService.dashboard(token);
          if (active) {
            setLoyaltySettings(dashboard.settings);
            setLoyaltyAvailablePoints(dashboard.availablePoints);
          }
        }
      } catch (reason) {
        if (active) setLoyaltySettingsError(reason instanceof Error ? reason.message : 'Unable to load loyalty settings.');
      }
    };

    void loadLoyaltySettings();
    return () => { active = false; };
  }, [refreshSession, user?.accessToken]);
  const selectedLocationIsSaved = selectedAddress !== null
    && !addressChanged(selectedAddress, addressDraft, locationDraft);
  const fulfillmentCoordinates = locationDraft;

  useEffect(() => {
    if (!user?.accessToken || cartLoading || cart.length === 0) {
      setStoreAvailability([]);
      setStoreAvailabilityError('');
      return;
    }
    let active = true;
    const items = cart.map((item) => ({
      variantId: item.backendVariantId ?? String(item.variantId),
      quantity: item.quantity,
    }));
    franchiseStoreService.availability(user.accessToken, items, fulfillmentCoordinates)
      .then((availability) => { if (active) setStoreAvailability(availability); })
      .catch((reason: unknown) => {
        if (active) setStoreAvailabilityError(reason instanceof Error
          ? reason.message : 'Store stock availability could not be loaded.');
      });
    return () => { active = false; };
  }, [cart, cartLoading, fulfillmentCoordinates, user?.accessToken]);

  useEffect(() => {
    setAddressDraft(selectedAddress ? addressDraftFrom(selectedAddress) : emptyAddressDraft());
    const savedPhone = phoneInputFromSavedPhone(selectedAddress?.phone ?? '');
    setDeliveryPhoneCountry(savedPhone.countryCode);
    setDeliveryPhoneNational(savedPhone.phone);
    setLocationDraft(selectedAddress?.latitude != null && selectedAddress.longitude != null
      ? { latitude: selectedAddress.latitude, longitude: selectedAddress.longitude }
      : null);
    setLocationError('');
    setLocationNotice('');
  }, [addressId, addresses, selectedAddress, selectedAddress?.latitude, selectedAddress?.longitude]);

  useEffect(() => {
    setUseRegisteredPhone(Boolean(registeredPhone && selectedAddress?.phone === registeredPhone));
  }, [registeredPhone, selectedAddress?.phone]);

  const selectAddress = (id: string) => {
    setAddressId(id);
    setCheckoutQuote(null);
  };

  const updateAddressField = (field: Exclude<keyof CustomerAddressRequest, 'defaultAddress' | 'latitude' | 'longitude'>, value: string) => {
    setAddressDraft((current) => ({ ...current, [field]: value }));
    setLocationFieldErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
    if (['line1', 'line2', 'city', 'state', 'postalCode', 'countryCode'].includes(field)) {
      setLocationNotice(locationDraft
        ? 'Address details changed. The selected map location is preserved.'
        : 'Address details changed. Select a map location before checking delivery.');
    }
    setCheckoutQuote(null);
    setLocationError('');
    if (!['line1', 'line2', 'city', 'state', 'postalCode', 'countryCode'].includes(field)) {
      setLocationNotice('');
    }
  };

  const updateDeliveryPhone = (country: string, nationalNumber: string) => {
    setDeliveryPhoneCountry(country);
    setDeliveryPhoneNational(nationalNumber);
    const parsed = formatPhoneInput(nationalNumber, country);
    setAddressDraft((current) => ({ ...current, phone: parsed?.phone ?? '' }));
    setUseRegisteredPhone(Boolean(parsed?.phone && registeredPhone && parsed.phone === registeredPhone));
    setCheckoutQuote(null);
    setLocationError('');
  };

  const selectRegisteredPhone = (selected: boolean) => {
    setUseRegisteredPhone(selected);
    if (!selected || !registeredPhone) return;
    const parsed = phoneInputFromSavedPhone(registeredPhone);
    setDeliveryPhoneCountry(parsed.countryCode);
    setDeliveryPhoneNational(parsed.phone);
    setAddressDraft((current) => ({ ...current, phone: registeredPhone }));
    setCheckoutQuote(null);
    setLocationError('');
  };

  const handleCurrentLocation = async (coordinates: Coordinates) => {
    setReverseGeocoding(true);
    setLocationError('');
    setLocationNotice('');
    try {
      const found = await reverseGeocodeCoordinates(coordinates);
      setAddressDraft((current) => {
        const merged = mergeReverseGeocodedAddress(current, found);
        setLocationNotice(merged.line1
          ? 'Location selected. Review and edit the address details before saving.'
          : 'Location selected. The street address was unavailable; enter it manually before saving.');
        return merged;
      });
    } catch (reason) {
      setLocationError(reason instanceof Error
        ? `${reason.message} Coordinates are selected; enter or edit the address manually.`
        : 'Address lookup failed. Coordinates are selected; enter or edit the address manually.');
    } finally {
      setReverseGeocoding(false);
    }
  };

  const saveDeliveryLocation = async () => {
    if (!user?.accessToken) {
      setLocationError('Your session has expired. Please sign in again.');
      return;
    }
    const requiredFields: Array<{ field: keyof CustomerAddressRequest; label: string }> = [
      { field: 'recipientName', label: 'Recipient name' },
      { field: 'phone', label: 'Delivery contact number' },
      { field: 'line1', label: 'Street address' },
      { field: 'city', label: 'City' },
      { field: 'state', label: 'State' },
      { field: 'postalCode', label: 'PIN or postal code' },
      { field: 'countryCode', label: 'Country code' },
    ];
    const fieldErrors = requiredFields.reduce<Record<string, string>>((errors, { field, label }) => {
      if (!String(addressDraft[field] ?? '').trim()) errors[field] = `${label} is required.`;
      return errors;
    }, {});
    setLocationFieldErrors(fieldErrors);
    if (Object.keys(fieldErrors).length) {
      setLocationError('Complete the highlighted required address fields.');
      return;
    }
    if (!/^\+[1-9]\d{7,14}$/.test(addressDraft.phone)) {
      setLocationFieldErrors({ phone: 'Enter a valid delivery contact number with its country calling code.' });
      setLocationError('Enter a valid delivery contact number with its country calling code.');
      return;
    }
    if (!/^[A-Za-z]{2}$/.test(addressDraft.countryCode)) {
      setLocationFieldErrors({ countryCode: 'Country code must be two letters.' });
      setLocationError('Country code must be two letters.');
      return;
    }
    const coordinatesToSave = locationDraft;
    if (coordinatesToSave && !isValidCoordinates(coordinatesToSave.latitude, coordinatesToSave.longitude)) {
      setLocationError('The selected map coordinates are invalid. Choose another location or clear the pin.');
      return;
    }
    if (selectedAddress?.defaultAddress && addressChanged(selectedAddress, addressDraft, coordinatesToSave)
      && !window.confirm('This will update your saved default delivery address and its location. Continue?')) return;

    setLocationSaving(true);
    setLocationError('');
    setLocationNotice('');
    try {
      let accessToken = user.accessToken;
      const payload: CustomerAddressRequest = {
        ...addressDraft,
        label: addressDraft.label.trim(),
        recipientName: addressDraft.recipientName.trim(),
        phone: addressDraft.phone.trim(),
        line1: addressDraft.line1.trim(),
        line2: addressDraft.line2.trim(),
        city: addressDraft.city.trim(),
        state: addressDraft.state.trim(),
        postalCode: addressDraft.postalCode.trim(),
        countryCode: addressDraft.countryCode.trim().toUpperCase(),
        defaultAddress: selectedAddress ? selectedAddress.defaultAddress : addresses.length === 0,
        latitude: coordinatesToSave?.latitude ?? null,
        longitude: coordinatesToSave?.longitude ?? null,
      };
      const save = () => selectedAddress
        ? addressService.update(accessToken, selectedAddress.id, payload)
        : addressService.create(accessToken, payload);
      let updated: CustomerAddress;
      try {
        updated = await save();
      } catch (reason) {
        if (!(reason instanceof Error) || !reason.message.includes('401') || !(await refreshSession())) throw reason;
        const stored = JSON.parse(localStorage.getItem('dream-spex-auth-session') ?? '{}') as { accessToken?: string };
        accessToken = stored.accessToken ?? accessToken;
        updated = await save();
      }
      setAddresses((current) => current.some((address) => address.id === updated.id)
        ? current.map((address) => address.id === updated.id ? updated : address)
        : [updated, ...current]);
      setAddressId(updated.id);
      setAddressDraft(addressDraftFrom(updated));
      setCheckoutQuote(null);
      setLocationDraft(updated.latitude !== null && updated.longitude !== null
        ? { latitude: updated.latitude, longitude: updated.longitude }
        : null);
      setLocationFieldErrors({});
      setLocationNotice('Delivery address and location saved.');
      setAddressEditorOpen(false);
    } catch (reason) {
      if (reason instanceof AddressApiError && reason.fieldErrors.length) {
        setLocationFieldErrors(Object.fromEntries(reason.fieldErrors.map((error) => [
          error.field,
          error.message,
        ])));
        setLocationError('Please correct the highlighted address fields.');
      } else {
      setLocationError(reason instanceof Error ? reason.message : 'Unable to save the delivery location.');
      }
    } finally {
      setLocationSaving(false);
    }
  };

  const deleteAddress = async (address: CustomerAddress) => {
    if (!user?.accessToken || addressDeletingId) return;
    if (!window.confirm(`Delete the saved ${address.label || 'delivery'} address?`)) return;

    setAddressDeletingId(address.id);
    setLocationError('');
    try {
      let accessToken = user.accessToken;
      const remove = () => addressService.remove(accessToken, address.id);
      try {
        await remove();
      } catch (reason) {
        if (!(reason instanceof AddressApiError) || reason.status !== 401 || !(await refreshSession())) throw reason;
        const stored = JSON.parse(localStorage.getItem('dream-spex-auth-session') ?? '{}') as { accessToken?: string };
        accessToken = stored.accessToken ?? accessToken;
        await remove();
      }

      const remainingAddresses = addresses.filter((savedAddress) => savedAddress.id !== address.id);
      setAddresses(remainingAddresses);
      if (addressId === address.id) {
        const nextAddress = remainingAddresses.find((savedAddress) => savedAddress.defaultAddress)
          ?? remainingAddresses[0]
          ?? null;
        setAddressId(nextAddress?.id ?? '');
        setAddressDraft(nextAddress ? addressDraftFrom(nextAddress) : emptyAddressDraft());
        setLocationDraft(nextAddress?.latitude != null && nextAddress.longitude != null
          ? { latitude: nextAddress.latitude, longitude: nextAddress.longitude }
          : null);
        setAddressEditorOpen(!nextAddress);
      }
      setCheckoutQuote(null);
      setLocationNotice('Saved address deleted.');
    } catch (reason) {
      setLocationError(reason instanceof Error ? reason.message : 'Unable to delete the saved address.');
    } finally {
      setAddressDeletingId(null);
    }
  };

  useEffect(() => {
    const delivery = fulfillmentType === 'DELIVERY';
    if (!user?.accessToken || (delivery && (!addressId || !selectedLocationIsSaved))
      || (!delivery && !selectedLocationId) || cartLoading || cart.length === 0) {
      setCheckoutQuote(null);
      setQuoteLoading(false);
      setQuoteError('');
      return;
    }

    let active = true;
    setCheckoutQuote(null);
    setQuoteLoading(true);
    setQuoteError('');

    const loadQuote = async () => {
      try {
        let accessToken = user.accessToken!;
        try {
          const quote = await orderService.quote(accessToken, delivery ? addressId : null,
            appliedCoupon?.code ?? null, 0, delivery ? undefined : selectedLocationId, fulfillmentType);
          if (active) setCheckoutQuote(quote);
        } catch (reason) {
          if (!(reason instanceof OrderApiError) || reason.status !== 401 || !(await refreshSession())) throw reason;
          const stored = JSON.parse(localStorage.getItem('dream-spex-auth-session') ?? '{}') as { accessToken?: string };
          accessToken = stored.accessToken ?? accessToken;
          const quote = await orderService.quote(accessToken, delivery ? addressId : null,
            appliedCoupon?.code ?? null, 0, delivery ? undefined : selectedLocationId, fulfillmentType);
          if (active) setCheckoutQuote(quote);
        }
      } catch (reason) {
        if (active) setQuoteError(reason instanceof Error ? reason.message : 'Unable to calculate checkout total.');
      } finally {
        if (active) setQuoteLoading(false);
      }
    };

    void loadQuote();
    return () => { active = false; };
  }, [addressDraft, addressId, appliedCoupon?.code, cart, cart.length, cartLoading, fulfillmentType, locationDraft, refreshSession, savedAddressCoordinates, selectedAddress, selectedLocationIsSaved, shippingOption, selectedLocationId, user?.accessToken]);

  const parsedLoyaltyPoints = parseLoyaltyPointsInput(loyaltyPointsInput);
  const availableLoyaltyPoints = loyaltyAvailablePoints ?? checkoutQuote?.loyaltyPointsAvailable ?? 0;
  const maximumRedeemablePoints = checkoutQuote?.loyaltyPointsMaxRedeemable ?? 0;
  const baseOrderTotal = checkoutQuote?.total ?? 0;
  const loyaltyValidation = validateLoyaltyRedemption(
    loyaltyPointsInput,
    loyaltySettings,
    availableLoyaltyPoints,
    maximumRedeemablePoints,
    baseOrderTotal,
  );
  const currentRedemptionPreview = parsedLoyaltyPoints && redemptionPreview?.value.requestedPoints === parsedLoyaltyPoints
    && redemptionPreview.eligibleAmount === baseOrderTotal
    ? redemptionPreview.value
    : null;
  const loyaltyDiscount = currentRedemptionPreview?.discount ?? loyaltyValidation.discount;
  const payableTotal = Math.max(0, baseOrderTotal - loyaltyDiscount);
  const paymentDisabled = !checkoutQuote?.deliveryAvailability.available
    || Boolean(maintenanceStatus?.maintenanceActive
      && (maintenanceStatus.maintenanceType === 'PAYMENT'
        || maintenanceStatus.maintenanceType === 'FULL_SYSTEM'))
    || (fulfillmentType === 'DELIVERY' && (!addressId || !selectedLocationIsSaved))
    || (fulfillmentType === 'PICKUP' && !selectedLocationId) || paymentLoading
    || quoteLoading || Boolean(loyaltyValidation.error)
    || redemptionPreviewLoading || Boolean(redemptionPreviewError)
    || (loyaltyValidation.points > 0 && !currentRedemptionPreview);
  const checkoutFieldClassName = 'mt-1.5 min-h-12 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--brand-green)] focus:ring-2 focus:ring-[var(--brand-green)]/20';

  useEffect(() => {
    const points = parseLoyaltyPointsInput(loyaltyPointsInput);
    if (!points || loyaltyValidation.error || !checkoutQuote || !user?.accessToken) {
      setRedemptionPreview(null);
      setRedemptionPreviewError('');
      setRedemptionPreviewLoading(false);
      return;
    }

    let active = true;
    const timer = window.setTimeout(async () => {
      setRedemptionPreviewLoading(true);
      setRedemptionPreviewError('');
      try {
        let token = user.accessToken!;
        let preview: RedemptionPreview;
        try {
          preview = await loyaltyService.previewRedemption(token, points, baseOrderTotal);
        } catch (reason) {
          if (!(reason instanceof LoyaltyApiError) || reason.status !== 401 || !(await refreshSession())) throw reason;
          const stored = JSON.parse(localStorage.getItem('dream-spex-auth-session') ?? '{}') as { accessToken?: string };
          token = stored.accessToken ?? token;
          preview = await loyaltyService.previewRedemption(token, points, baseOrderTotal);
        }
        if (active) setRedemptionPreview({ value: preview, eligibleAmount: baseOrderTotal });
      } catch (reason) {
        if (active) {
          setRedemptionPreview(null);
          setRedemptionPreviewError(reason instanceof Error ? reason.message : 'Unable to validate loyalty redemption.');
        }
      } finally {
        if (active) setRedemptionPreviewLoading(false);
      }
    }, 350);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [baseOrderTotal, checkoutQuote, loyaltyPointsInput, loyaltyValidation.error, redemptionPreviewRetry, refreshSession, user?.accessToken]);

  const handleApplyCoupon = async () => {
    setCouponLoading(true);
    setCouponError('');
    try {
      if (!await applyCoupon(couponCode)) setCouponError('Invalid coupon code or your cart does not meet its conditions.');
    } catch (reason) {
      setCouponError(reason instanceof Error ? reason.message : 'Coupon validation failed.');
    } finally {
      setCouponLoading(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (loyaltyValidation.error) {
      setPaymentError(loyaltyValidation.error);
      return;
    }
    if (loyaltyValidation.points > 0
      && (redemptionPreviewLoading || redemptionPreviewError || !currentRedemptionPreview)) {
      setPaymentError(redemptionPreviewError || 'Wait for loyalty points to be validated before continuing.');
      return;
    }

    if (!checkoutQuote?.deliveryAvailability.available) {
      setPaymentError(checkoutQuote?.deliveryAvailability.message
        ?? 'Save your delivery address and select a valid map location before continuing.');
      return;
    }

    if (!user?.accessToken || (fulfillmentType === 'DELIVERY' && !addressId)
      || (fulfillmentType === 'PICKUP' && !selectedLocationId) || paymentLoading) return;
    setPaymentLoading(true);
    setPaymentError('');
    setPaymentState('');
    try {
      let accessToken = user.accessToken;
      const signature = JSON.stringify({
        userId: user.id,
        cartFingerprint: currentCartFingerprint,
        addressId: fulfillmentType === 'DELIVERY' ? addressId : null,
        fulfillmentType,
        selectedLocationId: fulfillmentType === 'PICKUP' ? selectedLocationId : null,
        appliedCouponCode: appliedCoupon?.code ?? null,
        couponInput: couponCode,
        loyaltyPoints: loyaltyValidation.points,
        shippingOption,
      });
      let attempt = pendingCheckoutAttempt.current;
      if (!attempt || attempt.userId !== user.id || attempt.signature !== signature) {
        attempt = {
          userId: user.id,
          idempotencyKey: crypto.randomUUID(),
          signature,
          cartFingerprint: currentCartFingerprint,
          addressId,
          fulfillmentType,
          selectedLocationId,
          appliedCouponCode: appliedCoupon?.code ?? null,
          couponInput: couponCode,
          loyaltyPointsInput,
          shippingOption,
        };
        pendingCheckoutAttempt.current = attempt;
      }
      localStorage.setItem(CHECKOUT_ATTEMPT_STORAGE_KEY, JSON.stringify(attempt));
      const createOrder = async () => orderService.create(
        accessToken,
        fulfillmentType === 'DELIVERY' ? addressId : null,
        appliedCoupon?.code ?? null,
        attempt.idempotencyKey,
        loyaltyValidation.points,
        fulfillmentType === 'PICKUP' ? selectedLocationId : undefined,
        fulfillmentType,
      );
      let order: Awaited<ReturnType<typeof orderService.create>>;
      try { order = await createOrder(); } catch (reason) {
        if (!(reason instanceof Error) || !reason.message.includes('401') || !(await refreshSession())) throw reason;
        const stored = JSON.parse(localStorage.getItem('dream-spex-auth-session') ?? '{}') as { accessToken?: string };
        accessToken = stored.accessToken ?? accessToken;
        order = await createOrder();
      }
      if (order.status === 'PAID' || order.paymentStatus === 'PAID') {
        clearCheckoutAttempt();
        pendingCheckoutAttempt.current = null;
        clearCart();
        setPaymentLoading(false);
        navigate(`/orders/success?orderId=${encodeURIComponent(order.id)}`);
        return;
      }
      if (order.status !== 'PENDING_PAYMENT') {
        clearCheckoutAttempt();
        pendingCheckoutAttempt.current = null;
        throw new Error('This checkout order is no longer awaiting payment. Review your cart and try again.');
      }
      const intent = await paymentService.create(accessToken, order.id);
      await loadRazorpay();
      if (!window.Razorpay) throw new Error('Razorpay Checkout is unavailable.');
      const razorpay = new window.Razorpay({
        key: intent.keyId,
        amount: Math.round(intent.payment.amount * 100),
        currency: intent.payment.currency,
        name: 'Dream Spex',
        description: `Order ${order.orderNumber}`,
        order_id: intent.payment.providerOrderId,
        handler: async (response: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
          try {
            await paymentService.verify(accessToken, order.id, {
              providerOrderId: response.razorpay_order_id,
              providerPaymentId: response.razorpay_payment_id,
              signature: response.razorpay_signature,
            });
            clearCheckoutAttempt();
            pendingCheckoutAttempt.current = null;
            clearCart();
            setPaymentState('');
            navigate(`/orders/success?orderId=${encodeURIComponent(order.id)}`);
          } catch (reason) {
            setPaymentError(reason instanceof Error ? reason.message : 'Payment verification failed.');
          } finally {
            setPaymentLoading(false);
          }
        },
        modal: { ondismiss: () => {
          setPaymentState('Payment cancelled. Your cart is preserved; you can try again.');
          void paymentService.failed(accessToken, order.id, { providerOrderId: intent.payment.providerOrderId })
            .then(() => setPaymentLoading(false))
            .catch((reason) => {
              setPaymentError(reason instanceof Error
                ? `Payment was cancelled, but its status could not be updated: ${reason.message}`
                : 'Payment was cancelled, but its status could not be updated.');
              setPaymentLoading(false);
            });
        } },
      });
      razorpay.on?.('payment.failed', (response) => {
        setPaymentError(response.error?.description
          ? `${response.error.description} Your cart is saved, and you can retry securely.`
          : 'Payment failed. Your cart is saved, and you can retry securely.');
      });
      razorpay.open();
    } catch (reason) {
      setPaymentError(reason instanceof Error ? reason.message : 'Unable to start payment.');
      setPaymentLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f7f8f4] text-[var(--text-primary)]">
      <Navbar />
      <main className="checkout-page mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-9 lg:px-8">
        <div className="mb-6">
          <Link to="/cart" className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--brand-green-dark)]">
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />
            Back to cart
          </Link>
          <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--brand-green-dark)]">DreamSpex checkout</p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">Secure Checkout</h1>
              <p className="mt-1 text-sm text-[var(--text-secondary)]">A few final details and your frames will be on their way.</p>
            </div>
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-white px-3 py-2 text-xs font-medium text-[var(--text-secondary)] shadow-sm">
              <LockKeyhole aria-hidden="true" className="h-4 w-4 text-[var(--brand-green-dark)]" />
              Secure checkout
            </div>
          </div>
          <ol aria-label="Checkout progress" className="mt-6 grid grid-cols-3 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-white shadow-sm">
            {['Address', 'Delivery', 'Payment'].map((step, index) => (
              <li key={step} className={`flex items-center justify-center gap-2 border-r border-[var(--border-subtle)] px-2 py-3 text-xs font-semibold last:border-r-0 sm:text-sm ${index === 0 ? 'bg-[#eef5e7] text-[var(--brand-green-dark)]' : 'text-[var(--text-secondary)]'}`}>
                <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs ${index === 0 ? 'bg-[var(--brand-green)] text-white' : 'bg-[var(--bg-secondary)]'}`}>
                  {index === 0 ? <Check aria-hidden="true" className="h-3.5 w-3.5" /> : index + 1}
                </span>
                {step}
              </li>
            ))}
          </ol>
        </div>

        {cart.length === 0 ? (
          <div className="rounded-3xl border border-[var(--border-subtle)] bg-white px-6 py-10 text-center shadow-sm sm:py-14">
            <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#eef5e7] text-[var(--brand-green-dark)]">
              <Glasses aria-hidden="true" className="h-8 w-8" />
            </span>
            <h2 className="mt-4 text-xl font-semibold">Your bag is empty</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-[var(--text-secondary)]">Explore our collection and find the frames that feel just right.</p>
            <Link to="/shop" className="mt-6 inline-flex min-h-12 items-center justify-center rounded-xl bg-[var(--brand-green)] px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-[var(--brand-green-dark)]">
              Explore the collection
            </Link>
          </div>
        ) : (
          <>
            {!user?.accessToken ? (
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#d9e7c9] bg-[#f1f7e9] p-4">
                <div>
                  <p className="font-semibold text-[var(--text-primary)]">Sign in to complete your checkout</p>
                  <p className="mt-1 text-sm text-[var(--text-secondary)]">Your bag is saved. Sign in to use your addresses and continue securely.</p>
                </div>
                <Link to="/login" state={{ from: { pathname: '/checkout' } }} className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[var(--brand-green)] px-4 py-2 text-sm font-semibold text-white">
                  Sign in
                </Link>
              </div>
            ) : null}

            <div className="grid min-w-0 grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(340px,0.85fr)] lg:gap-7">
              <form id="checkout-form" onSubmit={handleSubmit} className="min-w-0 space-y-4">
                <section className="rounded-3xl border border-[var(--border-subtle)] bg-white p-4 shadow-sm sm:p-6">
                  <div className="flex items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#eef5e7] text-[var(--brand-green-dark)]">
                      <MapPin aria-hidden="true" className="h-5 w-5" />
                    </span>
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[0.15em] text-[var(--brand-green-dark)]">Step 1</p>
                      <h2 className="mt-0.5 text-lg font-semibold">Delivery Address</h2>
                      <p className="mt-1 text-sm text-[var(--text-secondary)]">Choose a saved address or add a new one.</p>
                    </div>
                  </div>

                  {addresses.length > 0 ? (
                    <div className="mt-5 space-y-3">
                      {addresses.map((address) => {
                        const selected = address.id === addressId;
                        return (
                          <div key={address.id} className={`rounded-2xl border p-3 transition sm:p-4 ${selected ? 'border-[var(--brand-green)] bg-[#f6faef] ring-1 ring-[var(--brand-green)]/20' : 'border-[var(--border-subtle)] bg-white'}`}>
                            <div className="flex items-start gap-3">
                              <button type="button" aria-pressed={selected} onClick={() => {
                                selectAddress(address.id);
                                setAddressEditorOpen(false);
                              }} className="flex min-w-0 flex-1 items-start gap-3 text-left">
                                <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${selected ? 'border-[var(--brand-green)] bg-[var(--brand-green)] text-white' : 'border-[#aab2a7] text-transparent'}`}>
                                  <Check aria-hidden="true" className="h-3 w-3" />
                                </span>
                                <span className="min-w-0">
                                  <span className="flex flex-wrap items-center gap-2 font-semibold text-[var(--text-primary)]">
                                    {address.label || 'Delivery address'}
                                    {address.defaultAddress ? <span className="rounded-full bg-[#e9f2df] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--brand-green-dark)]">Default</span> : null}
                                  </span>
                                  <span className="mt-1 block text-sm text-[var(--text-primary)]">{address.recipientName} · {address.phone}</span>
                                  <span className="mt-1 block break-words text-sm leading-5 text-[var(--text-secondary)]">
                                    {address.line1}{address.line2 ? `, ${address.line2}` : ''}, {address.city}, {address.state} {address.postalCode}
                                  </span>
                                </span>
                              </button>
                              <div className="flex shrink-0 items-center gap-1">
                                <button type="button" aria-label={`Edit ${address.label || 'delivery'} address`} onClick={() => {
                                  selectAddress(address.id);
                                  setAddressEditorOpen(true);
                                }} className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] hover:text-[var(--brand-green-dark)]">
                                  <Pencil aria-hidden="true" className="h-4 w-4" />
                                </button>
                                <button type="button" aria-label={`Delete ${address.label || 'delivery'} address`} disabled={addressDeletingId === address.id} onClick={() => void deleteAddress(address)} className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50">
                                  {addressDeletingId === address.id ? <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" /> : <Trash2 aria-hidden="true" className="h-4 w-4" />}
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="mt-5 rounded-xl bg-[var(--bg-secondary)] p-3 text-sm text-[var(--text-secondary)]">
                      {user?.accessToken ? 'Add your delivery address to check availability.' : 'Sign in to access or add a saved delivery address.'}
                    </p>
                  )}

                  {user?.accessToken ? (
                    <button type="button" onClick={() => {
                      setAddressId('');
                      setAddressDraft(emptyAddressDraft());
                      setDeliveryPhoneCountry('IN');
                      setDeliveryPhoneNational('');
                      setUseRegisteredPhone(false);
                      setLocationDraft(null);
                      setCheckoutQuote(null);
                      setLocationError('');
                      setLocationNotice('');
                      setAddressEditorOpen(true);
                    }} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--brand-green)] px-4 py-2 text-sm font-semibold text-[var(--brand-green-dark)] hover:bg-[#f6faef]">
                      <Plus aria-hidden="true" className="h-4 w-4" />
                      Add New Address
                    </button>
                  ) : null}

                  {user?.accessToken && (addressEditorOpen || !selectedAddress) ? (
                    <div className="mt-4 space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[#fbfcfa] p-3 sm:p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="font-semibold">{selectedAddress ? 'Edit address' : 'New delivery address'}</h3>
                          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">Fields marked as required must be completed.</p>
                        </div>
                        {selectedAddress ? <button type="button" onClick={() => setAddressEditorOpen(false)} className="text-sm font-medium text-[var(--brand-green-dark)]">Done</button> : null}
                      </div>

                      <details open={!selectedAddress} className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-white">
                        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-3 py-2 text-sm font-semibold">
                          <span className="inline-flex items-center gap-2"><MapPin aria-hidden="true" className="h-4 w-4 text-[var(--brand-green-dark)]" />Delivery location</span>
                          <ChevronDown aria-hidden="true" className="h-4 w-4 text-[var(--text-secondary)]" />
                        </summary>
                        <div className="space-y-3 border-t border-[var(--border-subtle)] p-3">
                          <CustomerLocationPicker value={locationDraft} onChange={(coordinates) => {
                            setLocationDraft(coordinates);
                            setCheckoutQuote(null);
                            setLocationError('');
                            setLocationNotice('');
                          }} onCurrentLocation={(coordinates) => void handleCurrentLocation(coordinates)} />
                          {reverseGeocoding ? <p className="text-sm text-[var(--text-secondary)]" role="status">Looking up your selected location…</p> : null}
                          <p className="text-xs leading-5 text-[var(--text-secondary)]">Use Current Location or move the map pin to set your delivery point. Your browser location is only requested when you choose it.</p>
                          {locationDraft ? <p className="rounded-lg bg-[#f3f6ef] px-3 py-2 text-xs text-[var(--text-secondary)]">Selected coordinates: {locationDraft.latitude.toFixed(6)}, {locationDraft.longitude.toFixed(6)}</p> : null}
                        </div>
                      </details>

                      <div className="grid gap-x-3 gap-y-3 sm:grid-cols-2">
                        <label className="text-sm text-[var(--text-secondary)]">Address label<input value={addressDraft.label} onChange={(event) => updateAddressField('label', event.target.value)} className={checkoutFieldClassName} placeholder="Home" /></label>
                        <label className="text-sm text-[var(--text-secondary)]">Recipient name<input required autoComplete="name" value={addressDraft.recipientName} onChange={(event) => updateAddressField('recipientName', event.target.value)} className={checkoutFieldClassName} />{locationFieldErrors.recipientName ? <span className="mt-1 block text-xs text-rose-700">{locationFieldErrors.recipientName}</span> : null}</label>
                        <div className="sm:col-span-2">
                          <label className="block text-sm text-[var(--text-secondary)]">Delivery Contact Number</label>
                          <div className="mt-1 grid grid-cols-[minmax(108px,0.38fr)_minmax(0,1fr)] gap-2">
                            <select aria-label="Delivery contact country calling code" value={deliveryPhoneCountry}
                              onChange={(event) => updateDeliveryPhone(event.target.value, deliveryPhoneNational)}
                              className={`${checkoutFieldClassName} min-w-0`}>
                              {phoneCountries.map((country) => <option key={country.code} value={country.code}>+{country.callingCode} {country.code}</option>)}
                            </select>
                            <input required type="tel" inputMode="tel" autoComplete="tel-national"
                              aria-label="Delivery contact number" value={deliveryPhoneNational}
                              onChange={(event) => updateDeliveryPhone(deliveryPhoneCountry, event.target.value)}
                              className={`${checkoutFieldClassName} min-w-0`} placeholder="Mobile number" />
                            {locationFieldErrors.phone ? <p className="col-span-2 mt-0 text-xs text-rose-700">{locationFieldErrors.phone}</p> : null}
                          </div>
                          <p className="mt-1.5 text-xs leading-5 text-[var(--text-secondary)]">Delivery updates and order verification OTP will be sent to this number.</p>
                          {registeredPhone ? <label className="mt-2 inline-flex min-h-8 items-center gap-2 text-xs text-[var(--text-secondary)]">
                            <input type="checkbox" checked={useRegisteredPhone} onChange={(event) => selectRegisteredPhone(event.target.checked)}
                              className="h-4 w-4 accent-[var(--brand-green)]" />
                            Use my registered mobile number <span className="font-medium text-[var(--text-primary)]">{registeredPhone}</span>
                          </label> : null}
                          {registeredPhoneError ? <p className="mt-1 text-xs text-amber-700">{registeredPhoneError}</p> : null}
                          {registeredPhone ? <p className="mt-1 text-xs text-[var(--text-secondary)]">Account Mobile Number: {registeredPhone}. Changing the delivery contact does not change your account number.</p> : null}
                        </div>
                        <label className="text-sm text-[var(--text-secondary)] sm:col-span-2">Street address<input required autoComplete="address-line1" value={addressDraft.line1} onChange={(event) => updateAddressField('line1', event.target.value)} className={checkoutFieldClassName} />{locationFieldErrors.line1 ? <span className="mt-1 block text-xs text-rose-700">{locationFieldErrors.line1}</span> : null}</label>
                        <label className="text-sm text-[var(--text-secondary)] sm:col-span-2">Area / apartment / landmark<input autoComplete="address-line2" value={addressDraft.line2} onChange={(event) => updateAddressField('line2', event.target.value)} className={checkoutFieldClassName} /></label>
                        <label className="text-sm text-[var(--text-secondary)]">City<input required autoComplete="address-level2" value={addressDraft.city} onChange={(event) => updateAddressField('city', event.target.value)} className={checkoutFieldClassName} />{locationFieldErrors.city ? <span className="mt-1 block text-xs text-rose-700">{locationFieldErrors.city}</span> : null}</label>
                        <label className="text-sm text-[var(--text-secondary)]">State<input required autoComplete="address-level1" value={addressDraft.state} onChange={(event) => updateAddressField('state', event.target.value)} className={checkoutFieldClassName} />{locationFieldErrors.state ? <span className="mt-1 block text-xs text-rose-700">{locationFieldErrors.state}</span> : null}</label>
                        <label className="text-sm text-[var(--text-secondary)]">PIN / postal code<input required inputMode="numeric" autoComplete="postal-code" value={addressDraft.postalCode} onChange={(event) => updateAddressField('postalCode', event.target.value)} className={checkoutFieldClassName} />{locationFieldErrors.postalCode ? <span className="mt-1 block text-xs text-rose-700">{locationFieldErrors.postalCode}</span> : null}</label>
                        <label className="text-sm text-[var(--text-secondary)]">Country code<input required maxLength={2} value={addressDraft.countryCode} onChange={(event) => updateAddressField('countryCode', event.target.value.toUpperCase())} className={`${checkoutFieldClassName} uppercase`} />{locationFieldErrors.countryCode ? <span className="mt-1 block text-xs text-rose-700">{locationFieldErrors.countryCode}</span> : null}</label>
                      </div>

                      <button type="button" disabled={locationSaving || reverseGeocoding} onClick={() => void saveDeliveryLocation()} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand-green)] px-4 py-3 text-sm font-semibold text-white hover:bg-[var(--brand-green-dark)] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto">
                        {locationSaving ? <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" /> : <Check aria-hidden="true" className="h-4 w-4" />}
                        {locationSaving ? 'Saving address…' : 'Save address and location'}
                      </button>
                    </div>
                  ) : null}

                  {locationError ? <p className="mt-3 text-sm text-rose-700" role="alert">{locationError}</p> : null}
                  {locationNotice ? <p className="mt-3 text-sm text-emerald-700" role="status">{locationNotice}</p> : null}

                  {fulfillmentType === 'DELIVERY' ? (
                    <div className="mt-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3" aria-live="polite">
                      <p className="font-semibold">Delivery availability</p>
                      {quoteLoading ? <p className="mt-1 text-sm text-[var(--text-secondary)]">Checking delivery availability…</p>
                        : quoteError ? <p className="mt-1 text-sm text-rose-700" role="alert">{quoteError}</p>
                          : checkoutQuote ? <p className={`mt-1 text-sm ${checkoutQuote.deliveryAvailability.available ? 'text-emerald-700' : 'text-amber-700'}`} role="status">
                            {checkoutQuote.deliveryAvailability.message}
                            {checkoutQuote.deliveryFee ? <span className="mt-1 block text-xs text-[var(--text-secondary)]">
                              Distance: {checkoutQuote.deliveryFee.distanceKm ?? checkoutQuote.deliveryAvailability.distanceKm ?? '—'} km
                              {' · '}Delivery: {formatINR(checkoutQuote.deliveryFee.appliedFee)}
                              {checkoutQuote.deliveryFee.slabLabel ? ` · ${checkoutQuote.deliveryFee.slabLabel}` : ''}
                            </span> : null}
                            {checkoutQuote.deliveryAvailability.radiusKm !== null ? <span className="mt-1 block text-xs text-[var(--text-secondary)]">
                              Delivery radius: {checkoutQuote.deliveryAvailability.radiusKm} km
                              {checkoutQuote.deliveryAvailability.storeName ? ` · ${checkoutQuote.deliveryAvailability.storeName}` : ''}
                            </span> : null}
                          </p>
                            : <p className="mt-1 text-sm text-[var(--text-secondary)]">Save your address and select a valid map location to check delivery availability.</p>}
                    </div>
                  ) : null}
                </section>

                <section className="rounded-3xl border border-[var(--border-subtle)] bg-white p-4 shadow-sm sm:p-6">
                  <div className="flex items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#eef5e7] text-[var(--brand-green-dark)]">
                      {fulfillmentType === 'DELIVERY' ? <Truck aria-hidden="true" className="h-5 w-5" /> : <Store aria-hidden="true" className="h-5 w-5" />}
                    </span>
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[0.15em] text-[var(--brand-green-dark)]">Step 2</p>
                      <h2 className="mt-0.5 text-lg font-semibold">Delivery Method</h2>
                      <p className="mt-1 text-sm text-[var(--text-secondary)]">Choose how you would like to receive your order.</p>
                    </div>
                  </div>
                  <fieldset className="mt-4 grid gap-3 sm:grid-cols-2">
                    <legend className="sr-only">Choose delivery method</legend>
                    {(['DELIVERY', 'PICKUP'] as const).map((type) => (
                      <label key={type} className={`flex min-h-16 cursor-pointer items-center gap-3 rounded-2xl border p-3 ${fulfillmentType === type ? 'border-[var(--brand-green)] bg-[#f6faef]' : 'border-[var(--border-subtle)]'}`}>
                        <input type="radio" name="fulfillmentType" value={type} checked={fulfillmentType === type} onChange={() => {
                          setFulfillmentType(type);
                          setCheckoutQuote(null);
                          setPaymentError('');
                        }} />
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-secondary)] text-[var(--brand-green-dark)]">
                          {type === 'DELIVERY' ? <Truck aria-hidden="true" className="h-4 w-4" /> : <Store aria-hidden="true" className="h-4 w-4" />}
                        </span>
                        <span>
                          <span className="block text-sm font-semibold">{type === 'DELIVERY' ? 'Home Delivery' : 'Store Pickup'}</span>
                          <span className="block text-xs text-[var(--text-secondary)]">{type === 'DELIVERY' ? 'Delivered to your address' : 'Collect from an available store'}</span>
                        </span>
                      </label>
                    ))}
                  </fieldset>

                  {fulfillmentType === 'PICKUP' ? (
                    <div className="mt-4 space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[#fbfcfa] p-3 sm:p-4">
                      <div>
                        <h3 className="font-semibold">Choose a pickup store</h3>
                        <p className="mt-1 text-sm text-[var(--text-secondary)]">Availability is checked against every item and quantity in your cart.</p>
                      </div>
                      <label className="block text-sm text-[var(--text-secondary)]">Store
                        <select value={selectedLocationId} onChange={(event) => {
                          selectLocation(event.target.value);
                          setCheckoutQuote(null);
                        }} className={checkoutFieldClassName}>
                          <option value="" disabled>Select a store</option>
                          {locations.map((location) => <option key={location.id} value={location.id}>{location.name} · {location.city}</option>)}
                        </select>
                      </label>
                      {storeAvailabilityError ? <p className="text-sm text-rose-700" role="alert">{storeAvailabilityError}</p> : null}
                      {storeAvailability.map((store) => (
                        <label key={store.id} className={`block cursor-pointer rounded-xl border p-3 sm:p-4 ${selectedLocationId === store.id ? 'border-[var(--brand-green)] bg-[#f6faef]' : 'border-[var(--border-subtle)] bg-white'}`}>
                          <span className="flex items-start gap-3">
                            <input type="radio" name="pickupStore" value={store.id} checked={selectedLocationId === store.id} onChange={() => {
                              selectLocation(store.id);
                              setCheckoutQuote(null);
                            }} />
                            <span className="min-w-0 flex-1">
                              <span className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                                <span>{store.name}</span>
                                {store.distanceKm !== null ? <span className="text-xs font-normal text-[var(--text-secondary)]">{store.distanceKm} km away</span> : null}
                              </span>
                              <span className="mt-1 block text-sm leading-5 text-[var(--text-secondary)]">{store.address}, {store.city}, {store.state} {store.postalCode}</span>
                              <span className={`mt-2 block text-sm ${store.availableForOrder ? 'text-emerald-700' : 'text-amber-700'}`}>{store.availableForOrder ? 'All cart items available' : 'Cannot fulfill the complete cart'}</span>
                              <span className="mt-2 grid gap-1 text-xs text-[var(--text-secondary)]">
                                {store.items.map((item) => {
                                  const cartItem = cart.find((entry) => (entry.backendVariantId ?? String(entry.variantId)) === item.variantId);
                                  return <span key={item.variantId}>{cartItem?.name ?? item.variantId}: {item.available} available (need {item.requested})</span>;
                                })}
                              </span>
                            </span>
                          </span>
                        </label>
                      ))}
                      {quoteLoading ? <p className="text-sm text-[var(--text-secondary)]" role="status">Checking stock for this store…</p>
                        : checkoutQuote ? <p className={`text-sm ${checkoutQuote.deliveryAvailability.available ? 'text-emerald-700' : 'text-amber-700'}`} role="status">{checkoutQuote.deliveryAvailability.message}</p> : null}
                    </div>
                  ) : null}
                </section>

                <section className="rounded-3xl border border-[var(--border-subtle)] bg-white p-4 shadow-sm sm:p-6">
                  <div className="flex items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#eef5e7] text-[var(--brand-green-dark)]">
                      <CreditCard aria-hidden="true" className="h-5 w-5" />
                    </span>
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[0.15em] text-[var(--brand-green-dark)]">Step 3</p>
                      <h2 className="mt-0.5 text-lg font-semibold">Payment Method</h2>
                      <p className="mt-1 text-sm text-[var(--text-secondary)]">Payment is securely processed by Razorpay.</p>
                    </div>
                  </div>
                  <label className="mt-4 flex min-h-16 cursor-default items-center gap-3 rounded-2xl border border-[var(--brand-green)] bg-[#f6faef] p-3 sm:p-4">
                    <input type="radio" name="paymentMethod" checked readOnly aria-label="Online payment selected" />
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[var(--brand-green-dark)]">
                      <CreditCard aria-hidden="true" className="h-5 w-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">Online Payment</span>
                      <span className="mt-0.5 block text-xs text-[var(--text-secondary)]">Cards, UPI and other Razorpay options</span>
                    </span>
                    <ShieldCheck aria-hidden="true" className="h-5 w-5 shrink-0 text-[var(--brand-green-dark)]" />
                  </label>
                  {maintenanceStatus?.maintenanceActive && (maintenanceStatus.maintenanceType === 'PAYMENT' || maintenanceStatus.maintenanceType === 'FULL_SYSTEM')
                    ? <p className="mt-3 text-sm text-amber-700" role="status">{maintenanceStatus.message || 'Payments are temporarily unavailable.'}</p> : null}
                </section>
              </form>

              <aside className="h-fit min-w-0 rounded-3xl border border-[var(--border-subtle)] bg-white p-4 shadow-sm sm:p-5 lg:sticky lg:top-24">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.15em] text-[var(--brand-green-dark)]">Your order</p>
                    <h2 className="mt-1 text-lg font-semibold">Order Summary</h2>
                    <p className="mt-1 text-sm text-[var(--text-secondary)]">{cart.length} {cart.length === 1 ? 'item' : 'items'} in your bag</p>
                  </div>
                  <span className="rounded-full bg-[#f2f5ef] px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)]">{cart.length} items</span>
                </div>

                <div className="mt-4 space-y-3">
                  {(orderSummaryExpanded ? cart : cart.slice(0, 1)).map((item) => (
                    <div key={getCartItemKey(item)} className="grid grid-cols-[4rem_minmax(0,1fr)] gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[#fbfcfa] p-3">
                      <div className="flex aspect-square h-16 w-16 items-center justify-center overflow-hidden rounded-xl bg-white">
                        <img src={item.image} alt={item.name} className="h-full w-full object-contain" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <p className="min-w-0 break-words font-semibold leading-5">{item.name}</p>
                          <span className="shrink-0 text-sm font-semibold">{formatINR((item.price + (item.lensSelection?.additionalPrice ?? 0)) * item.quantity)}</span>
                        </div>
                        <p className="mt-1 text-xs text-[var(--text-secondary)]">{item.quantity} × {formatINR(item.price + (item.lensSelection?.additionalPrice ?? 0))}</p>
                        <p className="mt-1 text-xs text-[var(--text-secondary)]">{item.category}</p>
                        {item.frameColor || item.frameSize ? <p className="mt-1 text-xs text-[var(--text-secondary)]">{[item.frameColor && `Colour: ${item.frameColor}`, item.frameSize && `Size: ${item.frameSize}`].filter(Boolean).join(' · ')}</p> : null}
                        {item.prescriptionType ? <p className="mt-1 text-xs text-[var(--brand-green-dark)]">{item.prescriptionType === 'PRESCRIPTION' ? 'Prescription glasses' : 'Zero power glasses (no prescription)'}</p> : null}
                        {item.prescriptionDetails ? <div className="mt-2 space-y-0.5 text-xs leading-5 text-[var(--text-secondary)]">
                          <p>Patient: {item.prescriptionDetails.patientName || 'Not specified'}</p>
                          <p>OD: SPH {formatPrescriptionValue(item.prescriptionDetails.rightSph)}, CYL {formatPrescriptionValue(item.prescriptionDetails.rightCyl)}, AXIS {formatPrescriptionValue(item.prescriptionDetails.rightAxis, 0)}°, ADD {formatPrescriptionValue(item.prescriptionDetails.rightAdd)}</p>
                          <p>OS: SPH {formatPrescriptionValue(item.prescriptionDetails.leftSph)}, CYL {formatPrescriptionValue(item.prescriptionDetails.leftCyl)}, AXIS {formatPrescriptionValue(item.prescriptionDetails.leftAxis, 0)}°, ADD {formatPrescriptionValue(item.prescriptionDetails.leftAdd)}</p>
                          <p>PD: {formatPrescriptionValue(item.prescriptionDetails.pd)} mm
                            {item.prescriptionDetails.rightPd != null || item.prescriptionDetails.leftPd != null
                              ? ` · Right ${formatPrescriptionValue(item.prescriptionDetails.rightPd)} mm · Left ${formatPrescriptionValue(item.prescriptionDetails.leftPd)} mm`
                              : ''}
                          </p>
                        </div> : null}
                        {item.lensSelection ? <div className="mt-2 space-y-0.5 text-xs leading-5 text-[var(--text-secondary)]">
                          <p>Lens category: {item.lensSelection.category ?? (item.prescriptionType === 'PRESCRIPTION' ? 'Prescription Glasses' : 'Zero Power Glasses')}</p>
                          <p>Lens type: {item.lensSelection.type}</p>
                          {item.lensSelection.model ? <p>Child category: {item.lensSelection.model}</p> : null}
                          {item.lensSelection.material ? <p>Material: {item.lensSelection.material}</p> : null}
                          <p>Coatings: {item.lensSelection.coatings.length ? item.lensSelection.coatings.join(', ') : 'None selected'}</p>
                          {item.lensOptions?.map((option) => <p key={option.code}>{option.name}: {option.additionalCost == null || option.additionalCost === 0 ? 'Included' : `+${formatINR(option.additionalCost)}`}</p>)}
                          {item.lensOptions?.some((option) => option.preparationDays) ? <p>Preparation: {Math.max(...item.lensOptions.map((option) => option.preparationDays ?? 0))} days</p> : null}
                        </div> : null}
                      </div>
                    </div>
                  ))}
                  {cart.length > 1 ? (
                    <button type="button" aria-expanded={orderSummaryExpanded} onClick={() => setOrderSummaryExpanded((expanded) => !expanded)} className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold text-[var(--brand-green-dark)] hover:bg-[#f6faef]">
                      {orderSummaryExpanded ? <>Show less <ChevronUp aria-hidden="true" className="h-4 w-4" /></> : <>View {cart.length - 1} more {cart.length - 1 === 1 ? 'item' : 'items'} <ChevronDown aria-hidden="true" className="h-4 w-4" /></>}
                    </button>
                  ) : null}
                </div>

                <div className="mt-4 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[#fbfcfa]">
                  <button type="button" aria-expanded={loyaltyExpanded} onClick={() => setLoyaltyExpanded((expanded) => !expanded)} className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left">
                    <span>
                      <span className="block text-sm font-semibold">Loyalty points</span>
                      <span className="mt-0.5 block text-xs text-[var(--text-secondary)]">{availableLoyaltyPoints} points available</span>
                    </span>
                    {loyaltyExpanded ? <ChevronUp aria-hidden="true" className="h-4 w-4" /> : <ChevronDown aria-hidden="true" className="h-4 w-4" />}
                  </button>
                  {loyaltyExpanded ? (
                    <div className="border-t border-[var(--border-subtle)] px-4 pb-4 pt-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label htmlFor="loyalty-points" className="text-xs font-medium text-[var(--text-secondary)]">Points to redeem</label>
                        <button type="button" disabled={quoteLoading || !loyaltySettings || !loyaltySettings.enabled
                          || maximumRedeemablePoints < (loyaltySettings?.minimumRedemptionPoints ?? 1)} onClick={() => {
                            setLoyaltyPointsInput(String(maximumRedeemablePoints));
                            setPaymentError('');
                          }} className="min-h-9 rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--brand-green-dark)] disabled:opacity-50">
                          Use maximum
                        </button>
                      </div>
                      <input id="loyalty-points" type="text" inputMode="numeric" pattern="[0-9]*" value={loyaltyPointsInput} onChange={(event) => {
                        setLoyaltyPointsInput(event.target.value);
                        setPaymentError('');
                      }} className={checkoutFieldClassName} />
                      {loyaltyPointsInput ? <button type="button" onClick={() => {
                        setLoyaltyPointsInput('');
                        setPaymentError('');
                      }} className="mt-2 text-xs font-medium text-[var(--brand-green-dark)] underline">Remove points</button> : null}
                      {loyaltyValidation.error ? <p className="mt-2 text-xs text-rose-700" role="alert">{loyaltyValidation.error}</p> : null}
                      {loyaltySettingsError && loyaltyPointsInput ? <p className="mt-2 text-xs text-rose-700" role="alert">{loyaltySettingsError}</p> : null}
                      {redemptionPreviewLoading ? <p className="mt-2 text-xs text-[var(--text-secondary)]" role="status">Validating points…</p> : null}
                      {redemptionPreviewError ? <div className="mt-2 flex items-center justify-between gap-3 text-xs text-rose-700" role="alert">
                        <span>{redemptionPreviewError}</span>
                        <button type="button" onClick={() => setRedemptionPreviewRetry((attempt) => attempt + 1)} className="underline">Retry</button>
                      </div> : null}
                      {loyaltyValidation.points > 0 && !loyaltyValidation.error && loyaltyDiscount > 0
                        ? <p className="mt-2 text-xs text-emerald-700">{currentRedemptionPreview ? 'Loyalty discount' : 'Estimated loyalty discount'}: {formatINR(loyaltyDiscount)}</p> : null}
                    </div>
                  ) : null}
                </div>

                <div className="mt-3 rounded-2xl border border-[var(--border-subtle)] bg-[#fbfcfa] p-4">
                  <label htmlFor="checkout-coupon" className="text-sm font-semibold">Coupon code</label>
                  <div className="mt-2 flex gap-2">
                    <input id="checkout-coupon" value={couponCode} onChange={(event) => setCouponCode(event.target.value)} placeholder="Enter coupon code" className={`${checkoutFieldClassName} mt-0 min-w-0 flex-1`} />
                    <button type="button" disabled={couponLoading || !couponCode.trim()} onClick={handleApplyCoupon} className="min-h-12 shrink-0 rounded-xl bg-[var(--brand-green)] px-4 text-sm font-semibold text-white hover:bg-[var(--brand-green-dark)] disabled:cursor-not-allowed disabled:opacity-50">{couponLoading ? 'Applying…' : 'Apply'}</button>
                  </div>
                  {couponError ? <p className="mt-2 text-xs text-rose-700" role="alert">{couponError}</p> : null}
                  {appliedCoupon ? <div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-[#eef5e7] p-3 text-xs text-[var(--brand-green-dark)]">
                    <span>Coupon {appliedCoupon.code} applied · You saved {formatINR(checkoutQuote?.discount ?? discount)}</span>
                    <button type="button" onClick={removeCoupon} className="shrink-0 font-semibold underline">Remove</button>
                  </div> : null}
                </div>

                <div className="mt-4 grid gap-2 border-t border-[var(--border-subtle)] pt-4 text-sm">
                  <div className="flex justify-between gap-3 text-[var(--text-secondary)]"><span>Subtotal</span><span>{formatINR(checkoutQuote?.subtotal ?? subtotal)}</span></div>
                  {checkoutQuote?.couponDiscount ? <div className="flex justify-between gap-3 text-[var(--brand-green-dark)]"><span>{appliedCoupon?.code ?? 'Coupon'} discount</span><span>-{formatINR(checkoutQuote.couponDiscount)}</span></div> : null}
                  {checkoutQuote?.membershipDiscount ? <div className="flex justify-between gap-3 text-[var(--brand-green-dark)]"><span>Membership discount</span><span>-{formatINR(checkoutQuote.membershipDiscount)}</span></div> : null}
                  {loyaltyDiscount > 0 ? <div className="flex justify-between gap-3 text-[var(--brand-green-dark)]"><span>Loyalty points ({loyaltyValidation.points})</span><span>-{formatINR(loyaltyDiscount)}</span></div> : null}
                  <div className="border-t border-[var(--border-subtle)] pt-2"><GstBreakdown breakdown={checkoutGst} /></div>
                  <div className="flex justify-between gap-3 text-[var(--text-secondary)]"><span>Delivery</span><span>{checkoutQuote ? checkoutQuote.shipping === 0 ? 'FREE' : formatINR(checkoutQuote.shipping) : quoteLoading ? 'Calculating…' : '—'}</span></div>
                  <div className="flex justify-between gap-3 border-t border-[var(--border-subtle)] pt-3 text-lg font-semibold text-[var(--text-primary)]">
                    <span>Total payable</span><span>{checkoutQuote ? formatINR(payableTotal) : quoteLoading ? 'Calculating…' : '—'}</span>
                  </div>
                  {quoteError ? <p className="text-xs text-rose-700" role="alert">{quoteError}</p> : null}
                </div>

                <label className="mt-4 block rounded-2xl border border-[var(--border-subtle)] bg-[#fbfcfa] p-4 text-sm text-[var(--text-secondary)]">
                  <span className="block font-semibold text-[var(--text-primary)]">Delivery preference</span>
                  <select value={shippingOption} onChange={(event) => setShippingOption(event.target.value)} className={checkoutFieldClassName}>
                    {fulfillmentType === 'PICKUP' ? <option value="pickup">Store pickup</option> : <>
                      <option value="standard">Standard delivery</option>
                      <option value="express">Express delivery</option>
                      <option value="priority">Priority member dispatch</option>
                    </>}
                  </select>
                </label>

                {paymentError ? <p className="mt-4 text-sm text-rose-700" role="alert">{paymentError}</p> : null}
                {paymentState ? <p className="mt-3 text-sm text-amber-700" role="status">{paymentState}</p> : null}

                <button type="submit" form="checkout-form" disabled={paymentDisabled || !user?.accessToken} aria-busy={paymentLoading} className="mt-4 hidden min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-[var(--brand-green)] px-5 py-4 text-base font-semibold text-white shadow-sm transition hover:bg-[var(--brand-green-dark)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-50 md:flex">
                  {paymentLoading ? <><LoaderCircle aria-hidden="true" className="h-5 w-5 animate-spin" /><span role="status">Opening Razorpay…</span></> : <>Place Order · {checkoutQuote ? formatINR(payableTotal) : '—'} <LockKeyhole aria-hidden="true" className="h-4 w-4" /></>}
                </button>
                <p className="mt-3 hidden items-center justify-center gap-2 text-xs text-[var(--text-secondary)] md:flex">
                  <ShieldCheck aria-hidden="true" className="h-4 w-4 text-[var(--brand-green-dark)]" />
                  Secure payment powered by Razorpay
                </p>
              </aside>
            </div>

            <div className="checkout-mobile-bar md:hidden">
              <div className="mx-auto flex max-w-7xl items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--text-secondary)]">Total payable</p>
                  <p className="truncate text-base font-bold text-[var(--text-primary)]">{checkoutQuote ? formatINR(payableTotal) : quoteLoading ? 'Calculating…' : '—'}</p>
                </div>
                <button type="submit" form="checkout-form" disabled={paymentDisabled || !user?.accessToken} aria-busy={paymentLoading} className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-[var(--brand-green)] px-5 text-sm font-semibold text-white shadow-sm disabled:cursor-not-allowed disabled:opacity-50">
                  {paymentLoading ? <><LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" /><span>Opening…</span></> : <>Place Order <LockKeyhole aria-hidden="true" className="h-4 w-4" /></>}
                </button>
              </div>
              {paymentError ? <p className="mx-auto mt-2 max-w-7xl text-xs text-rose-700" role="alert">{paymentError}</p> : null}
              {paymentState ? <p className="mx-auto mt-2 max-w-7xl text-xs text-amber-700" role="status">{paymentState}</p> : null}
            </div>
          </>
        )}
      </main>
      <Footer />
    </div>
  );
}
