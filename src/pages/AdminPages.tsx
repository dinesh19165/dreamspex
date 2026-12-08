import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, ChevronDown, ChevronLeft, ChevronRight, CircleDollarSign, Copy, Download, Eye, Layers3, LayoutGrid, MapPin, MessageCircle, PackageOpen, PackageCheck, Pencil, Plus, Printer, RefreshCw, RotateCcw, Save, Search, ShoppingCart, SlidersHorizontal, Sparkles, Trash2, Users, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import Button from '../components/ui/Button';
import SectionTitle from '../components/ui/SectionTitle';
import { useAuth } from '../context/useAuth';
import AdminLensCategoryPanel from '../components/admin/AdminLensCategoryPanel';
import AdminLensImageUpload from '../components/admin/AdminLensImageUpload';
import LensImageThumbnail from '../components/admin/LensImageThumbnail';
import { AdminApiError, adminService, type AdminCustomer, type AdminDashboard, type AdminLensCategoryRequest, type AdminLensOptionRequest, type AdminOrder, type AdminOrderItem, type LensPreparationDetails } from '../services/adminService';
import { returnService, type AdminReturn } from '../services/returnService';
import type { LensCategory as ProductLensCategory, LensOption } from '../services/prescriptionService';
import { formatINR } from '../utils/currency';
import { DashboardShell } from './FranchiseSystemPages';
import { deliveryBatchService, type ActiveDeliveryBatchLink, type AdminDeliveryBatchDetails, type CreatedDeliveryBatch, type DeliveryBatchSummary, type DeliveryOtp, type EligibleDeliveryOrder } from '../services/deliveryBatchService';
import { getDeliveryBatchFormState } from '../utils/deliveryBatchForm';
import { canRegenerateDeliveryOtp, getDeliveryOtpWhatsAppMessage, getDeliveryOtpWhatsAppUrl } from '../utils/deliveryOtp';
import GstBreakdown from '../components/ui/GstBreakdown';
import { AdminOrderFulfillmentDetails } from '../components/admin/AdminOrderFulfillmentDetails';
import { toGstBreakdown } from '../utils/gst';
import AdminDateRangeFilter from '../components/ui/AdminDateRangeFilter';
import { downloadReportExcel, downloadReportPdf, printReport } from '../utils/adminReportExport';
import { createOrderPrescriptionReportSheet } from '../utils/orderPrescriptionReport';
import AdminAlertCenter from '../components/admin/AdminAlertCenter';
import { nextOrderStatuses, orderStatusLabel } from '../utils/orderWorkflow';
import { promotionalSmsService, type PromotionalSmsCustomer, type PromotionalSmsFilter } from '../services/promotionalSmsService';

const formatCurrency = (value: number) => new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
}).format(value);

type DashboardMetric = [string, string | number, LucideIcon, string];

function AdminError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <div className="rounded-2xl border border-red-300/30 bg-red-400/10 p-5 text-sm text-red-200" role="alert"><p>{message}</p><Button type="button" variant="ghost" className="mt-4" onClick={onRetry}><RefreshCw className="mr-2 h-4 w-4" />Retry</Button></div>;
}

function useAdminRequest() {
  const { user, refreshAccessToken } = useAuth();

  return useCallback(async <T,>(operation: (token: string) => Promise<T>) => {
    if (!user) throw new Error('Your admin session has expired. Please sign in again.');
    const initialToken = user.accessToken ?? await refreshAccessToken();
    if (!initialToken) throw new Error('Your admin session has expired. Please sign in again.');
    try {
      return await operation(initialToken);
    } catch (reason) {
      if (!(reason instanceof AdminApiError) || reason.status !== 401) throw reason;
      if (initialToken !== user.accessToken) {
        throw new Error('Your admin session could not be authenticated. Please sign in again.');
      }
      const accessToken = await refreshAccessToken(initialToken);
      if (!accessToken) throw new Error('Your admin session has expired. Please sign in again.');
      try {
        return await operation(accessToken);
      } catch (retryReason) {
        if (retryReason instanceof AdminApiError && retryReason.status === 401) {
          throw new Error('Your admin session could not be authenticated. Please sign in again.');
        }
        throw retryReason;
      }
    }
  }, [refreshAccessToken, user?.accessToken, user?.id]);
}

function adminOrderErrorMessage(reason: unknown, fallback: string) {
  if (reason instanceof AdminApiError && reason.status === 401) return 'Your admin session has expired. Please sign in again.';
  if (reason instanceof AdminApiError && reason.status === 403) return 'You are not authorized to manage orders.';
  return reason instanceof Error ? reason.message : fallback;
}

function reportDate(value: string) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(value));
}

function defaultOrderRange() {
  const end = reportDate(new Date().toISOString());
  const start = new Date(`${end}T00:00:00+05:30`);
  start.setUTCDate(start.getUTCDate() - 29);
  return { start: start.toISOString().slice(0, 10), end };
}

