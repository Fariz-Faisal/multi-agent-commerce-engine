/** Inventory Optimization (Module 11). Interface only. */
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { LineChart, SERIES } from '../../components/charts';
import { DataTable, Figures, Panel, ProductLine, Tag } from '../../components/panels';
import { Alert, Button, EmptyState, PageHeader, Select } from '../../components/ui';
import { formatPKR } from '../../lib/format';
import { COVER_DAYS, LEAD_DAYS, NEXT_MONTHS, PRODUCTS, productById, SAFETY_DAYS, stockPlan, sum } from '../../prototype/data';

const STATUS = { critical: ['bad', 'Runs out before delivery'], low: ['warn', 'Low stock'], healthy: ['good', 'Enough stock'], excess: ['plain', 'Excess stock'] };
const StockTag = ({ status }) => <Tag tone={STATUS[status][0]}>{STATUS[status][1]}</Tag>;
const RANK = ['critical', 'low', 'healthy', 'excess'];

export function Inventory() {
  const [filter, setFilter] = useState('');
  const all = PRODUCTS.map((p) => ({ p, ...stockPlan(p) })).sort((a, b) => RANK.indexOf(a.status) - RANK.indexOf(b.status) || a.cover - b.cover);
  const alerts = all.filter((r) => ['critical', 'low'].includes(r.status));
  return (
    <>
      <PageHeader title="Inventory" description="Stock levels compared with the demand expected by the sales forecast." actions={
        <><label htmlFor="stock-filter" className="sr-only">Stock status</label><Select id="stock-filter" className="w-60" value={filter} onChange={(e) => setFilter(e.target.value)}><option value="">All products</option>{RANK.map((s) => <option key={s} value={s}>{STATUS[s][1]}</option>)}</Select></>} />
      {alerts.length > 0 && <Alert tone="warning" title={`${alerts.length} products need new stock`} className="mb-6">{alerts.map((r) => `${r.p.name} (${r.p.stock} left)`).join(', ')}</Alert>}
      <Figures items={[
        { label: 'Units in stock', value: sum(PRODUCTS.map((p) => p.stock)) }, { label: 'Stock value at cost', value: formatPKR(sum(PRODUCTS.map((p) => p.stock * p.cost))) },
        { label: 'Products to reorder', value: alerts.length }, { label: 'Products with excess stock', value: all.filter((r) => r.status === 'excess').length },
      ]} />
      <div className="mt-6">
        <DataTable caption="Stock by product, most urgent first" rows={all.filter((r) => !filter || r.status === filter)} rowKey={(r) => r.p.id} columns={[
          { label: 'Product', cell: (r) => <ProductLine product={r.p} /> }, { label: 'In stock', right: true, cell: (r) => <span className="font-semibold">{r.p.stock}</span> },
          { label: 'Expected in Dec', right: true, cell: (r) => r.p.forecast[0] }, { label: 'Lasts for', right: true, cell: (r) => `${r.cover} days` }, { label: 'Reorder point', right: true, cell: (r) => r.reorderPoint },
          { label: 'Status', cell: (r) => <StockTag status={r.status} /> }, { label: 'Suggested order', right: true, cell: (r) => (r.reorder ? <span className="font-semibold">{r.reorder} units</span> : <span className="text-muted">None</span>) },
          { label: 'Plan', hidden: true, right: true, cell: (r) => <Link to={`/seller/inventory/${r.p.id}`} className="whitespace-nowrap font-semibold text-teal hover:underline">View plan</Link> },
        ]} />
      </div>
    </>
  );
}

const WEEKS = 12;
/** Stock at the end of each week, with demand from the monthly forecast. */
function project(p, extra) {
  let stock = p.stock;
  const out = [stock];
  for (let w = 1; w <= WEEKS; w += 1) {
    const month = Math.min(NEXT_MONTHS.length - 1, Math.floor(((w - 1) * 7 + 19) / 30.4));
    if (extra && w === 2) stock += extra;
    stock = Math.max(0, stock - (p.forecast[month] / 30.4) * 7);
    out.push(stock);
  }
  return out;
}

export function StockPlan() {
  const { id } = useParams();
  const [ordered, setOrdered] = useState(false);
  const p = productById(id);
  if (!p) return <EmptyState title="Product not found" />;
  const plan = stockPlan(p);
  const without = project(p, 0);
  const series = [{ name: 'Without a new order', color: SERIES.forecast, dashed: true, values: without }];
  if (plan.reorder) series.unshift({ name: `With ${plan.reorder} new units`, color: SERIES.actual, values: project(p, plan.reorder) });
  return (
    <>
      <Link to="/seller/inventory" className="text-sm font-semibold text-teal hover:underline">Back to inventory</Link>
      <div className="mb-6 mt-3 flex flex-wrap items-center gap-4"><h1 className="display text-3xl">{p.name}</h1><StockTag status={plan.status} /></div>
      <Figures items={[{ label: 'In stock', value: `${p.stock} units` }, { label: 'Expected sales per day', value: plan.daily.toFixed(1) }, { label: 'Stock lasts for', value: `${plan.cover} days` }, { label: 'Needed in the next 3 months', value: `${sum(p.forecast.slice(0, 3))} units` }]} />
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <Panel title="Estimated stock for the next 12 weeks" description="Based on the sales forecast. A new order arrives in week 2.">
          <LineChart label="Estimated stock per week" format={(v) => String(Math.round(v))} height={310} labels={Array.from({ length: WEEKS + 1 }, (_, i) => (i ? `Wk ${i}` : 'Now'))} series={series} lines={[{ value: plan.reorderPoint, label: `Reorder point: ${plan.reorderPoint}` }]} />
        </Panel>
        <Panel title="Suggested order">
          {plan.reorder ? (
            <>
              <p className="display-narrow text-3xl font-bold">{plan.reorder} units</p>
              <p className="mt-1 text-sm text-muted">About {formatPKR(plan.reorder * p.cost)} at your cost</p>
              <dl className="mt-5 space-y-2 border-t border-line pt-4 text-sm">
                {[[`Delivery time, ${LEAD_DAYS} days`, plan.daily * LEAD_DAYS], [`Safety stock, ${SAFETY_DAYS} days`, plan.daily * SAFETY_DAYS], [`Next ${COVER_DAYS} days`, plan.daily * COVER_DAYS]].map(([k, v]) => <div key={k} className="flex justify-between"><dt className="text-muted">{k}</dt><dd>{v.toFixed(1)}</dd></div>)}
                <div className="flex justify-between"><dt className="text-muted">Already in stock</dt><dd>−{p.stock}</dd></div>
                <div className="flex justify-between border-t border-line pt-2 font-semibold"><dt>Order, rounded up</dt><dd>{plan.reorder}</dd></div>
              </dl>
              {ordered ? <Alert tone="success" className="mt-5">The order is noted.</Alert> : <Button className="mt-5 w-full" onClick={() => setOrdered(true)}>Mark as ordered</Button>}
            </>
          ) : <p className="text-ink-soft">{plan.status === 'excess' ? 'No order is needed. The stock lasts much longer than usual, so a lower price may help to sell it.' : 'No order is needed yet.'}{plan.status === 'excess' && <Link to={`/seller/pricing/${p.id}`} className="mt-3 block text-sm font-semibold text-teal hover:underline">See the price suggestion</Link>}</p>}
        </Panel>
      </div>
    </>
  );
}
