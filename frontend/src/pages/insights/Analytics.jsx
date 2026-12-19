/** Seller Analytics (Module 10). Interface only. */
import { useState } from 'react';
import { Link } from 'react-router';
import { Bars, compact, LineChart, SERIES } from '../../components/charts';
import { DataTable, Figures, Panel, ProductLine, Tag } from '../../components/panels';
import { Button, ButtonLink, Field, PageHeader, Select } from '../../components/ui';
import { formatPKR } from '../../lib/format';
import { MONTHS, PRODUCTS, productById, revenueByMonth, sum, unitsByMonth } from '../../prototype/data';

const short = (m) => m.replace(' 20', ' ');
const rs = (v) => `Rs ${compact(v)}`;
const units = (v) => Math.round(v).toLocaleString('en-PK');
const UNITS_PER_ORDER = 1.3;
const ordersOf = (u) => Math.round(u / UNITS_PER_ORDER);
/** Figures of one product over the last n months. */
const summary = (p, n) => {
  const now = sum(p.sales.slice(-n));
  const before = n <= 6 ? sum(p.sales.slice(-2 * n, -n)) : null;
  return { units: now, revenue: now * p.price, profit: now * (p.price - p.cost), change: before ? (now - before) / before : null };
};
const Change = ({ value }) => (value === null ? <span className="text-muted">No earlier data</span> : <span className={value >= 0 ? 'text-teal' : 'text-danger'}>{value >= 0 ? '+' : '−'}{Math.abs(value * 100).toFixed(1)}%</span>);
const PERIODS = [[3, 'Last 3 months'], [6, 'Last 6 months'], [12, 'Last 12 months']];

function Period({ value, onChange }) {
  return <><label htmlFor="period" className="sr-only">Period</label><Select id="period" className="w-44" value={value} onChange={(e) => onChange(Number(e.target.value))}>{PERIODS.map(([n, l]) => <option key={n} value={n}>{l}</option>)}</Select></>;
}

