import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft, MessageSquareText, RefreshCw, RotateCcw, Send } from 'lucide-react';
import Button from '../components/ui/Button';
import SectionTitle from '../components/ui/SectionTitle';
import { useAuth } from '../context/useAuth';
import {
  promotionalSmsService,
  type PromotionalSmsCampaign,
  type PromotionalSmsCampaignDetail,
  type PromotionalSmsPreview,
  type PromotionalSmsSelection,
  type PromotionalSmsTemplate,
} from '../services/promotionalSmsService';
import { DashboardShell } from './FranchiseSystemPages';

type RouteState = { selection?: PromotionalSmsSelection };

function smsLength(message: string) {
  const gsmBasicCharacter = /^[@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&'()*+,\-./0-9:;<=>?¡A-ZÄÖÑÜ§¿a-zäöñüà]$/;
  const gsmExtension = new Set(['^', '{', '}', '\\', '[', ']', '~', '|', '€']);
  const characters = Array.from(message);
  const isGsm = characters.every((character) => gsmBasicCharacter.test(character) || gsmExtension.has(character));
  const units = isGsm ? characters.reduce((count, character) => count + (gsmExtension.has(character) ? 2 : 1), 0) : message.length;
  const singleLimit = isGsm ? 160 : 70;
  const multipartLimit = isGsm ? 153 : 67;
  const segments = units <= singleLimit ? 1 : Math.ceil(units / multipartLimit);
  return { characters: characters.length, units, segments, encoding: isGsm ? 'GSM-7' : 'Unicode' };
}

function renderPreview(body: string, offerCode: string) {
  return body.replaceAll('{{name}}', 'Customer').replaceAll('{{offerCode}}', offerCode || 'OFFER');
}

function dateTime(value: string) {
  return new Date(value).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

export default function AdminPromotionalSmsPage() {
  const location = useLocation();
  const selection = (location.state as RouteState | null)?.selection ?? {};
  const { user, refreshAccessToken } = useAuth();
  const [template, setTemplate] = useState<PromotionalSmsTemplate | null>(null);
  const [campaignName, setCampaignName] = useState('');
  const [offerCode, setOfferCode] = useState('');
  const [preview, setPreview] = useState<PromotionalSmsPreview | null>(null);
  const [history, setHistory] = useState<PromotionalSmsCampaign[]>([]);
  const [detail, setDetail] = useState<PromotionalSmsCampaignDetail | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const campaignId = detail?.campaign.id ?? null;

  const token = useCallback(async () => {
    const value = user?.accessToken ?? await refreshAccessToken();
    if (!value) throw new Error('Your administrator session has expired. Please sign in again.');
    return value;
  }, [refreshAccessToken, user?.accessToken]);

  const loadHistory = useCallback(async () => {
    setError('');
    try {
      setHistory(await promotionalSmsService.history(await token()));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load promotional campaign history.');
    }
  }, [token]);

  const loadDetail = useCallback(async (id: string) => {
    setError('');
    try {
      setDetail(await promotionalSmsService.detail(await token(), id));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load campaign details.');
    }
  }, [token]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [templates, campaigns] = await Promise.all([
        promotionalSmsService.template(await token()),
        promotionalSmsService.history(await token()),
      ]);
      setTemplate(templates[0] ?? null);
      setHistory(campaigns);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load promotional SMS settings.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  const templateMessage = template?.body ?? '';
  const renderedMessage = useMemo(() => renderPreview(templateMessage, offerCode), [offerCode, templateMessage]);
  const smsEstimate = useMemo(() => smsLength(renderedMessage), [renderedMessage]);
  const selectedRecipientLabel = selection.customerIds?.length
    ? `${selection.customerIds.length} selected customer(s)`
    : selection.filter ? 'All eligible customers matching the selected filters' : 'No customers selected';

  const runPreview = async () => {
    setError('');
    setNotice('');
    try {
      const result = await promotionalSmsService.preview(await token(), selection, offerCode || undefined);
      setPreview(result);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to preview this campaign.');
    }
  };

  const createCampaign = async () => {
    if (!template?.configured || !template.id) return;
    setSending(true);
    setError('');
    setNotice('');
    try {
      const campaign = await promotionalSmsService.create(await token(), {
        campaignName: campaignName.trim(),
        templateId: template.id,
        offerCode: offerCode.trim() || undefined,
        ...selection,
        idempotencyKey: window.crypto.randomUUID(),
      });
      setConfirming(false);
      setNotice(`Campaign queued for ${campaign.recipientCount} eligible recipients.`);
      await Promise.all([loadHistory(), loadDetail(campaign.id)]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to queue this campaign.');
    } finally {
      setSending(false);
    }
  };

  const retryFailed = async () => {
    if (!campaignId) return;
    setError('');
    setNotice('');
    try {
      await promotionalSmsService.retryFailed(await token(), campaignId);
      setNotice('Failed recipients have been added to the delivery queue.');
      await Promise.all([loadHistory(), loadDetail(campaignId)]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to retry failed messages.');
    }
  };

  useEffect(() => {
    if (!campaignId || detail?.campaign.pendingCount === 0) return undefined;
    const timer = window.setInterval(() => {
      void loadDetail(campaignId);
      void loadHistory();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [campaignId, detail?.campaign.pendingCount, loadDetail, loadHistory]);

  const canSend = Boolean(template?.configured && template.id && campaignName.trim()
    && preview?.recipientCount && !sending);

  return <DashboardShell>
    <SectionTitle eyebrow="Customer communications" title="Promotional SMS"
      description="Create compliant campaigns using the backend-configured, approved promotional DLT template. Only currently opted-in customers with active accounts and verified mobile numbers can receive messages." />
    <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
      <Link to="/admin/customers" className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--brand-green-dark)]"><ArrowLeft className="h-4 w-4" />Choose recipients in Customer Management</Link>
      <Button type="button" variant="ghost" disabled={loading} onClick={() => void load()}><RefreshCw className="mr-2 h-4 w-4" />Refresh</Button>
    </div>
    {error ? <div role="alert" className="mt-4 rounded-2xl border border-red-300/40 bg-red-50 p-4 text-sm text-red-800">{error}</div> : null}
    {notice ? <div role="status" className="mt-4 rounded-2xl border border-emerald-300/40 bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</div> : null}

    <div className="mt-6 grid gap-6 xl:grid-cols-[1.1fr_.9fr]">
      <section className="rounded-[26px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6">
        <h2 className="text-lg font-semibold">Compose campaign</h2>
        {loading ? <p className="mt-5 text-sm text-[var(--text-secondary)]">Loading approved SMS templates...</p> : !template?.configured
          ? <div className="mt-5 rounded-2xl border border-amber-300/40 bg-amber-50 p-4 text-sm text-amber-900">
            No approved promotional template is configured. Sending is disabled until the backend has the MSG91 promotional DLT template ID and exact approved body. OTP templates are never used here.
          </div>
          : <>
            <label className="mt-5 block text-sm text-[var(--text-secondary)]">Campaign name
              <input value={campaignName} maxLength={180} onChange={(event) => setCampaignName(event.target.value)}
                className="mt-2 h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 text-[var(--text-primary)]" placeholder="June eyewear offer" />
            </label>
            <label className="mt-4 block text-sm text-[var(--text-secondary)]">Approved MSG91 promotional template
              <select value={template.id ?? ''} disabled className="mt-2 h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 text-[var(--text-primary)]">
                <option value={template.id ?? ''}>{template.id}</option>
              </select>
            </label>
            {template.variables.includes('offerCode') ? <label className="mt-4 block text-sm text-[var(--text-secondary)]">Offer code
              <input value={offerCode} maxLength={64} onChange={(event) => setOfferCode(event.target.value)}
                className="mt-2 h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 text-[var(--text-primary)]" />
            </label> : null}
            <label className="mt-4 block text-sm text-[var(--text-secondary)]">Promotional message (approved template body)
              <textarea value={renderedMessage} readOnly rows={5}
                className="mt-2 w-full resize-y rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4 text-sm text-[var(--text-primary)]" />
            </label>
            <p className="mt-2 text-xs text-[var(--text-secondary)]">
              {smsEstimate.characters} characters · {smsEstimate.units} {smsEstimate.encoding} units · estimated {smsEstimate.segments} SMS segment{smsEstimate.segments === 1 ? '' : 's'} per recipient (customer name length may change the total)
            </p>
            <div className="mt-4 rounded-xl bg-[var(--bg-secondary)] p-4 text-sm">
              <p className="font-medium">Recipients</p><p className="mt-1 text-[var(--text-secondary)]">{selectedRecipientLabel}</p>
              {preview ? <p className="mt-1 text-[var(--text-secondary)]">{preview.recipientCount} eligible recipient(s) · Estimated cost: {preview.estimatedCost == null ? 'not provided by MSG91' : `₹${preview.estimatedCost}`}</p> : null}
            </div>
            <div className="mt-5 flex flex-wrap gap-3">
              <Button type="button" variant="secondary" disabled={!selection.customerIds?.length && !selection.filter} onClick={() => void runPreview()}>
                Preview SMS
              </Button>
              <Button type="button" disabled={!canSend} onClick={() => setConfirming(true)}>
                <Send className="mr-2 h-4 w-4" />Send Promotional SMS
              </Button>
            </div>
          </>}
      </section>

      <section className="rounded-[26px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6">
        <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-semibold">Campaign history</h2><MessageSquareText className="h-5 w-5 text-[var(--brand-green-dark)]" /></div>
        {history.length ? <div className="mt-4 max-h-[440px] space-y-3 overflow-y-auto">
          {history.map((campaign) => <button key={campaign.id} type="button" onClick={() => void loadDetail(campaign.id)}
            className={`w-full rounded-2xl border p-4 text-left ${campaignId === campaign.id ? 'border-[var(--brand-green)]' : 'border-[var(--border-subtle)]'}`}>
            <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-semibold">{campaign.campaignName}</span><span className="rounded-full bg-[var(--bg-secondary)] px-3 py-1 text-xs">{campaign.status}</span></div>
            <p className="mt-2 text-xs text-[var(--text-secondary)]">{dateTime(campaign.createdAt)} · {campaign.recipientCount} recipients</p>
            <p className="mt-2 text-xs text-[var(--text-secondary)]">Sent {campaign.sentCount} · Failed {campaign.failedCount} · Pending {campaign.pendingCount} · Skipped {campaign.skippedCount} · Unknown {campaign.unknownCount}</p>
          </button>)}
        </div> : <p className="mt-5 text-sm text-[var(--text-secondary)]">{loading ? 'Loading campaign history...' : 'No promotional SMS campaigns yet.'}</p>}
      </section>
    </div>

    {detail ? <section className="mt-6 rounded-[26px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><p className="text-xs uppercase tracking-wide text-[var(--text-secondary)]">Selected campaign</p><h2 className="mt-1 text-xl font-semibold">{detail.campaign.campaignName}</h2><p className="mt-1 text-xs text-[var(--text-secondary)]">Created by {detail.campaign.createdBy} · {dateTime(detail.campaign.createdAt)}</p></div>
        {detail.campaign.retryableFailedCount > 0 ? <Button type="button" variant="secondary" onClick={() => void retryFailed()}><RotateCcw className="mr-2 h-4 w-4" />Retry failed ({detail.campaign.retryableFailedCount})</Button> : null}
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {[['Recipients', detail.campaign.recipientCount], ['Sent', detail.campaign.sentCount], ['Failed', detail.campaign.failedCount], ['Pending', detail.campaign.pendingCount], ['Skipped', detail.campaign.skippedCount], ['Delivery unknown', detail.campaign.unknownCount]].map(([label, count]) =>
          <div key={label} className="rounded-xl bg-[var(--bg-secondary)] p-4"><p className="text-xs text-[var(--text-secondary)]">{label}</p><p className="mt-1 text-xl font-semibold">{count}</p></div>)}
      </div>
      <p className="mt-4 rounded-xl bg-[var(--bg-secondary)] p-4 text-sm">{detail.campaign.messageContent}</p>
      <div className="mt-4 overflow-x-auto rounded-2xl border border-[var(--border-subtle)]">
        <table className="w-full min-w-[700px] text-left text-sm"><thead className="bg-[var(--bg-secondary)] text-xs"><tr>
          {['Customer ID', 'Mobile', 'Status', 'Provider message ID', 'Delivery time', 'Failure'].map((label) => <th key={label} className="px-4 py-3">{label}</th>)}
        </tr></thead><tbody className="divide-y divide-[var(--border-subtle)]">
          {detail.recipients.map((recipient) => <tr key={recipient.id}><td className="px-4 py-3">{recipient.customerId}</td><td className="px-4 py-3">{recipient.phoneNumber}</td><td className="px-4 py-3">{recipient.status}</td><td className="px-4 py-3">{recipient.providerMessageId ?? '—'}</td><td className="px-4 py-3">{recipient.sentAt ? dateTime(recipient.sentAt) : '—'}</td><td className="px-4 py-3">{recipient.failureReason ?? '—'}</td></tr>)}
        </tbody></table>
      </div>
      {detail.total > detail.recipients.length ? <p className="mt-3 text-xs text-[var(--text-secondary)]">Showing the first {detail.recipients.length} of {detail.total} recipient records.</p> : null}
      <p className="mt-3 text-xs text-[var(--text-secondary)]">Provider message IDs are shown when MSG91 returns them. Delivery reports require a separately configured MSG91 callback.</p>
    </section> : null}

    {confirming && preview ? <div className="fixed inset-0 z-[160] flex items-center justify-center bg-black/60 p-4" role="presentation">
      <div role="dialog" aria-modal="true" aria-labelledby="campaign-confirm-title" className="w-full max-w-xl rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-2xl">
        <h2 id="campaign-confirm-title" className="text-xl font-semibold">Confirm promotional SMS send</h2>
        <dl className="mt-5 space-y-3 text-sm"><div><dt className="text-[var(--text-secondary)]">Campaign</dt><dd className="font-semibold">{campaignName}</dd></div>
          <div><dt className="text-[var(--text-secondary)]">Total recipients</dt><dd className="font-semibold">{preview.recipientCount}</dd></div>
          <div><dt className="text-[var(--text-secondary)]">Estimated SMS cost</dt><dd className="font-semibold">{preview.estimatedCost == null ? 'Not available from MSG91' : `₹${preview.estimatedCost}`}</dd></div>
          <div><dt className="text-[var(--text-secondary)]">Message preview</dt><dd className="mt-1 rounded-xl bg-[var(--bg-secondary)] p-4">{renderedMessage}</dd></div>
        </dl>
        <p className="mt-4 text-xs text-[var(--text-secondary)]">Recipients are rechecked for active account status, verified mobile number, and promotional SMS consent before each delivery.</p>
        <div className="mt-6 flex justify-end gap-3"><Button type="button" variant="ghost" disabled={sending} onClick={() => setConfirming(false)}>Cancel</Button><Button type="button" disabled={sending} onClick={() => void createCampaign()}>{sending ? 'Queueing...' : 'Confirm and send'}</Button></div>
      </div>
    </div> : null}
  </DashboardShell>;
}
