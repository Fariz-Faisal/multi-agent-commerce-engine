/** Fraud Detection (Module 8), administrators. Interface only. */
import { useState } from 'react';
import { Link, Outlet, useParams } from 'react-router';
import { DataTable, Figures, Panel, TabRow, Tag } from '../../components/panels';
import { Alert, Button, ButtonLink, EmptyState, Field, PageHeader, TextArea, TextInput } from '../../components/ui';
import { formatDateTime, formatPKR } from '../../lib/format';
import { orderTotals, PAYMENT, riskLevel } from '../../prototype/data';
import { useStore } from '../../prototype/store';
import { ItemList } from '../orders/CustomerOrders';

const LEVEL = { high: ['bad', 'High risk'], medium: ['warn', 'Medium risk'], low: ['good', 'Low risk'] };
const REVIEW = { open: ['warn', 'Waiting for review'], approved: ['good', 'Approved'], rejected: ['bad', 'Rejected'] };

function Score({ score, thresholds }) {
  const level = riskLevel(score, thresholds);
  const color = { high: 'var(--color-danger)', medium: 'var(--color-marker)', low: 'var(--color-teal)' }[level];
  return (
    <div className="flex items-center gap-2.5">
      <span className="w-7 text-right font-bold tabular-nums">{score}</span>
      <span className="h-1.5 w-20 overflow-hidden rounded-full bg-line" aria-hidden="true"><span className="block h-full" style={{ width: `${score}%`, background: color }} /></span>
      <Tag tone={LEVEL[level][0]}>{LEVEL[level][1]}</Tag>
    </div>
  );
}

export function FraudLayout() {
  return <><TabRow label="Fraud detection" tabs={[['/admin/fraud', 'Review queue', true], ['/admin/fraud/history', 'History'], ['/admin/fraud/settings', 'Risk thresholds']]} /><div className="mt-8"><Outlet /></div></>;
}

export function FraudQueue() {
  const { cases, thresholds } = useStore();
  const open = cases.filter((c) => c.status === 'open').sort((a, b) => b.score - a.score);
  const alerts = open.filter((c) => c.score >= thresholds.alert);
  return (
    <>
      <PageHeader title="Fraud detection" description="Every order gets a risk score from 0 to 100. Unusual orders wait here for your decision." />
      {alerts.length > 0 && (
        <Alert tone="error" title={`${alerts.length} ${alerts.length === 1 ? 'order is' : 'orders are'} above the alert threshold of ${thresholds.alert}`} className="mb-6">
          {alerts.map((c) => `${c.order.number} (score ${c.score})`).join(', ')}
        </Alert>
      )}
      <Figures items={[
        { label: 'Waiting for review', value: open.length }, { label: 'High risk', value: alerts.length },
        { label: 'Value on hold', value: formatPKR(open.reduce((t, c) => t + orderTotals(c.order.items).total, 0)) },
        { label: 'Reviewed this week', value: cases.length - open.length },
      ]} />
      <h2 className="mb-4 mt-8 text-xl font-semibold">Orders to review</h2>
      {open.length === 0 ? <EmptyState title="Nothing to review">Every flagged order has a decision.</EmptyState> : (
        <DataTable caption="Orders to review, highest risk first" rows={open} rowKey={(c) => c.order.number} columns={[
          { label: 'Order', cell: (c) => <><span className="font-semibold">{c.order.number}</span><p className="text-xs text-muted">{formatDateTime(c.order.placedAt)}</p></> },
          { label: 'Customer', cell: (c) => <>{c.order.customer}<p className="text-xs text-muted">{c.order.address.city}</p></> },
          { label: 'Amount', right: true, cell: (c) => <span className="font-semibold">{formatPKR(orderTotals(c.order.items).total)}</span> },
          { label: 'Risk score', cell: (c) => <Score score={c.score} thresholds={thresholds} /> },
          { label: 'Strongest reason', cell: (c) => <span className="text-ink-soft">{[...c.checks].sort((a, b) => b.points - a.points)[0].detail}</span> },
          { label: 'Action', hidden: true, right: true, cell: (c) => <ButtonLink size="sm" to={`/admin/fraud/cases/${c.order.number}`}>Review</ButtonLink> },
        ]} />
      )}
    </>
  );
}

