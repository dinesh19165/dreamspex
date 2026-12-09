import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowRight, Check, CheckCircle, Camera, CircleAlert, Clock3, Cog, CreditCard, ExternalLink, Glasses, PackageCheck, Printer, RefreshCw, Store, Truck, Upload, Video, Wrench } from 'lucide-react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import Navbar from '../components/layout/Navbar';
import Footer from '../components/layout/Footer';
import Button from '../components/ui/Button';
import SectionTitle from '../components/ui/SectionTitle';
import WhatsAppSupport from '../components/ui/WhatsAppSupport';
import { catalogService, toProduct } from '../services/catalogService';
import type { Product } from '../types';
import { useShop } from '../context/ShopContext';
import { formatINR } from '../utils/currency';
import { useAuth } from '../context/useAuth';
import { orderService, type OrderResponse, OrderApiError } from '../services/orderService';
import GstBreakdown from '../components/ui/GstBreakdown';
import { toGstBreakdown } from '../utils/gst';
import OrderReviewSection from '../components/reviews/OrderReviewSection';
import { buildOrderProgressTimeline, isOrderFulfilled, isPickupOrder, orderProgressStatuses, orderStatusLabel, type OrderProgressStep } from '../utils/orderWorkflow';
import { orderStatusPresentation, paymentStatusPresentation } from '../utils/customerOrders';

function FlowShell({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-[var(--bg-primary)] text-[var(--text-primary)]"><Navbar /><main className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">{children}</main><Footer /></div>;
}

function OrderStatusBadge({ label, tone }: { label: string; tone: string }) {
  const toneClass = tone === 'green' ? 'bg-emerald-500/10 text-emerald-700 ring-emerald-600/20'
    : tone === 'orange' ? 'bg-amber-500/10 text-amber-700 ring-amber-600/20'
      : tone === 'red' ? 'bg-rose-500/10 text-rose-700 ring-rose-600/20'
        : tone === 'blue' ? 'bg-sky-500/10 text-sky-700 ring-sky-600/20'
          : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)] ring-[var(--border-subtle)]';
  return <span className={`inline-flex items-center rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ring-inset ${toneClass}`}>{label}</span>;
}

function OrderProgressTracker({ steps, pickup }: { steps: OrderProgressStep[]; pickup: boolean }) {
  const icons = pickup
    ? [CreditCard, CheckCircle, Cog, Store, PackageCheck]
    : [CreditCard, CheckCircle, Cog, Truck, PackageCheck];
  const descriptions = pickup
    ? ['Order placed and awaiting payment.', 'Payment has been confirmed.', 'Your eyewear is being prepared.', 'Ready for collection at the store.', 'Order collected successfully.']
    : ['Order placed and awaiting payment.', 'Payment has been confirmed.', 'Your eyewear is being prepared.', 'Your order is on its way.', 'Delivered to your address.'];

  return <ol className="mt-7 grid gap-y-6 lg:grid-cols-5 lg:gap-3">
    {steps.map((step, index) => {
      const Icon = icons[index];
      const complete = step.state === 'complete';
      const current = step.state === 'current';
      const stepClass = complete
        ? 'border-emerald-600/25 bg-emerald-500/[0.06]'
        : current
          ? 'border-[var(--brand-green)]/50 bg-[var(--brand-green)]/[0.08] shadow-[0_8px_24px_rgba(53,94,23,0.08)]'
          : 'border-[var(--border-subtle)] bg-[var(--bg-primary)]';

      return <li key={step.status} aria-current={current ? 'step' : undefined} className="relative min-w-0">
        <div className={`flex min-h-[112px] items-start gap-3 rounded-2xl border p-4 lg:min-h-[216px] lg:flex-col lg:items-center lg:px-3 lg:py-5 lg:text-center ${stepClass}`}>
          <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${complete ? 'bg-emerald-600 text-white' : current ? 'bg-[var(--brand-green)] text-[#142015]' : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)]'}`}>
            {complete ? <Check className="h-5 w-5" strokeWidth={2.5} /> : <Icon className="h-5 w-5" />}
          </span>
          <div className="min-w-0 flex-1 lg:flex-none">
            <p className={`text-sm font-semibold ${step.state === 'upcoming' ? 'text-[var(--text-secondary)]' : 'text-[var(--text-primary)]'}`}>{step.label}</p>
            <p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">{descriptions[index]}</p>
            <p className="mt-2 inline-flex items-center gap-1.5 text-[11px] leading-4 text-[var(--text-secondary)] lg:justify-center">
              <Clock3 className="h-3.5 w-3.5 shrink-0" />
              {step.createdAt
                ? new Date(step.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
                : 'No timestamp yet'}
            </p>
            <p className={`mt-2 text-[10px] font-bold uppercase tracking-[0.12em] ${complete ? 'text-emerald-700' : current ? 'text-[var(--brand-green-dark)]' : 'text-[var(--text-secondary)]'}`}>
              {complete ? 'Complete' : current ? 'Current step' : 'Upcoming'}
            </p>
          </div>
        </div>
        {index < steps.length - 1 ? <span aria-hidden="true" className="absolute -bottom-5 left-1/2 z-10 -translate-x-1/2 text-[var(--brand-green-dark)] lg:-right-4 lg:bottom-auto lg:left-auto lg:top-1/2 lg:translate-x-0 lg:-translate-y-1/2">
          <ArrowDown className="h-4 w-4 lg:hidden" />
          <ArrowRight className="hidden h-4 w-4 lg:block" />
        </span> : null}
      </li>;
    })}
  </ol>;
}

