import { apiFetch as fetch } from './apiClient';
import { apiBaseUrl } from '../config/api';

export type CartItemResponse = {
  id: string;
  variantId: string;
  productId: string;
  productName: string;
  imageUrl: string | null;
  sku: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  availableQuantity: number;
  prescriptionId: string | null;
  selectedLensCodes: string[];
  lensAdditionalPrice: number;
  variantColor?: string | null;
  variantSize?: string | null;
  prescriptionDetails?: CartPrescriptionDetails | null;
  selectedLenses?: CartLensOption[];
};

export type CartPrescriptionDetails = {
  patientName: string;
  rightSph: number | null;
  rightCyl: number | null;
  rightAxis: number | null;
  rightAdd: number | null;
  leftSph: number | null;
  leftCyl: number | null;
  leftAxis: number | null;
  leftAdd: number | null;
  pd: number | null;
  rightPd: number | null;
  leftPd: number | null;
};

export type CartLensOption = {
  code: string;
  name: string;
  category: 'TYPE' | 'MODEL' | 'COATING' | 'MATERIAL' | null;
  additionalCost: number | null;
  lensCategoryName: string | null;
  preparationDays: number | null;
};

export type CartResponse = {
  id: string;
  items: CartItemResponse[];
  subtotal: number;
};

export class CartApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

type ProblemResponse = {
  message?: string;
  fieldErrors?: Array<{ field: string; message: string }>;
};

async function request<T>(accessToken: string, path: string, init: RequestInit = {}) {
  const response = await fetch(`${apiBaseUrl}/api/v1/cart${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
      ...init.headers,
    },
  });
  if (!response.ok) {
    const problem = (await response.json().catch(() => ({}))) as ProblemResponse;
    const fieldMessage = problem.fieldErrors?.map((error) => `${error.field}: ${error.message}`).join(', ');
    throw new CartApiError(fieldMessage || problem.message || `Request failed (${response.status})`, response.status);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export const cartService = {
  get: (accessToken: string, franchiseId?: string) =>
    request<CartResponse>(accessToken, franchiseId ? `?franchiseId=${encodeURIComponent(franchiseId)}` : ''),
  add: (accessToken: string, variantId: string, quantity: number, prescriptionId?: string,
    selectedLensCodes?: string[], franchiseId?: string, replaceExisting = false) =>
    request<CartResponse>(accessToken, '/items', {
      method: 'POST',
      body: JSON.stringify({ variantId, quantity, prescriptionId, selectedLensCodes, franchiseId, replaceExisting }),
    }),
  update: (accessToken: string, itemId: string, quantity: number, franchiseId?: string) =>
    request<CartResponse>(accessToken, `/items/${encodeURIComponent(itemId)}?quantity=${quantity}${franchiseId ? `&franchiseId=${encodeURIComponent(franchiseId)}` : ''}`, { method: 'PATCH' }),
  remove: (accessToken: string, itemId: string) =>
    request<void>(accessToken, `/items/${encodeURIComponent(itemId)}`, { method: 'DELETE' }),
};