export function AdminDashboardPage() {
  const request = useAdminRequest();
  const [dashboard, setDashboard] = useState<AdminDashboard | null>(null);
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [customers, setCustomers] = useState<AdminCustomer[]>([]);
  const [returns, setReturns] = useState<AdminReturn[]>([]);
  const [activityError, setActivityError] = useState('');
  const [returnsError, setReturnsError] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [nextDashboard, nextOrders] = await Promise.all([
        request(adminService.dashboard),
        request(adminService.orders),
      ]);
      setDashboard(nextDashboard);
      setOrders(nextOrders);
      const [customerResult, returnResult] = await Promise.allSettled([
        request((token) => adminService.customers(token, '', 0, 5)),
        request((token) => returnService.adminList(token, {})),
      ]);
      if (customerResult.status === 'fulfilled') {
        setCustomers(customerResult.value.items);
        setActivityError('');
      } else {
        setActivityError(customerResult.reason instanceof Error ? customerResult.reason.message : 'Unable to load recent customer activity.');
      }
      if (returnResult.status === 'fulfilled') {
        setReturns(returnResult.value);
        setReturnsError('');
      } else {
        setReturnsError(returnResult.reason instanceof Error ? returnResult.reason.message : 'Unable to load return requests.');
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load the admin dashboard.');
    } finally {
      setLoading(false);
    }
  }, [request]);

  useEffect(() => { void load(); }, [load]);

  const metrics: DashboardMetric[] = dashboard ? [
    ['Total revenue', formatCurrency(dashboard.revenue), CircleDollarSign, '/admin/reports'],
    ['Total orders', dashboard.orders, ShoppingCart, '/admin/orders'],
    ['Paid orders', orders.filter((order) => order.paymentStatus === 'PAID').length, CircleDollarSign, '/admin/orders?paymentStatus=PAID'],
    ['Pending orders', dashboard.pendingOrders, RefreshCw, '/admin/orders?status=PENDING_PAYMENT'],
    ['Processing orders', orders.filter((order) => order.status === 'PROCESSING').length, PackageCheck, '/admin/orders?status=PROCESSING'],
    ['Shipped orders', orders.filter((order) => order.status === 'SHIPPED').length, PackageCheck, '/admin/orders?status=SHIPPED'],
    ['Delivered orders', orders.filter((order) => order.status === 'DELIVERED').length, PackageCheck, '/admin/orders?status=DELIVERED'],
    ['Cancelled orders', orders.filter((order) => order.status === 'CANCELLED').length, X, '/admin/orders?status=CANCELLED'],
    ['Failed payments', orders.filter((order) => order.paymentStatus === 'FAILED').length, CircleDollarSign, '/admin/orders?paymentStatus=FAILED'],
    ['Customers', dashboard.customers, Users, '/admin/customers'],
    ['Products', dashboard.products, PackageOpen, '/admin/products'],
    ['Low-stock variants', dashboard.lowStockVariants, PackageOpen, '/admin/inventory?filter=low-stock'],
    ['New return requests', returns.filter((item) => item.status === 'REQUESTED').length, RotateCcw, '/admin/returns?status=REQUESTED'],
  ] : [];

  const revenueByMonth = useMemo(() => {
    const now = new Date();
    return Array.from({ length: 6 }, (_, index) => {
      const month = new Date(now.getFullYear(), now.getMonth() - (5 - index), 1);
      const value = orders
        .filter((order) => {
          const createdAt = new Date(order.createdAt);
          return order.paymentStatus === 'PAID'
            && order.status !== 'CANCELLED'
            && createdAt.getFullYear() === month.getFullYear()
            && createdAt.getMonth() === month.getMonth();
        })
        .reduce((sum, order) => sum + order.total, 0);
      return {
        label: month.toLocaleDateString('en-IN', { month: 'short' }),
        value,
        startDate: `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}-01`,
        endDate: `${new Date(month.getFullYear(), month.getMonth() + 1, 0).getFullYear()}-${String(new Date(month.getFullYear(), month.getMonth() + 1, 0).getMonth() + 1).padStart(2, '0')}-${String(new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()).padStart(2, '0')}`,
      };
    });
  }, [orders]);
  const chartMax = Math.max(1, ...revenueByMonth.map((month) => month.value));

  return <DashboardShell>
    <AdminAlertCenter />
    <SectionTitle eyebrow="SUPER ADMIN" title="Operations overview" description="Current sales, orders, customers, catalogue, returns and stock signals from the admin services." />
    {loading ? <p className="mt-8 text-sm text-[var(--text-secondary)]" role="status">Loading dashboard...</p>
      : error ? <div className="mt-8"><AdminError message={error} onRetry={() => void load()} /></div>
        : dashboard ? <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {metrics.map(([label, value, Icon, to]) => <Link key={label} to={to} className="group rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 transition duration-150 hover:-translate-y-0.5 hover:border-[var(--brand-green)]/50 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-green)] focus-visible:ring-offset-2">
              <div className="flex items-center justify-between gap-2"><p className="text-xs font-medium text-[var(--text-secondary)]">{label}</p><Icon className="h-4 w-4 text-[var(--brand-green-dark)]" /></div>
              <p className="mt-3 text-2xl font-semibold tracking-tight text-[var(--text-primary)]">{value}</p>
            </Link>)}
          </div>
          <div className="mt-5 grid gap-5 xl:grid-cols-[1.25fr_.75fr]">
            <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5" aria-labelledby="admin-revenue-heading">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><h2 id="admin-revenue-heading" className="font-semibold">Paid order revenue</h2><p className="mt-1 text-xs text-[var(--text-secondary)]">Monthly totals based on paid, non-cancelled orders</p></div>
                <Link to="/admin/reports" className="text-sm font-semibold text-[var(--brand-green-dark)]">View reports <ArrowRight className="ml-1 inline h-4 w-4" /></Link>
              </div>
              <div className="mt-5 grid h-48 grid-cols-6 items-end gap-3 border-b border-[var(--border-subtle)] px-1">
                {revenueByMonth.map((month) => <Link key={month.label} to={`/admin/reports?startDate=${month.startDate}&endDate=${month.endDate}`} aria-label={`View revenue report for ${month.label}`} className="group flex h-full flex-col items-center justify-end gap-2 rounded-t-md transition hover:bg-[var(--bg-secondary)]/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-green)] focus-visible:ring-offset-2">
                  <span className="text-[10px] text-[var(--text-secondary)]">{month.value ? formatCurrency(month.value) : '—'}</span>
                  <div className="w-full max-w-12 rounded-t-md bg-[#6b946d] transition group-hover:bg-[var(--brand-green-dark)]" style={{ height: `${month.value ? Math.max(8, (month.value / chartMax) * 112) : 2}px` }} />
                  <span className="text-[11px] text-[var(--text-secondary)]">{month.label}</span>
                </Link>)}
              </div>
            </section>
            <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5">
              <div className="flex items-center justify-between gap-3"><h2 className="font-semibold">Inventory attention</h2><Link to="/admin/inventory" className="text-sm font-semibold text-[var(--brand-green-dark)]">Open inventory</Link></div>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">Live count of variants flagged as low stock</p>
              <Link to="/admin/inventory?filter=low-stock" className="mt-5 block rounded-xl transition hover:bg-[var(--bg-secondary)]/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-green)] focus-visible:ring-offset-2">
                <p className="text-3xl font-semibold">{dashboard.lowStockVariants.toLocaleString('en-IN')}</p>
                <p className="text-sm text-[var(--text-secondary)]">Low-stock variants</p>
              </Link>
              <div className="mt-5 border-t border-[var(--border-subtle)] pt-4">
                <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">Return requests</h3><Link to="/admin/returns?status=REQUESTED" className="text-xs font-semibold text-[var(--brand-green-dark)]">Review</Link></div>
                {returnsError ? <p role="alert" className="mt-2 text-xs">{returnsError}</p> : <Link to="/admin/returns?status=REQUESTED" className="mt-2 block rounded-lg text-sm text-[var(--text-secondary)] transition hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-green)]">{returns.length.toLocaleString('en-IN')} total · {returns.filter((item) => item.status === 'REQUESTED').length.toLocaleString('en-IN')} awaiting review</Link>}
              </div>
            </section>
          </div>
          <div className="mt-5 grid gap-5 xl:grid-cols-2">
            <section className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)]">
              <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] p-4"><h2 className="font-semibold">Recent orders</h2><Link to="/admin/orders" className="text-sm font-semibold text-[var(--brand-green-dark)]">View all</Link></div>
              {orders.length ? <div className="divide-y divide-[var(--border-subtle)]">{orders.slice(0, 5).map((order) => <Link key={order.id} to={`/admin/orders?q=${encodeURIComponent(order.orderNumber)}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-[var(--bg-secondary)]">
                <div><p className="text-sm font-semibold">{order.orderNumber}</p><p className="mt-0.5 text-xs text-[var(--text-secondary)]">{new Date(order.createdAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })}</p></div>
                <div className="text-right"><p className="text-sm font-semibold">{formatCurrency(order.total)}</p><p className="mt-0.5 text-xs text-[var(--text-secondary)]">{order.paymentStatus} · {order.status}</p></div>
              </Link>)}</div> : <p className="p-5 text-sm text-[var(--text-secondary)]">No orders have been created yet.</p>}
            </section>
            <section className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)]">
              <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] p-4"><h2 className="font-semibold">Recent customer activity</h2><Link to="/admin/customers" className="text-sm font-semibold text-[var(--brand-green-dark)]">View customers</Link></div>
              {activityError ? <p role="alert" className="p-4 text-sm">{activityError}</p> : customers.length ? <div className="divide-y divide-[var(--border-subtle)]">{customers.map((customer) => <Link key={customer.id} to={`/admin/customers?q=${encodeURIComponent(customer.email ?? customer.displayName ?? '')}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-[var(--bg-secondary)]">
                <div className="min-w-0"><p className="truncate text-sm font-semibold">{customer.displayName}</p><p className="truncate text-xs text-[var(--text-secondary)]">{customer.email ?? customer.phone ?? 'Contact unavailable'}</p></div>
                <div className="shrink-0 text-right"><p className="text-xs text-[var(--text-secondary)]">{new Date(customer.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</p><p className="text-xs">{customer.orderCount} orders</p></div>
              </Link>)}</div> : <p className="p-5 text-sm text-[var(--text-secondary)]">No customer activity is available.</p>}
            </section>
          </div>
        </> : null}
  </DashboardShell>;
}

export function AdminOrdersPage() {
  const request = useAdminRequest();
  const [searchParams, setSearchParams] = useSearchParams();
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<AdminOrder | null>(null);
  const [query, setQuery] = useState(() => searchParams.get('q') ?? '');
  const [status, setStatus] = useState(() => searchParams.get('status') ?? 'ALL');
  const [paymentStatus, setPaymentStatus] = useState(() => searchParams.get('paymentStatus') ?? 'ALL');
  const [paymentMethod, setPaymentMethod] = useState('ALL');
  const [productQuery, setProductQuery] = useState('');
  const initialOrderRange = useMemo(defaultOrderRange, []);
  const [startDate, setStartDate] = useState(() => searchParams.get('startDate') ?? initialOrderRange.start);
  const [endDate, setEndDate] = useState(() => searchParams.get('endDate') ?? initialOrderRange.end);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setOrders(await request(adminService.orderReports));
    } catch (reason) {
      setError(adminOrderErrorMessage(reason, 'Unable to load orders.'));
    } finally {
      setLoading(false);
    }

  }, [request]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    setStatus(searchParams.get('status') ?? 'ALL');
    setPaymentStatus(searchParams.get('paymentStatus') ?? 'ALL');
    setPaymentMethod(searchParams.get('paymentMethod') ?? 'ALL');
    setQuery(searchParams.get('q') ?? '');
    setStartDate(searchParams.get('startDate') ?? (searchParams.get('date') ?? initialOrderRange.start));
    setEndDate(searchParams.get('endDate') ?? (searchParams.get('date') ?? initialOrderRange.end));
    setPage(0);
  }, [initialOrderRange.end, initialOrderRange.start, searchParams]);

  const visibleOrders = useMemo(() => orders.filter((order) => {
    const normalizedQuery = query.trim().toLowerCase();
    const matchesQuery = !normalizedQuery || order.orderNumber.toLowerCase().includes(normalizedQuery) || (order.customer?.displayName ?? '').toLowerCase().includes(normalizedQuery) || (order.customer?.email ?? '').toLowerCase().includes(normalizedQuery) || (order.customer?.phone ?? '').includes(normalizedQuery);
    const orderDate = reportDate(order.createdAt);
    const matchesProduct = !productQuery.trim() || order.items.some((item) => item.productName.toLowerCase().includes(productQuery.trim().toLowerCase()));
    return matchesQuery && (status === 'ALL' || order.status === status)
      && (paymentStatus === 'ALL' || order.paymentStatus === paymentStatus)
      && (!startDate || orderDate >= startDate)
      && (!endDate || orderDate <= endDate)
      && (paymentMethod === 'ALL' || order.paymentMethod === paymentMethod)
      && matchesProduct;
  }), [endDate, orders, paymentMethod, paymentStatus, productQuery, query, startDate, status]);

  const updateOrderFilters = (updates: Record<string, string>) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(updates).forEach(([key, value]) => value && value !== 'ALL' ? next.set(key, value) : next.delete(key));
    setSearchParams(next, { replace: true });
  };

  const orderReport = {
    title: 'Customer orders',
    startDate,
    endDate,
    columns: [
      { label: 'Order number' }, { label: 'Customer name' }, { label: 'Email' }, { label: 'Phone' },
      { label: 'Products' }, { label: 'Quantity', type: 'number' as const }, { label: 'Subtotal', type: 'currency' as const },
      { label: 'Discount', type: 'currency' as const }, { label: 'Taxable value', type: 'currency' as const },
      { label: 'GST', type: 'currency' as const }, { label: 'Shipping', type: 'currency' as const },
      { label: 'Final total', type: 'currency' as const }, { label: 'Payment method' },
      { label: 'Payment status' }, { label: 'Order status' }, { label: 'Order date', type: 'date' as const },
    ],
    rows: visibleOrders.map((order) => [
      order.orderNumber,
      order.customer?.displayName ?? '',
      order.customer?.email ?? '',
      order.customer?.phone ?? '',
      order.items.map((item) => `${item.productName} × ${item.quantity}`).join(', '),
      order.items.reduce((sum, item) => sum + item.quantity, 0),
      order.subtotal,
      order.discount,
      order.taxableAmount ?? order.gstSnapshot?.taxableAmount ?? 0,
      order.gstAmount ?? order.gstSnapshot?.gstAmount ?? 0,
      order.shipping,
      order.total,
      order.paymentMethod ?? '',
      order.paymentStatus,
      order.status,
      reportDate(order.createdAt),
    ]),
    additionalSheets: [createOrderPrescriptionReportSheet(visibleOrders)],
    summary: [
      { label: 'Matching orders', value: visibleOrders.length },
      { label: 'Final total', value: formatCurrency(visibleOrders.reduce((sum, order) => sum + order.total, 0)) },
      { label: 'Discounts', value: formatCurrency(visibleOrders.reduce((sum, order) => sum + order.discount, 0)) },
      { label: 'GST collected', value: formatCurrency(visibleOrders.reduce((sum, order) => sum + (order.gstAmount ?? order.gstSnapshot?.gstAmount ?? 0), 0)) },
    ],
  };

  const updateStatus = async (order: AdminOrder, nextStatus: string) => {
    setSavingId(order.id);
    setError('');
    setNotice('');
    try {
      const updated = await request((token) => adminService.updateOrderStatus(token, order.id, nextStatus));
      setOrders((current) => current.map((item) => item.id === updated.id
        ? { ...item, status: updated.status, paymentStatus: updated.paymentStatus, history: updated.history }
        : item));
      setSelectedOrder((current) => current?.id === updated.id
        ? { ...current, status: updated.status, paymentStatus: updated.paymentStatus, history: updated.history }
        : current);
      setNotice(`${updated.orderNumber} updated to ${updated.status}.`);
    } catch (reason) {
      setError(adminOrderErrorMessage(reason, 'Unable to update order status.'));
    } finally {
      setSavingId('');
    }
  };

  return <DashboardShell>
    <SectionTitle eyebrow="Orders" title="Customer orders" description="Review live orders and update their fulfilment status." />
    <div className="mt-6 flex min-h-[100px] flex-wrap items-center gap-3 rounded-[24px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
      <input value={query} onChange={(event) => { setQuery(event.target.value); updateOrderFilters({ q: event.target.value }); }} placeholder="Search order number or customer" className="h-12 min-w-0 flex-1 basis-full rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 py-3 text-sm outline-none sm:basis-[280px]" />
      <input value={productQuery} onChange={(event) => setProductQuery(event.target.value)} placeholder="Filter by product" className="h-12 min-w-0 flex-1 basis-full rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 py-3 text-sm outline-none sm:basis-[200px]" />
      <select value={status} onChange={(event) => { setStatus(event.target.value); updateOrderFilters({ status: event.target.value }); }} className="h-12 min-w-0 basis-full rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-3 text-sm sm:basis-[210px] sm:flex-none"><option value="ALL">All order statuses</option>{['PENDING_PAYMENT', 'PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'READY_FOR_PICKUP', 'PICKED_UP', 'CANCELLED'].map((value) => <option key={value}>{value.replaceAll('_', ' ')}</option>)}</select>
      <select value={paymentStatus} onChange={(event) => { setPaymentStatus(event.target.value); updateOrderFilters({ paymentStatus: event.target.value }); }} className="h-12 min-w-0 basis-full rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-3 text-sm sm:basis-[210px] sm:flex-none"><option value="ALL">All payment statuses</option>{['PENDING', 'PAID', 'FAILED'].map((value) => <option key={value}>{value}</option>)}</select>
      <select value={paymentMethod} onChange={(event) => { setPaymentMethod(event.target.value); updateOrderFilters({ paymentMethod: event.target.value }); setPage(0); }} className="h-12 min-w-0 basis-full rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-3 text-sm sm:basis-[200px] sm:flex-none"><option value="ALL">All payment methods</option>{[...new Set(orders.map((order) => order.paymentMethod).filter((value): value is string => Boolean(value)))].map((value) => <option key={value}>{value}</option>)}</select>
      <AdminDateRangeFilter startDate={startDate} endDate={endDate} onApply={(from, to) => { setStartDate(from); setEndDate(to); updateOrderFilters({ startDate: from, endDate: to, date: '' }); setPage(0); }} />
      <Button type="button" variant="ghost" className="h-12 w-[140px] flex-none px-3 py-2" onClick={() => void load()}><RefreshCw className="mr-2 h-4 w-4" />Refresh</Button>
      <div className="ml-auto flex gap-2"><Button type="button" variant="secondary" onClick={() => downloadReportExcel(orderReport)}><Download className="mr-2 h-4 w-4" />Excel</Button><Button type="button" variant="secondary" onClick={() => void downloadReportPdf(orderReport)}>PDF</Button><Button type="button" variant="secondary" onClick={() => printReport(orderReport)}><Printer className="mr-2 h-4 w-4" />Print</Button></div>
    </div>
    <DeliveryBatchesPanel />
    {error ? <div className="mt-4"><AdminError message={error} onRetry={() => void load()} /></div> : null}
    {notice ? <p className="mt-4 rounded-2xl border border-emerald-300/30 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-200">{notice}</p> : null}
    {loading ? <p className="mt-8 text-sm text-[var(--text-secondary)]">Loading orders...</p> : <div className="mt-6">
      <div className="hidden min-w-0 overflow-hidden rounded-[26px] border border-[var(--border-subtle)] bg-[var(--bg-card)] lg:block">
        <table className="w-full table-fixed text-left text-[13px]">
          <colgroup><col className="w-[10%]" /><col className="w-[15%]" /><col className="w-[9%]" /><col className="w-[20%]" /><col className="w-[9%]" /><col className="w-[8%]" /><col className="w-[11%]" /><col className="w-[18%]" /></colgroup>
          <thead><tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]"><th className="px-2 py-3">Order</th><th className="px-2 py-3">Customer</th><th className="px-2 py-3">Date</th><th className="px-2 py-3">Products</th><th className="px-2 py-3">Total</th><th className="px-2 py-3">Payment</th><th className="px-2 py-3">Status</th><th className="px-2 py-3">Actions</th></tr></thead>
          <tbody>{visibleOrders.slice(page * 25, (page + 1) * 25).map((order) => <tr key={order.id} className="border-b border-[var(--border-subtle)] align-top last:border-0">
            <td className="px-2 py-3 font-semibold [overflow-wrap:anywhere] [word-break:break-word]">
              <button type="button" onClick={() => setSelectedOrder(order)} className="block w-full min-w-0 whitespace-normal text-left [overflow-wrap:anywhere] [word-break:break-word] underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-[var(--brand-green)]">{order.orderNumber}</button>
            </td>
            <td className="px-2 py-3">
              <p className="min-w-0 [overflow-wrap:anywhere] [word-break:break-word]">{order.customer?.displayName || 'Customer information unavailable'}</p>
              <p className="mt-1 min-w-0 text-xs text-[var(--text-secondary)] [overflow-wrap:anywhere] [word-break:break-word]">{order.customer?.email ?? order.customer?.phone ?? 'No contact'}</p>
            </td>
            <td className="px-2 py-3 text-xs text-[var(--text-secondary)] [overflow-wrap:anywhere]">{new Date(order.createdAt).toLocaleDateString('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' })}</td>
            <td className="px-2 py-3 text-xs text-[var(--text-secondary)] [overflow-wrap:anywhere] [word-break:break-word]">{order.items.map((item) => `${item.productName} × ${item.quantity}`).join(', ')}</td>
            <td className="px-2 py-3 font-semibold [overflow-wrap:anywhere]">{formatCurrency(order.total)}</td>
            <td className="px-2 py-3 text-xs [overflow-wrap:anywhere] [word-break:break-word]"><Link to={`/admin/orders?paymentStatus=${encodeURIComponent(order.paymentStatus)}`} className="rounded-sm underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-[var(--brand-green)]">{order.paymentStatus}</Link></td>
            <td className="px-2 py-3 text-xs [overflow-wrap:anywhere] [word-break:break-word]"><Link to={`/admin/orders?status=${encodeURIComponent(order.status)}`} className="rounded-sm underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-[var(--brand-green)]">{orderStatusLabel(order.status, order.fulfillmentType)}</Link></td>
            <td className="px-2 py-3">
              <div className="flex min-w-0 flex-col items-stretch gap-2">
                <Button type="button" variant="ghost" className="w-full min-w-0 whitespace-normal px-1.5 py-2 text-xs" onClick={() => setSelectedOrder(order)}>View details</Button>
                <select aria-label={`Update ${order.orderNumber} status`} disabled={savingId === order.id} value={order.status} onChange={(event) => void updateStatus(order, event.target.value)} className="w-full max-w-full min-w-0 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-2 text-xs"><option value={order.status}>{orderStatusLabel(order.status, order.fulfillmentType)}</option>{nextOrderStatuses(order.status, order.fulfillmentType).map((value) => <option key={value} value={value}>{value.replaceAll('_', ' ')}</option>)}</select>
              </div>
            </td>
          </tr>)}</tbody>
        </table>
      </div>
      <div className="grid gap-4 lg:hidden">{visibleOrders.slice(page * 25, (page + 1) * 25).map((order) => <article key={order.id} className="min-w-0 rounded-[24px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <button type="button" onClick={() => setSelectedOrder(order)} className="block w-full min-w-0 whitespace-normal text-left font-semibold [overflow-wrap:anywhere] [word-break:break-word] underline-offset-2 hover:underline">{order.orderNumber}</button>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">{new Date(order.createdAt).toLocaleDateString('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' })}</p>
          </div>
          <p className="whitespace-nowrap font-semibold">{formatCurrency(order.total)}</p>
        </div>
        <div className="mt-4 grid gap-3 border-t border-[var(--border-subtle)] pt-4 text-sm">
          <div className="min-w-0">
            <p className="text-xs text-[var(--text-secondary)]">Customer</p>
            <p className="min-w-0 [overflow-wrap:anywhere] [word-break:break-word]">{order.customer?.displayName || 'Customer information unavailable'}</p>
            <p className="min-w-0 text-xs text-[var(--text-secondary)] [overflow-wrap:anywhere] [word-break:break-word]">{order.customer?.email ?? order.customer?.phone ?? 'No contact'}</p>
          </div>
          <div className="min-w-0">
            <p className="text-xs text-[var(--text-secondary)]">Products and quantity</p>
            <p className="min-w-0 [overflow-wrap:anywhere] [word-break:break-word]">{order.items.map((item) => `${item.productName} × ${item.quantity}`).join(', ')}</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0"><p className="text-xs text-[var(--text-secondary)]">Payment</p><Link to={`/admin/orders?paymentStatus=${encodeURIComponent(order.paymentStatus)}`} className="block [overflow-wrap:anywhere] [word-break:break-word] underline-offset-2 hover:underline">{order.paymentStatus}</Link></div>
            <div className="min-w-0"><p className="text-xs text-[var(--text-secondary)]">Order status</p><Link to={`/admin/orders?status=${encodeURIComponent(order.status)}`} className="block [overflow-wrap:anywhere] [word-break:break-word] underline-offset-2 hover:underline">{orderStatusLabel(order.status, order.fulfillmentType)}</Link></div>
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <select aria-label={`Update ${order.orderNumber} status`} disabled={savingId === order.id} value={order.status} onChange={(event) => void updateStatus(order, event.target.value)} className="w-full max-w-full min-w-0 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"><option value={order.status}>{orderStatusLabel(order.status, order.fulfillmentType)}</option>{nextOrderStatuses(order.status, order.fulfillmentType).map((value) => <option key={value} value={value}>{value.replaceAll('_', ' ')}</option>)}</select>
            <Button type="button" variant="ghost" className="whitespace-nowrap px-3 py-2 text-xs" onClick={() => setSelectedOrder(order)}>View details</Button>
          </div>
        </div>
      </article>)}</div>
      {!visibleOrders.length ? <p className="rounded-[24px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-8 text-center text-sm text-[var(--text-secondary)]">No orders match the selected filters.</p> : null}
      {visibleOrders.length ? <div className="mt-4 flex items-center justify-between text-sm"><span>{visibleOrders.length} matching orders · Page {page + 1} of {Math.max(1, Math.ceil(visibleOrders.length / 25))}</span><div className="flex gap-2"><Button type="button" variant="ghost" disabled={!page} onClick={() => setPage((current) => current - 1)}>Previous</Button><Button type="button" variant="ghost" disabled={(page + 1) * 25 >= visibleOrders.length} onClick={() => setPage((current) => current + 1)}>Next</Button></div></div> : null}
    </div>}
    {selectedOrder ? <AdminOrderDetails order={selectedOrder} onClose={() => setSelectedOrder(null)} /> : null}
  </DashboardShell>;
}

