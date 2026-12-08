import { apiFetch as fetch } from './apiClient';
import { apiBaseUrl } from '../config/api';

export type CustomerProfile = {
  id: string;
  displayName: string;
  email: string | null;
  phone: string | null;
  phoneVerified: boolean;
  googleOAuthEnabled: boolean;
  profileCompletionRequired: boolean;
  profilePictureUrl: string | null;
  firstName: string | null;
  lastName: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  marketingOptIn: boolean;
  promotionalSmsOptIn: boolean;
  promotionalSmsConsentAt: string | null;
  whatsappMarketingOptIn: boolean;
  whatsappMarketingOptOut: boolean;
  whatsappConsentAt: string | null;
  whatsappConsentSource: string | null;
  roles: string[];
};

export type CustomerProfileUpdate = {
  displayName?: string;
  firstName?: string;
  lastName?: string;
  dateOfBirth?: string;
  gender?: string;
  marketingOptIn?: boolean;
  phone?: string;
};

export class ProfileApiError extends Error {
  readonly status: number;
  readonly code: string | undefined;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

type ProblemResponse = {
  message?: string;
  code?: string;
  fieldErrors?: Array<{ field: string; message: string }>;
};

async function request<T>(accessToken: string, init: RequestInit = {}, path = '/api/v1/me') {
  const response = await fetch(`${apiBaseUrl}${path}`, {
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
    throw new ProfileApiError(fieldMessage || problem.message || `Request failed (${response.status})`,
      response.status, problem.code);
  }
  return response.json() as Promise<T>;
}

export const profileService = {
  get: (accessToken: string) => request<CustomerProfile>(accessToken),
  update: (accessToken: string, profile: CustomerProfileUpdate) =>
    request<CustomerProfile>(accessToken, { method: 'PATCH', body: JSON.stringify(profile) }),
  updateWhatsappMarketingConsent: (accessToken: string, optedIn: boolean) =>
    request<CustomerProfile>(accessToken, {
      method: 'PATCH',
      body: JSON.stringify({ optedIn }),
    }, '/api/v1/me/marketing/whatsapp-consent'),
  updatePromotionalSmsConsent: (accessToken: string, optedIn: boolean) =>
    request<CustomerProfile>(accessToken, {
      method: 'PATCH',
      body: JSON.stringify({ optedIn }),
    }, '/api/v1/me/marketing/promotional-sms-consent'),
  phoneWidgetConfig: (accessToken: string) =>
    request<{ widgetId: string; tokenAuth: string }>(
      accessToken, { method: 'GET', cache: 'no-store' }, '/api/v1/me/phone-verification/widget-config'),
  startPhoneVerification: (accessToken: string, phone: string) =>
    request<{ challengeId: string | null; phone: string; alreadyVerified: boolean }>(
      accessToken, { method: 'POST', body: JSON.stringify({ phone }) }, '/api/v1/me/phone-verification'),
  phoneWidgetSent: (accessToken: string, challengeId: string, requestId: string) =>
    request<{ accepted: boolean }>(accessToken, {
      method: 'POST', body: JSON.stringify({ challengeId, requestId }),
    }, '/api/v1/me/phone-verification/widget-sent'),
  resendPhoneVerification: (accessToken: string, challengeId: string) =>
    request<{ challengeId: string; phone: string; alreadyVerified: boolean }>(
      accessToken, { method: 'POST' },
      `/api/v1/me/phone-verification/${encodeURIComponent(challengeId)}/resend`),
  verifyPhone: (accessToken: string, challengeId: string, widgetAccessToken: string) =>
    request<{ success: boolean; code: string; message: string }>(accessToken, {
      method: 'POST', body: JSON.stringify({ challengeId, accessToken: widgetAccessToken }),
    }, '/api/v1/me/phone-verification/verify'),
};
