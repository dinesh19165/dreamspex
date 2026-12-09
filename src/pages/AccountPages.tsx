import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, Bell, CheckCircle, Gift, Heart, LockKeyhole, Mail, MapPin, MessageCircle, Package, Pencil, RefreshCw, RotateCcw, ShieldCheck, UserRound, WalletCards } from 'lucide-react';
import { Link } from 'react-router-dom';
import Navbar from '../components/layout/Navbar';
import Footer from '../components/layout/Footer';
import SectionTitle from '../components/ui/SectionTitle';
import Button from '../components/ui/Button';
import { useShop } from '../context/ShopContext';
import { formatINR } from '../utils/currency';
import { useAuth } from '../context/useAuth';
import { profileService, type CustomerProfile, type CustomerProfileUpdate, ProfileApiError } from '../services/profileService';
import { addressService, type CustomerAddress, type CustomerAddressRequest, AddressApiError } from '../services/addressService';
import { orderService, type OrderResponse, OrderApiError } from '../services/orderService';
import { membershipService, type MembershipDashboard } from '../services/membershipService';
import { isValidCoordinates } from '../utils/deliveryNavigation';
import {
  formatPhoneInput,
  phoneCountries,
  phoneInputFromSavedAddress,
  phoneInputFromSavedPhone,
  resolveCountryCode,
} from '../utils/customerAddressPhone';
import {
  getOrderItemReturnAction,
  returnService,
  ReturnApiError,
  type CustomerReturn,
  type ReturnEligibility,
} from '../services/returnService';
import { loyaltyService, type LoyaltyDashboard, type Wallet } from '../services/loyaltyService';
import OrderReviewSection from '../components/reviews/OrderReviewSection';
import { isOrderFulfilled } from '../utils/orderWorkflow';
import {
  matchesCustomerOrderFilter,
  orderStatusPresentation,
  paymentStatusPresentation,
  shortenedOrderNumber,
  type BadgeTone,
  type CustomerOrderFilter,
} from '../utils/customerOrders';

