import type { OrderHistoryResponse } from '../services/orderService';

const PICKUP_TYPES = new Set(['PICKUP', 'STORE_PICKUP']);
const KNOWN_ORDER_STATUSES = new Set([
  'PENDING_PAYMENT', 'PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED',
  'READY_FOR_PICKUP', 'PICKED_UP', 'CANCELLED',
]);

export type OrderProgressStep = {
  status: string;
  label: string;
  state: 'complete' | 'current' | 'upcoming';
  createdAt: string | null;
};

const DELIVERY_STEPS = [
  { status: 'PENDING_PAYMENT', label: 'Pending Payment' },
  { status: 'PAID', label: 'Paid' },
  { status: 'PROCESSING', label: 'Processing' },
  { status: 'SHIPPED', label: 'Shipped' },
  { status: 'DELIVERED', label: 'Delivered' },
];

const PICKUP_STEPS = [
  { status: 'PENDING_PAYMENT', label: 'Pending Payment' },
  { status: 'PAID', label: 'Paid' },
  { status: 'PROCESSING', label: 'Processing' },
  { status: 'READY_FOR_PICKUP', label: 'Ready for Pickup' },
  { status: 'PICKED_UP', label: 'Picked Up' },
];

export function buildOrderProgressTimeline(
  status: string,
  fulfillmentType: string | null | undefined,
  history: OrderHistoryResponse[],
  createdAt: string,
): OrderProgressStep[] {
  const steps = isPickupOrder(fulfillmentType) ? PICKUP_STEPS : DELIVERY_STEPS;
  const indexByStatus = new Map(steps.map((step, index) => [step.status, index]));
  const normalizedStatus = status.trim().toUpperCase();
  const currentStatusIndex = indexByStatus.get(normalizedStatus);
  const orderedHistory = [...history].sort(
    (first, second) => Date.parse(first.createdAt) - Date.parse(second.createdAt),
  );
  const historyByStatus = new Map<string, OrderHistoryResponse>();

  for (const entry of orderedHistory) {
    const historyStatus = entry.status.trim().toUpperCase();
    if (indexByStatus.has(historyStatus)) historyByStatus.set(historyStatus, entry);
  }

  const terminal = ['CANCELLED', 'EXPIRED'].includes(normalizedStatus);
  const lastRecordedIndex = orderedHistory.reduce((lastIndex, entry) => {
    const historyIndex = indexByStatus.get(entry.status.trim().toUpperCase());
    return historyIndex === undefined ? lastIndex : Math.max(lastIndex, historyIndex);
  }, -1);
  const activeIndex = currentStatusIndex ?? lastRecordedIndex;

  return steps.map((step, index) => {
    const complete = terminal
      ? index <= lastRecordedIndex
      : index < activeIndex || activeIndex === steps.length - 1 && index === activeIndex;
    const current = !terminal && activeIndex >= 0 && activeIndex < steps.length - 1 && index === activeIndex;
    const historyEntry = historyByStatus.get(step.status);

    return {
      ...step,
      state: complete ? 'complete' : current ? 'current' : 'upcoming',
      createdAt: historyEntry?.createdAt ?? (step.status === 'PENDING_PAYMENT' ? createdAt : null),
    };
  });
}

export function isPickupOrder(fulfillmentType?: string | null) {
  return PICKUP_TYPES.has(fulfillmentType ?? '');
}

export function nextOrderStatuses(status: string, fulfillmentType?: string | null) {
  const pickup = isPickupOrder(fulfillmentType);
  const transitions: Record<string, string[]> = {
    PENDING_PAYMENT: ['CANCELLED'],
    PAID: ['PROCESSING', 'CANCELLED'],
    PROCESSING: pickup ? ['READY_FOR_PICKUP', 'CANCELLED'] : ['SHIPPED', 'CANCELLED'],
    READY_FOR_PICKUP: pickup ? ['PICKED_UP', 'CANCELLED'] : [],
    SHIPPED: pickup ? [] : ['DELIVERED'],
  };
  return transitions[status] ?? [];
}

export function nextFranchiseOrderStatuses(status: string, fulfillmentType?: string | null) {
  return nextOrderStatuses(status, fulfillmentType)
    .filter((nextStatus) => nextStatus !== 'CANCELLED' && nextStatus !== 'DELIVERED');
}

export function orderProgressStatuses(fulfillmentType?: string | null) {
  return isPickupOrder(fulfillmentType)
    ? new Set(['PENDING_PAYMENT', 'PAID', 'PROCESSING', 'READY_FOR_PICKUP', 'PICKED_UP', 'CANCELLED'])
    : new Set(['PENDING_PAYMENT', 'PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED']);
}

export function isOrderFulfilled(status: string, fulfillmentType?: string | null) {
  return isPickupOrder(fulfillmentType)
    ? status === 'PICKED_UP'
    : status === 'DELIVERED';
}

export function orderStatusLabel(status: string, _fulfillmentType?: string | null) {
  return KNOWN_ORDER_STATUSES.has(status) ? status.replaceAll('_', ' ') : 'Status needs review';
}