export function VirtualTryOnPage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [cameraState, setCameraState] = useState<'idle' | 'loading' | 'ready' | 'denied'>('idle');
  const [selectedFrame, setSelectedFrame] = useState(0);
  const [products, setProducts] = useState<Product[]>([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const [productsError, setProductsError] = useState('');
  const selectedProduct = products[selectedFrame];

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ page: '0', pageSize: '8', sort: 'newest' });
    catalogService.search(params, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setProducts(result.items.map(toProduct));
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setProductsError(error instanceof Error ? error.message : 'The frame catalogue is unavailable.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setProductsLoading(false);
      });
    return () => controller.abort();
  }, []);

  const requestCamera = async () => {
    setCameraState('loading');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
      if (videoRef.current) videoRef.current.srcObject = stream;
      setCameraState('ready');
    } catch { setCameraState('denied'); }
  };
  return <FlowShell>
    <SectionTitle eyebrow="Virtual try-on" title="Find the frame that feels like you" description="Use your camera or upload a photo. This preview is ready for a future face-detection SDK integration." />
    <div className="mt-10 grid gap-8 lg:grid-cols-[1.3fr_0.7fr]">
      <div className="relative aspect-video overflow-hidden rounded-[28px] border border-[var(--border-subtle)] bg-[var(--bg-secondary)]">
        <video ref={videoRef} autoPlay playsInline className={`h-full w-full object-cover ${cameraState === 'ready' ? 'block' : 'hidden'}`} />
        <div className={`${cameraState === 'ready' ? 'hidden' : 'flex'} h-full flex-col items-center justify-center gap-4 p-8 text-center`}>
          <Video className="h-10 w-10 text-cyan-300" />
          {cameraState === 'denied'
            ? <><p className="text-lg font-semibold text-[var(--text-primary)]">Camera access is unavailable</p><p className="max-w-md text-sm text-[var(--text-secondary)]">Allow camera access or upload a photo to continue.</p></>
            : <p className="text-lg font-semibold text-[var(--text-primary)]">Your try-on studio is ready</p>}
        </div>
        {cameraState === 'ready' ? <div className="pointer-events-none absolute left-1/2 top-1/2 h-24 w-56 -translate-x-1/2 -translate-y-1/2 rounded-[45%] border-2 border-cyan-300/70 shadow-[0_0_40px_rgba(34,211,238,0.35)]" /> : null}
      </div>
      <aside className="rounded-[28px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6">
        <p className="text-sm uppercase tracking-[0.3em] text-cyan-400">Choose a frame</p>
        <div className="mt-5 space-y-3">
          {productsLoading ? <p className="text-sm text-[var(--text-secondary)]" role="status">Loading frames...</p> : null}
          {productsError ? <p className="text-sm text-rose-400" role="alert">{productsError}</p> : null}
          {!productsLoading && !productsError && products.length === 0 ? <p className="text-sm text-[var(--text-secondary)]">No frames are available for virtual try-on.</p> : null}
          {products.map((product, index) => <button key={product.backendId ?? product.id} onClick={() => setSelectedFrame(index)} aria-pressed={selectedFrame === index} className={`flex w-full items-center gap-3 rounded-2xl border p-3 text-left ${selectedFrame === index ? 'border-cyan-400/50 bg-cyan-400/10' : 'border-[var(--border-subtle)] bg-[var(--bg-primary)]'}`}>
            <img src={product.image || '/assets/images/why-dreamspex/browse-products.png'} alt="" className="h-12 w-12 rounded-xl bg-white object-contain" />
            <span className="text-sm font-semibold text-[var(--text-primary)]">{product.name}</span>
          </button>)}
        </div>
        <div className="mt-6 grid gap-3">
          <Button onClick={requestCamera} fullWidth><Camera className="mr-2 h-4 w-4" />{cameraState === 'loading' ? 'Requesting camera...' : 'Start try-on'}</Button>
          <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-5 py-3 text-sm font-semibold text-[var(--text-secondary)]">
            <Upload className="h-4 w-4" /> Upload photo<input type="file" accept="image/*" className="sr-only" />
          </label>
          {selectedProduct ? <Link to={`/product/${encodeURIComponent(selectedProduct.backendId ?? String(selectedProduct.id))}`} className="inline-flex items-center justify-center gap-2 text-sm font-semibold text-cyan-300">View selected frame <ExternalLink className="h-4 w-4" /></Link> : null}
        </div>
      </aside>
    </div>
  </FlowShell>;
}