function AccountShell({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-[var(--bg-primary)] text-[var(--text-primary)]"><Navbar /><main className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">{children}</main><Footer /></div>;
}

function EmptyState({ icon: Icon, title, copy, to, action }: { icon: typeof Package; title: string; copy: string; to: string; action: string }) {
  return <div className="mt-8 rounded-[24px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-10 text-center backdrop-blur-xl"><Icon className="mx-auto h-10 w-10 text-cyan-300" /><h2 className="mt-5 text-xl font-semibold text-[var(--text-primary)]">{title}</h2><p className="mx-auto mt-3 max-w-md text-sm leading-7 text-[var(--text-secondary)]">{copy}</p><Link to={to} className="mt-6 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-cyan-400 to-blue-600 px-5 py-3 text-sm font-semibold text-[var(--text-primary)]">{action}<ArrowRight className="h-4 w-4" /></Link></div>;
}

function OrderStatusBadge({ label, tone }: { label: string; tone: BadgeTone }) {
  const toneClass = {
    green: 'bg-emerald-500/10 text-emerald-700 ring-emerald-600/20 dark:text-emerald-300',
    orange: 'bg-amber-500/10 text-amber-700 ring-amber-600/20 dark:text-amber-300',
    red: 'bg-rose-500/10 text-rose-700 ring-rose-600/20 dark:text-rose-300',
    blue: 'bg-sky-500/10 text-sky-700 ring-sky-600/20 dark:text-sky-300',
    grey: 'bg-slate-500/10 text-slate-600 ring-slate-600/20 dark:text-slate-300',
  }[tone];

  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${toneClass}`}>{label}</span>;
}

export function DashboardPage() {
  const { wishlist, cart } = useShop();
  const { user } = useAuth();
  const [membership, setMembership] = useState<MembershipDashboard | null>(null);
  const [membershipError, setMembershipError] = useState('');
  const [loyalty, setLoyalty] = useState<LoyaltyDashboard | null>(null);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [rewardsError, setRewardsError] = useState('');
  useEffect(() => {
    let active = true;
    if (!user?.accessToken) {
      setMembership(null);
      return () => { active = false; };
    }
    membershipService.dashboard(user.accessToken)
      .then((value) => { if (active) setMembership(value); })
      .catch((reason: unknown) => {
        if (active) setMembershipError(reason instanceof Error ? reason.message : 'Unable to load membership information.');
      });
    return () => { active = false; };
  }, [user?.accessToken]);

  useEffect(() => {
    let active = true;
    if (!user?.accessToken) return () => { active = false; };
    Promise.all([loyaltyService.dashboard(user.accessToken), loyaltyService.wallet(user.accessToken)])
      .then(([loyaltySummary, walletSummary]) => {
        if (active) { setLoyalty(loyaltySummary); setWallet(walletSummary); setRewardsError(''); }
      })
      .catch((reason: unknown) => { if (active) { setLoyalty(null); setWallet(null); setRewardsError(reason instanceof Error ? reason.message : 'Unable to load rewards summary.'); } });
    return () => { active = false; };
  }, [user?.accessToken]);

  const currentMembership = membership?.current;
  const date = (value: string | null | undefined) => value
    ? new Date(value).toLocaleDateString('en-IN', { dateStyle: 'medium' })
    : 'Not available';

  return <AccountShell><SectionTitle eyebrow="My account" title="Welcome back" description="Your eyewear journey, membership benefits, and account details in one place." />
    <div className="mt-10 grid gap-6 lg:grid-cols-[1.15fr_.85fr]">
      <section className="rounded-[28px] border border-cyan-400/30 bg-cyan-400/10 p-8">
        <div className="flex items-start justify-between gap-4"><div><p className="text-sm uppercase tracking-[0.3em] text-cyan-300">Account summary</p><h2 className="mt-3 text-3xl font-semibold text-[var(--text-primary)]">Your private eyewear edit</h2><p className="mt-3 text-sm leading-7 text-[var(--text-secondary)]">Manage your orders, wishlist, wallet, and preferences from here.</p></div><UserRound className="h-8 w-8 text-cyan-300" /></div>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4"><p className="text-xs text-[var(--text-secondary)]">Membership</p><p className="mt-2 font-semibold text-[var(--text-primary)]">{currentMembership ? `${currentMembership.planName} · ${currentMembership.status}` : 'No membership'}</p></div>
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4"><p className="text-xs text-[var(--text-secondary)]">Wallet balance</p><p className="mt-2 font-semibold text-[var(--text-primary)]">{formatINR(wallet?.balance ?? 0)}</p></div>
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4"><p className="text-xs text-[var(--text-secondary)]">Loyalty points</p><p className="mt-2 font-semibold text-[var(--text-primary)]">{loyalty?.availablePoints.toLocaleString('en-IN') ?? '—'} available</p></div>
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4"><p className="text-xs text-[var(--text-secondary)]">Wishlist</p><p className="mt-2 font-semibold text-[var(--text-primary)]">{wishlist.length} saved</p></div>
        </div>
      </section>
      <aside className="rounded-[28px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-8 backdrop-blur-xl"><p className="text-sm uppercase tracking-[0.3em] text-cyan-300">Quick actions</p><div className="mt-5 grid gap-3">
        <Link to="/orders" className="flex items-center justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4 text-sm font-semibold text-[var(--text-primary)] transition hover:border-cyan-400/40"><span className="flex items-center gap-3"><Package className="h-5 w-5 text-cyan-300" /> Orders</span><ArrowRight className="h-4 w-4 text-[var(--text-secondary)]" /></Link>
        <Link to="/wallet" className="flex items-center justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4 text-sm font-semibold text-[var(--text-primary)] transition hover:border-cyan-400/40"><span className="flex items-center gap-3"><WalletCards className="h-5 w-5 text-cyan-300" /> Wallet</span><ArrowRight className="h-4 w-4 text-[var(--text-secondary)]" /></Link>
        <Link to="/loyalty" className="flex items-center justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4 text-sm font-semibold text-[var(--text-primary)] transition hover:border-cyan-400/40"><span className="flex items-center gap-3"><CheckCircle className="h-5 w-5 text-cyan-300" /> Loyalty & Rewards</span><ArrowRight className="h-4 w-4 text-[var(--text-secondary)]" /></Link>
        <Link to="/referral" className="flex items-center justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4 text-sm font-semibold text-[var(--text-primary)] transition hover:border-cyan-400/40"><span className="flex items-center gap-3"><Gift className="h-5 w-5 text-cyan-300" /> Refer & Earn</span><ArrowRight className="h-4 w-4 text-[var(--text-secondary)]" /></Link>
        <Link to="/wishlist" className="flex items-center justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4 text-sm font-semibold text-[var(--text-primary)] transition hover:border-cyan-400/40"><span className="flex items-center gap-3"><Heart className="h-5 w-5 text-cyan-300" /> Wishlist ({wishlist.length})</span><ArrowRight className="h-4 w-4 text-[var(--text-secondary)]" /></Link>
      </div></aside>
    </div>
    {rewardsError ? <p className="mt-4 text-sm text-rose-300" role="alert">{rewardsError}</p> : null}
    <section className="mt-8 rounded-[28px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-8">
      <div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[0.25em] text-cyan-300">Membership</p><h2 className="mt-2 text-xl font-semibold">{currentMembership ? `${currentMembership.planName} · ${currentMembership.status}` : 'No current membership'}</h2></div><Link to={currentMembership && currentMembership.status !== 'ACTIVE' ? `/membership/checkout?plan=${encodeURIComponent(currentMembership.planId)}` : '/membership'} className="rounded-full bg-[#7CBF00] px-5 py-2.5 text-sm font-semibold text-[var(--text-primary)]">{currentMembership?.status === 'ACTIVE' ? 'View plans' : 'Explore plans'}</Link></div>
      {membershipError ? <p className="mt-4 text-sm text-red-600" role="alert">{membershipError}</p> : null}
      {currentMembership ? <div className="mt-5 grid gap-3 sm:grid-cols-3"><p className="rounded-xl bg-[var(--bg-primary)] p-4 text-sm text-[var(--text-secondary)]">Purchase date <strong className="mt-1 block text-[var(--text-primary)]">{date(currentMembership.purchasedAt)}</strong></p><p className="rounded-xl bg-[var(--bg-primary)] p-4 text-sm text-[var(--text-secondary)]">Expiry date <strong className="mt-1 block text-[var(--text-primary)]">{date(currentMembership.expiresAt)}</strong></p><p className="rounded-xl bg-[var(--bg-primary)] p-4 text-sm text-[var(--text-secondary)]">Benefits <strong className="mt-1 block text-[var(--text-primary)]">{currentMembership.benefits.length ? currentMembership.benefits.join(', ') : 'Not configured'}</strong></p></div> : null}
      {membership?.paymentHistory.length ? <div className="mt-6"><h3 className="font-semibold">Membership payments</h3><div className="mt-3 divide-y divide-[var(--border-subtle)]">{membership.paymentHistory.map((payment) => <div key={payment.id} className="flex flex-wrap justify-between gap-2 py-3 text-sm"><span>{payment.planName} · {payment.status} · {date(payment.createdAt)}</span><strong>{formatINR(payment.amount)}</strong></div>)}</div></div> : null}
    </section>
    <div className="mt-8 rounded-[28px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-8"><div className="flex items-center justify-between"><h2 className="text-xl font-semibold text-[var(--text-primary)]">Recent orders</h2><Link to="/orders" className="text-sm font-semibold text-cyan-300">View all</Link></div><p className="mt-6 text-sm text-[var(--text-secondary)]">{cart.length ? 'Your current bag is ready for checkout.' : 'Your recent orders will appear here after your first purchase.'}</p></div>
  </AccountShell>;
}

export function OrdersPage() {
  const { user, refreshSession } = useAuth();
  const [orders, setOrders] = useState<OrderResponse[]>([]);
  const [returns, setReturns] = useState<CustomerReturn[]>([]);
  const [returnEligibility, setReturnEligibility] = useState<Record<string, ReturnEligibility | null>>({});
  const [filter, setFilter] = useState<CustomerOrderFilter>('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const loadOrders = useCallback(async () => {
    if (!user?.accessToken) {
      setLoading(false);
      setError('Your session has expired. Please sign in again.');
      return;
    }
    setLoading(true);
    setError('');
    const loadForToken = async (accessToken: string) => {
      const [nextOrders, nextReturns] = await Promise.all([
        orderService.list(accessToken),
        returnService.list(accessToken),
      ]);
      const fulfilledOrders = nextOrders.filter((order) =>
        isOrderFulfilled(order.status, order.fulfillmentType) && order.paymentStatus === 'PAID');
      const results = await Promise.all(fulfilledOrders.map(async (order) => {
        try {
          return { orderId: order.id, eligibility: await returnService.eligibility(accessToken, order.id) };
        } catch (reason) {
          return { orderId: order.id, error: reason };
        }
      }));
      const unauthorized = results.find((result) =>
        'error' in result && result.error instanceof ReturnApiError && result.error.status === 401);
      if (unauthorized && 'error' in unauthorized) throw unauthorized.error;

      const nextEligibility: Record<string, ReturnEligibility | null> = {};
      results.forEach((result) => {
        nextEligibility[result.orderId] = 'eligibility' in result ? result.eligibility ?? null : null;
      });
      setOrders(nextOrders);
      setReturns(nextReturns);
      setReturnEligibility(nextEligibility);
    };
    try {
      let accessToken = user.accessToken;
      try {
        await loadForToken(accessToken);
      } catch (reason) {
        const unauthorized = (reason instanceof OrderApiError || reason instanceof ReturnApiError)
          && reason.status === 401;
        if (!unauthorized || !(await refreshSession())) throw reason;
        const stored = JSON.parse(window.localStorage.getItem('dream-spex-auth-session') ?? '{}') as { accessToken?: string };
        accessToken = stored.accessToken ?? accessToken;
        await loadForToken(accessToken);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load your orders.');
    } finally {
      setLoading(false);
    }
  }, [refreshSession, user?.accessToken]);

  useEffect(() => { void loadOrders(); }, [loadOrders]);

  const visibleOrders = useMemo(
    () => orders.filter((order) => matchesCustomerOrderFilter(order, filter, now)),
    [filter, now, orders],
  );
  const filters: Array<{ value: CustomerOrderFilter; label: string }> = [
    { value: 'ALL', label: 'All' },
    { value: 'ACTIVE', label: 'Active' },
    { value: 'DELIVERED', label: 'Delivered' },
    { value: 'CANCELLED', label: 'Cancelled' },
  ];

  return <AccountShell>
    <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[var(--brand-green-dark)]">Your account</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-4xl">My Orders</h1>
        <p className="mt-2 text-sm leading-6 text-[var(--text-secondary)]">Track your purchases and order updates.</p>
      </div>
      <Link to="/returns" className="inline-flex min-h-11 w-fit items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-2.5 text-sm font-semibold text-[var(--text-primary)] shadow-sm transition hover:border-[var(--brand-green)]/50">
        <RotateCcw className="h-4 w-4 text-[var(--brand-green-dark)]" />My Returns &amp; Refunds
      </Link>
    </div>

    {orders.length > 0 ? <nav aria-label="Filter orders" className="mt-8 flex flex-wrap gap-2 border-b border-[var(--border-subtle)] pb-4">
      {filters.map((item) => <button
        key={item.value}
        type="button"
        aria-pressed={filter === item.value}
        onClick={() => setFilter(item.value)}
        className={`min-h-10 rounded-full px-4 text-sm font-semibold transition ${filter === item.value
          ? 'bg-[var(--brand-green)] text-[#13210d]'
          : 'border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}`}
      >{item.label}</button>)}
    </nav> : null}

    {loading ? <p className="mt-8 text-sm text-[var(--text-secondary)]">Loading your orders...</p>
      : error ? <div className="mt-8 rounded-[24px] border border-red-400/30 bg-red-400/10 p-8 text-center"><p className="text-sm text-red-700 dark:text-red-200" role="alert">{error}</p><Button type="button" variant="ghost" className="mt-5" onClick={() => void loadOrders()}><RefreshCw className="mr-2 h-4 w-4" />Retry</Button></div>
        : orders.length === 0 ? <div className="mt-8 rounded-[28px] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-5 py-12 text-center shadow-sm sm:px-10">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--brand-green)]/10 text-[var(--brand-green-dark)]"><Package className="h-8 w-8" /></div>
          <h2 className="mt-5 text-xl font-semibold text-[var(--text-primary)]">No orders yet</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[var(--text-secondary)]">Explore our collection and find your perfect frames.</p>
          <Link to="/shop" className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--brand-green)] px-5 py-3 text-sm font-semibold text-[#13210d] transition hover:brightness-95">Shop Now<ArrowRight className="h-4 w-4" /></Link>
        </div>
          : visibleOrders.length === 0 ? <p className="mt-8 rounded-2xl border border-dashed border-[var(--border-subtle)] p-8 text-center text-sm text-[var(--text-secondary)]">No orders in this category.</p>
            : <div className="mt-6 grid gap-4 lg:gap-5">{visibleOrders.map((order) => {
              const orderReturns = returns.filter((entry) => entry.orderId === order.id);
              const eligibility = returnEligibility[order.id] ?? null;
              const itemCount = order.items.reduce((total, item) => total + item.quantity, 0);
              const payment = paymentStatusPresentation(order.paymentStatus);
              const orderState = orderStatusPresentation(order.status);
              const firstItem = order.items[0];
              const date = new Date(order.createdAt);
              const paymentDeadline = order.paymentExpiresAt ? Date.parse(order.paymentExpiresAt) : Number.NaN;
              const pendingPayment = order.status === 'PENDING_PAYMENT' && order.paymentStatus !== 'PAID';
              return <article key={order.id} className="rounded-[24px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 shadow-sm transition hover:border-[var(--brand-green)]/35 hover:shadow-md sm:p-5 lg:p-6">
                <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--text-secondary)]" title={order.orderNumber}>Order {shortenedOrderNumber(order.orderNumber)}</p>
                    <p className="mt-1.5 text-sm text-[var(--text-secondary)]">{Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleDateString('en-IN', { dateStyle: 'medium' })}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-secondary)]">Total</p>
                    <p className="mt-0.5 text-lg font-bold tracking-tight text-[var(--text-primary)] sm:text-xl">{formatINR(order.total)}</p>
                  </div>
                </div>

                <div className="flex min-w-0 items-center gap-3 py-4">
                  <div className="flex h-[4.5rem] w-[4.5rem] shrink-0 items-center justify-center rounded-2xl bg-[var(--bg-primary)] text-[var(--brand-green-dark)] ring-1 ring-inset ring-[var(--border-subtle)]" aria-hidden="true"><Package className="h-7 w-7" /></div>
                  <div className="min-w-0">
                    <p className="line-clamp-2 text-sm font-semibold leading-5 text-[var(--text-primary)]">{firstItem?.productName ?? 'Order items'}</p>
                    {itemCount > 0 ? <p className="mt-1 text-xs text-[var(--text-secondary)]">{itemCount} item{itemCount === 1 ? '' : 's'}{order.items.length > 1 ? ` · ${order.items.length} products` : ''}</p> : null}
                    {order.items.length > 1 ? <p className="mt-1 truncate text-xs text-[var(--text-secondary)]">{order.items.slice(1).map((item) => item.productName).join(', ')}</p> : null}
                  </div>
                </div>

                <div className="flex flex-col gap-4 border-t border-[var(--border-subtle)] pt-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap gap-2">
                    <div className="flex items-center gap-2 rounded-full bg-[var(--bg-primary)] px-3 py-1.5 text-xs">
                      <span className="text-[var(--text-secondary)]">Payment</span><OrderStatusBadge label={payment.label} tone={payment.tone} />
                    </div>
                    <div className="flex items-center gap-2 rounded-full bg-[var(--bg-primary)] px-3 py-1.5 text-xs">
                      <span className="text-[var(--text-secondary)]">Order</span><OrderStatusBadge label={orderState.label} tone={orderState.tone} />
                    </div>
                  </div>
                  <Link to={`/orders/${encodeURIComponent(order.id)}`} className="inline-flex min-h-10 items-center justify-center gap-2 self-start rounded-full border border-[var(--border-subtle)] px-4 py-2 text-sm font-semibold text-[var(--text-primary)] transition hover:border-[var(--brand-green)]/50 sm:self-auto">
                    View details &amp; track<ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
                {pendingPayment && Number.isFinite(paymentDeadline) ? <p className="mt-3 rounded-xl bg-[var(--brand-green)]/10 px-3 py-2 text-xs font-medium text-[var(--brand-green-dark)]">
                  {paymentDeadline <= now ? 'Payment deadline passed. This order is awaiting expiry.' : 'Complete payment by '}
                  {paymentDeadline > now ? new Date(paymentDeadline).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : null}
                </p> : null}

                {orderReturns.map((entry) => <div key={entry.id} className="mt-4 rounded-xl bg-[var(--bg-primary)] p-4 text-sm"><p className="font-semibold">Return {entry.requestNumber} · {entry.status.replaceAll('_', ' ')}</p>{entry.refunds.map((refund, index) => <p key={`${refund.createdAt}-${index}`} className="mt-2 text-[var(--text-secondary)]">Refund {formatINR(refund.amount)} · {refund.status.replaceAll('_', ' ')} · Razorpay reference: {refund.providerRefundId ?? 'Pending'}</p>)}</div>)}
                {isOrderFulfilled(order.status, order.fulfillmentType) && order.paymentStatus === 'PAID' ? <div className="mt-4 space-y-3">{order.items.map((item) => {
                  const action = getOrderItemReturnAction(eligibility, orderReturns, item.id);
                  return <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[var(--bg-primary)] p-4 text-sm">
                    <div><p className="font-medium">{item.productName} · Qty {item.quantity}</p>{action.statusLabel ? <p className="mt-1 text-xs text-[var(--text-secondary)]">{action.statusLabel}</p> : null}</div>
                    {action.canRequest ? <Link to={`/returns/new?orderId=${encodeURIComponent(order.id)}`} className="inline-flex items-center gap-2 rounded-full bg-[var(--brand-green)] px-4 py-2.5 text-sm font-semibold text-[#101810]"><RotateCcw className="h-4 w-4" />Return / Replace{action.remainingQuantity < item.quantity ? ` · ${action.remainingQuantity} remaining` : ''}</Link> : null}
                  </div>;
                })}</div> : null}
                {isOrderFulfilled(order.status, order.fulfillmentType) ? <div className="mt-4"><OrderReviewSection orderId={order.id} orderStatus={order.status} /></div> : null}
              </article>;
            })}</div>}
  </AccountShell>;
}

