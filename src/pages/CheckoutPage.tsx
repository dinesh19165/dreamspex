import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { LoaderCircle, LockKeyhole } from 'lucide-react';
import Navbar from '../components/layout/Navbar';
import Footer from '../components/layout/Footer';
import SectionTitle from '../components/ui/SectionTitle';
import { useShop, type CartItem } from '../context/ShopContext';
import { getCartItemKey } from '../utils/cart';
import { formatINR } from '../utils/currency';
import { useAuth } from '../context/useAuth';
import { addressService, type CustomerAddress, type CustomerAddressRequest } from '../services/addressService';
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

const NEW_ADDRESS_VALUE = '__new_address__';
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
  const [addressDraft, setAddressDraft] = useState<CustomerAddressRequest>(emptyAddressDraft);
  const [locationDraft, setLocationDraft] = useState<Coordinates | null>(null);
  const [locationSaving, setLocationSaving] = useState(false);
  const [reverseGeocoding, setReverseGeocoding] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [locationNotice, setLocationNotice] = useState('');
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
  const checkoutGst = toGstBreakdown(checkoutQuote?.gstSnapshot);
  const currentCartFingerprint = useMemo(() => getCartFingerprint(cart), [cart]);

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
    setLocationDraft(selectedAddress?.latitude != null && selectedAddress.longitude != null
      ? { latitude: selectedAddress.latitude, longitude: selectedAddress.longitude }
      : null);
    setLocationError('');
    setLocationNotice('');
  }, [addressId, addresses, selectedAddress, selectedAddress?.latitude, selectedAddress?.longitude]);

  const selectAddress = (id: string) => {
    setAddressId(id);
    setCheckoutQuote(null);
  };

  const updateAddressField = (field: Exclude<keyof CustomerAddressRequest, 'defaultAddress' | 'latitude' | 'longitude'>, value: string) => {
    setAddressDraft((current) => ({ ...current, [field]: value }));
    if (['line1', 'line2', 'city', 'state', 'postalCode', 'countryCode'].includes(field)) {
      setLocationDraft(null);
      setLocationNotice('Address details changed. Select the location again on the map before checking delivery.');
    }
    setCheckoutQuote(null);
    setLocationError('');
    if (!['line1', 'line2', 'city', 'state', 'postalCode', 'countryCode'].includes(field)) {
      setLocationNotice('');
    }
  };

  const handleCurrentLocation = async (coordinates: Coordinates) => {
    setReverseGeocoding(true);
    setLocationError('');
    setLocationNotice('');
    try {
      const found = await reverseGeocodeCoordinates(coordinates);
      setAddressDraft((current) => mergeReverseGeocodedAddress(current, found));
      setLocationNotice('Location selected. Review and edit the address details before saving.');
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
    if (['recipientName', 'phone', 'line1', 'city', 'state', 'postalCode', 'countryCode']
      .some((field) => !String(addressDraft[field as keyof CustomerAddressRequest]).trim())) {
      setLocationError('Enter the recipient, phone, street address, city, state, postal code, and country code.');
      return;
    }
    if (!/^\+[1-9]\d{7,14}$/.test(addressDraft.phone)) {
      setLocationError('Phone must use international format, for example +919876543210.');
      return;
    }
    if (!/^[A-Za-z]{2}$/.test(addressDraft.countryCode)) {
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
      setLocationNotice('Delivery address and location saved.');
    } catch (reason) {
      setLocationError(reason instanceof Error ? reason.message : 'Unable to save the delivery location.');
    } finally {
      setLocationSaving(false);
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
    <div className="min-h-screen bg-[var(--bg-primary)] text-[var(--text-primary)]">
      <Navbar />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        <SectionTitle eyebrow="Secure checkout" title="Review delivery details" description="Pay securely using Razorpay test mode." />

        {cart.length === 0 ? (
          <div className="mt-7 rounded-[24px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 text-center backdrop-blur-xl sm:p-8">
            <p className="text-lg font-semibold text-[var(--text-primary)]">Your bag is empty.</p>
            <p className="mt-3 text-sm leading-7 text-[var(--text-secondary)]">Add a few signature frames to proceed through checkout.</p>
            <Link to="/shop" className="mt-6 inline-flex items-center rounded-full bg-gradient-to-r from-cyan-400 to-blue-600 px-5 py-3 text-sm font-semibold text-[var(--text-primary)]">Continue shopping</Link>
          </div>
        ) : (
          <div className="mt-7 grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(330px,0.85fr)] lg:gap-6">
            <div className="min-w-0 rounded-[24px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 backdrop-blur-xl sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.25em] text-cyan-400">Checkout preview</p>
                  <h2 className="mt-1.5 text-2xl font-semibold text-[var(--text-primary)]">Review your delivery details</h2>
                </div>
                <Link to="/cart" className="text-sm font-semibold text-cyan-300">Back to cart</Link>
              </div>
              <form id="checkout-form" onSubmit={handleSubmit} className="mt-5 space-y-4">
                <fieldset className="grid gap-2 sm:grid-cols-2">
                  <legend className="mb-1 text-sm font-medium text-[var(--text-secondary)]">How would you like to receive your order?</legend>
                  {(['DELIVERY', 'PICKUP'] as const).map((type) => (
                    <label key={type} className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm ${fulfillmentType === type ? 'border-[var(--brand-green)] bg-[var(--brand-green)]/10' : 'border-[var(--border-subtle)]'}`}>
                      <input type="radio" name="fulfillmentType" value={type} checked={fulfillmentType === type}
                        onChange={() => { setFulfillmentType(type); setCheckoutQuote(null); setPaymentError(''); }} />
                      <span>{type === 'DELIVERY' ? 'Home delivery' : 'Store pickup'}</span>
                    </label>
                  ))}
                </fieldset>
                {fulfillmentType === 'DELIVERY' ? <>
                <label className="space-y-1.5 text-sm text-[var(--text-secondary)]">
                  <span>Delivery address</span>
                  <select value={addressId || NEW_ADDRESS_VALUE} onChange={(event) => {
                    if (event.target.value === NEW_ADDRESS_VALUE) {
                      setAddressId('');
                      setAddressDraft(emptyAddressDraft());
                      setLocationDraft(null);
                      setCheckoutQuote(null);
                      setLocationError('');
                      setLocationNotice('');
                      return;
                    }
                    selectAddress(event.target.value);
                  }} className="w-full rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 py-2.5 text-sm text-[var(--text-primary)]">
                    {addresses.map((address) => <option key={address.id} value={address.id}>
                      {address.label || address.recipientName}{address.defaultAddress ? ' · Default' : ''} · {address.city}
                    </option>)}
                    <option value={NEW_ADDRESS_VALUE}>{addresses.length ? 'Enter a new address' : 'Enter delivery address'}</option>
                  </select>
                </label>
                {selectedAddress ? <p className="rounded-xl bg-[var(--bg-primary)] p-2.5 text-sm text-[var(--text-secondary)]">
                  Selected {selectedAddress.defaultAddress ? 'default ' : ''}address: {selectedAddress.line1}
                  {selectedAddress.line2 ? `, ${selectedAddress.line2}` : ''}, {selectedAddress.city}, {selectedAddress.state} {selectedAddress.postalCode}
                  {locationDraft
                    ? ` · Saved location ${locationDraft.latitude.toFixed(6)}, ${locationDraft.longitude.toFixed(6)}`
                    : ' · No saved GPS location'}
                </p> : <p className="text-sm text-[var(--text-secondary)]">Enter a new delivery address below. GPS is optional.</p>}
                <section className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3">
                  <CustomerLocationPicker value={locationDraft} onChange={(coordinates) => {
                    setLocationDraft(coordinates);
                    setCheckoutQuote(null);
                    setLocationError('');
                    setLocationNotice('');
                  }} onCurrentLocation={(coordinates) => void handleCurrentLocation(coordinates)} />
                  {reverseGeocoding ? <p className="text-sm text-[var(--text-secondary)]" role="status">Looking up the address for your selected location…</p> : null}
                  <p className="text-xs text-[var(--text-secondary)]">Your browser location is requested only when you tap Use Current Location. Address lookup uses OpenStreetMap.</p>
                  <div className="grid gap-x-3 gap-y-2.5 sm:grid-cols-2">
                    <label className="text-sm text-[var(--text-secondary)]"><span>Address label</span><input value={addressDraft.label} onChange={(event) => updateAddressField('label', event.target.value)} className="mt-1.5 w-full rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 py-2.5 text-sm text-[var(--text-primary)]" placeholder="Home" /></label>
                    <label className="text-sm text-[var(--text-secondary)]"><span>Recipient name</span><input required value={addressDraft.recipientName} onChange={(event) => updateAddressField('recipientName', event.target.value)} className="mt-1.5 w-full rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 py-2.5 text-sm text-[var(--text-primary)]" /></label>
                    <label className="text-sm text-[var(--text-secondary)]"><span>Phone (international format)</span><input required value={addressDraft.phone} onChange={(event) => updateAddressField('phone', event.target.value)} className="mt-1.5 w-full rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 py-2.5 text-sm text-[var(--text-primary)]" placeholder="+919876543210" /></label>
                    <label className="text-sm text-[var(--text-secondary)]"><span>Street address</span><input required value={addressDraft.line1} onChange={(event) => updateAddressField('line1', event.target.value)} className="mt-1.5 w-full rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 py-2.5 text-sm text-[var(--text-primary)]" /></label>
                    <label className="text-sm text-[var(--text-secondary)]"><span>Area / apartment / landmark</span><input value={addressDraft.line2} onChange={(event) => updateAddressField('line2', event.target.value)} className="mt-1.5 w-full rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 py-2.5 text-sm text-[var(--text-primary)]" /></label>
                    <label className="text-sm text-[var(--text-secondary)]"><span>City</span><input required value={addressDraft.city} onChange={(event) => updateAddressField('city', event.target.value)} className="mt-1.5 w-full rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 py-2.5 text-sm text-[var(--text-primary)]" /></label>
                    <label className="text-sm text-[var(--text-secondary)]"><span>State</span><input required value={addressDraft.state} onChange={(event) => updateAddressField('state', event.target.value)} className="mt-1.5 w-full rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 py-2.5 text-sm text-[var(--text-primary)]" /></label>
                    <label className="text-sm text-[var(--text-secondary)]"><span>PIN / postal code</span><input required value={addressDraft.postalCode} onChange={(event) => {
                      updateAddressField('postalCode', event.target.value);
                    }} inputMode="numeric" autoComplete="postal-code" className="mt-1.5 w-full rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 py-2.5 text-sm text-[var(--text-primary)]" /></label>
                    <label className="text-sm text-[var(--text-secondary)]"><span>Country code</span><input required maxLength={2} value={addressDraft.countryCode} onChange={(event) => updateAddressField('countryCode', event.target.value.toUpperCase())} className="mt-1.5 w-full rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 py-2.5 text-sm uppercase text-[var(--text-primary)]" /></label>
                  </div>
                  <button type="button" disabled={locationSaving || reverseGeocoding} onClick={() => void saveDeliveryLocation()}
                    className="rounded-full bg-[#7CBF00] px-4 py-2.5 text-sm font-semibold text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-50">
                    {locationSaving ? 'Saving…' : selectedAddress ? 'Save address and location' : 'Save new address and location'}
                  </button>
                  {locationError ? <p className="text-sm text-rose-300" role="alert">{locationError}</p> : null}
                  {locationNotice ? <p className="text-sm text-emerald-300" role="status">{locationNotice}</p> : null}
                </section>

                <div className="rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3" aria-live="polite">
                  <p className="text-sm font-semibold text-[var(--text-primary)]">Delivery availability</p>
                  {quoteLoading ? <p className="mt-2 text-sm text-[var(--text-secondary)]">Checking straight-line distance from an active store…</p>
                    : quoteError ? <p className="mt-2 text-sm text-rose-300" role="alert">{quoteError}</p>
                      : checkoutQuote ? <p className={`mt-2 text-sm ${checkoutQuote.deliveryAvailability.available ? 'text-emerald-300' : 'text-amber-300'}`} role="status">
                        {checkoutQuote.deliveryAvailability.message}
                        {checkoutQuote.deliveryFee ? <span className="mt-1 block text-xs text-[var(--text-secondary)]">
                          Distance: {checkoutQuote.deliveryFee.distanceKm ?? checkoutQuote.deliveryAvailability.distanceKm ?? '—'} km
                          {' · '}Delivery: {formatINR(checkoutQuote.deliveryFee.appliedFee)}
                          {checkoutQuote.deliveryFee.slabLabel ? ` · Slab: ${checkoutQuote.deliveryFee.slabLabel}` : ''}
                        </span> : null}
                        {checkoutQuote.deliveryAvailability.radiusKm !== null
                          ? <span className="block mt-1 text-xs text-[var(--text-secondary)]">
                            Delivery radius: {checkoutQuote.deliveryAvailability.radiusKm} km
                            {checkoutQuote.deliveryAvailability.storeName ? ` · ${checkoutQuote.deliveryAvailability.storeName}` : ''}
                          </span>
                          : null}
                      </p>
                        : selectedLocationIsSaved
                          ? <p className="mt-2 text-sm text-[var(--text-secondary)]">Delivery availability is not available yet. Try again shortly.</p>
                          : <p className="mt-2 text-sm text-[var(--text-secondary)]">Save your address and select a valid map location to check delivery availability. PIN codes are not used to estimate distance.</p>}
                </div>
                </> : <section className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
                  <div>
                    <h3 className="font-semibold text-[var(--text-primary)]">Choose a pickup store</h3>
                    <p className="mt-1 text-sm text-[var(--text-secondary)]">Each store is checked against every item and quantity in your cart.</p>
                  </div>
                  <label className="block text-sm text-[var(--text-secondary)]">Store
                    <select value={selectedLocationId} onChange={(event) => {
                      selectLocation(event.target.value);
                      setCheckoutQuote(null);
                    }} className="mt-1.5 w-full rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 py-2.5 text-[var(--text-primary)]">
                      <option value="" disabled>Select a store</option>
                      {locations.map((location) => <option key={location.id} value={location.id}>{location.name} · {location.city}</option>)}
                    </select>
                  </label>
                  {storeAvailabilityError ? <p className="text-sm text-rose-300" role="alert">{storeAvailabilityError}</p> : null}
                  {storeAvailability.map((store) => <label key={store.id}
                    className={`block cursor-pointer rounded-xl border p-4 ${selectedLocationId === store.id ? 'border-[var(--brand-green)]' : 'border-[var(--border-subtle)]'}`}>
                    <span className="flex items-start gap-3">
                      <input type="radio" name="pickupStore" value={store.id} checked={selectedLocationId === store.id}
                        onChange={() => { selectLocation(store.id); setCheckoutQuote(null); }} />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center justify-between gap-2 font-semibold text-[var(--text-primary)]">
                          <span>{store.name}</span>
                          {store.distanceKm !== null ? <span className="text-xs font-normal text-[var(--text-secondary)]">{store.distanceKm} km away</span> : null}
                        </span>
                        <span className="mt-1 block text-sm text-[var(--text-secondary)]">{store.address}, {store.city}, {store.state} {store.postalCode}</span>
                        <span className={`mt-2 block text-sm ${store.availableForOrder ? 'text-emerald-500' : 'text-amber-600'}`}>
                          {store.availableForOrder ? 'All cart items available' : 'Cannot fulfill the complete cart'}
                        </span>
                        <span className="mt-2 grid gap-1 text-xs text-[var(--text-secondary)]">
                          {store.items.map((item) => {
                            const cartItem = cart.find((entry) => (entry.backendVariantId ?? String(entry.variantId)) === item.variantId);
                            return <span key={item.variantId}>{cartItem?.name ?? item.variantId}: {item.available} available (need {item.requested})</span>;
                          })}
                        </span>
                      </span>
                    </span>
                  </label>)}
                  {quoteLoading ? <p className="text-sm text-[var(--text-secondary)]" role="status">Reserving stock availability for this store…</p>
                    : checkoutQuote ? <p className={`text-sm ${checkoutQuote.deliveryAvailability.available ? 'text-emerald-500' : 'text-amber-600'}`} role="status">
                      {checkoutQuote.deliveryAvailability.message}
                    </p> : null}
                </section>}
              </form>
            </div>
            <div className="h-fit min-w-0 rounded-[24px] border border-[var(--border-subtle)] bg-gradient-to-br from-[var(--bg-secondary)] to-[var(--bg-primary)] p-4 text-[var(--text-secondary)] sm:p-5 lg:sticky lg:top-24 lg:self-start">
              <p className="text-xs font-semibold uppercase tracking-[0.25em] text-cyan-300">Order summary</p>
              <div className="mt-4 grid gap-3">
                {cart.map((item) => (
                  <div key={getCartItemKey(item)} className="grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3">
                    <img src={item.image} alt={item.name} className="h-14 w-14 rounded-xl object-cover" />
                    <div className="min-w-0">
                      <p className="break-words font-semibold leading-5 text-[var(--text-primary)]">{item.name}</p>
                      <p className="text-sm text-[var(--text-secondary)]">{item.quantity} × {formatINR(item.price + (item.lensSelection?.additionalPrice ?? 0))}</p>
                      <p className="mt-1 text-xs text-[var(--text-secondary)]">{item.category}</p>
                      {item.frameColor || item.frameSize ? <p className="mt-1 text-xs text-[var(--text-secondary)]">{[item.frameColor && `Colour: ${item.frameColor}`, item.frameSize && `Size: ${item.frameSize}`].filter(Boolean).join(' · ')}</p> : null}
                      {item.prescriptionType ? <p className="mt-1 text-xs text-cyan-200">{item.prescriptionType === 'PRESCRIPTION' ? 'Prescription glasses' : 'Zero power glasses (no prescription)'}</p> : null}
                      {item.prescriptionDetails ? <div className="mt-1 space-y-0.5 text-xs text-[var(--text-secondary)]">
                        <p>Patient: {item.prescriptionDetails.patientName || 'Not specified'}</p>
                        <p>OD: SPH {formatPrescriptionValue(item.prescriptionDetails.rightSph)}, CYL {formatPrescriptionValue(item.prescriptionDetails.rightCyl)}, AXIS {formatPrescriptionValue(item.prescriptionDetails.rightAxis, 0)}°, ADD {formatPrescriptionValue(item.prescriptionDetails.rightAdd)}</p>
                        <p>OS: SPH {formatPrescriptionValue(item.prescriptionDetails.leftSph)}, CYL {formatPrescriptionValue(item.prescriptionDetails.leftCyl)}, AXIS {formatPrescriptionValue(item.prescriptionDetails.leftAxis, 0)}°, ADD {formatPrescriptionValue(item.prescriptionDetails.leftAdd)}</p>
                        <p>PD: {formatPrescriptionValue(item.prescriptionDetails.pd)} mm
                          {item.prescriptionDetails.rightPd != null || item.prescriptionDetails.leftPd != null
                            ? ` · Right ${formatPrescriptionValue(item.prescriptionDetails.rightPd)} mm · Left ${formatPrescriptionValue(item.prescriptionDetails.leftPd)} mm`
                            : ''}
                        </p>
                      </div> : null}
                      {item.lensSelection ? <div className="mt-1 space-y-0.5 text-xs text-cyan-200">
                        <p>Lens category: {item.lensSelection.category ?? (item.prescriptionType === 'PRESCRIPTION' ? 'Prescription Glasses' : 'Zero Power Glasses')}</p>
                        <p>Lens type: {item.lensSelection.type}</p>
                        {item.lensSelection.model ? <p>Child category: {item.lensSelection.model}</p> : null}
                        {item.lensSelection.material ? <p>Material: {item.lensSelection.material}</p> : null}
                        <p>Coatings: {item.lensSelection.coatings.length ? item.lensSelection.coatings.join(', ') : 'None selected'}</p>
                        {item.lensOptions?.map((option) => <p key={option.code}>{option.name}: {option.additionalCost == null || option.additionalCost === 0 ? 'Included' : `+${formatINR(option.additionalCost)}`}</p>)}
                        {item.lensOptions?.some((option) => option.preparationDays) ? <p>Preparation: {Math.max(...item.lensOptions.map((option) => option.preparationDays ?? 0))} days</p> : null}
                      </div> : null}
                    </div>
                    <span className="justify-self-end text-right text-sm font-semibold text-[var(--text-primary)]">{formatINR((item.price + (item.lensSelection?.additionalPrice ?? 0)) * item.quantity)}</span>
                  </div>
                ))}
              </div>
              <div className="mt-4 rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-[var(--text-primary)]">Loyalty points</p>
                    <p className="mt-1 text-xs text-[var(--text-secondary)]">
                      {availableLoyaltyPoints} points available
                    </p>
                  </div>
                  <button type="button" disabled={quoteLoading || !loyaltySettings || !loyaltySettings.enabled
                    || maximumRedeemablePoints < (loyaltySettings?.minimumRedemptionPoints ?? 1)}
                    onClick={() => {
                      setLoyaltyPointsInput(String(maximumRedeemablePoints));
                      setPaymentError('');
                    }}
                    className="rounded-full border border-[var(--border-subtle)] px-4 py-2 text-xs font-semibold text-cyan-200 disabled:opacity-50">
                    Use maximum
                  </button>
                </div>
                <label htmlFor="loyalty-points" className="mt-3 block text-xs text-[var(--text-secondary)]">Points to redeem</label>
                <input id="loyalty-points" type="text" inputMode="numeric" pattern="[0-9]*"
                  value={loyaltyPointsInput}
                  onChange={(event) => {
                    setLoyaltyPointsInput(event.target.value);
                    setPaymentError('');
                  }}
                  className="mt-1.5 w-full rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 py-2.5 text-sm text-[var(--text-primary)] outline-none" />
                {loyaltyPointsInput ? <button type="button" onClick={() => {
                  setLoyaltyPointsInput('');
                  setPaymentError('');
                }} className="mt-2 text-xs text-cyan-200 underline">Remove points</button> : null}
                {loyaltyValidation.error ? <p className="mt-2 text-xs text-rose-300" role="alert">{loyaltyValidation.error}</p> : null}
                {loyaltySettingsError && loyaltyPointsInput ? <p className="mt-2 text-xs text-rose-300" role="alert">{loyaltySettingsError}</p> : null}
                {redemptionPreviewLoading ? <p className="mt-2 text-xs text-[var(--text-secondary)]" role="status">Validating points...</p> : null}
                {redemptionPreviewError ? <div className="mt-2 flex items-center justify-between gap-3 text-xs text-rose-300" role="alert">
                  <span>{redemptionPreviewError}</span>
                  <button type="button" onClick={() => setRedemptionPreviewRetry((attempt) => attempt + 1)} className="underline">Retry</button>
                </div> : null}
                {loyaltyValidation.points > 0 && !loyaltyValidation.error && loyaltyDiscount > 0
                  ? <p className="mt-2 text-xs text-emerald-300">
                    {currentRedemptionPreview ? 'Loyalty discount' : 'Estimated loyalty discount'}: {formatINR(loyaltyDiscount)}
                  </p> : null}
              </div>
              <div className="mt-4 rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-4">
                <label htmlFor="checkout-coupon" className="text-sm text-[var(--text-secondary)]">Have a coupon code?</label>
                <div className="mt-2 flex gap-2"><input id="checkout-coupon" value={couponCode} onChange={(event) => setCouponCode(event.target.value)} placeholder="Enter coupon code" className="min-w-0 flex-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 py-2.5 text-sm text-[var(--text-primary)] outline-none" /><button type="button" disabled={couponLoading || !couponCode.trim()} onClick={handleApplyCoupon} className="rounded-full bg-[#7CBF00] px-4 py-2.5 text-sm font-semibold text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-50">{couponLoading ? 'Applying...' : 'Apply'}</button></div>
                {couponError ? <p className="mt-2 text-xs text-rose-300" role="alert">{couponError}</p> : null}
                {appliedCoupon ? <div className="mt-3 flex items-center justify-between gap-3 text-xs text-cyan-200"><span>✓ Coupon {appliedCoupon.code} applied · You saved {formatINR(checkoutQuote?.discount ?? discount)}</span><button type="button" onClick={removeCoupon} className="text-cyan-300 underline">Remove</button></div> : null}
              </div>
              <div className="mt-4 grid gap-2 border-t border-[var(--border-subtle)] pt-4 text-sm">
                <div className="flex justify-between text-[var(--text-secondary)]"><span>Subtotal</span><span>{formatINR(checkoutQuote?.subtotal ?? subtotal)}</span></div>
                {checkoutQuote?.couponDiscount ? <div className="flex justify-between text-cyan-200"><span>{appliedCoupon?.code ?? 'Coupon'} discount</span><span>-{formatINR(checkoutQuote.couponDiscount)}</span></div> : null}
                {checkoutQuote?.membershipDiscount ? <div className="flex justify-between text-cyan-200"><span>Membership discount</span><span>-{formatINR(checkoutQuote.membershipDiscount)}</span></div> : null}
                {loyaltyDiscount > 0 ? <div className="flex justify-between text-emerald-300"><span>Loyalty points ({loyaltyValidation.points})</span><span>-{formatINR(loyaltyDiscount)}</span></div> : null}
                <div className="border-t border-[var(--border-subtle)] pt-2"><GstBreakdown breakdown={checkoutGst} /></div>
                <div className="flex justify-between text-[var(--text-secondary)]"><span>Shipping</span><span>{checkoutQuote ? checkoutQuote.shipping === 0 ? 'FREE' : formatINR(checkoutQuote.shipping) : quoteLoading ? 'Calculating...' : '—'}</span></div>
                <div className="flex justify-between border-t border-[var(--border-subtle)] pt-2 text-lg font-semibold text-[var(--text-primary)]"><span>Total</span><span>{checkoutQuote ? formatINR(payableTotal) : quoteLoading ? 'Calculating...' : '—'}</span></div>
                {quoteError ? <p className="text-xs text-rose-300" role="alert">{quoteError}</p> : null}
              </div>
              <div className="mt-4 rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-4">
                <label className="text-sm text-[var(--text-secondary)]">
                  <span className="block text-xs uppercase tracking-[0.25em] text-[var(--text-secondary)]">Shipping option</span>
                  <select value={shippingOption} onChange={(event) => setShippingOption(event.target.value)} className="mt-2 w-full rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 py-2.5 text-sm text-[var(--text-primary)] outline-none">
                    {fulfillmentType === 'PICKUP' ? <option value="pickup">Store pickup</option> : <>
                      <option value="standard">Standard delivery</option>
                      <option value="express">Express delivery</option>
                      <option value="priority">Priority member dispatch</option>
                    </>}
                  </select>
                </label>
              </div>
              {paymentError ? <p className="mt-4 text-sm text-rose-300" role="alert">{paymentError}</p> : null}
              {paymentState ? <p className="mt-4 text-sm text-amber-300" role="status">{paymentState}</p> : null}
              <button
                type="submit"
                form="checkout-form"
                disabled={paymentDisabled}
                aria-busy={paymentLoading}
                className="mt-4 flex min-h-14 w-full items-center justify-center gap-3 rounded-2xl bg-[var(--brand-green)] px-5 py-4 text-base font-semibold text-[var(--text-primary)] shadow-lg shadow-black/10 transition hover:bg-[var(--brand-green-light)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {paymentLoading ? <>
                  <LoaderCircle aria-hidden="true" className="h-5 w-5 animate-spin" />
                  <span role="status">Opening Razorpay…</span>
                </> : <>
                  <span>Pay {checkoutQuote ? formatINR(payableTotal) : '—'} Securely</span>
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-white px-2 py-1 text-xs font-bold text-[#0b1f3a]" aria-label="Razorpay">
                    <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4">
                      <path d="M3 2h7.6L5 18H1.5L7 5H3z" fill="#3395ff" />
                      <path d="M10.8 2H18L12.5 18H9l3.6-10.4H9.2z" fill="#072654" />
                    </svg>
                    <span>Razorpay</span>
                  </span>
                </>}
              </button>
              <p className="mt-3 flex items-center justify-center gap-2 text-xs text-[var(--text-secondary)]">
                <LockKeyhole aria-hidden="true" className="h-4 w-4 text-[var(--brand-green)]" />
                Secure payment powered by Razorpay
              </p>
            </div>
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
}