function DeliveryBatchesPanel() {
  const request = useAdminRequest();
  const [eligibleOrders, setEligibleOrders] = useState<EligibleDeliveryOrder[]>([]);
  const [batches, setBatches] = useState<DeliveryBatchSummary[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [postalCode, setPostalCode] = useState('');
  const [city, setCity] = useState('');
  const [routeName, setRouteName] = useState('');
  const [includeAssigned, setIncludeAssigned] = useState(false);
  const [created, setCreated] = useState<CreatedDeliveryBatch | null>(null);
  const [selectedBatch, setSelectedBatch] = useState<AdminDeliveryBatchDetails | null>(null);
  const [selectedBatchLink, setSelectedBatchLink] = useState<ActiveDeliveryBatchLink | null>(null);
  const [batchOtpReveal, setBatchOtpReveal] = useState<{ batchId: string; otps: DeliveryOtp[] } | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const formState = getDeliveryBatchFormState(
    eligibleOrders, selectedIds, routeName, loading, busy === 'create',
  );

  const loadBatches = useCallback(async () => {
    setBatches(await request(deliveryBatchService.list));
  }, [request]);

  const loadEligible = useCallback(async () => {
    setLoading(true);
    setError('');
    setEligibleOrders([]);
    try {
      const result = await request((token) =>
        deliveryBatchService.eligibleOrders(token, postalCode, city, includeAssigned));
      setEligibleOrders(result);
      setSelectedIds((ids) => ids.filter((id) => result.some((order) => order.id === id)));
    } catch (reason) {
      setError(adminOrderErrorMessage(reason, 'Unable to load eligible delivery orders.'));
    } finally {
      setLoading(false);
    }
  }, [city, includeAssigned, postalCode, request]);

  useEffect(() => {
    void Promise.all([loadEligible(), loadBatches()]).catch((reason: unknown) => {
      setError(adminOrderErrorMessage(reason, 'Unable to load delivery batches.'));
      setLoading(false);
    });
  }, [loadBatches, loadEligible]);

  useEffect(() => {
    const refreshBatches = () => {
      if (document.visibilityState !== 'visible') return;
      void loadBatches().catch((reason: unknown) => {
        setError(adminOrderErrorMessage(reason, 'Unable to refresh delivery batches.'));
      });
    };
    const interval = window.setInterval(refreshBatches, 5000);
    window.addEventListener('focus', refreshBatches);
    document.addEventListener('visibilitychange', refreshBatches);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', refreshBatches);
      document.removeEventListener('visibilitychange', refreshBatches);
    };
  }, [loadBatches]);

  const toggleOrder = (orderId: string) => {
    setSelectedIds((ids) => ids.includes(orderId) ? ids.filter((id) => id !== orderId) : [...ids, orderId]);
  };

  const createBatch = async () => {
    if (formState.routeNameMissing) {
      setError('Enter a route name before creating the delivery batch.');
      return;
    }
    if (formState.selectedOrderIds.length === 0) {
      setError('Select at least one currently eligible order before creating the delivery batch.');
      return;
    }
    setBusy('create');
    setError('');
    setNotice('');
    try {
      const result = await request((token) =>
        deliveryBatchService.create(token, routeName.trim(), formState.selectedOrderIds, includeAssigned));
      setCreated(result);
      setSelectedIds([]);
      setRouteName('');
      await Promise.all([loadBatches(), loadEligible()]);
      setNotice(`Created ${result.batch.routeName} with ${result.batch.total} orders.`);
    } catch (reason) {
      setError(adminOrderErrorMessage(reason, 'Unable to create the delivery batch.'));
    } finally {
      setBusy('');
    }
  };

  const regenerateLink = async (batchId: string) => {
    setBusy(batchId);
    setError('');
    try {
      const result = await request((token) => deliveryBatchService.regenerateLink(token, batchId));
      setSelectedBatch((current) => current?.batch.id === batchId ? {
        ...current,
        batch: result.batch,
        activeLinkAvailable: true,
        activeLinkRecoverable: true,
        linkExpiresAt: result.linkExpiresAt,
      } : current);
      setSelectedBatchLink({
        linkPath: result.linkPath,
        expiresAt: result.linkExpiresAt,
        available: true,
      });
      setBatchOtpReveal({ batchId, otps: result.deliveryOtps });
      await loadBatches();
    } catch (reason) {
      setError(adminOrderErrorMessage(reason, 'Unable to regenerate the delivery link.'));
    } finally {
      setBusy('');
    }
  };

  const regenerateOrderOtp = async (batchId: string, orderId: string) => {
    setBusy(orderId);
    setError('');
    try {
      const otp = await request((token) => deliveryBatchService.regenerateOrderOtp(token, batchId, orderId));
      setBatchOtpReveal((current) => ({
        batchId,
        otps: [...(current?.batchId === batchId ? current.otps.filter((entry) => entry.orderId !== orderId) : []), otp],
      }));
      setNotice(`A fresh delivery OTP is ready for ${otp.orderNumber}. The previous OTP is invalid.`);
    } catch (reason) {
      setError(adminOrderErrorMessage(reason, 'Unable to regenerate the delivery OTP.'));
    } finally {
      setBusy('');
    }
  };

  const openBatch = async (batchId: string) => {
    setDetailsLoading(true);
    setError('');
    setNotice('');
    setCreated(null);
    setBatchOtpReveal(null);
    setSelectedBatch(null);
    setSelectedBatchLink(null);
    try {
      const details = await request((token) => deliveryBatchService.details(token, batchId));
      let activeLink: ActiveDeliveryBatchLink;
      if (details.activeLinkAvailable && details.activeLinkRecoverable) {
        activeLink = await request((token) => deliveryBatchService.activeLink(token, batchId));
      } else {
        activeLink = {
          linkPath: null,
          expiresAt: details.linkExpiresAt,
          available: details.activeLinkAvailable,
        };
      }
      setSelectedBatchLink(activeLink);
      setSelectedBatch(details);
    } catch (reason) {
      setError(adminOrderErrorMessage(reason, 'Unable to load batch details.'));
    } finally {
      setDetailsLoading(false);
    }
  };

  const revokeBatchLink = async (batchId: string) => {
    if (!window.confirm('Revoke the active batch link? You can generate a new link later.')) return;
    setBusy(batchId);
    setError('');
    try {
      await request((token) => deliveryBatchService.revokeLink(token, batchId));
      await loadBatches();
      if (created?.batch.id === batchId) setCreated(null);
      setNotice('The delivery batch link has been revoked. The batch can receive a new link.');
    } catch (reason) {
      setError(adminOrderErrorMessage(reason, 'Unable to revoke the delivery batch.'));
    } finally {
      setBusy('');
    }
  };

  const closeBatch = async (batchId: string) => {
    if (!window.confirm('Close this batch and release orders that have not been picked up? In-progress batches cannot be closed.')) return;
    setBusy(batchId);
    setError('');
    try {
      await request((token) => deliveryBatchService.revoke(token, batchId));
      await Promise.all([loadBatches(), loadEligible()]);
      if (created?.batch.id === batchId) setCreated(null);
      setNotice('The batch is closed. Orders not yet picked up are available for another batch.');
    } catch (reason) {
      setError(adminOrderErrorMessage(reason, 'Unable to close the delivery batch.'));
    } finally {
      setBusy('');
    }
  };

  const batchLink = created ? `${window.location.origin}${created.linkPath}` : '';
  const copyText = async (value: string, successMessage: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setNotice(successMessage);
    } catch {
      setError('Clipboard access is unavailable. Select and copy the displayed value manually.');
    }
  };
  const shareOtp = async (phone: string, orderNumber: string, otp: string) => {
    const url = getDeliveryOtpWhatsAppUrl(phone);
    if (!url) {
      setError(`No valid customer phone number is available for ${orderNumber}.`);
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
    try {
      await navigator.clipboard.writeText(getDeliveryOtpWhatsAppMessage(orderNumber, otp));
      setNotice(`OTP for ${orderNumber} copied. Paste it into the customer’s WhatsApp chat to send it.`);
    } catch {
      setError(`WhatsApp opened for ${orderNumber}. Clipboard access is unavailable; copy the displayed OTP and paste it into the chat.`);
    }
  };

  return <section className="mt-6 rounded-[26px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--text-secondary)]">Route delivery</p>
        <h2 className="mt-2 text-xl font-semibold">Delivery batches</h2>
        <p className="mt-1 max-w-3xl text-sm text-[var(--text-secondary)]">Select paid orders in processing for one city, state and PIN code. Each order has its own OTP.</p>
      </div>
      <Button type="button" variant="ghost" className="px-3 py-2" onClick={() => void Promise.all([loadBatches(), loadEligible()])}>
        <RefreshCw className="mr-2 h-4 w-4" />Refresh
      </Button>
    </div>
    {error ? <p role="alert" aria-live="polite" className="mt-4 rounded-xl border border-red-300/30 bg-red-400/10 p-3 text-sm text-red-200">{error}</p> : null}
    {notice ? <p role="status" className="mt-4 rounded-xl border border-emerald-300/30 bg-emerald-400/10 p-3 text-sm text-emerald-200">{notice}</p> : null}

    {created ? <div className="mt-5 rounded-2xl border border-emerald-300/30 bg-emerald-400/5 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><p className="font-semibold">Secure link ready: {created.batch.routeName}</p><p className="mt-1 break-all text-xs text-[var(--text-secondary)]">{batchLink}</p></div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" className="px-3 py-2 text-xs" onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(batchLink)}`, '_blank', 'noopener,noreferrer')}>
            <MessageCircle className="mr-2 h-4 w-4" />WhatsApp Share
          </Button>
          <Button type="button" variant="ghost" className="px-3 py-2 text-xs" onClick={() => void copyText(batchLink, 'Delivery link copied.')}>
            <Copy className="mr-2 h-4 w-4" />Copy Link
          </Button>
          <Button type="button" variant="ghost" className="px-3 py-2 text-xs" onClick={() => setCreated(null)} aria-label="Close link and OTP details"><X className="h-4 w-4" /></Button>
        </div>
      </div>
      <p className="mt-3 text-xs text-amber-200">Link expires {new Date(created.linkExpiresAt).toLocaleString('en-IN')}. The customer’s delivery OTP is sent automatically when the order moves Out for Delivery. Share only the driver link; never send an OTP to the driver.</p>
      <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {created.deliveryOtps.map((entry) => <div key={entry.orderId} className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3">
          <div className="min-w-0"><p className="truncate text-sm font-medium">{entry.orderNumber} · {entry.recipientName}</p><p className="font-mono text-lg tracking-[0.2em]">{entry.otp}</p></div>
          <div className="flex shrink-0 gap-1">
            <Button type="button" variant="ghost" className="px-2 py-2 text-xs" onClick={() => void copyText(entry.otp, `OTP copied for ${entry.orderNumber}.`)}><Copy className="mr-1 h-3 w-3" />Copy OTP</Button>
            <Button type="button" variant="ghost" className="px-2 py-2 text-xs" onClick={() => shareOtp(entry.phone, entry.orderNumber, entry.otp)}><MessageCircle className="mr-1 h-3 w-3" />WhatsApp customer</Button>
          </div>
        </div>)}
      </div>
    </div> : null}

    <div className="mt-6 grid gap-3 md:grid-cols-[1fr_1fr_1.2fr_auto]">
      <label className="text-xs text-[var(--text-secondary)]">PIN code<input value={postalCode} onChange={(event) => setPostalCode(event.target.value)} inputMode="numeric" maxLength={16} className="mt-1 h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 text-sm text-[var(--text-primary)]" placeholder="e.g. 500001" /></label>
      <label className="text-xs text-[var(--text-secondary)]">Delivery city<input value={city} onChange={(event) => setCity(event.target.value)} className="mt-1 h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 text-sm text-[var(--text-primary)]" placeholder="Hyderabad" /></label>
      <label className="text-xs text-[var(--text-secondary)]">Route name<input value={routeName} onChange={(event) => setRouteName(event.target.value)} maxLength={120} aria-invalid={formState.routeNameMissing && selectedIds.length > 0} aria-describedby={formState.routeNameMissing && selectedIds.length > 0 ? 'delivery-route-name-error' : undefined} className="mt-1 h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 text-sm text-[var(--text-primary)]" placeholder="e.g. Madhapur morning route" /></label>
      <Button type="button" variant="ghost" className="mt-auto h-11 px-4" onClick={() => void loadEligible()}><MapPin className="mr-2 h-4 w-4" />Filter</Button>
    </div>
    <label className="mt-3 flex items-start gap-2 text-xs text-[var(--text-secondary)]">
      <input type="checkbox" checked={includeAssigned} onChange={(event) => setIncludeAssigned(event.target.checked)} className="mt-0.5 accent-emerald-500" />
      Include orders already assigned to an active batch. Creating this batch will explicitly reassign eligible orders that have not been picked up.
    </label>

    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm"><span className="font-semibold">{formState.selectedOrderIds.length}</span> selected · {eligibleOrders.length} eligible orders</p>
      <Button type="button" disabled={!formState.canCreate} onClick={() => void createBatch()} className="px-4 py-2">
        <PackageCheck className="mr-2 h-4 w-4" />{busy === 'create' ? 'Creating…' : `Create batch (${formState.selectedOrderIds.length})`}
      </Button>
    </div>
    {formState.routeNameMissing && formState.selectedOrderIds.length > 0 ? <p id="delivery-route-name-error" role="status" className="mt-2 text-sm text-amber-200">Enter a route name to enable batch creation.</p> : null}
    {!formState.selectedOrderIds.length && selectedIds.length > 0 ? <p className="mt-2 text-sm text-amber-200">Your selection is no longer eligible. Refresh the order list and select an eligible order.</p> : null}
    {loading ? <p className="mt-4 text-sm text-[var(--text-secondary)]">Loading eligible orders…</p> : eligibleOrders.length ? <div className="mt-3 max-h-80 overflow-y-auto rounded-xl border border-[var(--border-subtle)]">
      {eligibleOrders.map((order) => <label key={order.id} className="flex cursor-pointer items-start gap-3 border-b border-[var(--border-subtle)] p-3 last:border-0">
        <input type="checkbox" checked={selectedIds.includes(order.id)} onChange={() => toggleOrder(order.id)} className="mt-1 accent-emerald-500" />
        <span className="min-w-0 flex-1"><span className="block font-medium">{order.orderNumber} · {order.recipientName}</span><span className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-[var(--text-secondary)]"><MapPin className="h-3 w-3" />{order.city}, {order.state} · {order.postalCode}</span></span>
        <span className="shrink-0 text-xs text-[var(--text-secondary)]">{order.status} / {order.paymentStatus}</span>
      </label>)}
    </div> : <p className="mt-4 rounded-xl bg-[var(--bg-primary)] p-4 text-sm text-[var(--text-secondary)]">No paid orders in processing match this route filter.</p>}

    <h3 className="mt-7 font-semibold">Existing batches</h3>
    {!batches.length ? <p className="mt-2 text-sm text-[var(--text-secondary)]">No delivery batches need admin attention.</p> : <div className="mt-3 grid gap-3 lg:grid-cols-2">
      {batches.map((batch) => <article key={batch.id} className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4">
        <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="font-semibold">{batch.routeName}</p><p className="mt-1 text-xs text-[var(--text-secondary)]">{batch.orders.map((order) => order.postalCode).filter((value, index, values) => values.indexOf(value) === index).join(', ')}</p><p className="mt-1 text-xs text-[var(--text-secondary)]">{batch.linkExpiresAt ? `Link expires ${new Date(batch.linkExpiresAt).toLocaleString('en-IN')}` : 'No active link'}</p></div><span className="rounded-full border border-[var(--border-subtle)] px-2 py-1 text-xs">{batch.status}</span></div>
        <div className="mt-3 grid grid-cols-4 gap-2 text-center text-xs"><span>Total<strong className="mt-1 block text-base">{batch.total}</strong></span><span>Pending<strong className="mt-1 block text-base">{batch.pending}</strong></span><span>Delivered<strong className="mt-1 block text-base">{batch.delivered}</strong></span><span>Failed<strong className="mt-1 block text-base">{batch.failed}</strong></span></div>
        <div className="mt-3 flex flex-wrap gap-2">
          {batch.status !== 'REVOKED' ? <Button type="button" variant="ghost" disabled={busy === batch.id} className="px-3 py-2 text-xs text-red-300" onClick={() => void revokeBatchLink(batch.id)}>Revoke link</Button> : null}
          {batch.status === 'OPEN' ? <Button type="button" variant="ghost" disabled={busy === batch.id} className="px-3 py-2 text-xs text-red-300" onClick={() => void closeBatch(batch.id)}>Close batch</Button> : null}
          <Button type="button" className="px-3 py-2 text-xs" onClick={() => void openBatch(batch.id)}>
            <PackageOpen className="mr-1 h-3 w-3" />View Batch
          </Button>
        </div>
      </article>)}
    </div>}
    {detailsLoading ? <div role="status" className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4"><p className="rounded-2xl bg-[var(--bg-card)] p-6 text-sm">Loading batch details…</p></div> : null}
    {selectedBatch ? <DeliveryBatchDetailsModal
      details={selectedBatch}
      activeLink={selectedBatchLink}
      revealedOtps={batchOtpReveal?.batchId === selectedBatch.batch.id ? batchOtpReveal.otps : []}
      error={error}
      notice={notice}
      busy={busy === selectedBatch.batch.id}
      otpBusyOrderId={busy}
      onClose={() => { setSelectedBatch(null); setSelectedBatchLink(null); setBatchOtpReveal(null); }}
      onCopy={(value, message) => void copyText(value, message)}
      onShare={(url) => window.open(`https://wa.me/?text=${encodeURIComponent(url)}`, '_blank', 'noopener,noreferrer')}
      onRegenerate={() => void regenerateLink(selectedBatch.batch.id)}
      onRegenerateOtp={(orderId) => void regenerateOrderOtp(selectedBatch.batch.id, orderId)}
      onShareOtp={shareOtp}
    /> : null}
  </section>;
}