export function WalletPage() {
  const { user } = useAuth();
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    if (!user?.accessToken) { setLoading(false); setError('Your session has expired.'); return () => { active = false; }; }
    loyaltyService.wallet(user.accessToken).then((value) => { if (active) setWallet(value); })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : 'Unable to load your wallet.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [user?.accessToken]);
  return <AccountShell><SectionTitle eyebrow="Wallet" title="Your Dream Spex wallet" description="View wallet credits earned through eligible referral rewards." />
    <div className="mt-10 grid gap-6 lg:grid-cols-[.8fr_1.2fr]">
      <section className="rounded-[28px] border border-cyan-400/30 bg-cyan-400/10 p-8"><WalletCards className="h-8 w-8 text-cyan-300" /><p className="mt-8 text-sm text-[var(--text-secondary)]">Current balance</p><p className="mt-2 text-5xl font-semibold text-[var(--text-primary)]">{loading ? '…' : formatINR(wallet?.balance ?? 0)}</p>
        <p className="mt-4 text-sm text-[var(--text-secondary)]">Total credited {formatINR(wallet?.totalCredited ?? 0)}</p>
      </section>
      <section className="rounded-[28px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-8"><h2 className="text-xl font-semibold text-[var(--text-primary)]">Transaction history</h2>
        {error ? <p className="mt-5 text-sm text-rose-300" role="alert">{error}</p> : loading ? <p className="mt-5 text-sm text-[var(--text-secondary)]">Loading wallet activity...</p>
          : wallet?.transactions.length ? <div className="mt-5 divide-y divide-[var(--border-subtle)]">{wallet.transactions.map((transaction, index) => <div key={`${transaction.createdAt}-${index}`} className="flex justify-between gap-4 py-4 text-sm">
            <div><p>{transaction.description}</p><p className="mt-1 text-xs text-[var(--text-secondary)]">{new Date(transaction.createdAt).toLocaleDateString('en-IN')}</p></div>
            <span className={transaction.amount >= 0 ? 'text-emerald-300' : 'text-rose-300'}>{formatINR(transaction.amount)}</span>
          </div>)}</div> : <p className="mt-6 text-sm text-[var(--text-secondary)]">No wallet transactions yet. Referral wallet rewards will appear here when a referral qualifies.</p>}
      </section>
    </div>
  </AccountShell>;
}

