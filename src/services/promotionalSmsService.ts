import { apiFetch } from './apiClient';
import { apiBaseUrl } from '../config/api';

export type PromotionalSmsFilter = {
  query?: string;
  status?: string;
  fromDate?: string;
  toDate?: string;
};

export type PromotionalSmsCustomer = {
  id: string;
  displayName: string;
  email: string | null;
  phone: string | null;
  createdAt: string;
  status: string;
  promotionalSmsOptIn: boolean;
  promotionalSmsConsentRecorded: boolean;
  lastPromotionalSmsAt: string | null;
  orderCount: number;
  eligibleForPromotionalSms: boolean;
  promotionalSmsIneligibilityReasons: string[];
};

export type PromotionalSmsTemplate = {
  id: string | null;
  body: string | null;
  variables: string[];
  configured: boolean;
};

export type PromotionalSmsSelection = {
  customerIds?: string[];
  filter?: PromotionalSmsFilter;
};

export type PromotionalSmsPreview = {
  recipientCount: number;
  messagePreview: string;
  estimatedCost: number | null;
  estimatedSegments: number;
};

export type PromotionalSmsCampaign = {
  id: string;
  campaignName: string;
  messageContent: string;
  createdBy: string;
  createdAt: string;
  recipientCount: number;
  submittedCount: number;
  sentCount: number;
  deliveredCount: number;
  failedCount: number;
  pendingCount: number;
  skippedCount: number;
  retryableFailedCount: number;
  unknownCount: number;
  awaitingDeliveryReportCount: number;
  status: string;
  templateId: string | null;
  offerCode: string | null;
  estimatedCost: number | null;
};

export type PromotionalSmsRecipient = {
  id: string;
  customerId: string;
  phoneNumber: string;
  status: string;
  submissionStatus: string;
  deliveryStatus: string;
  providerRequestId: string | null;
  providerMessageId: string | null;
  providerHttpStatus: number | null;
  failureReason: string | null;
  attempts: number;
  submittedAt: string | null;
  deliveredAt: string | null;
};

export type PromotionalSmsCampaignDetail = {
  campaign: PromotionalSmsCampaign;
  recipients: PromotionalSmsRecipient[];
  page: number;
  pageSize: number;
  total: number;
};

async function request<T>(accessToken: string, path: string, init: RequestInit = {}): Promise<T> {
  const response = await apiFetch(`${apiBaseUrl}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...init.headers,
    },
  });
  if (!response.ok) {
    const problem = await response.json().catch(() => ({})) as { message?: string };
    throw new Error(problem.message ?? `Promotional SMS request failed (${response.status}).`);
  }
  return response.json() as Promise<T>;
}

function filterQuery(filter: PromotionalSmsFilter) {
  const params = new URLSearchParams();
  if (filter.query) params.set('q', filter.query);
  if (filter.status) params.set('status', filter.status);
  if (filter.fromDate) params.set('fromDate', filter.fromDate);
  if (filter.toDate) params.set('toDate', filter.toDate);
  return params.toString();
}

export const promotionalSmsService = {
  customers: (accessToken: string, filter: PromotionalSmsFilter, page: number, size: number) =>
    request<{ items: PromotionalSmsCustomer[]; page: number; pageSize: number; total: number; eligibleTotal: number | null }>(
      accessToken,
      `/api/v1/admin/customer-management/customers?${filterQuery(filter)}&page=${page}&size=${size}`,
    ),
  template: (accessToken: string) =>
    request<PromotionalSmsTemplate[]>(accessToken, '/api/v1/admin/promotional-sms/templates'),
  preview: (accessToken: string, selection: PromotionalSmsSelection, templateId: string, offerCode?: string) =>
    request<PromotionalSmsPreview>(accessToken, '/api/v1/admin/promotional-sms/preview', {
      method: 'POST',
      body: JSON.stringify({ ...selection, templateId, offerCode }),
    }),
  create: (accessToken: string, payload: {
    campaignName: string;
    templateId: string;
    offerCode?: string;
    customerIds?: string[];
    filter?: PromotionalSmsFilter;
    idempotencyKey: string;
  }) => request<PromotionalSmsCampaign>(accessToken, '/api/v1/admin/promotional-sms/campaigns', {
    method: 'POST',
    body: JSON.stringify(payload),
  }),
  history: (accessToken: string) =>
    request<PromotionalSmsCampaign[]>(accessToken, '/api/v1/admin/promotional-sms/campaigns'),
  detail: (accessToken: string, id: string, page = 0, size = 25) =>
    request<PromotionalSmsCampaignDetail>(
      accessToken, `/api/v1/admin/promotional-sms/campaigns/${encodeURIComponent(id)}?page=${page}&size=${size}`,
    ),
  retryFailed: (accessToken: string, id: string) =>
    request<PromotionalSmsCampaign>(
      accessToken, `/api/v1/admin/promotional-sms/campaigns/${encodeURIComponent(id)}/retry-failed`,
      { method: 'POST' },
    ),
};
