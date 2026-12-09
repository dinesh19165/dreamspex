import type { Coordinates } from '../utils/deliveryNavigation';

export type ReverseGeocodedAddress = {
  line1?: string;
  line2?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  countryCode?: string;
};

export function mergeReverseGeocodedAddress<T extends object>(
  current: T,
  found: ReverseGeocodedAddress,
): T & ReverseGeocodedAddress {
  const merged = { ...current } as T & ReverseGeocodedAddress;
  for (const [key, value] of Object.entries(found)) {
    if (typeof value !== 'string' || !value.trim()) continue;
    const currentValue = (current as Record<string, unknown>)[key];
    if (typeof currentValue !== 'string' || !currentValue.trim()) {
      (merged as Record<string, unknown>)[key] = value.trim();
    }
  }
  return merged;
}

type NominatimResponse = {
  display_name?: string;
  address?: {
    house_number?: string;
    road?: string;
    pedestrian?: string;
    footway?: string;
    neighbourhood?: string;
    suburb?: string;
    city_district?: string;
    city?: string;
    town?: string;
    village?: string;
    municipality?: string;
    state?: string;
    postcode?: string;
    country_code?: string;
  };
};

export async function reverseGeocodeCoordinates(coordinates: Coordinates): Promise<ReverseGeocodedAddress> {
  const params = new URLSearchParams({
    format: 'jsonv2',
    addressdetails: '1',
    lat: String(coordinates.latitude),
    lon: String(coordinates.longitude),
  });
  const response = await fetch(`https://nominatim.openstreetmap.org/reverse?${params}`, {
    headers: { 'Accept-Language': 'en' },
  });
  if (!response.ok) throw new Error(`Address lookup failed (${response.status}).`);

  const result = await response.json() as NominatimResponse;
  const address = result.address;
  if (!address) throw new Error('No address details were found for this location.');

  const street = address.road ?? address.pedestrian ?? address.footway;
  const line1 = [address.house_number, street].filter(Boolean).join(' ');
  const displayFallback = result.display_name?.split(',').map((part) => part.trim()).find(Boolean);
  const fallbackLine1 = displayFallback;
  const area = address.neighbourhood ?? address.suburb ?? address.city_district;
  const city = address.city ?? address.town ?? address.village ?? address.municipality;
  return {
    ...(line1 ? { line1 } : fallbackLine1 ? { line1: fallbackLine1 } : {}),
    ...(area ? { line2: area } : {}),
    ...(city ? { city } : {}),
    ...(address.state ? { state: address.state } : {}),
    ...(address.postcode ? { postalCode: address.postcode } : {}),
    ...(address.country_code ? { countryCode: address.country_code.toUpperCase() } : {}),
  };
}