export function WishlistPage() {
  const { wishlist, removeFromWishlist, addToCart } = useShop();
  return <AccountShell><SectionTitle eyebrow="Wishlist" title="Saved pieces for later" description="Keep your favourite frames in one place and revisit them anytime." />{wishlist.length === 0 ? <EmptyState icon={Heart} title="Your wishlist is empty" copy="Explore the collection and save the frames that catch your eye." to="/shop" action="Browse frames" /> : <div className="mt-8 grid gap-6 lg:grid-cols-2">{wishlist.map((product) => <article key={product.id} className="rounded-[24px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 backdrop-blur-xl"><div className="flex gap-5"><img src={product.image} alt={product.name} className="h-28 w-28 rounded-2xl object-cover" /><div className="min-w-0 flex-1"><p className="text-xs uppercase tracking-[0.25em] text-cyan-300">{product.category}</p><h2 className="mt-2 text-xl font-semibold text-[var(--text-primary)]">{product.name}</h2><p className="mt-2 text-lg font-semibold text-[var(--text-primary)]">{formatINR(product.price)}</p></div></div><div className="mt-5 flex gap-3"><button type="button" onClick={() => { addToCart(product); removeFromWishlist(product.id); }} className="flex-1 rounded-full bg-gradient-to-r from-cyan-400 to-blue-600 px-4 py-3 text-sm font-semibold text-[var(--text-primary)]">Add to cart</button><button type="button" onClick={() => removeFromWishlist(product.id)} className="rounded-full border border-[var(--border-subtle)] px-4 py-3 text-sm font-semibold text-[var(--text-secondary)]">Remove</button></div></article>)}</div>}</AccountShell>;
}