function DeliveryBatchDetailsModal({
  details, activeLink, revealedOtps, error, notice, busy, otpBusyOrderId, onClose, onCopy, onShare, onRegenerate, onRegenerateOtp, onShareOtp,
}: {
  details: AdminDeliveryBatchDetails;
  activeLink: ActiveDeliveryBatchLink | null;
  revealedOtps: DeliveryOtp[];
  error: string;
  notice: string;
  busy: boolean;
  otpBusyOrderId: string;
  onClose: () => void;
  onCopy: (value: string, message: string) => void;
  onShare: (url: string) => void;
  onRegenerate: () => void;
  onRegenerateOtp: (orderId: string) => void;
  onShareOtp: (phone: string, orderNumber: string, otp: string) => void;
}) {
  const [activeOrderIndex, setActiveOrderIndex] = useState(0);
  const batch = details.batch;
  const linkUrl = activeLink?.linkPath ? `${window.location.origin}${activeLink.linkPath}` : '';
  const canRegenerate = batch.status === 'OPEN' && (!details.activeLinkAvailable || !details.activeLinkRecoverable);
  const order = details.orders[activeOrderIndex];
  const revealedOtp = order && !['DELIVERED', 'REASSIGNED'].includes(order.status)
    ? revealedOtps.find((entry) => entry.orderId === order.id)
    : undefined;
  const canRegenerateOtp = order && canRegenerateDeliveryOtp(batch.status, order.status);

  return <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-hidden bg-black/75 p-3 sm:p-6" role="presentation" onMouseDown={(event) => {
    if (event.target === event.currentTarget) onClose();
  }}>
    <section role="dialog" aria-modal="true" aria-labelledby="delivery-batch-details-title" className="my-3 flex max-h-[calc(100dvh-1.5rem)] w-full max-w-5xl flex-col overflow-y-auto rounded-[28px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 text-[var(--text-primary)] shadow-2xl sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><p className="text-xs uppercase tracking-[0.18em] text-[var(--text-secondary)]">Delivery batch</p><h2 id="delivery-batch-details-title" className="mt-1 text-2xl font-semibold">{batch.routeName}</h2><p className="mt-1 text-sm text-[var(--text-secondary)]">Created {new Date(batch.createdAt).toLocaleString('en-IN')}</p></div>
        <div className="flex items-center gap-2"><span className="rounded-full border border-[var(--border-subtle)] px-3 py-1 text-xs">{batch.status}</span><Button type="button" variant="ghost" className="px-3 py-2" onClick={onClose} aria-label="Close batch details"><X className="h-4 w-4" /></Button></div>
      </div>
      {error ? <p role="alert" className="mt-3 rounded-xl border border-red-300/30 bg-red-400/10 p-3 text-sm text-red-200">{error}</p> : null}
      {notice ? <p role="status" className="mt-3 rounded-xl border border-emerald-300/30 bg-emerald-400/10 p-3 text-sm text-emerald-200">{notice}</p> : null}
      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {([['Total', batch.total], ['Pending', batch.pending], ['Delivered', batch.delivered], ['Failed', batch.failed]] as const).map(([label, count]) =>
          <div key={label} className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3"><p className="text-xs text-[var(--text-secondary)]">{label}</p><p className="mt-1 text-2xl font-semibold">{count}</p></div>)}
      </div>
      {batch.status !== 'COMPLETED' && batch.status !== 'REVOKED' ? <div className="mt-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4">
        {linkUrl ? <>
          <p className="text-xs text-[var(--text-secondary)]">{activeLink?.expiresAt ? `Active link expires ${new Date(activeLink.expiresAt).toLocaleString('en-IN')}.` : 'Active batch link'}</p>
          <p className="mt-1 break-all text-sm">{linkUrl}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="button" variant="ghost" className="px-3 py-2 text-xs" onClick={() => onCopy(linkUrl, 'Active delivery link copied.')}><Copy className="mr-2 h-4 w-4" />Copy Active Link</Button>
            <Button type="button" className="px-3 py-2 text-xs" onClick={() => onShare(linkUrl)}><MessageCircle className="mr-2 h-4 w-4" />WhatsApp Share</Button>
          </div>
        </> : canRegenerate ? <>
          {details.activeLinkAvailable && !details.activeLinkRecoverable
            ? <p className="mb-3 text-sm text-amber-200">This batch has an older active link that cannot be retrieved securely. Regenerating will revoke it and issue a new link and fresh OTPs for unfinished orders.</p>
            : <p className="mb-3 text-sm text-[var(--text-secondary)]">The active batch link is expired or revoked.</p>}
          <Button type="button" disabled={busy} className="px-4 py-2" onClick={onRegenerate}><RefreshCw className="mr-2 h-4 w-4" />{busy ? 'Generating…' : 'Regenerate Link'}</Button>
        </> : <p className="text-sm text-[var(--text-secondary)]">No active delivery link is available.</p>}
      </div> : <p className="mt-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4 text-sm text-[var(--text-secondary)]">This batch is read-only. Link generation and delivery updates are unavailable.</p>}

      <h3 className="mt-6 text-lg font-semibold">Orders in this batch</h3>
      {order ? <>
        <div className="mt-2 flex items-center justify-between gap-2">
          <Button type="button" variant="ghost" disabled={activeOrderIndex === 0} className="px-3 py-2 text-xs" onClick={() => setActiveOrderIndex((index) => Math.max(0, index - 1))}><ChevronLeft className="mr-1 h-4 w-4" />Previous</Button>
          <span className="text-xs text-[var(--text-secondary)]">Order {activeOrderIndex + 1} of {details.orders.length}</span>
          <Button type="button" variant="ghost" disabled={activeOrderIndex >= details.orders.length - 1} className="px-3 py-2 text-xs" onClick={() => setActiveOrderIndex((index) => Math.min(details.orders.length - 1, index + 1))}>Next<ChevronRight className="ml-1 h-4 w-4" /></Button>
        </div>
        <article key={order.id} className="mt-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4">
          <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-semibold">{order.orderNumber}</p><p className="mt-1 text-xs text-[var(--text-secondary)]">{order.items.map((item) => `${item.productName} × ${item.quantity}`).join(', ') || 'No item details'}</p></div><span className="rounded-full border border-[var(--border-subtle)] px-3 py-1 text-xs">{order.status.replaceAll('_', ' ')}</span></div>
          <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
            <div><p className="text-xs uppercase tracking-wide text-[var(--text-secondary)]">Customer</p><p className="mt-1 font-medium">{order.recipientName}</p><p><a className="underline" href={`tel:${order.phone}`}>{order.phone}</a></p></div>
            <div><p className="text-xs uppercase tracking-wide text-[var(--text-secondary)]">Delivery address</p><p className="mt-1">{order.address}, {order.city}, {order.state} {order.postalCode}</p></div>
          </div>
          <div className="mt-3 rounded-xl border border-[var(--border-subtle)] p-3">
            {revealedOtp ? <>
              <p className="text-xs uppercase tracking-wide text-[var(--text-secondary)]">One-time delivery OTP</p>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <p className="font-mono text-lg tracking-[0.2em]" aria-label={`Delivery OTP for ${order.orderNumber}`}>{revealedOtp.otp}</p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="ghost" className="px-3 py-2 text-xs" onClick={() => onCopy(revealedOtp.otp, `OTP copied for ${order.orderNumber}.`)}><Copy className="mr-1 h-3 w-3" />Copy OTP</Button>
                  <Button type="button" variant="ghost" disabled={!order.phone} className="px-3 py-2 text-xs" onClick={() => onShareOtp(order.phone, order.orderNumber, revealedOtp.otp)}><MessageCircle className="mr-1 h-3 w-3" />WhatsApp customer</Button>
                </div>
              </div>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">Send only to this customer. They can share it with the delivery person when the order arrives.</p>
            </> : canRegenerateOtp ? <>
              <p className="text-sm text-[var(--text-secondary)]">Existing OTPs cannot be recovered. Generate a fresh OTP if this order’s code was lost.</p>
              <Button type="button" disabled={otpBusyOrderId === order.id} className="mt-2 px-3 py-2 text-xs" onClick={() => onRegenerateOtp(order.id)}><RefreshCw className="mr-2 h-4 w-4" />{otpBusyOrderId === order.id ? 'Generating…' : 'Generate fresh OTP'}</Button>
            </> : <p className="text-sm text-[var(--text-secondary)]">No OTP is available for this completed order.</p>}
          </div>
          <details className="mt-3 border-t border-[var(--border-subtle)] pt-3">
            <summary className="cursor-pointer text-xs text-[var(--text-secondary)]">Status history ({order.history.length})</summary>
            {order.history.length ? <ol className="mt-3 space-y-2">{order.history.map((entry, index) => <li key={`${entry.status}-${entry.createdAt}-${index}`} className="text-xs"><span className="font-medium">{entry.previousStatus ? `${entry.previousStatus.replaceAll('_', ' ')} → ` : ''}{entry.status.replaceAll('_', ' ')}</span><span className="text-[var(--text-secondary)]"> · {new Date(entry.createdAt).toLocaleString('en-IN')}{entry.note ? ` · ${entry.note}` : ''} · {entry.source}</span></li>)}</ol>
              : <p className="mt-2 text-xs text-[var(--text-secondary)]">No status history recorded.</p>}
          </details>
        </article>
      </> : <p className="mt-3 text-sm text-[var(--text-secondary)]">No orders are available in this batch.</p>}
      <div className="mt-5 flex justify-end"><Button type="button" variant="ghost" className="px-4 py-2" onClick={onClose}>Close</Button></div>
    </section>
  </div>;
}

function AdminOrderDetails({ order, onClose }: { order: AdminOrder; onClose: () => void }) {
  const request = useAdminRequest();
  const [details, setDetails] = useState(order);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const [drafts, setDrafts] = useState<Record<string, { status: LensPreparationDetails['status']; notes: string }>>({});
  const orderGst = toGstBreakdown(details.gstSnapshot);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      setDetails(await request((token) => adminService.order(token, order.id)));
    } catch (reason) {
      setLoadError(reason instanceof Error ? reason.message : 'Unable to load order details.');
    } finally {
      setLoading(false);
    }
  }, [order.id, request]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    setDrafts(Object.fromEntries(details.items.filter((item) => item.lensPreparation).map((item) => [
      item.id,
      { status: item.lensPreparation!.status, notes: item.lensPreparation!.notes ?? '' },
    ])));
  }, [details]);

  const savePreparation = async (item: AdminOrderItem) => {
    const draft = drafts[item.id];
    if (!draft) return;
    setBusy(item.id);
    setError('');
    setNotice('');
    try {
      const saved = await request((token) => adminService.updateLensPreparation(token, details.id, item.id, draft.status, draft.notes));
      setDetails((current) => ({ ...current, items: current.items.map((row) => row.id === item.id ? { ...row, lensPreparation: saved } : row) }));
      setNotice(`Lens preparation updated for ${item.productName}.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to update lens preparation.');
    } finally {
      setBusy('');
    }
  };

  const openDocument = async (item: AdminOrderItem, fileId: string, fileName: string, download: boolean) => {
    const key = `${item.id}-${fileId}-${download ? 'download' : 'view'}`;
    const previewWindow = download ? null : window.open('', '_blank');
    if (!download && !previewWindow) {
      setError('Allow pop-ups to securely view the prescription document.');
      return;
    }
    if (previewWindow) previewWindow.opener = null;
    setBusy(key);
    setError('');
    try {
      const blob = await request((token) => adminService.prescriptionDocument(token, details.id, item.id, fileId, download));
      const url = URL.createObjectURL(blob);
      if (download) {
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = fileName;
        anchor.click();
      } else {
        previewWindow!.location.href = url;
      }
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (reason) {
      previewWindow?.close();
      setError(reason instanceof Error ? reason.message : 'Unable to open the prescription document.');
    } finally {
      setBusy('');
    }
  };

  const downloadSummary = async (item: AdminOrderItem) => {
    setBusy(`${item.id}-summary`);
    setError('');
    try {
      const blob = await request((token) => adminService.prescriptionSummary(token, details.id, item.id));
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `prescription-${details.orderNumber}.pdf`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to download the prescription summary.');
    } finally {
      setBusy('');
    }
  };

  return <div className="fixed inset-0 z-50 flex justify-end bg-black/50" onClick={onClose}>
    <aside className="h-full w-full max-w-3xl overflow-y-auto bg-[var(--bg-card)] p-5 shadow-2xl sm:p-6" onClick={(event) => event.stopPropagation()}>
      <div className="flex items-start justify-between gap-4"><div><p className="text-xs uppercase tracking-[0.25em] text-[var(--brand-green-dark)]">Order details</p><h2 className="mt-2 text-2xl font-semibold">{details.orderNumber}</h2></div><Button type="button" variant="ghost" onClick={onClose}>Close</Button></div>
      {error ? <div className="mt-5"><AdminError message={error} onRetry={() => void load()} /></div> : null}
      {notice ? <p className="mt-4 rounded-2xl border border-emerald-300/30 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-200">{notice}</p> : null}
      {loading ? <p role="status" className="mt-8 text-sm text-[var(--text-secondary)]">Loading order and prescription details...</p> : loadError ? <div className="mt-8"><AdminError message={loadError} onRetry={() => void load()} /></div> : <>
        <div className="mt-6 grid gap-5 sm:grid-cols-2">
          <section><h3 className="font-semibold">Customer</h3><p className="mt-2 text-sm">{details.customer?.displayName || 'Customer information unavailable'}</p><p className="mt-1 text-sm text-[var(--text-secondary)]">{details.customer?.email ?? 'No email'}</p><p className="mt-1 text-sm text-[var(--text-secondary)]">{details.customer?.phone ?? 'No phone'}</p></section>
          <AdminOrderFulfillmentDetails fulfillmentType={details.fulfillmentType} fulfillmentStore={details.fulfillmentStore} shippingAddress={details.shippingAddress} status={details.status} />
        </div>
        <section className="mt-6 border-t border-[var(--border-subtle)] pt-6"><h3 className="font-semibold">Products</h3><div className="mt-3 space-y-3">{details.items.map((item) => <div key={item.id} className="flex items-center justify-between gap-4 text-sm"><div><p>{item.productName}</p><p className="text-[var(--text-secondary)]">SKU {item.sku} · Qty {item.quantity}</p></div><p className="font-semibold">{formatCurrency(item.lineTotal)}</p></div>)}</div></section>
        {details.items.filter((item) => item.prescription).map((item) => {
          const prescription = item.prescription!;
          const preparation = item.lensPreparation;
          const draft = drafts[item.id];
          return <section key={item.id} className="mt-6 rounded-[24px] border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4 sm:p-5">
            <h3 className="text-lg font-semibold">Prescription &amp; Lens Details</h3>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">{item.productName} · {prescription.source === 'UPLOAD' ? 'Uploaded prescription' : 'Manually entered prescription'}</p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <PrescriptionEyeDetails title="Right Eye (OD)" sph={prescription.rightSph} cyl={prescription.rightCyl} axis={prescription.rightAxis} add={prescription.rightAdd} />
              <PrescriptionEyeDetails title="Left Eye (OS)" sph={prescription.leftSph} cyl={prescription.leftCyl} axis={prescription.leftAxis} add={prescription.leftAdd} />
            </div>
            <div className="mt-4 grid gap-3 rounded-2xl border border-[var(--border-subtle)] p-4 text-sm sm:grid-cols-3">
              <p>Total IPD: <strong>{prescription.pd ?? '—'} mm</strong></p><p>Right monocular PD: <strong>{prescription.rightPd ?? '—'} mm</strong></p><p>Left monocular PD: <strong>{prescription.leftPd ?? '—'} mm</strong></p>
            </div>
            <div className="mt-4">
              <h4 className="text-sm font-semibold">Selected lenses</h4>
              <div className="mt-2 flex flex-wrap gap-2">{prescription.selectedLenses.map((lens) => <span key={lens.code} className="rounded-full border border-[var(--border-subtle)] px-3 py-1.5 text-xs">{lens.category ? `${lens.category === 'TYPE' ? 'Lens category' : lens.category === 'MODEL' ? 'Lens model' : lens.category === 'MATERIAL' ? 'Material' : 'Coating'}: ` : ''}{lens.name}</span>)}</div>
              <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2"><p>Lens additional price: <strong>{formatINR(item.lensAdditionalPrice)}</strong></p><p>Preparation time: <strong>{prescription.preparationDays ? `${prescription.preparationDays} days` : 'Not specified'}</strong></p></div>
            </div>
            <div className="mt-4 border-t border-[var(--border-subtle)] pt-4">
              <h4 className="text-sm font-semibold">Original prescription document</h4>
              {prescription.files.length ? <div className="mt-2 space-y-2">{prescription.files.map((file) => <div key={file.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] p-3"><span className="min-w-0 flex-1 break-all text-xs">{file.originalName}</span><div className="flex gap-2"><Button type="button" variant="ghost" className="px-3 py-2 text-xs" disabled={busy !== ''} onClick={() => void openDocument(item, file.id, file.originalName, false)}><Eye className="mr-1 h-4 w-4" />Secure View</Button><Button type="button" variant="ghost" className="px-3 py-2 text-xs" disabled={busy !== ''} onClick={() => void openDocument(item, file.id, file.originalName, true)}><Download className="mr-1 h-4 w-4" />Download</Button></div></div>)}</div> : <p className="mt-2 text-sm text-[var(--text-secondary)]">{prescription.source === 'MANUAL' ? 'No upload is required for a manually entered prescription.' : 'No uploaded document is attached.'}</p>}
              {prescription.source === 'MANUAL' ? <Button type="button" variant="secondary" className="mt-3" disabled={busy !== ''} onClick={() => void downloadSummary(item)}><Download className="mr-2 h-4 w-4" />Download prescription summary PDF</Button> : null}
            </div>
            <div className="mt-5 border-t border-[var(--border-subtle)] pt-4">
              <h4 className="font-semibold">Lens Preparation</h4>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">Current status: {preparation?.status?.replaceAll('_', ' ') ?? 'PENDING'}{preparation?.updatedBy ? ` · Updated by ${preparation.updatedBy}` : ''}{preparation?.updatedAt ? ` · ${new Date(preparation.updatedAt).toLocaleString('en-IN')}` : ''}</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_1.5fr]">
                <select aria-label={`Lens preparation status for ${item.productName}`} disabled={!draft || busy !== ''} value={draft?.status ?? 'PENDING'} onChange={(event) => setDrafts((current) => ({ ...current, [item.id]: { ...current[item.id], status: event.target.value as LensPreparationDetails['status'] } }))} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 text-sm"><option value="PENDING">Pending</option><option value="IN_PREPARATION">In Preparation</option><option value="READY_FOR_DISPATCH">Ready for Dispatch</option></select>
                <textarea aria-label={`Internal lens preparation notes for ${item.productName}`} disabled={!draft || busy !== ''} value={draft?.notes ?? ''} onChange={(event) => setDrafts((current) => ({ ...current, [item.id]: { ...current[item.id], notes: event.target.value } }))} maxLength={1000} rows={2} placeholder="Internal preparation notes" className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 text-sm" />
              </div>
              <Button type="button" className="mt-3" disabled={!draft || busy !== ''} onClick={() => void savePreparation(item)}><Save className="mr-2 h-4 w-4" />{busy === item.id ? 'Saving...' : 'Save preparation update'}</Button>
            </div>
          </section>;
        })}
        <section className="mt-6 border-t border-[var(--border-subtle)] pt-6 text-sm"><div className="flex justify-between"><span>Subtotal</span><span>{formatCurrency(details.subtotal)}</span></div><div className="mt-2 flex justify-between"><span>Discount</span><span>-{formatCurrency(details.discount)}</span></div><div className="my-3 border-y border-[var(--border-subtle)] py-3"><GstBreakdown breakdown={orderGst} /></div><div className="mt-2 flex justify-between"><span>Shipping</span><span>{formatCurrency(details.shipping)}</span></div><div className="mt-3 flex justify-between border-t border-[var(--border-subtle)] pt-3 text-lg font-semibold"><span>Total</span><span>{formatCurrency(details.total)}</span></div><p className="mt-4">Payment: <strong>{details.paymentStatus}</strong> · Order: <strong>{details.status}</strong></p></section>
        <section className="mt-6 border-t border-[var(--border-subtle)] pt-6"><h3 className="font-semibold">Status timeline</h3><div className="mt-3 space-y-3">{details.history.map((entry) => <div key={`${entry.status}-${entry.createdAt}`}><p className="text-sm font-medium">{entry.status}</p><p className="text-xs text-[var(--text-secondary)]">{new Date(entry.createdAt).toLocaleString('en-IN')}</p>{entry.note ? <p className="text-xs text-[var(--text-secondary)]">{entry.note}</p> : null}</div>)}</div></section>
      </>}
    </aside>
  </div>;
}

function PrescriptionEyeDetails({ title, sph, cyl, axis, add }: { title: string; sph: number | null; cyl: number | null; axis: number | null; add: number | null }) {
  return <div className="rounded-2xl border border-[var(--border-subtle)] p-4"><h4 className="text-sm font-semibold">{title}</h4><div className="mt-3 grid grid-cols-2 gap-3 text-sm"><p>SPH: <strong>{sph ?? '—'}</strong></p><p>CYL: <strong>{cyl ?? '—'}</strong></p><p>AXIS: <strong>{axis ?? '—'}</strong></p><p>ADD: <strong>{add ?? '—'}</strong></p></div></div>;
}

export function AdminCustomersPage() {
  const request = useAdminRequest();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [customers, setCustomers] = useState<PromotionalSmsCustomer[]>([]);
  const [query, setQuery] = useState(() => searchParams.get('q') ?? '');
  const [appliedQuery, setAppliedQuery] = useState(() => searchParams.get('q') ?? '');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(0);
  const [total, setTotal] = useState(0);
  const [eligibleTotal, setEligibleTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState<AdminCustomer | null>(null);
  const [selectedOrder, setSelectedOrder] = useState<AdminOrder | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [allMatchingFilter, setAllMatchingFilter] = useState<PromotionalSmsFilter | null>(null);
  const pageSize = 25;

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const filter = {
        query: appliedQuery.trim() || undefined,
        status: statusFilter === 'ALL' ? undefined : statusFilter,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
      };
      const result = await request((token) => promotionalSmsService.customers(token, filter, page, pageSize));
      setCustomers(result.items);
      setTotal(result.total);
      if (typeof result.eligibleTotal === 'number') setEligibleTotal(result.eligibleTotal);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load customers.');
    } finally {
      setLoading(false);
    }
  }, [appliedQuery, fromDate, page, request, statusFilter, toDate]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const nextQuery = searchParams.get('q') ?? '';
    setQuery(nextQuery);
    setAppliedQuery(nextQuery);
    setPage(0);
    setAllMatchingFilter(null);
    setEligibleTotal(0);
  }, [searchParams]);

  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const eligibleOnPage = customers.filter((customer) => customer.eligibleForPromotionalSms);
  const allEligibleOnPageSelected = eligibleOnPage.length > 0
    && eligibleOnPage.every((customer) => selectedIds.has(customer.id));
  const activeFilter: PromotionalSmsFilter = {
    query: appliedQuery.trim() || undefined,
    status: statusFilter === 'ALL' ? undefined : statusFilter,
    fromDate: fromDate || undefined,
    toDate: toDate || undefined,
  };
  const toggleCustomer = (id: string, checked: boolean) => {
    setAllMatchingFilter(null);
    setSelectedIds((current) => {
      const next = new Set(current);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };
  const toggleEligiblePage = (checked: boolean) => {
    setAllMatchingFilter(null);
    setSelectedIds((current) => {
      const next = new Set(current);
      eligibleOnPage.forEach(({ id }) => checked ? next.add(id) : next.delete(id));
      return next;
    });
  };
  const openCampaignComposer = () => {
    const selection = allMatchingFilter
      ? { filter: allMatchingFilter }
      : { customerIds: Array.from(selectedIds) };
    navigate('/admin/promotional-sms', { state: { selection } });
  };
  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    setPage(0);
    setAllMatchingFilter(null);
    setEligibleTotal(0);
    setAppliedQuery(query);
    const next = new URLSearchParams(searchParams);
    if (query.trim()) next.set('q', query.trim());
    else next.delete('q');
    setSearchParams(next, { replace: true });
  };

  return <DashboardShell>
    <SectionTitle eyebrow="Customers" title="Customer Management" description="Review customer accounts and promotional SMS consent. Only active customers with valid Indian mobile numbers who opted in are eligible for campaigns." />
    <form onSubmit={submitSearch} className="mt-6 flex flex-wrap gap-3 rounded-[24px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
      <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name, email or phone" className="min-w-0 flex-1 basis-full rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 py-3 text-sm outline-none sm:basis-auto" />
      <select value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(0); setAllMatchingFilter(null); setEligibleTotal(0); }} className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 py-3 text-sm">
        <option value="ALL">All account statuses</option><option value="ACTIVE">Active</option><option value="SUSPENDED">Suspended</option><option value="DISABLED">Disabled</option>
      </select>
      <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">Registered from<input type="date" value={fromDate} onChange={(event) => { setFromDate(event.target.value); setPage(0); setAllMatchingFilter(null); setEligibleTotal(0); }} className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm text-[var(--text-primary)]" /></label>
      <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">to<input type="date" value={toDate} onChange={(event) => { setToDate(event.target.value); setPage(0); setAllMatchingFilter(null); setEligibleTotal(0); }} className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm text-[var(--text-primary)]" /></label>
      <Button type="submit">Search</Button>
      <Button type="button" variant="ghost" onClick={() => void load()}><RefreshCw className="mr-2 h-4 w-4" />Refresh</Button>
    </form>
    <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 text-sm">
      {allMatchingFilter
        ? <p className="flex-1 text-[var(--text-secondary)]">{eligibleTotal} eligible customer{eligibleTotal === 1 ? '' : 's'} selected across matching pages.</p>
        : <p className="flex-1 text-[var(--text-secondary)]">{selectedIds.size} customer{selectedIds.size === 1 ? '' : 's'} selected. Eligibility is checked again before sending.</p>}
      {allMatchingFilter
        ? <Button type="button" variant="ghost" onClick={() => setAllMatchingFilter(null)}>Clear all-pages selection</Button>
        : <>
          <Button type="button" variant="ghost" disabled={!eligibleOnPage.length} onClick={() => toggleEligiblePage(!allEligibleOnPageSelected)}>
            {allEligibleOnPageSelected ? 'Clear eligible on this page' : 'Select eligible on this page'}
          </Button>
          <Button type="button" variant="ghost" disabled={!eligibleTotal || loading} onClick={() => { setSelectedIds(new Set()); setAllMatchingFilter(activeFilter); }}>
            Select all eligible across pages
          </Button>
        </>}
      <Button type="button" disabled={!selectedIds.size && !allMatchingFilter} onClick={openCampaignComposer}>
        Send Promotional SMS
      </Button>
    </div>
    {error ? <div className="mt-4"><AdminError message={error} onRetry={() => void load()} /></div> : null}
    {loading ? <p className="mt-8 text-sm text-[var(--text-secondary)]">Loading customers...</p> : <div className="mt-6 overflow-hidden rounded-[26px] border border-[var(--border-subtle)] bg-[var(--bg-card)]">
      {customers.length ? <>
        <div className="hidden overflow-hidden md:block">
          <div className="overflow-x-auto">
          <table className="w-full min-w-[1180px] table-fixed text-left text-sm">
            <colgroup><col className="w-[4%]" /><col className="w-[8%]" /><col className="w-[15%]" /><col className="w-[16%]" /><col className="w-[13%]" /><col className="w-[11%]" /><col className="w-[10%]" /><col className="w-[9%]" /><col className="w-[9%]" /><col className="w-[5%]" /></colgroup>
            <thead className="bg-[var(--bg-primary)] text-[var(--text-secondary)]"><tr>
              <th className="px-2 py-3"><input type="checkbox" aria-label="Select eligible customers on this page" checked={Boolean(allMatchingFilter) || allEligibleOnPageSelected} disabled={!eligibleOnPage.length || Boolean(allMatchingFilter)} onChange={(event) => toggleEligiblePage(event.target.checked)} /></th>
              {['Customer ID', 'Name', 'Email', 'Mobile', 'Registered', 'Status', 'SMS consent', 'Last promo SMS', ''].map((header) => <th key={header} className="px-2 py-3 font-medium">{header}</th>)}
            </tr></thead>
            <tbody>{customers.map((customer) => <tr key={customer.id} className="border-t border-[var(--border-subtle)] hover:bg-[var(--bg-secondary)]">
              <td className="px-2 py-3"><input type="checkbox" aria-label={`Select ${customer.displayName}`} checked={Boolean(allMatchingFilter) || selectedIds.has(customer.id)} disabled={!customer.eligibleForPromotionalSms || Boolean(allMatchingFilter)} onChange={(event) => toggleCustomer(customer.id, event.target.checked)} /></td>
              <td className="px-2 py-3 text-xs text-[var(--text-secondary)] [overflow-wrap:anywhere]">{customer.id}</td>
              <td className="px-2 py-3 font-medium [overflow-wrap:anywhere]"><button type="button" onClick={() => setSelectedCustomer(customer)} className="rounded-sm text-left underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-[var(--brand-green)]">{customer.displayName}</button></td>
              <td className="px-2 py-3 text-[var(--text-secondary)] [overflow-wrap:anywhere]">{customer.email ?? 'No email'}</td>
              <td className="px-2 py-3 text-[var(--text-secondary)] [overflow-wrap:anywhere]">{customer.phone ?? 'No phone'}</td>
              <td className="px-2 py-3 text-[var(--text-secondary)] [overflow-wrap:anywhere]">{new Date(customer.createdAt).toLocaleDateString('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' })}</td>
              <td className="px-2 py-3"><span className="rounded-full bg-[var(--brand-green)]/12 px-3 py-1 text-xs font-medium">{customer.status}</span></td>
              <td className="px-2 py-3 text-xs">{customer.promotionalSmsOptIn ? 'Opted in' : customer.promotionalSmsConsentRecorded ? 'Not opted in' : 'No consent record'}<p className="mt-1 text-[var(--text-secondary)]">{customer.eligibleForPromotionalSms ? 'Eligible' : customer.promotionalSmsIneligibilityReasons.join(' ')}</p></td>
              <td className="px-2 py-3 text-xs text-[var(--text-secondary)]">{customer.lastPromotionalSmsAt ? new Date(customer.lastPromotionalSmsAt).toLocaleDateString('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' }) : 'Never'}</td>
              <td className="px-2 py-3"><button type="button" onClick={() => setSelectedCustomer(customer)} className="rounded-sm font-medium underline-offset-2 hover:underline">{customer.orderCount} orders</button></td>
            </tr>)}</tbody>
          </table>
          </div>
        </div>
        <div className="divide-y divide-[var(--border-subtle)] md:hidden">
          {customers.map((customer) => <article key={customer.id} className="space-y-2 p-4 text-sm">
            <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <input type="checkbox" checked={Boolean(allMatchingFilter) || selectedIds.has(customer.id)}
                disabled={!customer.eligibleForPromotionalSms || Boolean(allMatchingFilter)}
                onChange={(event) => toggleCustomer(customer.id, event.target.checked)} />
              Select for promotional SMS {customer.eligibleForPromotionalSms ? '' : '(not eligible)'}
            </label>
            <button type="button" onClick={() => setSelectedCustomer(customer)} className="block max-w-full text-left font-semibold [overflow-wrap:anywhere] underline-offset-2 hover:underline">{customer.displayName}</button>
            <p className="break-all text-[var(--text-secondary)]">{customer.email ?? 'No email'}</p>
            <p className="break-words text-[var(--text-secondary)]">{customer.phone ?? 'No phone'}</p>
            {!customer.eligibleForPromotionalSms ? <p className="text-xs text-amber-700">{customer.promotionalSmsIneligibilityReasons.join(' ')}</p> : null}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[var(--text-secondary)]">Joined {new Date(customer.createdAt).toLocaleDateString('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' })}</span>
              <span className="rounded-full bg-[var(--brand-green)]/12 px-3 py-1 font-medium">{customer.status}</span>
              <span className="text-[var(--text-secondary)]">SMS {customer.promotionalSmsOptIn ? 'opted in' : customer.promotionalSmsConsentRecorded ? 'not opted in' : 'no consent record'}</span>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">Last promotional SMS: {customer.lastPromotionalSmsAt ? new Date(customer.lastPromotionalSmsAt).toLocaleDateString('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' }) : 'Never'}</p>
            <button type="button" onClick={() => setSelectedCustomer(customer)} className="text-sm font-medium underline-offset-2 hover:underline">{customer.orderCount} orders · View customer</button>
          </article>)}
        </div>
      </> : <div className="p-10 text-center"><Users className="mx-auto h-8 w-8 text-[var(--text-secondary)]" /><p className="mt-3 font-medium">No customers registered</p><p className="mt-1 text-sm text-[var(--text-secondary)]">{appliedQuery ? 'No customers match your search.' : 'Registered customer accounts will appear here.'}</p></div>}
      {total > 0 ? <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] px-4 py-4 text-sm"><p className="text-[var(--text-secondary)]">Showing {page * pageSize + 1}-{Math.min((page + 1) * pageSize, total)} of {total}</p><div className="flex items-center gap-2"><Button type="button" variant="ghost" disabled={page === 0} onClick={() => setPage((current) => current - 1)}>Previous</Button><span className="text-[var(--text-secondary)]">Page {page + 1} of {pageCount}</span><Button type="button" variant="ghost" disabled={page + 1 >= pageCount} onClick={() => setPage((current) => current + 1)}>Next</Button></div></div> : null}
    </div>}
    {selectedCustomer ? <AdminCustomerHistory customer={selectedCustomer} onClose={() => setSelectedCustomer(null)} onOrderOpen={setSelectedOrder} /> : null}
    {selectedOrder ? <AdminOrderDetails order={selectedOrder} onClose={() => setSelectedOrder(null)} /> : null}
  </DashboardShell>;
}

function AdminCustomerHistory({ customer, onClose, onOrderOpen }: { customer: AdminCustomer; onClose: () => void; onOrderOpen: (order: AdminOrder) => void }) {
  const request = useAdminRequest();
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [returns, setReturns] = useState<AdminReturn[]>([]);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [allOrders, allReturns] = await Promise.all([
        request(adminService.orders),
        request((token) => returnService.adminList(token, {})),
      ]);
      setOrders(allOrders.filter((order) => order.customer?.id === customer.id));
      setReturns(allReturns.filter((item) => item.customer.id === customer.id));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load this customer history.');
    } finally {
      setLoading(false);
    }
  }, [customer.id, request]);

  useEffect(() => { void load(); }, [load]);
  const visibleOrders = orders.filter((order) => {
    const date = reportDate(order.createdAt);
    return (!startDate || date >= startDate) && (!endDate || date <= endDate);
  });
  const successfulOrders = visibleOrders.filter((order) => order.paymentStatus === 'PAID' && order.status !== 'CANCELLED');
  const customerReturns = returns.filter((item) => {
    const date = reportDate(item.createdAt);
    return (!startDate || date >= startDate) && (!endDate || date <= endDate);
  });
  const totalRefunds = customerReturns.flatMap((item) => item.refunds)
    .filter((refund) => refund.status === 'PROCESSED')
    .reduce((sum, refund) => sum + refund.amount, 0);
  const report = {
    title: `Customer order history - ${customer.displayName}`,
    startDate,
    endDate,
    columns: [
      { label: 'Order number' }, { label: 'Product names' }, { label: 'Order date', type: 'date' as const },
      { label: 'Amount', type: 'currency' as const }, { label: 'Payment status' }, { label: 'Order status' },
      { label: 'Delivery status' },
    ],
    rows: visibleOrders.map((order) => [
      order.orderNumber, order.items.map((item) => item.productName).join(', '), reportDate(order.createdAt),
      order.total, order.paymentStatus, order.status, order.status,
    ]),
    summary: [
      { label: 'Total orders', value: visibleOrders.length },
      { label: 'Successful orders', value: successfulOrders.length },
      { label: 'Pending orders', value: visibleOrders.filter((order) => order.paymentStatus === 'PENDING').length },
      { label: 'Cancelled orders', value: visibleOrders.filter((order) => order.status === 'CANCELLED').length },
      { label: 'Total amount spent', value: formatCurrency(successfulOrders.reduce((sum, order) => sum + order.total, 0)) },
      { label: 'Total discounts', value: formatCurrency(successfulOrders.reduce((sum, order) => sum + order.discount, 0)) },
      { label: 'Total GST', value: formatCurrency(successfulOrders.reduce((sum, order) => sum + (order.gstAmount ?? order.gstSnapshot?.gstAmount ?? 0), 0)) },
      { label: 'Total refunds', value: formatCurrency(totalRefunds) },
    ],
  };

  return <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 p-3 sm:p-6" role="dialog" aria-modal="true" aria-labelledby="customer-history-title">
    <section className="max-h-[95vh] w-full max-w-6xl overflow-y-auto rounded-[24px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 shadow-2xl sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div><p className="text-xs font-semibold uppercase tracking-wide text-[var(--brand-green-dark)]">Customer report</p><h2 id="customer-history-title" className="mt-1 text-2xl font-semibold">{customer.displayName}</h2><p className="mt-2 text-sm text-[var(--text-secondary)]">{customer.email ?? 'No email'} · {customer.phone ?? 'No phone'}</p><p className="mt-1 text-xs text-[var(--text-secondary)]">Registered {new Date(customer.createdAt).toLocaleDateString('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' })} · {customer.status}</p></div>
        <Button type="button" variant="ghost" onClick={onClose}><X className="mr-2 h-4 w-4" />Close</Button>
      </header>
      <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
        <AdminDateRangeFilter startDate={startDate} endDate={endDate} onApply={(from, to) => { setStartDate(from); setEndDate(to); setPage(0); }} />
        <div className="flex gap-2">
          <Button type="button" variant="secondary" disabled={loading} onClick={() => downloadReportExcel(report)}><Download className="mr-2 h-4 w-4" />Excel</Button>
          <Button type="button" variant="secondary" disabled={loading} onClick={() => void downloadReportPdf(report)}>PDF</Button>
          <Button type="button" variant="secondary" disabled={loading} onClick={() => printReport(report)}><Printer className="mr-2 h-4 w-4" />Print</Button>
        </div>
      </div>
      {error ? <div className="mt-4"><AdminError message={error} onRetry={() => void load()} /></div> : null}
      {loading ? <p className="mt-5 text-sm text-[var(--text-secondary)]">Loading customer purchase history…</p> : <>
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{report.summary?.map((metric) => <div key={metric.label} className="rounded-xl border border-[var(--border-subtle)] p-3"><p className="text-xs text-[var(--text-secondary)]">{metric.label}</p><p className="mt-1 font-semibold">{metric.value}</p></div>)}</div>
        {visibleOrders.length ? <>
          <div className="mt-5 hidden overflow-hidden rounded-xl border border-[var(--border-subtle)] md:block">
            <table className="w-full table-fixed text-left text-sm">
              <colgroup><col className="w-[15%]" /><col className="w-[27%]" /><col className="w-[14%]" /><col className="w-[12%]" /><col className="w-[10%]" /><col className="w-[11%]" /><col className="w-[11%]" /></colgroup>
              <thead className="bg-[var(--bg-primary)] text-xs text-[var(--text-secondary)]"><tr>{report.columns.map((column) => <th key={column.label} className="px-2 py-3 [overflow-wrap:anywhere]">{column.label}</th>)}</tr></thead>
              <tbody>{visibleOrders.slice(page * 25, (page + 1) * 25).map((order) => <tr key={order.id} className="border-t border-[var(--border-subtle)]">
                <td className="px-2 py-3 [overflow-wrap:anywhere]"><button type="button" onClick={() => onOrderOpen(order)} className="font-medium underline-offset-2 hover:underline">{order.orderNumber}</button></td>
                <td className="px-2 py-3 [overflow-wrap:anywhere] [word-break:break-word]">{order.items.map((item) => `${item.productName} × ${item.quantity}`).join(', ')}</td>
                <td className="px-2 py-3 text-xs [overflow-wrap:anywhere]">{new Date(order.createdAt).toLocaleDateString('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' })}</td>
                <td className="px-2 py-3 [overflow-wrap:anywhere]">{formatCurrency(order.total)}</td>
                <td className="px-2 py-3 [overflow-wrap:anywhere]">{order.paymentStatus}</td>
                <td className="px-2 py-3 [overflow-wrap:anywhere]">{order.status}</td>
                <td className="px-2 py-3 [overflow-wrap:anywhere]">{order.status}</td>
              </tr>)}</tbody>
            </table>
          </div>
          <div className="mt-5 divide-y divide-[var(--border-subtle)] overflow-hidden rounded-xl border border-[var(--border-subtle)] md:hidden">
            {visibleOrders.slice(page * 25, (page + 1) * 25).map((order) => <article key={order.id} className="space-y-3 p-4 text-sm">
              <button type="button" onClick={() => onOrderOpen(order)} className="block max-w-full text-left font-semibold [overflow-wrap:anywhere] underline-offset-2 hover:underline">{order.orderNumber}</button>
              <p className="break-words">{order.items.map((item) => `${item.productName} × ${item.quantity}`).join(', ')}</p>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <p><span className="block text-[var(--text-secondary)]">Order date</span>{new Date(order.createdAt).toLocaleDateString('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' })}</p>
                <p><span className="block text-[var(--text-secondary)]">Amount</span>{formatCurrency(order.total)}</p>
                <p><span className="block text-[var(--text-secondary)]">Payment status</span>{order.paymentStatus}</p>
                <p><span className="block text-[var(--text-secondary)]">Order status</span>{order.status}</p>
                <p><span className="block text-[var(--text-secondary)]">Delivery status</span>{order.status}</p>
              </div>
            </article>)}
          </div>
          <div className="flex items-center justify-between border-t border-[var(--border-subtle)] px-3 py-2 text-xs"><span>{visibleOrders.length} customer orders · Page {page + 1} of {Math.max(1, Math.ceil(visibleOrders.length / 25))}</span><div className="flex gap-2"><Button type="button" variant="ghost" disabled={!page} onClick={() => setPage((current) => current - 1)}>Previous</Button><Button type="button" variant="ghost" disabled={(page + 1) * 25 >= visibleOrders.length} onClick={() => setPage((current) => current + 1)}>Next</Button></div></div>
        </> : <p className="mt-5 rounded-xl bg-[var(--bg-primary)] p-6 text-center text-sm text-[var(--text-secondary)]">No orders match this customer and date range.</p>}
      </>}
    </section>
  </div>;
}

type LensOptionCategory = LensOption['category'];
type LensManagementSection = 'CATEGORIES' | 'TYPE' | 'COATING' | 'MATERIAL';
type LensTypeManagementView = 'LIST' | 'DETAIL' | 'CHILDREN';
type LensStatusFilter = 'ALL' | 'ACTIVE' | 'INACTIVE';
type LensOptionDraft = {
  code: string;
  name: string;
  category: LensOptionCategory;
  parentCode: string;
  benefits: string;
  additionalCost: string;
  preparationDays: string;
  imageUrl: string;
  available: boolean;
  displayOrder: string;
  lensCategoryId: string;
  applicableTo: Array<{ lensCategoryId: string; lensTypeCode: string | null }>;
};

const lensManagementSections: Array<{ value: LensManagementSection; label: string; Icon: LucideIcon }> = [
  { value: 'CATEGORIES', label: 'Lens Categories', Icon: LayoutGrid },
  { value: 'TYPE', label: 'Lens Types', Icon: Eye },
  { value: 'COATING', label: 'Optional Coatings', Icon: Sparkles },
  { value: 'MATERIAL', label: 'Lens Materials', Icon: PackageOpen },
];

const blankLensOption = (category: LensOptionCategory): LensOptionDraft => ({
  code: '',
  name: '',
  category,
  parentCode: '',
  benefits: '',
  additionalCost: category === 'TYPE' ? '0' : '',
  preparationDays: '',
  imageUrl: '',
  available: true,
  displayOrder: '0',
  lensCategoryId: '',
  applicableTo: [],
});

const fieldClass = 'mt-2 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--brand-green)]';

export function AdminLensManagementPage() {
  const { user, refreshAccessToken } = useAuth();
  const [options, setOptions] = useState<LensOption[]>([]);
  const [lensCategories, setLensCategories] = useState<ProductLensCategory[]>([]);
  const [category, setCategory] = useState<LensManagementSection>('CATEGORIES');
  const [lensTypeView, setLensTypeView] = useState<LensTypeManagementView>('LIST');
  const [selectedLensTypeId, setSelectedLensTypeId] = useState('');
  const [selectedChildTypeId, setSelectedChildTypeId] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<LensStatusFilter>('ALL');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [modalOption, setModalOption] = useState<LensOption | null | undefined>(undefined);
  const [draft, setDraft] = useState<LensOptionDraft>(() => blankLensOption('TYPE'));
  const [formError, setFormError] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);

  const request = useCallback(async <T,>(operation: (token: string) => Promise<T>) => {
    if (!user) throw new Error('Your admin session has expired. Please sign in again.');
    const initialToken = user.accessToken ?? await refreshAccessToken();
    if (!initialToken) throw new Error('Your admin session has expired. Please sign in again.');
    try {
      return await operation(initialToken);
    } catch (reason) {
      if (!(reason instanceof AdminApiError) || reason.status !== 401) throw reason;
      if (initialToken !== user.accessToken) {
        throw new Error('Your admin session could not be authenticated. Please sign in again.');
      }
      const accessToken = await refreshAccessToken(initialToken);
      if (!accessToken) throw new Error('Your admin session has expired. Please sign in again.');
      return operation(accessToken);
    }
  }, [refreshAccessToken, user?.accessToken, user?.id]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [nextOptions, nextCategories] = await Promise.all([
        request(adminService.lensOptions),
        request(adminService.lensCategories),
      ]);
      setOptions(nextOptions);
      setLensCategories(nextCategories);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load lens options.');
    } finally {
      setLoading(false);
    }
  }, [request]);

  useEffect(() => { void load(); }, [load]);

  const visibleOptions = useMemo(() => options
    .filter((option) => option.category === category || category === 'TYPE' && option.category === 'MODEL')
    .filter((option) => {
      const search = searchTerm.trim().toLowerCase();
      const parent = option.category === 'MODEL'
        ? options.find((candidate) => candidate.category === 'TYPE' && candidate.code === option.parentCode)
        : undefined;
      const mainCategory = lensCategories.find((item) => item.id === (option.lensCategoryId ?? parent?.lensCategoryId));
      const matchesSearch = !search || [option.name, option.code, option.benefits, parent?.name ?? '', mainCategory?.name ?? '']
        .some((value) => value.toLowerCase().includes(search));
      const matchesStatus = statusFilter === 'ALL' || option.available === (statusFilter === 'ACTIVE');
      return matchesSearch && matchesStatus;
    })
    .slice()
    .sort((first, second) => {
      if (category === 'TYPE') {
        const firstParent = first.category === 'TYPE' ? first : options.find((option) =>
          option.category === 'TYPE' && option.code === first.parentCode);
        const secondParent = second.category === 'TYPE' ? second : options.find((option) =>
          option.category === 'TYPE' && option.code === second.parentCode);
        if (firstParent && secondParent) {
          return (firstParent.lensCategoryId ?? '').localeCompare(secondParent.lensCategoryId ?? '')
            || firstParent.displayOrder - secondParent.displayOrder
            || firstParent.name.localeCompare(secondParent.name)
            || (first.category === 'TYPE' ? 0 : 1) - (second.category === 'TYPE' ? 0 : 1)
            || first.displayOrder - second.displayOrder
            || first.name.localeCompare(second.name);
        }
      }
      return first.displayOrder - second.displayOrder || first.name.localeCompare(second.name);
    }), [category, lensCategories, options, searchTerm, statusFilter]);
  const typesForDraft = options
    .filter((option) => option.category === 'TYPE' && option.lensCategoryId === draft.lensCategoryId)
    .slice()
    .sort((first, second) => first.displayOrder - second.displayOrder || first.name.localeCompare(second.name));
  const selectedLensType = options.find((option) => option.id === selectedLensTypeId && option.category === 'TYPE');
  const selectedLensCategory = selectedLensType
    ? lensCategories.find((item) => item.id === selectedLensType.lensCategoryId)
    : undefined;
  const selectedChildTypes = selectedLensType
    ? options.filter((option) => option.category === 'MODEL' && option.parentCode === selectedLensType.code)
      .sort((first, second) => first.displayOrder - second.displayOrder || first.name.localeCompare(second.name))
    : [];

  const openCreate = (nextCategory: LensOptionCategory = category === 'CATEGORIES' ? 'TYPE' : category,
    parentCode = '', lensCategoryId = '') => {
    const parentType = options.find((option) => option.code === parentCode);
    setDraft({ ...blankLensOption(nextCategory), parentCode,
      lensCategoryId: nextCategory === 'MODEL' ? parentType?.lensCategoryId ?? '' : lensCategoryId });
    setFormError('');
    setUploadingImage(false);
    setModalOption(null);
  };

  const openEdit = (option: LensOption) => {
    setDraft({
      code: option.code,
      name: option.name,
      category: option.category,
      parentCode: option.parentCode ?? '',
      benefits: option.benefits,
      additionalCost: option.additionalCost == null ? '' : String(option.additionalCost),
      preparationDays: option.preparationDays == null ? '' : String(option.preparationDays),
      imageUrl: option.imageUrl ?? '',
      available: option.available,
      displayOrder: String(option.displayOrder),
      lensCategoryId: option.lensCategoryId ?? (option.category === 'MODEL'
        ? options.find((parent) => parent.code === option.parentCode)?.lensCategoryId ?? '' : ''),
      applicableTo: option.applicableTo ?? [],
    });
    setFormError('');
    setUploadingImage(false);
    setModalOption(option);
  };

  const uploadLensOptionImage = useCallback(async (file: File) => (
    await request((token) => adminService.uploadCmsImage(token, file))
  ).url, [request]);

  const saveOption = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError('');
    const code = draft.code.trim().toUpperCase();
    const price = Number(draft.additionalCost);
    const displayOrder = Number(draft.displayOrder);
    const preparationDays = draft.preparationDays.trim() ? Number(draft.preparationDays) : null;
    if (!/^[A-Z0-9_]{2,64}$/.test(code)) {
      setFormError('Use 2–64 uppercase letters, numbers, or underscores for the unique code.');
      return;
    }
    if (!draft.name.trim() || draft.name.trim().length > 120 || !draft.benefits.trim() || draft.benefits.trim().length > 1000) {
      setFormError('Enter a name (up to 120 characters) and description (up to 1000 characters).');
      return;
    }
    if (draft.category === 'TYPE' && !draft.lensCategoryId
      || draft.category === 'MODEL' && (!draft.lensCategoryId || !draft.parentCode)) {
      setFormError(draft.category === 'TYPE'
        ? 'Select a main category for this lens type.'
        : 'Select a main category and parent lens type for this child category.');
      return;
    }
    if (!Number.isFinite(price) || price < 0 || !/^\d+(\.\d{1,2})?$/.test(draft.additionalCost.trim())) {
      setFormError('Enter a non-negative price with no more than two decimal places.');
      return;
    }
    if (!Number.isInteger(displayOrder) || displayOrder < 0 || displayOrder > 10000) {
      setFormError('Display order must be a whole number between 0 and 10000.');
      return;
    }
    if (preparationDays !== null && (!Number.isInteger(preparationDays) || preparationDays < 1 || preparationDays > 365)) {
      setFormError('Preparation time must be between 1 and 365 days.');
      return;
    }
    const payload: AdminLensOptionRequest = {
      code,
      name: draft.name.trim(),
      category: draft.category,
      parentCode: draft.category === 'MODEL' ? draft.parentCode : null,
      benefits: draft.benefits.trim(),
      additionalCost: price,
      preparationDays,
      imageUrl: draft.imageUrl.trim() || null,
      available: draft.available,
      displayOrder,
      lensCategoryId: draft.category === 'TYPE' || draft.category === 'MODEL' ? draft.lensCategoryId : null,
      applicableTo: draft.category === 'COATING' || draft.category === 'MATERIAL' ? draft.applicableTo : [],
    };
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const saved = modalOption
        ? await request((token) => adminService.updateLensOption(token, modalOption.id, payload))
        : await request((token) => adminService.createLensOption(token, payload));
      setOptions((current) => modalOption
        ? current.map((option) => option.id === saved.id ? saved : option)
        : [...current, saved]);
      setCategory(saved.category === 'MODEL' ? 'TYPE' : saved.category);
      if (saved.category === 'TYPE') {
        setSelectedLensTypeId(saved.id);
        setLensTypeView('DETAIL');
      } else if (saved.category === 'MODEL') {
        const parent = options.find((option) => option.category === 'TYPE' && option.code === saved.parentCode);
        if (parent) setSelectedLensTypeId(parent.id);
        setLensTypeView('CHILDREN');
      }
      setNotice(`${saved.name} ${modalOption ? 'updated' : 'created'}.`);
      setModalOption(undefined);
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : 'Unable to save this lens option.');
    } finally {
      setSaving(false);
    }
  };

  const deleteOption = async (option: LensOption) => {
    const childCount = option.category === 'TYPE'
      ? options.filter((item) => item.category === 'MODEL' && item.parentCode === option.code).length : 0;
    const impact = childCount ? ` This also deletes ${childCount} child categor${childCount === 1 ? 'y' : 'ies'}.` : '';
    if (!window.confirm(`Delete "${option.name}"? Customers will no longer be able to select it.${impact}`)) return;
    setDeletingId(option.id);
    setError('');
    setNotice('');
    try {
      await request((token) => adminService.deleteLensOption(token, option.id));
      setOptions((current) => current.filter((item) => item.id !== option.id && item.parentCode !== option.code));
      if (selectedLensTypeId === option.id) {
        setSelectedLensTypeId('');
        setLensTypeView('LIST');
      }
      setNotice(`${option.name} deleted.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to delete this lens option.');
    } finally {
      setDeletingId('');
    }
  };

  const toggleAvailability = async (option: LensOption) => {
    setSaving(true);
    setError('');
    setNotice('');
    const payload: AdminLensOptionRequest = {
      code: option.code,
      name: option.name,
      category: option.category,
      parentCode: option.parentCode,
      benefits: option.benefits,
      additionalCost: option.additionalCost ?? 0,
      preparationDays: option.preparationDays,
      imageUrl: option.imageUrl,
      available: !option.available,
      displayOrder: option.displayOrder,
      lensCategoryId: option.lensCategoryId,
      applicableTo: option.applicableTo,
    };
    try {
      const saved = await request((token) => adminService.updateLensOption(token, option.id, payload));
      setOptions((current) => current.map((item) => item.id === saved.id ? saved : item));
      setNotice(`${saved.name} ${saved.available ? 'activated' : 'deactivated'}.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to update lens availability.');
    } finally {
      setSaving(false);
    }
  };

  const saveLensCategory = async (id: string | null, value: AdminLensCategoryRequest) => {
    const saved = id
      ? await request((token) => adminService.updateLensCategory(token, id, value))
      : await request((token) => adminService.createLensCategory(token, value));
    setLensCategories((current) => id
      ? current.map((item) => item.id === saved.id ? saved : item)
      : [...current, saved]);
    setNotice(`${saved.name} ${id ? 'updated' : 'created'}.`);
  };

  const deleteLensCategory = async (id: string) => {
    setError('');
    setNotice('');
    try {
      await request((token) => adminService.deleteLensCategory(token, id));
      setLensCategories((current) => current.filter((item) => item.id !== id));
      setNotice('Lens category deleted.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to delete lens category.');
    }
  };

  const sectionCounts: Record<LensManagementSection, number> = {
    CATEGORIES: lensCategories.length,
    TYPE: options.filter((option) => option.category === 'TYPE').length,
    COATING: options.filter((option) => option.category === 'COATING').length,
    MATERIAL: options.filter((option) => option.category === 'MATERIAL').length,
  };
  const activeOptionCount = options.filter((option) => option.available).length;
  const lensCategoryGroups = lensCategories.slice()
    .sort((first, second) => first.displayOrder - second.displayOrder || first.name.localeCompare(second.name));
  const shouldShowLensCategory = (mainCategory: ProductLensCategory) => {
    const search = searchTerm.trim().toLowerCase();
    const categoryMatchesSearch = Boolean(search) && [mainCategory.name, mainCategory.description]
      .some((value) => value.toLowerCase().includes(search));
    const categoryHasVisibleOptions = visibleOptions.some((option) => {
      if (option.category === 'TYPE') return option.lensCategoryId === mainCategory.id;
      if (option.category !== 'MODEL') return false;
      const parent = options.find((candidate) => candidate.category === 'TYPE' && candidate.code === option.parentCode);
      return parent?.lensCategoryId === mainCategory.id;
    });
    return categoryHasVisibleOptions || categoryMatchesSearch || !search && statusFilter === 'ALL';
  };

  const renderOptionCard = (option: LensOption) => {
    const isType = option.category === 'TYPE';
    const parentType = option.category === 'MODEL'
      ? options.find((candidate) => candidate.category === 'TYPE' && candidate.code === option.parentCode)
      : undefined;
    const mainCategory = lensCategories.find((item) => item.id === (option.lensCategoryId ?? parentType?.lensCategoryId));
    const kind = option.category === 'TYPE' ? 'Lens type'
      : option.category === 'MODEL' ? 'Child type'
        : option.category === 'COATING' ? 'Optional coating' : 'Lens material';
    const ImageFallback = option.category === 'TYPE' ? Eye
      : option.category === 'MODEL' ? Layers3
        : option.category === 'COATING' ? Sparkles : PackageOpen;
    return <article key={option.id} className="flex h-full flex-col rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 shadow-sm transition hover:border-[var(--brand-green)]/40 hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <LensImageThumbnail imageUrl={option.imageUrl} alt={option.name}
            className="h-14 w-14 shrink-0 rounded-xl bg-[var(--brand-green)]/10 text-[var(--brand-green-dark)]"
            fallback={<ImageFallback className="h-5 w-5" />} />
          <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-[var(--brand-green)]/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--brand-green-dark)]">{kind}</span>
            <span className="text-[11px] font-semibold tracking-wide text-[var(--text-secondary)]">{option.code}</span>
          </div>
          <h3 className="mt-3 text-lg font-semibold text-[var(--text-primary)]">{option.name}</h3>
          </div>
        </div>
        <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${option.available ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-200' : 'bg-slate-500/10 text-[var(--text-secondary)]'}`}>{option.available ? 'Active' : 'Inactive'}</span>
      </div>
      {option.category === 'TYPE' ? <p className="mt-2 text-xs font-medium text-[var(--text-secondary)]">Main category · {mainCategory?.name ?? 'Not set'}</p> : null}
      {option.category === 'MODEL' ? <p className="mt-2 text-xs font-medium text-[var(--text-secondary)]">{mainCategory?.name ?? 'Main category'} / {parentType?.name ?? option.parentCode ?? 'No parent type'}</p> : null}
      <p className="mt-3 min-h-12 text-sm leading-6 text-[var(--text-secondary)]">{option.benefits}</p>
      <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-[var(--bg-primary)] p-3 text-sm">
        <div><p className="text-xs text-[var(--text-secondary)]">Additional price</p><p className="mt-1 font-semibold text-[var(--text-primary)]">{option.additionalCost == null ? 'Not priced' : formatINR(option.additionalCost)}</p></div>
        <div><p className="text-xs text-[var(--text-secondary)]">Display order</p><p className="mt-1 font-semibold text-[var(--text-primary)]">{option.displayOrder}</p></div>
        <div><p className="text-xs text-[var(--text-secondary)]">Preparation</p><p className="mt-1 font-semibold text-[var(--text-primary)]">{option.preparationDays ? `${option.preparationDays} days` : 'Not set'}</p></div>
        {!isType && option.applicableTo.length ? <div><p className="text-xs text-[var(--text-secondary)]">Applicability</p><p className="mt-1 font-semibold text-[var(--text-primary)]">{option.applicableTo.length} {option.applicableTo.length === 1 ? 'rule' : 'rules'}</p></div> : null}
      </div>
      <div className="mt-auto grid grid-cols-2 gap-2 pt-4 sm:flex sm:flex-wrap">
        <Button type="button" variant="secondary" className="min-h-10 flex-1 px-3 py-2 text-xs" onClick={() => openEdit(option)}><Pencil className="mr-1.5 h-3.5 w-3.5" />Edit</Button>
        {isType ? <Button type="button" variant="ghost" className="min-h-10 flex-1 px-3 py-2 text-xs" onClick={() => openCreate('MODEL', option.code)}><Plus className="mr-1.5 h-3.5 w-3.5" />Add child type</Button> : null}
        <Button type="button" variant="ghost" className="min-h-10 px-3 py-2 text-xs" title={option.available ? 'Deactivate option' : 'Activate option'} disabled={saving} onClick={() => void toggleAvailability(option)}>{option.available ? 'Deactivate' : 'Activate'}</Button>
        <Button type="button" variant="ghost" className="min-h-10 px-3 py-2 text-red-600 dark:text-red-300" title={`Delete ${option.name}`} aria-label={`Delete ${option.name}`} disabled={deletingId === option.id} onClick={() => void deleteOption(option)}><Trash2 className="h-4 w-4" /></Button>
      </div>
    </article>;
  };

  return <DashboardShell>
    <div className="space-y-7">
      <section className="overflow-hidden rounded-[28px] border border-[var(--border-subtle)] bg-[linear-gradient(120deg,var(--bg-card),var(--bg-primary))] p-6 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[var(--brand-green-dark)]">Catalogue configuration</p>
            <h1 className="mt-3 text-3xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-4xl">Lens Management</h1>
            <p className="mt-3 text-sm leading-6 text-[var(--text-secondary)] sm:text-base">Manage lens categories, lens types, coatings, and lens materials. Customer options are loaded from these records.</p>
          </div>
          <div className="grid min-w-[180px] grid-cols-2 gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 text-xs">
            <span className="text-[var(--text-secondary)]">Configuration</span><span className="text-right font-semibold text-emerald-700 dark:text-emerald-200">Database-backed</span>
            <span className="text-[var(--text-secondary)]">Active options</span><span className="text-right font-semibold text-[var(--text-primary)]">{activeOptionCount}</span>
          </div>
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Lens catalogue summary">
        {[
          { label: 'Main categories', value: lensCategories.length, detail: `${lensCategories.filter((item) => item.active).length} active`, Icon: LayoutGrid },
          { label: 'Lens types', value: sectionCounts.TYPE, detail: 'Across all main categories', Icon: Eye },
          { label: 'Child types', value: options.filter((option) => option.category === 'MODEL').length, detail: 'Linked to a parent lens type', Icon: PackageCheck },
          { label: 'Coatings & materials', value: sectionCounts.COATING + sectionCounts.MATERIAL, detail: 'Optional customer selections', Icon: Sparkles },
        ].map((stat) => <article key={stat.label} className="flex items-center gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 shadow-sm">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-green)]/12 text-[var(--brand-green-dark)]"><stat.Icon className="h-5 w-5" /></span>
          <div className="min-w-0"><p className="text-xs font-medium text-[var(--text-secondary)]">{stat.label}</p><p className="mt-0.5 text-2xl font-semibold text-[var(--text-primary)]">{stat.value}</p><p className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">{stat.detail}</p></div>
        </article>)}
      </section>

      <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 shadow-sm sm:p-4">
        <div className="grid grid-cols-2 gap-2 xl:grid-cols-4" role="tablist" aria-label="Lens management sections">
          {lensManagementSections.map((item) => <button key={item.value} id={`lens-tab-${item.value}`} type="button" role="tab" aria-selected={category === item.value} aria-controls={`lens-panel-${item.value}`} onClick={() => { setCategory(item.value); if (item.value !== 'TYPE') { setLensTypeView('LIST'); setSelectedLensTypeId(''); } }} className={`flex min-h-14 items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left text-sm font-semibold transition ${category === item.value ? 'bg-[var(--brand-green)] text-[#101810] shadow-sm' : 'text-[var(--text-secondary)] hover:bg-[var(--bg-primary)] hover:text-[var(--text-primary)]'}`}>
            <span className="flex min-w-0 items-center gap-2.5"><item.Icon className="h-4 w-4 shrink-0" /><span className="truncate">{item.label}</span></span>
            <span className={`rounded-full px-2 py-0.5 text-xs ${category === item.value ? 'bg-black/10' : 'bg-[var(--bg-primary)]'}`}>{sectionCounts[item.value]}</span>
          </button>)}
        </div>
      </section>

      {category !== 'TYPE' || lensTypeView === 'LIST' ? <section className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 shadow-sm md:flex-row md:items-center md:justify-between">
        <label className="relative block w-full md:max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]" />
          <input type="search" value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} placeholder={category === 'CATEGORIES' ? 'Search categories...' : 'Search by name, code, or description...'} className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] py-3 pl-10 pr-4 text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--brand-green)]" />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-xs font-semibold text-[var(--text-secondary)]"><SlidersHorizontal className="h-4 w-4" /><span>Status</span>
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as LensStatusFilter)} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--brand-green)]">
              <option value="ALL">All</option><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option>
            </select>
          </label>
          {category !== 'CATEGORIES' ? <Button type="button" onClick={() => openCreate()}><Plus className="mr-2 h-4 w-4" />{category === 'TYPE' ? 'Add Lens Type' : category === 'COATING' ? 'Add Coating' : 'Add Material'}</Button> : null}
        </div>
      </section> : null}

      {notice ? <p role="status" className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-4 text-sm font-medium text-emerald-800 dark:text-emerald-200">{notice}</p> : null}
      {error ? <div><AdminError message={error} onRetry={() => void load()} /></div> : null}

      <section id={`lens-panel-${category}`} role="tabpanel" aria-labelledby={`lens-tab-${category}`} className="min-h-64">
        {loading ? <div className="rounded-3xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-card)] p-10 text-center text-sm text-[var(--text-secondary)]" role="status">Loading lens configuration...</div> : null}
        {!loading && category === 'CATEGORIES' ? <AdminLensCategoryPanel categories={lensCategories} options={options} searchTerm={searchTerm} statusFilter={statusFilter} onSave={saveLensCategory} onDelete={deleteLensCategory} onUploadImage={uploadLensOptionImage} /> : null}
        {!loading && category === 'TYPE' ? <div className="mt-5 space-y-4">
          {lensCategoryGroups.map((mainCategory) => {
            const allTypes = options.filter((option) => option.category === 'TYPE' && option.lensCategoryId === mainCategory.id)
              .sort((first, second) => first.displayOrder - second.displayOrder || first.name.localeCompare(second.name));
            const shownTypes = allTypes.filter((type) => visibleOptions.some((option) => option.code === type.code)
              || visibleOptions.some((option) => option.category === 'MODEL' && option.parentCode === type.code));
            if (!shouldShowLensCategory(mainCategory)) return null;
            return <details key={mainCategory.id} className="group overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm">
              <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 p-5 transition hover:bg-[var(--bg-primary)] [&::-webkit-details-marker]:hidden sm:p-6">
                <span className="flex min-w-0 items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-green)]/12 text-[var(--brand-green-dark)]"><LayoutGrid className="h-5 w-5" /></span>
                  <span><span className="block font-semibold text-[var(--text-primary)]">{mainCategory.name}</span><span className="mt-0.5 block text-xs text-[var(--text-secondary)]">{shownTypes.length === allTypes.length ? allTypes.length : `${shownTypes.length} of ${allTypes.length}`} lens types</span></span>
                </span>
                <span className="flex items-center gap-3">
                  <span className={`rounded-full px-3 py-1 text-xs font-semibold ${mainCategory.active ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-200' : 'bg-slate-500/10 text-[var(--text-secondary)]'}`}>{mainCategory.active ? 'Active' : 'Inactive'}</span>
                  <ChevronDown className="h-5 w-5 text-[var(--text-secondary)] transition group-open:rotate-180" />
                </span>
              </summary>
              <div className="space-y-5 border-t border-[var(--border-subtle)] bg-[var(--bg-primary)]/50 p-4 sm:p-6">
                {shownTypes.map((type) => {
                  const childCount = options.filter((option) => option.category === 'MODEL' && option.parentCode === type.code).length;
                  return <button key={type.id} type="button" onClick={() => {
                    setSelectedLensTypeId(type.id);
                    setSelectedChildTypeId('');
                    setLensTypeView((current) => current === 'DETAIL' && selectedLensTypeId === type.id ? 'LIST' : 'DETAIL');
                  }} className="flex w-full flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 text-left transition hover:border-[var(--brand-green)]/50 hover:bg-[var(--bg-primary)] sm:px-5">
                    <span className="flex min-w-0 items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-green)]/10 text-[var(--brand-green-dark)]"><Eye className="h-5 w-5" /></span>
                      <span className="min-w-0"><span className="block truncate font-semibold text-[var(--text-primary)]">{type.name}</span><span className="mt-1 block text-xs text-[var(--text-secondary)]">{type.code}</span></span>
                    </span>
                    <span className="ml-auto flex flex-wrap items-center justify-end gap-3">
                      <span className={`rounded-full px-3 py-1 text-xs font-semibold ${type.available ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-200' : 'bg-slate-500/10 text-[var(--text-secondary)]'}`}>{type.available ? 'Active' : 'Inactive'}</span>
                      <span className="text-xs text-[var(--text-secondary)]">{childCount} child {childCount === 1 ? 'type' : 'types'}</span>
                      <ChevronRight className="h-4 w-4 text-[var(--text-secondary)]" />
                    </span>
                  </button>;
                })}
                {!shownTypes.length ? <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 text-center">
                  <p className="text-sm text-[var(--text-secondary)]">{allTypes.length ? 'No lens types match these filters.' : 'No lens types are configured under this category yet.'}</p>
                  {!allTypes.length ? <Button type="button" className="mt-4" onClick={() => openCreate('TYPE', '', mainCategory.id)}><Plus className="mr-2 h-4 w-4" />Add Lens Type</Button> : null}
                </div> : null}
                {!loading && selectedLensType && selectedLensType.lensCategoryId === mainCategory.id && lensTypeView !== 'LIST' ? <div className="mt-5 space-y-5">
                  <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-sm text-[var(--text-secondary)]">
                    <button type="button" onClick={() => { setLensTypeView('LIST'); setSelectedLensTypeId(''); }} className="font-medium hover:text-[var(--text-primary)]">Lens Management</button>
                    <ChevronRight className="h-4 w-4" />
                    <button type="button" onClick={() => setLensTypeView('DETAIL')} className="font-medium hover:text-[var(--text-primary)]">{selectedLensCategory?.name ?? 'Lens category'}</button>
                    <ChevronRight className="h-4 w-4" />
                    <button type="button" onClick={() => setLensTypeView('DETAIL')} className={`font-medium ${lensTypeView === 'DETAIL' ? 'text-[var(--text-primary)]' : 'hover:text-[var(--text-primary)]'}`}>{selectedLensType.name}</button>
                    {lensTypeView === 'CHILDREN' ? <><ChevronRight className="h-4 w-4" /><span className="font-medium text-[var(--text-primary)]">Child Types</span></> : null}
                  </nav>
                  <Button type="button" variant="ghost" className="px-3 py-2" onClick={() => setLensTypeView(lensTypeView === 'CHILDREN' ? 'DETAIL' : 'LIST')}><ChevronLeft className="mr-2 h-4 w-4" />Back</Button>
                  {lensTypeView === 'DETAIL' ? <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 shadow-sm sm:p-7">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div><p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--brand-green-dark)]">{selectedLensCategory?.name ?? 'Lens category'}</p><h2 className="mt-2 text-2xl font-semibold text-[var(--text-primary)]">{selectedLensType.name}</h2><p className="mt-1 text-sm text-[var(--text-secondary)]">{selectedLensType.code}</p></div>
                      <span className={`rounded-full px-3 py-1.5 text-xs font-semibold ${selectedLensType.available ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-200' : 'bg-slate-500/10 text-[var(--text-secondary)]'}`}>{selectedLensType.available ? 'Active' : 'Inactive'}</span>
                    </div>
                    <p className="mt-5 whitespace-pre-wrap text-sm leading-6 text-[var(--text-secondary)]">{selectedLensType.benefits}</p>
                    <dl className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      {[['Main category', selectedLensCategory?.name ?? 'Not set'], ['Additional price', formatINR(selectedLensType.additionalCost ?? 0)], ['Preparation time', selectedLensType.preparationDays ? `${selectedLensType.preparationDays} days` : 'Not set'], ['Display order', String(selectedLensType.displayOrder)]].map(([label, value]) => <div key={label} className="rounded-xl bg-[var(--bg-primary)] p-4"><dt className="text-xs text-[var(--text-secondary)]">{label}</dt><dd className="mt-1 font-semibold text-[var(--text-primary)]">{value}</dd></div>)}
                    </dl>
                    <div className="mt-6 flex flex-wrap gap-2">
                      <Button type="button" variant="secondary" onClick={() => openEdit(selectedLensType)}><Pencil className="mr-2 h-4 w-4" />Edit</Button>
                      <Button type="button" variant="ghost" onClick={() => setLensTypeView('CHILDREN')}><Layers3 className="mr-2 h-4 w-4" />Manage Child Types ({selectedChildTypes.length})</Button>
                      <Button type="button" variant="ghost" disabled={saving} onClick={() => void toggleAvailability(selectedLensType)}>{selectedLensType.available ? 'Deactivate' : 'Activate'}</Button>
                      <Button type="button" variant="ghost" className="text-red-600 dark:text-red-300" disabled={deletingId === selectedLensType.id} onClick={() => void deleteOption(selectedLensType)}><Trash2 className="mr-2 h-4 w-4" />Delete</Button>
                    </div>
                  </section> : <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 shadow-sm sm:p-7">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div><p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--brand-green-dark)]">{selectedLensCategory?.name ?? 'Lens category'} / {selectedLensType.name}</p><h2 className="mt-2 text-2xl font-semibold text-[var(--text-primary)]">Child Types</h2><p className="mt-1 text-sm text-[var(--text-secondary)]">Manage only the child types belonging to {selectedLensType.name}.</p></div>
                      <Button type="button" onClick={() => openCreate('MODEL', selectedLensType.code)}><Plus className="mr-2 h-4 w-4" />Add Child Type</Button>
                    </div>
                    <div className="mt-5 divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)]">
                      {selectedChildTypes.map((child) => <div key={child.id} className="border-b border-[var(--border-subtle)] p-4 last:border-0">
                        <div className="flex flex-wrap items-center gap-3">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--brand-green)]/10 text-[var(--brand-green-dark)]"><Layers3 className="h-4 w-4" /></span>
                          <button type="button" aria-expanded={selectedChildTypeId === child.id} onClick={() => setSelectedChildTypeId((current) => current === child.id ? '' : child.id)} className="min-w-0 flex-1 text-left">
                            <span className="block truncate font-semibold text-[var(--text-primary)]">{child.name}</span>
                            <span className="mt-1 block text-xs text-[var(--text-secondary)]">{child.code} · {formatINR(child.additionalCost ?? 0)} · {child.preparationDays ? `${child.preparationDays} days` : 'No preparation time'}</span>
                          </button>
                          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${child.available ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-200' : 'bg-slate-500/10 text-[var(--text-secondary)]'}`}>{child.available ? 'Active' : 'Inactive'}</span>
                          <Button type="button" variant="secondary" className="px-3 py-2 text-xs" onClick={() => openEdit(child)}><Pencil className="mr-1.5 h-3.5 w-3.5" />Edit</Button>
                          <Button type="button" variant="ghost" className="px-3 py-2 text-xs" disabled={saving} onClick={() => void toggleAvailability(child)}>{child.available ? 'Deactivate' : 'Activate'}</Button>
                          <Button type="button" variant="ghost" className="px-3 py-2 text-red-600 dark:text-red-300" aria-label={`Delete ${child.name}`} disabled={deletingId === child.id} onClick={() => void deleteOption(child)}><Trash2 className="h-4 w-4" /></Button>
                        </div>
                        {selectedChildTypeId === child.id ? <div className="mt-4 grid gap-3 rounded-xl bg-[var(--bg-primary)] p-4 sm:grid-cols-2 lg:grid-cols-4">
                          <p className="text-sm leading-6 text-[var(--text-secondary)] sm:col-span-2 lg:col-span-4">{child.benefits}</p>
                          {[['Additional price', formatINR(child.additionalCost ?? 0)], ['Preparation time', child.preparationDays ? `${child.preparationDays} days` : 'Not set'], ['Display order', String(child.displayOrder)], ['Parent lens type', selectedLensType.name]].map(([label, value]) => <div key={label}><p className="text-xs text-[var(--text-secondary)]">{label}</p><p className="mt-1 text-sm font-semibold text-[var(--text-primary)]">{value}</p></div>)}
                        </div> : null}
                      </div>)}
                      {!selectedChildTypes.length ? <p className="p-6 text-sm text-[var(--text-secondary)]">No child types configured for {selectedLensType.name}.</p> : null}
                    </div>
                  </section>}
                </div> : null}
              </div>
            </details>;
          })}
          {!lensCategoryGroups.length ? <div className="rounded-3xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-card)] p-10 text-center"><p className="font-semibold text-[var(--text-primary)]">Create a main category first</p><p className="mt-2 text-sm text-[var(--text-secondary)]">Lens types must belong to a main category.</p></div> : null}
          {lensCategoryGroups.length && !lensCategoryGroups.some(shouldShowLensCategory) ? <div className="rounded-3xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-card)] p-8 text-center text-sm text-[var(--text-secondary)]">No lens types match these filters.</div> : null}
        </div> : null}
        {!loading && (category === 'COATING' || category === 'MATERIAL') ? <div className="mt-5">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div><p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--brand-green-dark)]">Independent options</p><h2 className="mt-1 text-xl font-semibold text-[var(--text-primary)]">{category === 'COATING' ? 'Optional coatings' : 'Lens materials'}</h2><p className="mt-1 text-sm text-[var(--text-secondary)]">{category === 'COATING' ? 'Manage add-on treatments and their applicability.' : 'Manage lens material choices and their applicability.'}</p></div>
            <span className="text-xs text-[var(--text-secondary)]">{visibleOptions.length} shown · {sectionCounts[category]} total</span>
          </div>
          {visibleOptions.length ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{visibleOptions.map(renderOptionCard)}</div> : <div className="rounded-3xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-card)] p-10 text-center">
            <Sparkles className="mx-auto h-8 w-8 text-[var(--brand-green-dark)]" /><p className="mt-3 font-semibold text-[var(--text-primary)]">{sectionCounts[category] ? 'No options match these filters' : `No ${category === 'COATING' ? 'coatings' : 'materials'} configured`}</p><p className="mt-2 text-sm text-[var(--text-secondary)]">Use the button above to create a database-backed option.</p>
          </div>}
        </div> : null}
      </section>
    </div>
    {modalOption !== undefined ? <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/60 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving && !uploadingImage) setModalOption(undefined); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="lens-option-modal-title" className="my-auto max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-[28px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-2xl sm:p-8">
        <div className="flex items-start justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[0.25em] text-[var(--brand-green-dark)]">Lens catalogue</p><h2 id="lens-option-modal-title" className="mt-2 text-2xl font-semibold">{modalOption ? draft.category === 'MODEL' ? 'Edit child category' : 'Edit lens option' : draft.category === 'TYPE' ? 'Create lens type' : draft.category === 'MODEL' ? 'Create child category' : draft.category === 'COATING' ? 'Create coating' : 'Create lens material'}</h2></div><button type="button" aria-label="Close dialog" disabled={saving || uploadingImage} onClick={() => setModalOption(undefined)} className="rounded-full p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-primary)]"><X className="h-5 w-5" /></button></div>
        <form className="mt-6 space-y-4" noValidate onSubmit={(event) => void saveOption(event)}>
          <div className="grid gap-4 sm:grid-cols-2">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--brand-green-dark)] sm:col-span-2">Identity and hierarchy</p>
            <label className="text-sm font-medium">{draft.category === 'TYPE' ? 'Lens type name' : draft.category === 'MODEL' ? 'Child type name' : draft.category === 'COATING' ? 'Coating name' : 'Material name'}<input required maxLength={120} value={draft.name} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} className={fieldClass} /></label>
            <label className="text-sm font-medium">Unique code<input required maxLength={64} pattern="[A-Z0-9_]{2,64}" value={draft.code} onChange={(event) => setDraft((current) => ({ ...current, code: event.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '_') }))} className={fieldClass} /></label>
            {!modalOption ? <label className="text-sm font-medium">Configuration type<select value={draft.category} onChange={(event) => setDraft((current) => ({ ...current, category: event.target.value as LensOptionCategory, parentCode: '', lensCategoryId: '', applicableTo: [] }))} className={fieldClass}><option value="TYPE">Lens type</option><option value="COATING">Optional coating</option><option value="MATERIAL">Lens material</option></select></label> : null}
            {draft.category === 'TYPE' ? <label className="text-sm font-medium">Main category<select required value={draft.lensCategoryId} onChange={(event) => setDraft((current) => ({ ...current, lensCategoryId: event.target.value }))} className={fieldClass}><option value="">Select a category</option>{lensCategories.map((item) => <option key={item.id} value={item.id}>{item.name}{item.active ? '' : ' (inactive)'}</option>)}</select></label> : null}
            {draft.category === 'MODEL' ? <label className="text-sm font-medium">Main category<select required value={draft.lensCategoryId} onChange={(event) => setDraft((current) => ({ ...current, lensCategoryId: event.target.value, parentCode: '' }))} className={fieldClass}><option value="">Select a main category</option>{lensCategories.map((item) => <option key={item.id} value={item.id}>{item.name}{item.active ? '' : ' (inactive)'}</option>)}</select></label> : null}
            {draft.category === 'TYPE' && draft.lensCategoryId && !modalOption ? <label className="text-sm font-medium">Configured types in this category<select value="" onChange={(event) => {
              const existing = typesForDraft.find((option) => option.code === event.target.value);
              if (existing) openEdit(existing);
            }} className={fieldClass}><option value="">Select a type to edit</option>{typesForDraft.map((option) => <option key={option.code} value={option.code}>{option.name}{option.available ? '' : ' (inactive)'}</option>)}</select><span className="mt-1 block text-xs font-normal text-[var(--text-secondary)]">These options are loaded from the database. Choose one to edit it, or create a different type below.</span></label> : null}
            {draft.category === 'MODEL' ? <label className="text-sm font-medium">Parent lens type<select required value={draft.parentCode} onChange={(event) => setDraft((current) => ({ ...current, parentCode: event.target.value }))} className={fieldClass}><option value="">Select a lens type</option>{typesForDraft.map((option) => <option key={option.code} value={option.code}>{option.name}{option.available ? '' : ' (inactive)'}</option>)}</select></label> : null}
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--brand-green-dark)] sm:col-span-2">Pricing and preparation</p>
            <label className="text-sm font-medium">Additional price (INR)<input required type="number" min="0" step="0.01" value={draft.additionalCost} onChange={(event) => setDraft((current) => ({ ...current, additionalCost: event.target.value }))} className={fieldClass} /></label>
            <label className="text-sm font-medium">Display order<input required type="number" min="0" max="10000" step="1" value={draft.displayOrder} onChange={(event) => setDraft((current) => ({ ...current, displayOrder: event.target.value }))} className={fieldClass} /></label>
            <label className="text-sm font-medium">Preparation time in days (optional)<input type="number" min="1" max="365" step="1" value={draft.preparationDays} onChange={(event) => setDraft((current) => ({ ...current, preparationDays: event.target.value }))} className={fieldClass} /></label>
          </div>
          <AdminLensImageUpload
            imageUrl={draft.imageUrl}
            disabled={saving}
            onChange={(imageUrl) => setDraft((current) => ({ ...current, imageUrl }))}
            onUpload={uploadLensOptionImage}
            onUploadingChange={setUploadingImage}
          />
          {draft.category === 'COATING' || draft.category === 'MATERIAL' ? <fieldset className="rounded-xl border border-[var(--border-subtle)] p-4">
            <legend className="px-2 text-sm font-semibold">Applicable categories and lens types</legend>
            <div className="space-y-4">
              {lensCategories.map((lensCategory) => {
                const types = options.filter((option) => option.category === 'TYPE' && option.lensCategoryId === lensCategory.id);
                const allTypes = draft.applicableTo.some((item) => item.lensCategoryId === lensCategory.id && item.lensTypeCode === null);
                return <div key={lensCategory.id} className="rounded-lg bg-[var(--bg-primary)] p-3">
                  <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={allTypes} onChange={(event) => setDraft((current) => ({
                    ...current,
                    applicableTo: [
                      ...current.applicableTo.filter((item) => item.lensCategoryId !== lensCategory.id),
                      ...(event.target.checked ? [{ lensCategoryId: lensCategory.id, lensTypeCode: null }] : []),
                    ],
                  }))} />{lensCategory.name} · all types</label>
                  {!allTypes ? <div className="mt-2 grid gap-2 pl-6 sm:grid-cols-2">{types.map((type) => <label key={type.code} className="flex items-center gap-2 text-xs text-[var(--text-secondary)]"><input type="checkbox" checked={draft.applicableTo.some((item) => item.lensCategoryId === lensCategory.id && item.lensTypeCode === type.code)} onChange={(event) => setDraft((current) => ({
                    ...current,
                    applicableTo: event.target.checked
                      ? [...current.applicableTo, { lensCategoryId: lensCategory.id, lensTypeCode: type.code }]
                      : current.applicableTo.filter((item) => !(item.lensCategoryId === lensCategory.id && item.lensTypeCode === type.code)),
                  }))} />{type.name}</label>)}</div> : null}
                </div>;
              })}
            </div>
          </fieldset> : null}
          <label className="block text-sm font-medium">Description<textarea required maxLength={1000} rows={3} value={draft.benefits} onChange={(event) => setDraft((current) => ({ ...current, benefits: event.target.value }))} className={fieldClass} /></label>
          <label className="flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4 text-sm font-medium"><input type="checkbox" checked={draft.available} onChange={(event) => setDraft((current) => ({ ...current, available: event.target.checked }))} className="h-4 w-4 accent-[#7CBF00]" />Active for customer selection</label>
          {formError ? <p role="alert" className="rounded-xl border border-red-300/30 bg-red-400/10 p-3 text-sm text-red-200">{formError}</p> : null}
          <div className="flex flex-wrap justify-end gap-3 pt-2"><Button type="button" variant="ghost" disabled={saving || uploadingImage} onClick={() => setModalOption(undefined)}>Cancel</Button><Button type="submit" disabled={saving || uploadingImage}>{saving ? 'Saving...' : uploadingImage ? 'Uploading image...' : modalOption ? 'Save changes' : 'Create option'}</Button></div>
        </form>
      </section>
    </div> : null}
  </DashboardShell>;
}
