import type { OrderResponse } from '../services/orderService';

export type CustomerOrderFilter = 'ALL' | 'ACTIVE' | 'DELIVERED' | 'CANCELLED';
export type BadgeTone = 'green' | 'orange' | 'red' | 'blue' | 'grey';

type CustomerOrderStatus = Pick<OrderResponse, 'status' | 'paymentStatus' | 'paymentExpiresAt'>;

const normalize = (value: string) => value.trim().toUpperCase();
const humanize = (value: string) => value.toLowerCase().replaceAll('_', ' ')
  .replace(/\b\w/g, (letter) => letter.toUpperCase());

export function matchesCustomerOrderFilter(order: CustomerOrderStatus, filter: CustomerOrderFilter, now = Date.now()) {
  const status = normalize(order.status);
  const paymentStatus = normalize(order.paymentStatus);

  if (filter === 'DELIVERED') return status === 'DELIVERED' || status === 'PICKED_UP';
  if (filter === 'CANCELLED') return status === 'CANCELLED';

  if (['CANCELLED', 'DELIVERED', 'PICKED_UP', 'EXPIRED'].includes(status)
    || paymentStatus === 'EXPIRED') return false;
  const paymentDeadline = order.paymentExpiresAt ? Date.parse(order.paymentExpiresAt) : Number.NaN;
  const expiredUnpaid = status === 'PENDING_PAYMENT' && paymentStatus !== 'PAID'
    && Number.isFinite(paymentDeadline) && paymentDeadline <= now;
  if (expiredUnpaid) return false;
  if (filter === 'ALL') return true;
  return true;
}

export function paymentStatusPresentation(status: string): { label: string; tone: BadgeTone } {
  switch (normalize(status)) {
    case 'PAID': return { label: 'Paid', tone: 'green' };
    case 'PENDING': return { label: 'Pending Payment', tone: 'orange' };
    case 'FAILED': return { label: 'Failed', tone: 'red' };
    case 'EXPIRED': return { label: 'Expired', tone: 'grey' };
    case 'CANCELLED': return { label: 'Cancelled', tone: 'grey' };
    default: return { label: humanize(status), tone: 'grey' };
  }
}

export function orderStatusPresentation(status: string): { label: string; tone: BadgeTone } {
  const normalized = normalize(status);
  const tone: BadgeTone = normalized === 'DELIVERED' || normalized === 'PICKED_UP'
    ? 'green'
    : normalized === 'PENDING_PAYMENT'
      ? 'orange'
      : ['PAID', 'PROCESSING', 'SHIPPED', 'READY_FOR_PICKUP'].includes(normalized)
        ? 'blue'
        : 'grey';

  return { label: humanize(status), tone };
}

export function shortenedOrderNumber(orderNumber: string) {
  return orderNumber.length > 18
    ? `${orderNumber.slice(0, 10)}…${orderNumber.slice(-5)}`
    : orderNumber;
}