export function AccountPage() {
  const { user, refreshSession } = useAuth();
  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [form, setForm] = useState<CustomerProfileUpdate>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [consentSaving, setConsentSaving] = useState(false);
  const [consentError, setConsentError] = useState('');
  const [consentNotice, setConsentNotice] = useState('');
  const [addresses, setAddresses] = useState<CustomerAddress[]>([]);
  const [addressesLoading, setAddressesLoading] = useState(true);
  const [addressSaving, setAddressSaving] = useState(false);
  const [addressError, setAddressError] = useState('');
  const [addressNotice, setAddressNotice] = useState('');
  const [editingAddressId, setEditingAddressId] = useState<string | null>(null);
  const [addressFormOpen, setAddressFormOpen] = useState(false);
  const [addressForm, setAddressForm] = useState<CustomerAddressRequest>(emptyAddress());
  const [phoneInput, setPhoneInput] = useState('');
  const [profilePhoneCountryCode, setProfilePhoneCountryCode] = useState('IN');
  const [profilePhoneInput, setProfilePhoneInput] = useState('');
  const [serviceNotifications, setServiceNotifications] = useState({
    orderUpdates: true,
    paymentNotifications: true,
    prescriptionStatus: true,
    securityAlerts: true,
    serviceMessages: true,
  });
  const [notificationError, setNotificationError] = useState('');

  const loadProfile = useCallback(async () => {
    if (!user?.accessToken) {
      setError('Your session has expired. Please sign in again.');
      setLoading(false);
      return;
    }
    try {
      let accessToken = user.accessToken;
      try {
        const nextProfile = await profileService.get(accessToken);
        setProfile(nextProfile);
        setFormFromProfile(nextProfile);
      } catch (reason) {
        if (!(reason instanceof ProfileApiError) || reason.status !== 401 || !(await refreshSession())) throw reason;
        const stored = JSON.parse(window.localStorage.getItem('dream-spex-auth-session') ?? '{}') as { accessToken?: string };
        accessToken = stored.accessToken ?? accessToken;
        const nextProfile = await profileService.get(accessToken);
        setProfile(nextProfile);
        setFormFromProfile(nextProfile);
      }
      setError('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load your profile.');
    } finally {
      setLoading(false);
    }
  }, [refreshSession, user?.accessToken]);

  const setFormFromProfile = (nextProfile: CustomerProfile) => {
    setForm({
      displayName: nextProfile.displayName,
      firstName: nextProfile.firstName ?? '',
      lastName: nextProfile.lastName ?? '',
      dateOfBirth: nextProfile.dateOfBirth ?? '',
      gender: nextProfile.gender ?? '',
      marketingOptIn: nextProfile.marketingOptIn,
    });
    const savedPhone = phoneInputFromSavedPhone(nextProfile.phone);
    setProfilePhoneCountryCode(savedPhone.countryCode);
    setProfilePhoneInput(savedPhone.phone);
  };

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    if (!profile) return;
    setServiceNotifications({
      orderUpdates: true,
      paymentNotifications: true,
      prescriptionStatus: true,
      securityAlerts: true,
      serviceMessages: true,
    });
    try {
      const saved = window.localStorage.getItem(`dream-spex-service-notifications:${profile.id}`);
      if (!saved) {
        setServiceNotifications({
          orderUpdates: true,
          paymentNotifications: true,
          prescriptionStatus: true,
          securityAlerts: true,
          serviceMessages: true,
        });
        setNotificationError('');
        return;
      }
      const parsed = JSON.parse(saved) as Partial<typeof serviceNotifications>;
      setServiceNotifications({
        orderUpdates: typeof parsed.orderUpdates === 'boolean' ? parsed.orderUpdates : true,
        paymentNotifications: typeof parsed.paymentNotifications === 'boolean' ? parsed.paymentNotifications : true,
        prescriptionStatus: typeof parsed.prescriptionStatus === 'boolean' ? parsed.prescriptionStatus : true,
        securityAlerts: typeof parsed.securityAlerts === 'boolean' ? parsed.securityAlerts : true,
        serviceMessages: typeof parsed.serviceMessages === 'boolean' ? parsed.serviceMessages : true,
      });
      setNotificationError('');
    } catch (reason) {
      setNotificationError(reason instanceof Error ? reason.message : "Unable to load this device's notification preferences.");
    }
  }, [profile]);

  const updateServiceNotification = (key: keyof typeof serviceNotifications, checked: boolean) => {
    if (!profile) return;
    const next = { ...serviceNotifications, [key]: checked };
    try {
      window.localStorage.setItem(`dream-spex-service-notifications:${profile.id}`, JSON.stringify(next));
      setServiceNotifications(next);
      setNotificationError('');
    } catch (reason) {
      setNotificationError(reason instanceof Error ? reason.message : "Unable to save this device's notification preferences.");
    }
  };

  const loadAddresses = useCallback(async () => {
    if (!user?.accessToken) {
      setAddressError('Your session has expired. Please sign in again.');
      setAddressesLoading(false);
      return;
    }
    try {
      let accessToken = user.accessToken;
      try {
        setAddresses(await addressService.list(accessToken));
      } catch (reason) {
        if (!(reason instanceof AddressApiError) || reason.status !== 401 || !(await refreshSession())) throw reason;
        const stored = JSON.parse(window.localStorage.getItem('dream-spex-auth-session') ?? '{}') as { accessToken?: string };
        accessToken = stored.accessToken ?? accessToken;
        setAddresses(await addressService.list(accessToken));
      }
      setAddressError('');
    } catch (reason) {
      setAddressError(reason instanceof Error ? reason.message : 'Unable to load your addresses.');
    } finally {
      setAddressesLoading(false);
    }
  }, [refreshSession, user?.accessToken]);

  useEffect(() => {
    void loadAddresses();
  }, [loadAddresses]);

  const updateField = (key: keyof CustomerProfileUpdate, value: string | boolean) => {
    setForm((current) => ({ ...current, [key]: value }));
    setSaved(false);
  };

  const updateWhatsappConsent = async (optedIn: boolean) => {
    if (!profile || !user?.accessToken) {
      setConsentError('Your session has expired. Please sign in again.');
      return;
    }
    const confirmation = optedIn
      ? 'Please confirm: you agree to receive promotional offers, discounts, and campaign messages from Dream Spex on WhatsApp. You can withdraw consent at any time.'
      : 'Withdraw your consent to receive WhatsApp marketing messages?';
    if (!window.confirm(confirmation)) return;

    setConsentSaving(true);
    setConsentError('');
    setConsentNotice('');
    try {
      let accessToken = user.accessToken;
      let nextProfile: CustomerProfile;
      try {
        nextProfile = await profileService.updateWhatsappMarketingConsent(accessToken, optedIn);
      } catch (reason) {
        if (!(reason instanceof ProfileApiError) || reason.status !== 401 || !(await refreshSession())) throw reason;
        const stored = JSON.parse(window.localStorage.getItem('dream-spex-auth-session') ?? '{}') as { accessToken?: string };
        accessToken = stored.accessToken ?? accessToken;
        nextProfile = await profileService.updateWhatsappMarketingConsent(accessToken, optedIn);
      }
      setProfile(nextProfile);
      setConsentNotice(optedIn ? 'WhatsApp marketing consent enabled.' : 'WhatsApp marketing consent withdrawn.');
      if ('BroadcastChannel' in window) {
        const channel = new BroadcastChannel('dream-spex-marketing-consent');
        channel.postMessage('consent-updated');
        channel.close();
      }
    } catch (reason) {
      setConsentError(reason instanceof Error ? reason.message : 'Unable to update WhatsApp marketing consent.');
    } finally {
      setConsentSaving(false);
    }
  };

  const updatePromotionalSmsConsent = async (optedIn: boolean) => {
    if (!profile || !user?.accessToken) {
      setConsentError('Your session has expired. Please sign in again.');
      return;
    }
    const confirmation = optedIn
      ? 'Please confirm: you agree to receive promotional SMS offers and campaign messages from Dream Spex. You can withdraw consent at any time.'
      : 'Withdraw your consent to receive promotional SMS messages?';
    if (!window.confirm(confirmation)) return;

    setConsentSaving(true);
    setConsentError('');
    setConsentNotice('');
    try {
      let accessToken = user.accessToken;
      let nextProfile: CustomerProfile;
      try {
        nextProfile = await profileService.updatePromotionalSmsConsent(accessToken, optedIn);
      } catch (reason) {
        if (!(reason instanceof ProfileApiError) || reason.status !== 401 || !(await refreshSession())) throw reason;
        const stored = JSON.parse(window.localStorage.getItem('dream-spex-auth-session') ?? '{}') as { accessToken?: string };
        accessToken = stored.accessToken ?? accessToken;
        nextProfile = await profileService.updatePromotionalSmsConsent(accessToken, optedIn);
      }
      setProfile(nextProfile);
      setConsentNotice(optedIn ? 'Promotional SMS consent enabled.' : 'Promotional SMS consent withdrawn.');
    } catch (reason) {
      setConsentError(reason instanceof Error ? reason.message : 'Unable to update promotional SMS consent.');
    } finally {
      setConsentSaving(false);
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form.displayName?.trim()) {
      setError('Display name is required.');
      return;
    }
    const rawPhone = profilePhoneInput.trim();
    const formattedPhone = rawPhone ? formatPhoneInput(rawPhone, profilePhoneCountryCode) : null;
    if (rawPhone && !formattedPhone) {
      setError('Enter a valid phone number for the selected country.');
      return;
    }
    if (!user?.accessToken) {
      setError('Your session has expired. Please sign in again.');
      return;
    }
    setSaving(true);
    setSaved(false);
    setError('');
    try {
      let accessToken = user.accessToken;
      let nextProfile: CustomerProfile;
      const payload: CustomerProfileUpdate = {
        ...form,
        dateOfBirth: form.dateOfBirth || undefined,
        ...(formattedPhone ? { phone: formattedPhone.phone } : {}),
      };
      try {
        nextProfile = await profileService.update(accessToken, payload);
      } catch (reason) {
        if (!(reason instanceof ProfileApiError) || reason.status !== 401 || !(await refreshSession())) throw reason;
        const stored = JSON.parse(window.localStorage.getItem('dream-spex-auth-session') ?? '{}') as { accessToken?: string };
        accessToken = stored.accessToken ?? accessToken;
        nextProfile = await profileService.update(accessToken, payload);
      }
      setProfile(nextProfile);
      setFormFromProfile(nextProfile);
      setSaved(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to save your profile.');
    } finally {
      setSaving(false);
    }
  };

  const updateAddressField = (key: Exclude<keyof CustomerAddressRequest, 'latitude' | 'longitude'>, value: string | boolean) => {
    setAddressForm((current) => ({ ...current, [key]: value }));
    setAddressNotice('');
  };

  const editAddress = (address: CustomerAddress) => {
    const savedPhone = phoneInputFromSavedAddress(address.phone, address.countryCode);
    setEditingAddressId(address.id);
    setAddressForm({
      label: address.label ?? '',
      recipientName: address.recipientName,
      phone: '',
      line1: address.line1,
      line2: address.line2 ?? '',
      city: address.city,
      state: address.state,
      postalCode: address.postalCode,
      countryCode: savedPhone.countryCode,
      defaultAddress: address.defaultAddress,
      latitude: address.latitude,
      longitude: address.longitude,
    });
    setPhoneInput(savedPhone.phone);
    setAddressError('');
    setAddressNotice('');
    setAddressFormOpen(true);
  };

  const setDefaultAddress = async (address: CustomerAddress) => {
    if (!user?.accessToken) {
      setAddressError('Your session has expired. Please sign in again.');
      return;
    }
    setAddressSaving(true);
    setAddressError('');
    setAddressNotice('');
    const payload: CustomerAddressRequest = {
      label: address.label ?? '',
      recipientName: address.recipientName,
      phone: address.phone,
      line1: address.line1,
      line2: address.line2 ?? '',
      city: address.city,
      state: address.state,
      postalCode: address.postalCode,
      countryCode: address.countryCode,
      defaultAddress: true,
      latitude: address.latitude,
      longitude: address.longitude,
    };
    try {
      let accessToken = user.accessToken;
      try {
        await addressService.update(accessToken, address.id, payload);
      } catch (reason) {
        if (!(reason instanceof AddressApiError) || reason.status !== 401 || !(await refreshSession())) throw reason;
        const stored = JSON.parse(window.localStorage.getItem('dream-spex-auth-session') ?? '{}') as { accessToken?: string };
        accessToken = stored.accessToken ?? accessToken;
        await addressService.update(accessToken, address.id, payload);
      }
      setAddressNotice('Default address updated.');
      await loadAddresses();
    } catch (reason) {
      setAddressError(reason instanceof Error ? reason.message : 'Unable to set the default address.');
    } finally {
      setAddressSaving(false);
    }
  };

  const saveAddress = async (event: React.FormEvent) => {
    event.preventDefault();
    const requiredFields: Array<keyof CustomerAddressRequest> = ['recipientName', 'line1', 'city', 'state', 'postalCode', 'countryCode'];
    if (requiredFields.some((field) => !String(addressForm[field]).trim())) {
      setAddressError('Recipient, phone, address, city, state, postal code and country are required.');
      return;
    }
    const phone = formatPhoneInput(phoneInput, addressForm.countryCode);
    if (!phone) {
      setAddressError('Enter a valid phone number for the selected country.');
      return;
    }
    if ((addressForm.latitude === null) !== (addressForm.longitude === null)
        || (addressForm.latitude !== null && addressForm.longitude !== null
          && !isValidCoordinates(addressForm.latitude, addressForm.longitude))) {
      setAddressError('Choose a valid map location with latitude from -90 to 90 and longitude from -180 to 180.');
      return;
    }
    if (!user?.accessToken) {
      setAddressError('Your session has expired. Please sign in again.');
      return;
    }
    setAddressSaving(true);
    setAddressError('');
    setAddressNotice('');
    const payload = {
      ...addressForm,
      label: addressForm.label.trim(),
      recipientName: addressForm.recipientName.trim(),
      phone: phone.phone,
      line1: addressForm.line1.trim(),
      line2: addressForm.line2.trim(),
      city: addressForm.city.trim(),
      state: addressForm.state.trim(),
      postalCode: addressForm.postalCode.trim(),
      countryCode: resolveCountryCode(addressForm.countryCode),
    };
    try {
      let accessToken = user.accessToken;
      try {
        if (editingAddressId) await addressService.update(accessToken, editingAddressId, payload);
        else await addressService.create(accessToken, payload);
      } catch (reason) {
        if (!(reason instanceof AddressApiError) || reason.status !== 401 || !(await refreshSession())) throw reason;
        const stored = JSON.parse(window.localStorage.getItem('dream-spex-auth-session') ?? '{}') as { accessToken?: string };
        accessToken = stored.accessToken ?? accessToken;
        if (editingAddressId) await addressService.update(accessToken, editingAddressId, payload);
        else await addressService.create(accessToken, payload);
      }
      setAddressForm(emptyAddress());
      setPhoneInput('');
      setEditingAddressId(null);
      setAddressFormOpen(false);
      setAddressNotice(editingAddressId ? 'Address updated successfully.' : 'Address added successfully.');
      await loadAddresses();
    } catch (reason) {
      setAddressError(reason instanceof Error ? reason.message : 'Unable to save your address.');
    } finally {
      setAddressSaving(false);
    }
  };

  const deleteAddress = async (address: CustomerAddress) => {
    if (!window.confirm(`Delete the address for ${address.recipientName}?`)) return;
    if (!user?.accessToken) {
      setAddressError('Your session has expired. Please sign in again.');
      return;
    }
    setAddressError('');
    setAddressNotice('');
    try {
      let accessToken = user.accessToken;
      try {
        await addressService.remove(accessToken, address.id);
      } catch (reason) {
        if (!(reason instanceof AddressApiError) || reason.status !== 401 || !(await refreshSession())) throw reason;
        const stored = JSON.parse(window.localStorage.getItem('dream-spex-auth-session') ?? '{}') as { accessToken?: string };
        accessToken = stored.accessToken ?? accessToken;
        await addressService.remove(accessToken, address.id);
      }
      if (editingAddressId === address.id) {
        setEditingAddressId(null);
        setAddressForm(emptyAddress());
        setPhoneInput('');
        setAddressFormOpen(false);
      }
      setAddressNotice('Address deleted successfully.');
      await loadAddresses();
    } catch (reason) {
      setAddressError(reason instanceof Error ? reason.message : 'Unable to delete your address.');
    }
  };

  return (
    <AccountShell>
      <SectionTitle eyebrow="Account settings" title="Your account details" description="Keep your contact information and preferences up to date." />
      <form onSubmit={submit} className="mx-auto mt-6 w-full max-w-7xl rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 shadow-sm sm:p-6 lg:p-7">
        {loading ? <p className="text-sm text-[var(--text-secondary)]">Loading your profile...</p> : (
          <>
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(18rem,.85fr)]">
              <section className="min-w-0 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4 sm:p-5" aria-labelledby="personal-info-heading">
                <div className="mb-4 flex items-center gap-2.5">
                  <UserRound className="h-5 w-5 text-[var(--brand-green-dark)]" />
                  <h2 id="personal-info-heading" className="font-semibold text-[var(--text-primary)]">Personal information</h2>
                </div>
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <ProfileInput label="Display name" value={form.displayName ?? ''} onChange={(value) => updateField('displayName', value)} />
                  <ProfileInput label="First name" value={form.firstName ?? ''} onChange={(value) => updateField('firstName', value)} />
                  <ProfileInput label="Last name" value={form.lastName ?? ''} onChange={(value) => updateField('lastName', value)} />
                  <ProfileInput label="Date of birth" type="date" value={form.dateOfBirth ?? ''} onChange={(value) => updateField('dateOfBirth', value)} />
                  <ProfileInput label="Gender" value={form.gender ?? ''} onChange={(value) => updateField('gender', value)} />
                  <ProfileInput label="Email" value={profile?.email ?? ''} onChange={() => undefined} disabled />
                  <div className="min-w-0 sm:col-span-2">
                    <PhoneCountryInput
                      selectedCountryCode={profilePhoneCountryCode}
                      phone={profilePhoneInput}
                      onPhoneChange={(value) => { setProfilePhoneInput(value); setSaved(false); }}
                      onCountryChange={(value) => { setProfilePhoneCountryCode(value); setSaved(false); }}
                    />
                    <p className="mt-1 text-xs text-[var(--text-secondary)]">India (+91) is selected by default.</p>
                  </div>
                </div>
              </section>
              <section className="min-w-0 rounded-2xl border border-[color-mix(in_srgb,var(--brand-green)_28%,var(--border-subtle))] bg-[color-mix(in_srgb,var(--brand-green)_7%,var(--bg-card))] p-4 sm:p-5" aria-labelledby="marketing-heading">
                <div className="mb-4 flex items-center gap-2.5">
                  <Mail className="h-5 w-5 text-[var(--brand-green-dark)]" />
                  <div>
                    <h2 id="marketing-heading" className="font-semibold text-[var(--text-primary)]">Marketing preferences</h2>
                    <p className="text-xs text-[var(--text-secondary)]">Optional promotions. Each channel is managed separately.</p>
                  </div>
                </div>
                <div className="space-y-2.5">
                  <PreferenceToggle
                    title="Email offers"
                    description="Promotional offers and updates by email."
                    checked={Boolean(form.marketingOptIn)}
                    disabled={saving || !profile}
                    onChange={(checked) => updateField('marketingOptIn', checked)}
                  />
                  <PreferenceToggle
                    title="SMS campaigns"
                    description="Promotional offers and campaign messages by SMS."
                    checked={Boolean(profile?.promotionalSmsOptIn)}
                    disabled={consentSaving || !profile}
                    onChange={(checked) => void updatePromotionalSmsConsent(checked)}
                  />
                  <PreferenceToggle
                    title="WhatsApp offers"
                    description="Promotional offers and campaigns on WhatsApp."
                    checked={Boolean(profile?.whatsappMarketingOptIn)}
                    disabled={consentSaving || !profile}
                    onChange={(checked) => void updateWhatsappConsent(checked)}
                  />
                </div>
                {consentSaving ? <p className="mt-3 text-xs text-[var(--text-secondary)]" role="status">Updating marketing consent...</p> : null}
                {consentError ? <p className="mt-3 text-sm text-red-600" role="alert">{consentError}</p> : null}
                {consentNotice ? <p className="mt-3 text-sm text-[var(--brand-green-dark)]" role="status">{consentNotice}</p> : null}
              </section>
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
              <p className="text-xs text-[var(--text-secondary)]">Promotional messages are optional. Your saved choices are never changed automatically.</p>
              <Button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save changes'}</Button>
            </div>
            {error ? <p className="mt-3 text-sm text-red-600" role="alert">{error}</p> : null}
            {saved ? <p className="mt-3 flex items-center gap-2 text-sm text-[var(--brand-green-dark)]" role="status"><CheckCircle className="h-4 w-4" /> Changes saved</p> : null}
          </>
        )}
      </form>
      <section className="mx-auto mt-5 w-full max-w-7xl rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 shadow-sm sm:p-6" aria-labelledby="security-heading">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[color-mix(in_srgb,var(--brand-green)_12%,var(--bg-card))]"><LockKeyhole className="h-5 w-5 text-[var(--brand-green-dark)]" /></span>
            <div><h2 id="security-heading" className="font-semibold text-[var(--text-primary)]">Security</h2><p className="text-sm text-[var(--text-secondary)]">Keep your account access secure.</p></div>
          </div>
          <Link to="/forgot-password" className="inline-flex min-h-11 items-center justify-center rounded-full border border-[var(--border-subtle)] px-5 text-sm font-semibold text-[var(--brand-green-dark)] transition hover:border-[var(--brand-green)] hover:bg-[color-mix(in_srgb,var(--brand-green)_8%,var(--bg-card))]">Change password</Link>
        </div>
      </section>
      <section className="mx-auto mt-5 w-full max-w-7xl rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 shadow-sm sm:p-6" aria-labelledby="notification-heading">
        <div className="mb-4 flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[color-mix(in_srgb,var(--brand-green)_12%,var(--bg-card))]"><Bell className="h-5 w-5 text-[var(--brand-green-dark)]" /></span>
          <div><h2 id="notification-heading" className="font-semibold text-[var(--text-primary)]">Notification preferences</h2><p className="text-sm text-[var(--text-secondary)]">Essential account alerts are separate from optional promotions.</p></div>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]"><ShieldCheck className="h-4 w-4 text-[var(--brand-green-dark)]" />Essential notifications</h3>
            <div className="flex items-start justify-between gap-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3.5">
              <span><span className="block text-sm font-medium text-[var(--text-primary)]">Account and security notices</span><span className="mt-1 block text-xs leading-5 text-[var(--text-secondary)]">Important account, security, and policy updates are always enabled.</span></span>
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[color-mix(in_srgb,var(--brand-green)_14%,var(--bg-card))] px-2.5 py-1 text-xs font-semibold text-[var(--brand-green-dark)]"><CheckCircle className="h-3.5 w-3.5" />Always on</span>
            </div>
          </div>
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]"><MessageCircle className="h-4 w-4 text-[var(--brand-green-dark)]" />Service notifications</h3>
              <span className="text-[11px] text-[var(--text-secondary)]">This device only</span>
            </div>
            <div className="space-y-2">
              <PreferenceToggle title="Order updates" description="Order confirmation and delivery progress." checked={serviceNotifications.orderUpdates} disabled={!profile} onChange={(checked) => updateServiceNotification('orderUpdates', checked)} />
              <PreferenceToggle title="Payment notifications" description="Payment success, failure, and refund status." checked={serviceNotifications.paymentNotifications} disabled={!profile} onChange={(checked) => updateServiceNotification('paymentNotifications', checked)} />
              <PreferenceToggle title="Prescription and order status" description="Prescription review and order preparation updates." checked={serviceNotifications.prescriptionStatus} disabled={!profile} onChange={(checked) => updateServiceNotification('prescriptionStatus', checked)} />
              <PreferenceToggle title="Security and login alerts" description="Sign-in and account security activity." checked={serviceNotifications.securityAlerts} disabled={!profile} onChange={(checked) => updateServiceNotification('securityAlerts', checked)} />
              <PreferenceToggle title="Service-related messages" description="Other updates needed to provide your service." checked={serviceNotifications.serviceMessages} disabled={!profile} onChange={(checked) => updateServiceNotification('serviceMessages', checked)} />
            </div>
            <p className="mt-3 text-xs leading-5 text-[var(--text-secondary)]">These controls are saved in this browser only and do not change notification delivery.</p>
            {notificationError ? <p className="mt-2 text-sm text-red-600" role="alert">{notificationError}</p> : null}
          </div>
        </div>
      </section>
      <section className="mx-auto mt-5 w-full max-w-7xl rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 shadow-sm sm:p-6" aria-labelledby="addresses-heading">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-[var(--brand-green-dark)]"><MapPin className="h-4 w-4" />Saved addresses</p>
            <h2 id="addresses-heading" className="mt-1 text-xl font-semibold text-[var(--text-primary)]">Delivery addresses</h2>
          </div>
          <Button type="button" variant="ghost" onClick={() => { setEditingAddressId(null); setAddressForm(emptyAddress()); setPhoneInput(''); setAddressError(''); setAddressNotice(''); setAddressFormOpen(true); }}>Add address</Button>
        </div>
        {addressesLoading ? <p className="mt-5 text-sm text-[var(--text-secondary)]">Loading addresses...</p> : addresses.length === 0 ? <p className="mt-5 text-sm text-[var(--text-secondary)]">No saved addresses yet.</p> : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {addresses.map((address) => (
              <article key={address.id} className="min-w-0 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="break-words font-semibold text-[var(--text-primary)]">{address.label || 'Address'} {address.defaultAddress ? <span className="ml-1 inline-flex rounded-full bg-[color-mix(in_srgb,var(--brand-green)_14%,var(--bg-card))] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--brand-green-dark)]">Default</span> : null}</p>
                    <p className="mt-1.5 text-sm text-[var(--text-secondary)]">{address.recipientName} · {address.phone}</p>
                    <p className="mt-1 break-words text-sm leading-5 text-[var(--text-secondary)]">{address.line1}{address.line2 ? `, ${address.line2}` : ''}, {address.city}, {address.state} {address.postalCode}, {address.countryCode}</p>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-2 border-t border-[var(--border-subtle)] pt-3">
                  {!address.defaultAddress ? <button type="button" disabled={addressSaving} onClick={() => void setDefaultAddress(address)} className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-[var(--brand-green-dark)] hover:bg-[color-mix(in_srgb,var(--brand-green)_10%,var(--bg-card))] disabled:opacity-50"><CheckCircle className="h-3.5 w-3.5" />Set default</button> : null}
                  <button type="button" onClick={() => editAddress(address)} className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-card)]"><Pencil className="h-3.5 w-3.5" />Edit</button>
                  <button type="button" onClick={() => void deleteAddress(address)} className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-red-700 hover:bg-red-50">Delete</button>
                </div>
              </article>
            ))}
          </div>
        )}
        {addressFormOpen ? <form onSubmit={saveAddress} className="mt-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4">
          <h3 className="font-semibold text-[var(--text-primary)]">{editingAddressId ? 'Edit address' : 'Add an address'}</h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <ProfileInput label="Label" value={addressForm.label} onChange={(value) => updateAddressField('label', value)} />
            <ProfileInput label="Recipient name" value={addressForm.recipientName} onChange={(value) => updateAddressField('recipientName', value)} />
            <PhoneCountryInput selectedCountryCode={addressForm.countryCode} phone={phoneInput} onPhoneChange={setPhoneInput} onCountryChange={(value) => updateAddressField('countryCode', value)} />
            <ProfileInput label="Address line 1" value={addressForm.line1} onChange={(value) => updateAddressField('line1', value)} />
            <ProfileInput label="Address line 2" value={addressForm.line2} onChange={(value) => updateAddressField('line2', value)} />
            <ProfileInput label="City" value={addressForm.city} onChange={(value) => updateAddressField('city', value)} />
            <ProfileInput label="State" value={addressForm.state} onChange={(value) => updateAddressField('state', value)} />
            <ProfileInput label="Postal code" value={addressForm.postalCode} onChange={(value) => updateAddressField('postalCode', value)} />
          </div>
          <label className="mt-3 flex min-h-11 items-center gap-3 text-sm text-[var(--text-secondary)]"><input className="h-5 w-5 accent-[var(--brand-green)]" type="checkbox" checked={addressForm.defaultAddress} onChange={(event) => updateAddressField('defaultAddress', event.target.checked)} /> Make this my default address</label>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <Button type="submit" disabled={addressSaving}>{addressSaving ? 'Saving...' : editingAddressId ? 'Update address' : 'Save address'}</Button>
            <Button type="button" variant="ghost" onClick={() => { setEditingAddressId(null); setAddressForm(emptyAddress()); setPhoneInput(''); setAddressFormOpen(false); }}>Cancel</Button>
          </div>
          {addressError ? <p className="mt-3 text-sm text-red-600" role="alert">{addressError}</p> : null}
          {addressNotice ? <p className="mt-3 flex items-center gap-2 text-sm text-[var(--brand-green-dark)]" role="status"><CheckCircle className="h-4 w-4" />{addressNotice}</p> : null}
        </form> : null}
        {!addressFormOpen && (addressError || addressNotice) ? <p className={`mt-3 text-sm ${addressError ? 'text-red-600' : 'text-[var(--brand-green-dark)]'}`} role={addressError ? 'alert' : 'status'}>{addressError || addressNotice}</p> : null}
      </section>
    </AccountShell>
  );
}

