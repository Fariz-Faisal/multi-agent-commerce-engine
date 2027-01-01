/** Fraud Detection (Module 8), administrators: review queue, case, history, thresholds. */
import { useEffect, useState } from 'react';
import { Link, Outlet, useParams } from 'react-router';
import { fraudApi } from '../../api/endpoints';
import { DataTable, Figures, Panel, TabRow, Tag } from '../../components/panels';
import { Alert, Button, ButtonLink, EmptyState, Field, PageHeader, Pagination, TextArea, TextInput } from '../../components/ui';
import { formatDateTime, formatPKR } from '../../lib/format';
import { useLoad } from '../../lib/useLoad';
import { ItemList, Loading, OrderTag, PAYMENT, Timeline } from '../orders/CustomerOrders';

const LEVEL = { high: ['bad', 'High risk'], medium: ['warn', 'Medium risk'], low: ['good', 'Low risk'], unknown: ['plain', 'Not scored'] };
const REVIEW = { open: ['warn', 'Waiting for review'], approved: ['good', 'Approved'], rejected: ['bad', 'Rejected'], not_required: ['plain', 'Accepted'] };

const levelOf = (score, t) => (score === null ? 'unknown' : score >= t.alert ? 'high' : score >= t.review ? 'medium' : 'low');

function ageText(from, to) {
  const hours = (new Date(to) - new Date(from)) / 3600000;
  if (hours < 48) return `${Math.max(1, Math.round(hours))} hours`;
  if (hours < 24 * 60) return `${Math.round(hours / 24)} days`;
  return `${Math.round(hours / 24 / 30)} months`;
}

function Score({ score, thresholds }) {
  const level = levelOf(score, thresholds);
  const color = { high: 'var(--color-danger)', medium: 'var(--color-marker)', low: 'var(--color-teal)', unknown: 'var(--color-muted)' }[level];
  return (
    <div className="flex items-center gap-2.5">
      <span className="w-7 text-right font-bold tabular-nums">{score ?? '—'}</span>
      <span className="h-1.5 w-20 overflow-hidden rounded-full bg-line" aria-hidden="true"><span className="block h-full" style={{ width: `${score ?? 0}%`, background: color }} /></span>
      <Tag tone={LEVEL[level][0]}>{LEVEL[level][1]}</Tag>
    </div>
  );
}

const strongest = (c) => (c.checks.find((k) => k.points > 0)?.detail) || (c.score === null ? 'The AI service was unavailable: check this order by hand.' : 'No check raised a concern.');

export function FraudLayout() {
  return <><TabRow label="Fraud detection" tabs={[['/admin/fraud', 'Review queue', true], ['/admin/fraud/history', 'History'], ['/admin/fraud/settings', 'Risk thresholds']]} /><div className="mt-8"><Outlet /></div></>;
}

export function FraudQueue() {
  const { data, error, loading } = useLoad(() => fraudApi.cases({ view: 'open' }), []);
  if (loading && !data) return <Loading />;
  if (error) return <Alert tone="error">{error.message}</Alert>;
  const { cases, thresholds: t, stats } = data;
  const alerts = cases.filter((c) => c.score !== null && c.score >= t.alert);
  return (
    <>
      <PageHeader title="Fraud detection" description="The Fraud Detection Agent gives every order a risk score from 0 to 100. Unusual orders wait here for your decision." />
      {alerts.length > 0 && (
        <Alert tone="error" title={`${alerts.length} ${alerts.length === 1 ? 'order is' : 'orders are'} above the alert threshold of ${t.alert}`} className="mb-6">
          {alerts.map((c) => `${c.orderNumber} (score ${c.score})`).join(', ')}
        </Alert>
      )}
      <Figures items={[
        { label: 'Waiting for review', value: String(stats.open) }, { label: 'High risk', value: String(alerts.length) },
        { label: 'Value on hold', value: formatPKR(stats.value_on_hold) },
        { label: 'Orders scored', value: String(stats.scored), note: `Average score ${stats.average_score ?? 0}` },
      ]} />
      <h2 className="mb-4 mt-8 text-xl font-semibold">Orders to review</h2>
      {cases.length === 0 ? <EmptyState title="Nothing to review">Every flagged order has a decision.</EmptyState> : (
        <DataTable caption="Orders to review, highest risk first" rows={cases} rowKey={(c) => c.orderNumber} columns={[
          { label: 'Order', cell: (c) => <><span className="font-semibold">{c.orderNumber}</span><p className="text-xs text-muted">{formatDateTime(c.placedAt)}</p></> },
          { label: 'Customer', cell: (c) => <>{c.customer}<p className="text-xs text-muted">{c.city}</p></> },
          { label: 'Amount', right: true, cell: (c) => <span className="font-semibold">{formatPKR(c.total)}</span> },
          { label: 'Risk score', cell: (c) => <Score score={c.score} thresholds={t} /> },
          { label: 'Strongest reason', cell: (c) => <span className="text-ink-soft">{strongest(c)}</span> },
          { label: 'Action', hidden: true, right: true, cell: (c) => <ButtonLink size="sm" to={`/admin/fraud/cases/${c.orderNumber}`}>Review</ButtonLink> },
        ]} />
      )}
    </>
  );
}