export function PaymentPage() {
  const { cart, total } = useShop();
  const [method, setMethod] = useState('card');
  const [notice, setNotice] = useState(false);
  return <FlowShell><SectionTitle eyebrow="Payment demo" title="Choose a payment method" description="Checkout is currently a frontend demo. A secure payment gateway is not connected." /><div className="mx-auto mt-10 grid max-w-5xl gap-8 lg:grid-cols-[1fr_0.7fr]"><div className="rounded-[28px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-8"><div className="grid gap-3 sm:grid-cols-2">{[['card', 'Credit or debit card', CreditCard], ['upi', 'UPI', CreditCard], ['netbanking', 'Net banking', PackageCheck], ['cod', 'Cash on delivery', PackageCheck]].map(([value, label, Icon]) => <button key={String(value)} onClick={() => { setMethod(String(value)); setNotice(false); }} aria-pressed={method === value} className={`flex items-center gap-3 rounded-2xl border p-4 text-left ${method === value ? 'border-cyan-400/50 bg-cyan-400/10' : 'border-[var(--border-subtle)] bg-[var(--bg-primary)]'}`}><Icon className="h-5 w-5 text-cyan-300" /><span className="text-sm font-semibold text-[var(--text-primary)]">{String(label)}</span></button>)}</div><div className="mt-8 flex gap-3 rounded-2xl border border-amber-400/20 bg-amber-400/10 p-4 text-sm text-amber-100"><CircleAlert className="h-5 w-5 shrink-0" /><p>No real payment is available. Do not enter card, bank, or UPI credentials. The selected method is for preview only.</p></div><Button fullWidth className="mt-8" onClick={() => setNotice(true)}>Check payment availability</Button>{notice ? <div role="status" className="mt-4 flex gap-3 rounded-2xl border border-amber-400/20 bg-amber-400/10 p-4 text-sm text-amber-100"><CircleAlert className="h-5 w-5 shrink-0" />Payment integration is not configured. No payment or order was created.</div> : null}</div><div className="rounded-[28px] border border-cyan-400/20 bg-gradient-to-br from-[var(--bg-secondary)] to-[var(--bg-primary)] p-8"><p className="text-sm uppercase tracking-[0.3em] text-cyan-300">Demo total</p><p className="mt-4 text-4xl font-semibold text-[var(--text-primary)]">{formatINR(total)}</p><p className="mt-3 text-sm text-[var(--text-secondary)]">{cart.length} line item{cart.length === 1 ? '' : 's'} · Tax and delivery are not calculated in this demo.</p><Link to="/cart" className="mt-8 inline-flex text-sm font-semibold text-cyan-300">Review cart</Link></div></div></FlowShell>;
}