function emptyAddress(): CustomerAddressRequest {
  return { label: '', recipientName: '', phone: '', line1: '', line2: '', city: '', state: '', postalCode: '', countryCode: 'IN', defaultAddress: false, latitude: null, longitude: null };
}

function ProfileInput({ label, value, onChange, type = 'text', disabled = false }: { label: string; value: string; onChange: (value: string) => void; type?: string; disabled?: boolean }) {
  return <label className="min-w-0 text-sm text-[var(--text-secondary)]"><span>{label}</span><input type={type} value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled} className="mt-1.5 min-h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--brand-green)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--brand-green)_20%,transparent)] disabled:cursor-not-allowed disabled:opacity-60" /></label>;
}

function PreferenceToggle({ title, description, checked, onChange, disabled = false }: { title: string; description: string; checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean }) {
  return <label className={`flex min-h-14 items-start justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 ${disabled ? 'cursor-not-allowed opacity-65' : 'cursor-pointer'}`}>
    <span className="min-w-0"><span className="block text-sm font-medium text-[var(--text-primary)]">{title}</span><span className="mt-0.5 block text-xs leading-5 text-[var(--text-secondary)]">{description}</span></span>
    <input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer accent-[var(--brand-green)] disabled:cursor-not-allowed" />
  </label>;
}