export function Analytics() {
  const [n, setN] = useState(6);
  const rows = PRODUCTS.map((p) => ({ p, ...summary(p, n) })).sort((a, b) => b.revenue - a.revenue);
  const revenue = revenueByMonth(PRODUCTS);
  const soldUnits = unitsByMonth(PRODUCTS);
  const now = sum(revenue.slice(-n));
  const before = n <= 6 ? sum(revenue.slice(-2 * n, -n)) : null;
  const orders = soldUnits.slice(-n).map(ordersOf);
  const weak = [...rows].sort((a, b) => a.p.growth - b.p.growth).slice(0, 3);
  return (
    <>
      <PageHeader title="Sales analytics" description={`${MONTHS.at(-n)} to ${MONTHS.at(-1)}`} actions={<div className="flex flex-wrap gap-3"><Period value={n} onChange={setN} /><ButtonLink to="/seller/analytics/compare" variant="secondary">Compare products</ButtonLink><ButtonLink to="/seller/analytics/report">Create report</ButtonLink></div>} />
      <Figures items={[
        { label: 'Revenue', value: rs(now), note: before ? `${now >= before ? '+' : '−'}${Math.abs(((now - before) / before) * 100).toFixed(1)}% to the ${n} months before` : undefined, tone: before && now >= before ? 'good' : 'bad' },
        { label: 'Orders', value: units(sum(orders)) }, { label: 'Units sold', value: units(sum(soldUnits.slice(-n))) },
        { label: 'Average order value', value: formatPKR(now / sum(orders)) },
      ]} />
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Panel title="Revenue per month"><LineChart label="Revenue per month" format={compact} height={260} labels={MONTHS.slice(-n).map(short)} series={[{ name: 'Revenue (Rs)', color: SERIES.actual, values: revenue.slice(-n) }]} /></Panel>
        <Panel title="Orders per month"><LineChart label="Orders per month" height={260} labels={MONTHS.slice(-n).map(short)} series={[{ name: 'Orders', color: SERIES.actual, values: orders }]} /></Panel>
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Panel title="Top-selling products" description="By revenue"><Bars label="Top-selling products by revenue" format={rs} rows={rows.slice(0, 5).map((r) => ({ label: r.p.name, value: r.revenue }))} /></Panel>
        <Panel title="Underperforming products" description="Products with the weakest sales trend over the year">
          <ul className="divide-y divide-line">
            {weak.map(({ p, units: u }) => (
              <li key={p.id} className="flex items-center justify-between gap-4 py-3.5 first:pt-0">
                <ProductLine product={p} note={`${units(u)} units sold, ${p.stock} in stock`} />
                <div className="text-right">{p.growth < 0 ? <Tag tone="bad">Falling {Math.abs(p.growth * 100).toFixed(0)}%</Tag> : <Tag>Growing only {(p.growth * 100).toFixed(0)}%</Tag>}<Link to={`/seller/pricing/${p.id}`} className="mt-1 block text-xs font-semibold text-teal hover:underline">Check the price</Link></div>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </>
  );
}

export function CompareProducts() {
  const [n, setN] = useState(6);
  const [ids, setIds] = useState([37, 53, 117]);
  const colors = [SERIES.actual, SERIES.forecast, SERIES.third];
  const chosen = ids.map(productById);
  const line = (label, value) => ({ label, value });
  const facts = [line('Units sold', (s) => units(s.units)), line('Revenue', (s) => formatPKR(s.revenue)), line('Profit before other costs', (s) => formatPKR(s.profit)), line('Change to the period before', (s) => <Change value={s.change} />), line('Current price', (s, p) => formatPKR(p.price)), line('In stock', (s, p) => p.stock)];
  return (
    <>
      <Link to="/seller/analytics" className="text-sm font-semibold text-teal hover:underline">Back to analytics</Link>
      <div className="mt-3"><PageHeader title="Compare products" actions={<Period value={n} onChange={setN} />} /></div>
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        {ids.map((id, i) => <Field key={i} label={`Product ${i + 1}`}>{(f) => <Select {...f} value={id} onChange={(e) => setIds(ids.map((x, j) => (j === i ? Number(e.target.value) : x)))}>{PRODUCTS.filter((p) => p.id === id || !ids.includes(p.id)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>}</Field>)}
      </div>
      <Panel title="Units sold per month"><LineChart label="Units sold per month by product" height={290} labels={MONTHS.slice(-n).map(short)} series={chosen.map((p, i) => ({ name: p.name, color: colors[i], values: p.sales.slice(-n) }))} /></Panel>
      <div className="mt-6"><DataTable caption="Product comparison" rows={facts} rowKey={(r) => r.label} columns={[{ label: 'Figure', cell: (r) => <span className="text-muted">{r.label}</span> }, ...chosen.map((p) => ({ label: p.name, right: true, cell: (r) => <span className="font-medium">{r.value(summary(p, n), p)}</span> }))]} /></div>
    </>
  );
}

export function Report() {
  const [n, setN] = useState(3);
  const rows = PRODUCTS.map((p) => ({ p, ...summary(p, n) })).sort((a, b) => b.revenue - a.revenue);
  const total = sum(rows.map((r) => r.revenue));
  return (
    <>
      <Link to="/seller/analytics" className="text-sm font-semibold text-teal hover:underline">Back to analytics</Link>
      <div className="mt-3"><PageHeader title="Sales report" actions={<div className="flex gap-3"><Period value={n} onChange={setN} /><Button onClick={() => window.print()}>Print or save as PDF</Button></div>} /></div>
      <Panel>
        <div className="mb-6 flex flex-wrap justify-between gap-4 border-b border-line pb-5"><div><p className="text-xl font-bold">Demo Seller</p><p className="text-sm text-muted">Sales report, {MONTHS.at(-n)} to {MONTHS.at(-1)}</p></div><p className="text-sm text-muted">Created on 19 Dec 2026</p></div>
        <h2 className="mb-2 font-semibold">Summary</h2>
        <p className="max-w-3xl text-ink-soft">{units(sum(rows.map((r) => r.units)))} units were sold for {formatPKR(total)}. {rows[0].p.name} brought the most revenue, {((rows[0].revenue / total) * 100).toFixed(0)}% of the total. {[...rows].sort((a, b) => a.units - b.units)[0].p.name} sold the fewest units.</p>
        <div className="mt-6">
          <DataTable caption="Sales by product" rows={[...rows, { total: true }]} rowKey={(r) => r.p?.id || 'total'} columns={[
            { label: 'Product', cell: (r) => (r.total ? <strong>Total</strong> : r.p.name) }, { label: 'Units sold', right: true, cell: (r) => (r.total ? <strong>{units(sum(rows.map((x) => x.units)))}</strong> : units(r.units)) },
            { label: 'Revenue', right: true, cell: (r) => (r.total ? <strong>{formatPKR(total)}</strong> : formatPKR(r.revenue)) }, { label: 'Share', right: true, cell: (r) => (r.total ? <strong>100%</strong> : `${((r.revenue / total) * 100).toFixed(1)}%`) },
            { label: 'Change', right: true, cell: (r) => !r.total && <Change value={r.change} /> },
          ]} />
        </div>
      </Panel>
    </>
  );
}