export function FraudCase() {
  const { number } = useParams();
  const { data, error, loading, reload } = useLoad(() => fraudApi.get(number), [number]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(null);
  const [result, setResult] = useState(null);
  if (loading && !data) return <Loading />;
  if (error && !data) return <EmptyState title="Case not found" action={<ButtonLink to="/admin/fraud">Review queue</ButtonLink>} />;
  const item = data.case;
  const { order, thresholds: t } = item;
  const level = levelOf(item.score, t);
  const decide = (decision) => {
    setBusy(decision);
    fraudApi.decide(number, decision, note)
      .then((r) => { setResult({ tone: 'success', text: r.message }); return reload(); })
      .catch((e) => setResult({ tone: 'error', text: e.message }))
      .finally(() => setBusy(null));
  };
  const open = item.reviewStatus === 'open' && order.status === 'on_hold';
  return (
    <>
      <Link to="/admin/fraud" className="text-sm font-semibold text-teal hover:underline">Back to the review queue</Link>
      <div className="mb-6 mt-3 flex flex-wrap items-center gap-4"><h1 className="display text-3xl">Review {item.orderNumber}</h1><Tag tone={REVIEW[item.reviewStatus][0]}>{REVIEW[item.reviewStatus][1]}</Tag><OrderTag status={order.status} label={order.status === 'on_hold' ? 'On hold' : undefined} /></div>
      {result && <Alert tone={result.tone} className="mb-6">{result.text}</Alert>}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <div className="space-y-6">
          <Panel title="Why this order was flagged" description="The Fraud Detection Agent ran seven checks. Their points add up to the risk score.">
            <div className="mb-5 flex flex-wrap items-center gap-5 rounded-md bg-paper p-4">
              <p className="display-narrow text-4xl font-bold">{item.score ?? '—'}<span className="text-lg font-semibold text-muted"> / 100</span></p>
              <Tag tone={LEVEL[level][0]}>{LEVEL[level][1]}</Tag>
              <p className="text-sm text-muted">Review from {t.review}, alert from {t.alert}</p>
              {item.taskId && <Link to={`/admin/agents/tasks/${item.taskId}`} className="ml-auto text-sm font-semibold text-teal hover:underline">See the agent task #{item.taskId}</Link>}
            </div>
            {item.checks.length === 0 ? <p className="text-sm text-ink-soft">The AI service was unavailable when the order was placed, so it was held for a manual review without a score.</p> : (
              <ul className="divide-y divide-line">
                {item.checks.map((c) => (
                  <li key={c.key} className="flex items-start justify-between gap-6 py-3">
                    <div><p className="font-semibold">{c.label}</p><p className="text-sm text-ink-soft">{c.detail}</p></div>
                    <span className={`whitespace-nowrap font-mono text-sm font-semibold ${c.points ? 'text-danger' : 'text-muted'}`}>{c.points ? `+${c.points}` : '0'}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Order history"><Timeline history={order.history} /></Panel>
        </div>
        <div className="space-y-6">
          <Panel title="Decision">
            {open ? (
              <>
                <p className="mb-4 text-sm text-ink-soft">Approve sends the order to the seller. Reject cancels it, returns the stock and refunds a card payment.</p>
                <Field label="Note" hint="Stored with the decision.">{(f) => <TextArea {...f} rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
                <div className="mt-4 flex gap-3"><Button loading={busy === 'approve'} disabled={!!busy} onClick={() => decide('approve')}>Approve order</Button><Button variant="danger" loading={busy === 'reject'} disabled={!!busy} onClick={() => decide('reject')}>Reject order</Button></div>
              </>
            ) : item.reviewStatus === 'open'
              ? <p className="text-sm text-ink-soft">The customer cancelled this order before a decision.</p>
              : <p className="text-sm text-ink-soft">{REVIEW[item.reviewStatus][1]}{item.reviewer ? ` by ${item.reviewer}` : ''}{item.reviewedAt ? ` on ${formatDateTime(item.reviewedAt)}` : ''}.{item.reviewNote && <><br />Note: {item.reviewNote}</>}</p>}
          </Panel>
          <Panel title="Customer">
            <dl className="space-y-2 text-sm">
              {[['Name', item.customer], ['City', item.city], ['Account age', item.accountCreated ? ageText(item.accountCreated, item.placedAt) : '—'], ['Payment', `${PAYMENT[item.paymentMethod]} (simulated)`], ['Amount', formatPKR(item.total)]].map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt className="text-muted">{k}</dt><dd className="font-medium">{v}</dd></div>)}
            </dl>
          </Panel>
          <Panel title="Products"><ItemList items={order.items} /></Panel>
        </div>
      </div>
    </>
  );
}

export function FraudHistory() {
  const [page, setPage] = useState(1);
  const { data, error, loading } = useLoad(() => fraudApi.cases({ view: 'history', page, pageSize: 25 }), [page]);
  if (loading && !data) return <Loading />;
  if (error) return <Alert tone="error">{error.message}</Alert>;
  return (
    <>
      <PageHeader title="Detection history" description="Every order that was held, with its score and the decision that was made. Accepted orders are not listed." />
      {data.cases.length === 0 ? <EmptyState title="No order has been held yet" /> : (
        <DataTable caption="Held orders, newest first" rows={data.cases} rowKey={(c) => c.orderNumber} columns={[
          { label: 'Order', cell: (c) => <><Link to={`/admin/fraud/cases/${c.orderNumber}`} className="font-semibold text-teal hover:underline">{c.orderNumber}</Link><p className="text-xs text-muted">{formatDateTime(c.placedAt)}</p></> },
          { label: 'Customer', cell: (c) => c.customer },
          { label: 'Amount', right: true, cell: (c) => formatPKR(c.total) },
          { label: 'Risk score', cell: (c) => <Score score={c.score} thresholds={data.thresholds} /> },
          { label: 'Review status', cell: (c) => <Tag tone={REVIEW[c.reviewStatus][0]}>{REVIEW[c.reviewStatus][1]}</Tag> },
          { label: 'Decided by', cell: (c) => <span className="text-ink-soft">{c.reviewer || '—'}</span> },
        ]} />
      )}
      <div className="mt-4"><Pagination page={page} totalPages={Math.ceil(data.total / data.pageSize)} onChange={setPage} /></div>
    </>
  );
}

export function FraudSettings() {
  const { data, error, loading } = useLoad(() => fraudApi.settings(), []);
  const [form, setForm] = useState(null);
  const [scores, setScores] = useState([]);
  const [message, setMessage] = useState(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (data) { setForm({ review: data.review, alert: data.alert }); setScores(data.scores); } }, [data]);
  if (loading || !form) return error ? <Alert tone="error">{error.message}</Alert> : <Loading />;
  const valid = Number.isInteger(form.review) && Number.isInteger(form.alert) && form.review >= 1 && form.review < form.alert && form.alert <= 100;
  const field = (key, label, hint) => <Field label={label} hint={hint}>{(f) => <TextInput {...f} type="number" min="1" max="100" className="w-32" value={form[key]} onChange={(e) => { setMessage(null); setForm({ ...form, [key]: Number(e.target.value) }); }} />}</Field>;
  const submit = (e) => {
    e.preventDefault();
    if (!valid) return;
    setSaving(true);
    fraudApi.saveSettings(form.review, form.alert)
      .then((r) => { setMessage({ tone: 'success', text: r.message }); setScores(r.data.scores); })
      .catch((err) => setMessage({ tone: 'error', text: err.message }))
      .finally(() => setSaving(false));
  };
  return (
    <>
      <PageHeader title="Risk thresholds" description="Decide from which score an order is held for review and when an alert is created." />
      <form onSubmit={submit}>
        <Panel className="max-w-2xl">
          <div className="flex h-9 overflow-hidden rounded-md text-xs font-semibold" aria-hidden="true">
            <span className="flex items-center bg-teal-tint pl-3 text-teal-dark" style={{ width: `${form.review}%` }}>Low: accepted</span>
            <span className="flex items-center border-x-2 border-surface bg-marker-tint pl-3 text-marker-ink" style={{ width: `${Math.max(0, form.alert - form.review)}%` }}>Medium: review</span>
            <span className="flex flex-1 items-center bg-danger-tint pl-3 text-danger">High: alert</span>
          </div>
          <div className="mt-6 grid gap-6 sm:grid-cols-2">{field('review', 'Hold for review from', 'The order waits for a decision.')}{field('alert', 'Create an alert from', 'Administrators see an alert at once.')}</div>
          {!valid && <Alert tone="error" className="mt-5">The review score must be lower than the alert score, and both between 1 and 100.</Alert>}
          {message && <Alert tone={message.tone} className="mt-5">{message.text}</Alert>}
          <p className="mt-5 text-sm text-muted">
            With these values, {scores.filter((s) => s >= form.review).length} of the {scores.length} scored orders would have been held
            and {scores.filter((s) => s >= form.alert).length} would have created an alert. New orders use the saved values.
          </p>
          <Button type="submit" className="mt-5" disabled={!valid} loading={saving}>Save thresholds</Button>
        </Panel>
      </form>
    </>
  );
}
