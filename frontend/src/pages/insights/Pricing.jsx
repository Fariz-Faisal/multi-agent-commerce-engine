/** Smart Pricing (Module 12). Interface only. */
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { Bars } from '../../components/charts';
import { DataTable, Figures, Panel, ProductLine, Tag } from '../../components/panels';
import { Alert, Button, EmptyState, PageHeader } from '../../components/ui';
import { formatPKR } from '../../lib/format';
import { pricePlan, PRODUCTS, productById, STORES } from '../../prototype/data';

const signed = (v) => (v === 0 ? 'Rs 0' : `${v > 0 ? '+' : '−'}${formatPKR(Math.abs(v))}`);
const percent = (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v * 100).toFixed(1)}%`;
const advice = (c) => (c > 0.005 ? ['good', 'Raise'] : c < -0.005 ? ['warn', 'Lower'] : ['plain', 'Keep']);

export function Pricing() {
  const rows = PRODUCTS.map((p) => ({ p, ...pricePlan(p) })).sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
  const count = (word) => rows.filter((r) => advice(r.change)[1] === word).length;
  return (
    <>
      <PageHeader title="Smart pricing" description="Price suggestions based on competitor prices, demand and stock. Prices change only when you apply a suggestion." />
      <Figures items={[{ label: 'Prices to raise', value: count('Raise') }, { label: 'Prices to lower', value: count('Lower') }, { label: 'Prices to keep', value: count('Keep') }, { label: 'Above the competitor average', value: rows.filter((r) => r.p.price > r.average).length, note: `of ${rows.length} products` }]} />
      <div className="mt-6">
        <DataTable caption="Price suggestions, largest change first" rows={rows} rowKey={(r) => r.p.id} columns={[
          { label: 'Product', cell: (r) => <ProductLine product={r.p} /> }, { label: 'Your price', right: true, cell: (r) => formatPKR(r.p.price) },
          { label: 'Competitor average', right: true, cell: (r) => formatPKR(r.average) }, { label: 'Suggested price', right: true, cell: (r) => <span className="font-semibold">{formatPKR(r.recommended)}</span> },
          { label: 'Change', right: true, cell: (r) => percent(r.change) }, { label: 'Suggestion', cell: (r) => <Tag tone={advice(r.change)[0]}>{advice(r.change)[1]}</Tag> },
          { label: 'Details', hidden: true, right: true, cell: (r) => <Link to={`/seller/pricing/${r.p.id}`} className="whitespace-nowrap font-semibold text-teal hover:underline">See why</Link> },
        ]} />
      </div>
    </>
  );
}

export function PriceDetail() {
  const { id } = useParams();
  const [result, setResult] = useState(null);
  const p = productById(id);
  if (!p) return <EmptyState title="Product not found" />;
  const plan = pricePlan(p);
  const margin = (price) => `${(((price - p.cost) / price) * 100).toFixed(1)}%`;
  return (
    <>
      <Link to="/seller/pricing" className="text-sm font-semibold text-teal hover:underline">Back to smart pricing</Link>
      <h1 className="display mb-6 mt-3 text-3xl">{p.name}</h1>
      <Figures items={[
        { label: 'Your price now', value: formatPKR(p.price), note: `Margin ${margin(p.price)}` }, { label: 'Suggested price', value: formatPKR(plan.recommended), note: `Margin ${margin(plan.recommended)}` },
        { label: 'Difference', value: signed(plan.recommended - p.price), note: percent(plan.change) }, { label: 'Lowest allowed price', value: formatPKR(plan.floor), note: 'Your cost plus 5%' },
      ]} />
      <div className="mt-6 grid gap-6 lg:grid-cols-2 lg:items-start">
        <Panel title="Why this price">
          <ul className="divide-y divide-line">
            <li className="flex justify-between pb-3"><span className="font-semibold">Your price now</span><span>{formatPKR(p.price)}</span></li>
            {plan.factors.map((f) => <li key={f.label} className="flex items-start justify-between gap-6 py-3"><div><p className="font-semibold">{f.label}</p><p className="text-sm text-ink-soft">{f.detail}</p></div><span className="whitespace-nowrap">{signed(f.effect)}</span></li>)}
            <li className="flex justify-between pt-3 text-lg font-bold"><span>Suggested price</span><span>{formatPKR(plan.recommended)}</span></li>
          </ul>
          {result ? <Alert tone="success" className="mt-5">{result}</Alert> : <div className="mt-5 flex gap-3"><Button onClick={() => setResult(`The price is now ${formatPKR(plan.recommended)}.`)}>Apply {formatPKR(plan.recommended)}</Button><Button variant="secondary" onClick={() => setResult('You kept your price.')}>Keep my price</Button></div>}
        </Panel>
        <Panel title="Price comparison" description="Sample prices of the same product in other stores">
          <Bars label="Price comparison" format={formatPKR} rows={[{ label: 'Your price now', value: p.price }, { label: 'Suggested price', value: plan.recommended }, ...STORES.map((s, i) => ({ label: s, value: p.competitors[i], muted: true }))]} />
        </Panel>
      </div>
    </>
  );
}