export function OrderConfirmationPage() {
  const [searchParams] = useSearchParams();
  const orderId = searchParams.get('orderId');
  return <OrderDataPage orderId={orderId} success />;
}

export function OrderTrackingPage() {
  const { id } = useParams();
  return <OrderDataPage orderId={id ?? null} />;
}

function OrderDataPage({ orderId, success = false }: { orderId: string | null; success?: boolean }) {
  const { user, refreshSession } = useAuth();
  const [order, setOrder] = useState<OrderResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadOrder = useCallback(async () => {
    if (!orderId) {
      setLoading(false);
      setError('The order ID is missing from this link.');
      return;
    }
    if (!user?.accessToken) {
      setLoading(false);
      setError('Your session has expired. Please sign in again.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      let accessToken = user.accessToken;
      try {
        setOrder(await orderService.get(accessToken, orderId));
      } catch (reason) {
        if (!(reason instanceof OrderApiError) || reason.status !== 401 || !(await refreshSession())) throw reason;
        const stored = JSON.parse(window.localStorage.getItem('dream-spex-auth-session') ?? '{}') as { accessToken?: string };
        accessToken = stored.accessToken ?? accessToken;
        setOrder(await orderService.get(accessToken, orderId));
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load this order.');
    } finally {
      setLoading(false);
    }
  }, [orderId, refreshSession, user?.accessToken]);

  useEffect(() => { void loadOrder(); }, [loadOrder]);

  if (loading) return <FlowShell><p className="mx-auto max-w-3xl py-10 text-sm text-[var(--text-secondary)]">Loading order details...</p></FlowShell>;
  if (error || !order) return <FlowShell><div className="mx-auto max-w-3xl rounded-[28px] border border-red-400/30 bg-red-400/10 p-10 text-center"><p className="text-sm text-red-200" role="alert">{error || 'Order was not found.'}</p><button type="button" onClick={() => void loadOrder()} className="mt-6 rounded-full border border-[var(--border-subtle)] px-5 py-3 text-sm font-semibold text-[var(--text-primary)]">Retry</button></div></FlowShell>;

  const paymentConfirmed = order.paymentStatus.toUpperCase() === 'PAID';
  const validStatuses = orderProgressStatuses(order.fulfillmentType);
  const statuses = (order.history.length ? order.history : [{ status: order.status, note: null, createdAt: order.createdAt }])
    .filter((history) => validStatuses.has(history.status))
    .slice()
    .sort((first, second) => Date.parse(first.createdAt) - Date.parse(second.createdAt));
  const progressTimeline = buildOrderProgressTimeline(order.status, order.fulfillmentType, order.history, order.createdAt);
  const paymentPresentation = paymentStatusPresentation(order.paymentStatus);
  const orderPresentation = orderStatusPresentation(order.status);
  const lensItems = order.items.filter((item) => item.lensPreparation);
  const invoiceGst = toGstBreakdown(order.gstSnapshot);
  return <FlowShell>
    <SectionTitle eyebrow={success && paymentConfirmed ? 'Payment confirmed' : 'Order details'} title={success && paymentConfirmed ? 'Your order is confirmed' : 'A closer look at your order'} description={success && paymentConfirmed ? 'Your payment was confirmed by Dream Spex.' : 'Review your order summary, products, and delivery progress.'} />
    {success && !paymentConfirmed ? <div className="mx-auto mt-8 max-w-3xl rounded-[24px] border border-amber-400/30 bg-amber-400/10 p-6 text-sm text-amber-100" role="alert">Payment has not been confirmed by the backend yet. This order will not be marked as successful until confirmation is received.</div> : null}
    <div className="mx-auto mt-8 max-w-5xl space-y-7">
      <section className="rounded-[28px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 shadow-[0_12px_36px_rgba(23,35,28,0.06)] sm:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[var(--brand-green-dark)]">Order summary</p>
            <h2 className="mt-2 break-all text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-3xl">{order.orderNumber}</h2>
            <p className="mt-2 inline-flex items-center gap-2 text-sm text-[var(--text-secondary)]">
              <Clock3 className="h-4 w-4" />
              Placed {new Date(order.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
            </p>
          </div>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center lg:justify-end">
            <div className="flex flex-wrap gap-2">
              <OrderStatusBadge label={`Payment ${paymentPresentation.label === 'Pending Payment' ? 'Pending' : paymentPresentation.label}`} tone={paymentPresentation.tone} />
              <OrderStatusBadge label={orderStatusLabel(order.status, order.fulfillmentType)} tone={orderPresentation.tone} />
            </div>
            <div className="rounded-2xl bg-[var(--bg-secondary)] px-5 py-3 sm:min-w-[180px] sm:text-right">
              <p className="text-xs font-medium text-[var(--text-secondary)]">Order total</p>
              <p className="mt-0.5 text-2xl font-bold tracking-tight text-[var(--brand-green-dark)]">{formatINR(order.total)}</p>
            </div>
          </div>
        </div>
        <div className="mt-7 border-t border-[var(--border-subtle)] pt-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h3 className="text-base font-semibold text-[var(--text-primary)]">Items in this order</h3>
            <span className="text-xs text-[var(--text-secondary)]">{order.items.length} {order.items.length === 1 ? 'item' : 'items'}</span>
          </div>
          <div className="space-y-3">
            {order.items.map((item) => <article key={item.id} className="flex min-w-0 items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3 sm:gap-4 sm:p-4">
              <div aria-hidden="true" className="grid h-14 w-14 shrink-0 place-items-center rounded-xl bg-[var(--bg-secondary)] text-[var(--brand-green-dark)] sm:h-16 sm:w-16">
                <Glasses className="h-7 w-7" />
              </div>
              <div className="min-w-0 flex-1">
                <h4 className="break-words text-sm font-semibold text-[var(--text-primary)] sm:text-base">{item.productName}</h4>
                <p className="mt-1 break-all text-xs text-[var(--text-secondary)]">SKU {item.sku}</p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">Qty {item.quantity} · {formatINR(item.unitPrice)} each</p>
              </div>
              <p className="shrink-0 text-right text-sm font-semibold text-[var(--text-primary)] sm:text-base">{formatINR(item.lineTotal)}</p>
            </article>)}
          </div>
        </div>
        <div className="mt-5 border-t border-[var(--border-subtle)] pt-5"><GstBreakdown breakdown={invoiceGst} /></div>
      </section>
      {isPickupOrder(order.fulfillmentType) ? <section className="rounded-[28px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-8">
        <h2 className="text-xl font-semibold text-[var(--text-primary)]">Pickup store</h2>
        <p className="mt-3 font-semibold">{order.fulfillmentStore?.name ?? 'Pickup store information unavailable'}</p>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">{order.fulfillmentStore
          ? [order.fulfillmentStore.address, order.fulfillmentStore.city, order.fulfillmentStore.state, order.fulfillmentStore.postalCode].filter(Boolean).join(', ')
          : 'Pickup address unavailable'}</p>
        {order.fulfillmentStore?.phone ? <p className="mt-2 text-sm">Contact: <a className="underline" href={`tel:${order.fulfillmentStore.phone}`}>{order.fulfillmentStore.phone}</a></p> : null}
        <div className="mt-4 rounded-2xl bg-[var(--bg-primary)] p-4 text-sm text-[var(--text-secondary)]">
          Bring your order confirmation and a valid photo ID to the store. Store staff will confirm the handover.
        </div>
      </section> : null}
      <section className="rounded-[28px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 shadow-[0_12px_36px_rgba(23,35,28,0.05)] sm:p-8">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[var(--brand-green-dark)]">Live order journey</p>
          <h2 className="mt-2 text-xl font-semibold text-[var(--text-primary)] sm:text-2xl">{isPickupOrder(order.fulfillmentType) ? 'Pickup progress' : 'Delivery progress'}</h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{isPickupOrder(order.fulfillmentType) ? 'Follow each milestone as your order is prepared for collection.' : 'Follow each milestone as your order makes its way to you.'}</p>
        </div>
        <OrderProgressTracker steps={progressTimeline} pickup={isPickupOrder(order.fulfillmentType)} />
        <div className="mt-7 border-t border-[var(--border-subtle)] pt-5">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">Order activity</h3>
          <div className="mt-4 space-y-4">
            {statuses.map((history) => <div key={`${history.status}-${history.createdAt}`} className="flex items-start gap-3">
              <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--brand-green)] ring-4 ring-[var(--brand-green)]/10" />
              <div>
                <p className="text-sm font-semibold text-[var(--text-primary)]">{orderStatusLabel(history.status, order.fulfillmentType)}</p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">{new Date(history.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}{history.note ? ` · ${history.note}` : ''}</p>
              </div>
            </div>)}
            {statuses.length === 0 ? <p className="text-sm text-[var(--text-secondary)]">No progress updates are available yet.</p> : null}
          </div>
        </div>
      </section>
      {isOrderFulfilled(order.status, order.fulfillmentType) ? <OrderReviewSection orderId={order.id} orderStatus={order.status} /> : null}
      <section className="gst-invoice-print rounded-[28px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 shadow-[0_12px_36px_rgba(23,35,28,0.05)] sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[var(--brand-green-dark)]">Dream Spex · Order receipt</p>
            <h2 className="mt-2 text-xl font-semibold text-[var(--text-primary)] sm:text-2xl">Invoice preview</h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">{order.orderNumber} · {new Date(order.createdAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })}</p>
          </div>
          <button type="button" onClick={() => window.print()} className="no-print inline-flex items-center justify-center gap-2 rounded-full bg-[var(--brand-green)] px-5 py-3 text-sm font-semibold text-[#142015] shadow-sm transition hover:brightness-95">
            <Printer className="h-4 w-4" />Print invoice
          </button>
        </div>
        <div className="mt-6 space-y-4 border-y border-[var(--border-subtle)] py-5">
          {order.items.map((item) => <div key={item.id} className="flex justify-between gap-4 text-sm">
            <span className="min-w-0"><span className="block font-medium text-[var(--text-primary)]">{item.productName}</span><span className="mt-1 block text-xs text-[var(--text-secondary)]">SKU {item.sku} · Qty {item.quantity}</span></span>
            <span className="shrink-0 font-semibold text-[var(--text-primary)]">{formatINR(item.lineTotal)}</span>
          </div>)}
        </div>
        <div className="mt-5 space-y-3 rounded-2xl bg-[var(--bg-secondary)] p-4 text-sm sm:p-5">
          <div className="flex justify-between gap-4"><span>Subtotal</span><span>{formatINR(order.subtotal)}</span></div>
          <div className="flex justify-between gap-4"><span>Discount</span><span>-{formatINR(order.discount)}</span></div>
          {order.loyaltyDiscount ? <div className="flex justify-between gap-4 text-emerald-700">
            <span>Loyalty points ({order.loyaltyPointsRedeemed ?? 0})</span><span>-{formatINR(order.loyaltyDiscount)}</span>
          </div> : null}
          <GstBreakdown breakdown={invoiceGst} />
          <div className="flex justify-between gap-4"><span>Shipping</span><span>{order.shipping === 0 ? 'FREE' : formatINR(order.shipping)}</span></div>
          <div className="flex justify-between gap-4 border-t border-[var(--border-subtle)] pt-3 text-base font-bold text-[var(--text-primary)] sm:text-lg"><span>Total paid / due</span><span>{formatINR(order.total)}</span></div>
        </div>
        <p className="mt-4 text-xs leading-5 text-[var(--text-secondary)]">{invoiceGst ? 'GST values are from the saved backend order snapshot.' : 'This historical order has no GST snapshot.'} The invoice preview does not change the backend order or payment.</p>
      </section>
      {lensItems.length ? <section className="rounded-[28px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-8"><div className="flex flex-wrap items-center justify-between gap-4"><h2 className="text-xl font-semibold text-[var(--text-primary)]">Lens Preparation</h2><Button type="button" variant="ghost" className="h-12 w-[160px] flex-none px-3 py-2" onClick={() => void loadOrder()}><RefreshCw className="mr-2 h-4 w-4" />Refresh status</Button></div><div className="mt-6 space-y-6">{lensItems.map((item) => <div key={item.id} className="border-t border-[var(--border-subtle)] pt-5 first:border-0 first:pt-0"><p className="font-semibold text-[var(--text-primary)]">{item.productName}</p><LensPreparationProgress status={item.lensPreparation!.status} updatedAt={item.lensPreparation!.updatedAt} /></div>)}</div></section> : null}
      <div className="flex flex-wrap gap-3"><Link to="/orders" className="rounded-full bg-gradient-to-r from-cyan-400 to-blue-600 px-5 py-3 text-sm font-semibold text-[var(--text-primary)]">Back to orders</Link><WhatsAppSupport message={`Hello, I need help with order ${order.orderNumber}.`} />{!success ? <Link to="/after-sales" className="inline-flex items-center gap-2 rounded-full border border-[var(--border-subtle)] px-5 py-3 text-sm font-semibold text-[var(--text-secondary)]"><Wrench className="h-4 w-4" /> After-sales support</Link> : null}</div>
    </div>
  </FlowShell>;
}

function LensPreparationProgress({ status, updatedAt }: { status: NonNullable<OrderResponse['items'][number]['lensPreparation']>['status']; updatedAt: string | null }) {
  const stages = [
    { status: 'PENDING', label: 'Pending' },
    { status: 'IN_PREPARATION', label: 'In Preparation' },
    { status: 'READY_FOR_DISPATCH', label: 'Ready for Dispatch' },
  ] as const;
  const currentIndex = stages.findIndex((stage) => stage.status === status);

  return <div className="mt-4">
    <ol aria-label="Lens preparation stages" className="grid gap-3 sm:grid-cols-3">
      {stages.map((stage, index) => {
        const complete = index < currentIndex;
        const current = index === currentIndex;
        return <li key={stage.status} aria-current={current ? 'step' : undefined} className={`rounded-2xl border px-4 py-3 text-sm ${current ? 'border-cyan-300/50 bg-cyan-400/10 text-[var(--text-primary)]' : complete ? 'border-emerald-300/30 text-[var(--text-primary)]' : 'border-[var(--border-subtle)] text-[var(--text-secondary)]'}`}>
          <span className="font-semibold">{stage.label}</span>
          <span className="mt-1 block text-xs">{current ? 'Current status' : complete ? 'Complete' : 'Upcoming'}</span>
        </li>;
      })}
    </ol>
    <p className="mt-3 text-sm text-[var(--text-secondary)]">{updatedAt ? `Last updated ${new Date(updatedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}` : 'Preparation has not been updated yet.'}</p>
  </div>;
}

export function AfterSalesPage() {
  const [submitted, setSubmitted] = useState(false);
  return <FlowShell><SectionTitle eyebrow="After-sales" title="We keep caring after delivery" description="Start a return, repair, replacement, warranty, or order issue request." />{submitted ? <div className="mx-auto mt-10 max-w-2xl rounded-[28px] border border-emerald-400/20 bg-emerald-400/10 p-10 text-center"><CheckCircle className="mx-auto h-12 w-12 text-emerald-300" /><h2 className="mt-5 text-2xl font-semibold text-[var(--text-primary)]">Request submitted</h2><p className="mt-3 text-sm text-[var(--text-secondary)]">Reference DS-SR-1048. Our support team will review it shortly.</p><Link to="/orders" className="mt-6 inline-flex text-sm font-semibold text-cyan-300">View my orders</Link></div> : <form onSubmit={(event) => { event.preventDefault(); setSubmitted(true); }} className="mx-auto mt-10 max-w-2xl space-y-5 rounded-[28px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-8"><div className="grid gap-5 sm:grid-cols-2"><input required placeholder="Order number" className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none" /><select className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none"><option>Return product</option><option>Replacement</option><option>Warranty claim</option><option>Repair request</option><option>Lens issue</option></select></div><textarea required rows={5} placeholder="Tell us what happened" className="w-full rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none" /><label className="flex cursor-pointer items-center gap-3 rounded-2xl border border-dashed border-[var(--border-subtle)] p-4 text-sm text-[var(--text-secondary)]"><Upload className="h-5 w-5 text-cyan-300" /> Add an image<input type="file" accept="image/*" className="sr-only" /></label><Button type="submit" fullWidth>Submit service request</Button></form>}</FlowShell>;
}