export function FraudCase() {
  const { number } = useParams();
  const { cases, thresholds, decide } = useStore();
  const [note, setNote] = useState('');
  const item = cases.find((c) => c.order.number === number);
  if (!item) return <EmptyState title="Case not found" action={<ButtonLink to="/admin/fraud">Review queue</ButtonLink>} />;
  const { order } = item;
  return (
    <>
      <Link to="/admin/fraud" className="text-sm font-semibold text-teal hover:underline">Back to the review queue</Link>
      <div className="mb-6 mt-3 flex flex-wrap items-center gap-4"><h1 className="display text-3xl">Review {order.number}</h1><Tag tone={REVIEW[item.status][0]}>{REVIEW[item.status][1]}</Tag></div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <Panel title="Why this order was flagged" description="The points of all checks add up to the risk score.">
          <div className="mb-5 flex flex-wrap items-center gap-5 rounded-md bg-paper p-4">
            <p className="display-narrow text-4xl font-bold">{item.score}<span className="text-lg font-semibold text-muted"> / 100</span></p>
            <Tag tone={LEVEL[riskLevel(item.score, thresholds)][0]}>{LEVEL[riskLevel(item.score, thresholds)][1]}</Tag>
            <p className="text-sm text-muted">Review from {thresholds.review}, alert from {thresholds.alert}</p>
          </div>
          <ul className="divide-y divide-line">
            {item.checks.map((c) => (
              <li key={c.label} className="flex items-start justify-between gap-6 py-3">
                <div><p className="font-semibold">{c.label}</p><p className="text-sm text-ink-soft">{c.detail}</p></div>
                <span className={`whitespace-nowrap font-mono text-sm font-semibold ${c.points ? 'text-danger' : 'text-muted'}`}>{c.points ? `+${c.points}` : '0'}</span>
              </li>
            ))}
          </ul>
        </Panel>
        <div className="space-y-6">
          <Panel title="Decision">
            {item.status === 'open' ? (
              <>
                <Field label="Note" hint="Stored with the decision.">{(f) => <TextArea {...f} rows={3} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
                <div className="mt-4 flex gap-3"><Button onClick={() => decide(number, 'approved', note)}>Approve order</Button><Button variant="danger" onClick={() => decide(number, 'rejected', note)}>Reject order</Button></div>
              </>
            ) : <p className="text-sm text-ink-soft">This order was {item.status}.{item.note && ` Note: ${item.note}`}</p>}
          </Panel>
          <Panel title="Customer">
            <dl className="space-y-2 text-sm">
              {[['Name', order.customer], ['City', order.address.city], ['Account age', item.accountAge], ['Payment', `${PAYMENT[order.payment]} (simulated)`], ['Amount', formatPKR(orderTotals(order.items).total)]].map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt className="text-muted">{k}</dt><dd className="font-medium">{v}</dd></div>)}
            </dl>
          </Panel>
          <Panel title="Products"><ItemList items={order.items} /></Panel>
        </div>
      </div>
    </>
  );
}

export function FraudHistory() {
  const { cases, thresholds } = useStore();
  return (
    <>
      <PageHeader title="Detection history" description="All flagged orders with their score and the decision that was made." />
      <DataTable caption="Flagged orders" rows={cases} rowKey={(c) => c.order.number} columns={[
        { label: 'Order', cell: (c) => <><Link to={`/admin/fraud/cases/${c.order.number}`} className="font-semibold text-teal hover:underline">{c.order.number}</Link><p className="text-xs text-muted">{formatDateTime(c.order.placedAt)}</p></> },
        { label: 'Customer', cell: (c) => c.order.customer },
        { label: 'Amount', right: true, cell: (c) => formatPKR(orderTotals(c.order.items).total) },
        { label: 'Risk score', cell: (c) => <Score score={c.score} thresholds={thresholds} /> },
        { label: 'Review status', cell: (c) => <Tag tone={REVIEW[c.status][0]}>{REVIEW[c.status][1]}</Tag> },
      ]} />
    </>
  );
}

export function FraudSettings() {
  const { thresholds, setThresholds, cases } = useStore();
  const [form, setForm] = useState(thresholds);
  const [saved, setSaved] = useState(false);
  const valid = form.review > 0 && form.review < form.alert && form.alert <= 100;
  const field = (key, label, hint) => <Field label={label} hint={hint}>{(f) => <TextInput {...f} type="number" min="1" max="100" className="w-32" value={form[key]} onChange={(e) => { setSaved(false); setForm({ ...form, [key]: Number(e.target.value) }); }} />}</Field>;
  return (
    <>
      <PageHeader title="Risk thresholds" description="Decide from which score an order is held for review and when an alert is created." />
      <form onSubmit={(e) => { e.preventDefault(); if (valid) { setThresholds(form); setSaved(true); } }}>
        <Panel className="max-w-2xl">
          <div className="flex h-9 overflow-hidden rounded-md text-xs font-semibold" aria-hidden="true">
            <span className="flex items-center bg-teal-tint pl-3 text-teal-dark" style={{ width: `${form.review}%` }}>Low: accepted</span>
            <span className="flex items-center border-x-2 border-surface bg-marker-tint pl-3 text-marker-ink" style={{ width: `${Math.max(0, form.alert - form.review)}%` }}>Medium: review</span>
            <span className="flex flex-1 items-center bg-danger-tint pl-3 text-danger">High: alert</span>
          </div>
          <div className="mt-6 grid gap-6 sm:grid-cols-2">{field('review', 'Hold for review from', 'The order waits for a decision.')}{field('alert', 'Create an alert from', 'Administrators see an alert at once.')}</div>
          {!valid && <Alert tone="error" className="mt-5">The review score must be lower than the alert score, and both between 1 and 100.</Alert>}
          {saved && <Alert tone="success" className="mt-5">The thresholds are saved.</Alert>}
          <p className="mt-5 text-sm text-muted">With these values, {cases.filter((c) => c.score >= form.review).length} of the {cases.length} recorded cases would be reviewed and {cases.filter((c) => c.score >= form.alert).length} would create an alert.</p>
          <Button type="submit" className="mt-5" disabled={!valid}>Save thresholds</Button>
        </Panel>
      </form>
    </>
  );
}