function PhoneCountryInput({
  selectedCountryCode,
  phone,
  onPhoneChange,
  onCountryChange,
}: {
  selectedCountryCode: string;
  phone: string;
  onPhoneChange: (value: string) => void;
  onCountryChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const country = phoneCountries.find((item) => item.code === resolveCountryCode(selectedCountryCode))
    ?? phoneCountries.find((item) => item.code === 'IN')!;
  const filteredCountries = phoneCountries.filter((item) =>
    `${item.name} ${item.code} +${item.callingCode}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));

  return <div className="min-w-0 text-sm text-[var(--text-secondary)]">
    <span>Phone number</span>
    <div className="mt-2 grid grid-cols-[minmax(0,0.85fr)_minmax(0,1.35fr)] gap-2">
      <div className="relative min-w-0">
        <button
          type="button"
          aria-label={`Calling code: ${country.name}, +${country.callingCode}`}
          aria-expanded={open}
          onClick={() => { setOpen((value) => !value); setQuery(''); }}
          className="flex min-h-12 w-full items-center justify-between gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 text-[var(--text-primary)] outline-none focus:border-[#7CBF00] focus-visible:ring-2 focus-visible:ring-[color-mix(in_srgb,var(--brand-green)_25%,transparent)]"
        >
          <span className="flex min-w-0 items-center gap-1.5"><span aria-hidden="true">{country.flag}</span><span className="truncate">+{country.callingCode}</span></span>
          <span aria-hidden="true" className="text-xs">⌄</span>
        </button>
        {open ? <div className="absolute left-0 top-full z-30 mt-2 w-[min(22rem,calc(100vw-3rem))] overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2 shadow-xl">
          <input
            type="search"
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search countries"
            aria-label="Search countries"
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[#7CBF00] focus-visible:ring-2 focus-visible:ring-[color-mix(in_srgb,var(--brand-green)_25%,transparent)]"
          />
          <ul role="listbox" aria-label="Countries" className="mt-2 max-h-56 overflow-y-auto">
            {filteredCountries.map((item) => <li key={item.code}>
              <button
                type="button"
                role="option"
                aria-selected={item.code === country.code}
                onClick={() => { onCountryChange(item.code); setOpen(false); setQuery(''); }}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm text-[var(--text-primary)] hover:bg-[#7CBF00]/15"
              >
                <span aria-hidden="true">{item.flag}</span><span className="min-w-0 flex-1 truncate">{item.name}</span><span className="text-[var(--text-secondary)]">+{item.callingCode}</span>
              </button>
            </li>)}
            {filteredCountries.length === 0 ? <li className="px-3 py-3 text-sm text-[var(--text-secondary)]">No countries found.</li> : null}
          </ul>
        </div> : null}
      </div>
      <input
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        value={phone}
        onChange={(event) => onPhoneChange(event.target.value)}
        aria-label={`Phone number for ${country.name}`}
        placeholder="Phone number"
        className="min-h-12 min-w-0 w-full rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 text-sm text-[var(--text-primary)] outline-none focus:border-[#7CBF00] focus-visible:ring-2 focus-visible:ring-[color-mix(in_srgb,var(--brand-green)_25%,transparent)]"
      />
    </div>
  </div>;
}
