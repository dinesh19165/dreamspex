import { describe, expect, it } from 'vitest';
import {
  matchesCustomerOrderFilter,
  orderStatusPresentation,
  paymentStatusPresentation,
  shortenedOrderNumber,
} from './customerOrders';

describe('customer order presentation', () => {
  it('does not classify expired unpaid orders as active', () => {
    expect(matchesCustomerOrderFilter({ status: 'CANCELLED', paymentStatus: 'EXPIRED' }, 'ACTIVE')).toBe(false);
    expect(matchesCustomerOrderFilter({ status: 'PENDING_PAYMENT', paymentStatus: 'EXPIRED' }, 'ACTIVE')).toBe(false);
    expect(matchesCustomerOrderFilter({ status: 'PENDING_PAYMENT', paymentStatus: 'PENDING' }, 'ACTIVE')).toBe(true);
  });

  it('hides a pending unpaid order from active after its deadline', () => {
    const now = Date.parse('2026-12-09T10:00:00.000Z');
    expect(matchesCustomerOrderFilter({
      status: 'PENDING_PAYMENT',
      paymentStatus: 'PENDING',
      paymentExpiresAt: '2026-12-09T09:59:59.000Z',
    }, 'ALL', now)).toBe(false);
    expect(matchesCustomerOrderFilter({
      status: 'PENDING_PAYMENT',
      paymentStatus: 'PENDING',
      paymentExpiresAt: '2026-12-09T09:59:59.000Z',
    }, 'ACTIVE', now)).toBe(false);
    expect(matchesCustomerOrderFilter({
      status: 'PENDING_PAYMENT',
      paymentStatus: 'PENDING',
      paymentExpiresAt: '2026-12-09T10:00:01.000Z',
    }, 'ACTIVE', now)).toBe(true);
  });

  it('filters fulfilled and cancelled orders by order status', () => {
    expect(matchesCustomerOrderFilter({ status: 'PICKED_UP', paymentStatus: 'PAID' }, 'DELIVERED')).toBe(true);
    expect(matchesCustomerOrderFilter({ status: 'CANCELLED', paymentStatus: 'EXPIRED' }, 'CANCELLED')).toBe(true);
    expect(matchesCustomerOrderFilter({ status: 'PROCESSING', paymentStatus: 'PAID' }, 'CANCELLED')).toBe(false);
  });

  it('keeps payment and order status tones independent', () => {
    expect(paymentStatusPresentation('PAID')).toEqual({ label: 'Paid', tone: 'green' });
    expect(paymentStatusPresentation('PENDING')).toEqual({ label: 'Pending Payment', tone: 'orange' });
    expect(paymentStatusPresentation('FAILED')).toEqual({ label: 'Failed', tone: 'red' });
    expect(paymentStatusPresentation('EXPIRED')).toEqual({ label: 'Expired', tone: 'grey' });
    expect(orderStatusPresentation('PROCESSING')).toEqual({ label: 'Processing', tone: 'blue' });
    expect(orderStatusPresentation('DELIVERED')).toEqual({ label: 'Delivered', tone: 'green' });
    expect(orderStatusPresentation('CANCELLED')).toEqual({ label: 'Cancelled', tone: 'grey' });
  });

  it('shortens only long order numbers', () => {
    expect(shortenedOrderNumber('DS-1042')).toBe('DS-1042');
    expect(shortenedOrderNumber('DS-ORDER-2026-001234')).toBe('DS-ORDER-2…01234');
  });
});
