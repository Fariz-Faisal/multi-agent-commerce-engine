/** Sales Forecasting (Module 9). Interface only. */
import { useState } from 'react';
import { Columns, LineChart, SERIES } from '../../components/charts';
import { DataTable, Figures, Panel, ProductLine } from '../../components/panels';
import { PageHeader, Select } from '../../components/ui';
import { MONTHS, NEXT_MONTHS, PRODUCTS, productById, SEASON, sum, unitsByMonth } from '../../prototype/data';

const short = (m) => m.replace(' 20', ' ');
const units = (v) => Math.round(v).toLocaleString('en-PK');
const SPREAD = [0.08, 0.11, 0.14, 0.17, 0.2, 0.23];

export default function Forecast() {
  const [product, setProduct] = useState('');
  const [months, setMonths] = useState(3);
  const chosen = product ? [productById(product)] : PRODUCTS;
  const sales = unitsByMonth(chosen);
  const predicted = unitsByMonth(chosen, 'predicted');
  const forecast = unitsByMonth(chosen, 'forecast').slice(0, months);
  const blank = (n) => Array(n).fill(null);
  const last = sales.at(-1);
  const total = sum(forecast);
  const before = sum(sales.slice(-months));
  const error = (a, p) => Math.abs(a - p) / a;
  const accuracy = 100 * (1 - sum(sales.map((s, i) => error(s, predicted[i]))) / sales.length);
  const peak = forecast.indexOf(Math.max(...forecast));
  const months12 = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return (
    <>
      <PageHeader title="Sales forecast" description="Expected demand, calculated from the sales of the last 12 months." actions={
        <div className="flex gap-3">
          <label htmlFor="fc-product" className="sr-only">Product</label>
          <Select id="fc-product" className="w-64" value={product} onChange={(e) => setProduct(e.target.value)}><option value="">All products</option>{PRODUCTS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
          <label htmlFor="fc-period" className="sr-only">Forecast period</label>
          <Select id="fc-period" className="w-44" value={months} onChange={(e) => setMonths(Number(e.target.value))}>{[1, 3, 6].map((n) => <option key={n} value={n}>Next {n === 1 ? 'month' : `${n} months`}</option>)}</Select>
        </div>} />
      <Figures items={[
        { label: `Expected sales, next ${months === 1 ? 'month' : `${months} months`}`, value: `${units(total)} units` },
        { label: `Change to the ${months === 1 ? 'month' : `${months} months`} before`, value: `${total >= before ? '+' : '−'}${Math.abs(((total - before) / before) * 100).toFixed(1)}%`, note: `${units(before)} units sold`, tone: total >= before ? 'good' : 'bad' },
        { label: 'Strongest month', value: NEXT_MONTHS[peak], note: `${units(forecast[peak])} units` },
        { label: 'Forecast accuracy', value: `${accuracy.toFixed(1)}%`, note: 'Average of the last 12 months' },
      ]} />
      <Panel className="mt-6" title="Demand forecast" description="Units sold per month. The shaded area shows the likely range.">
        <LineChart label="Units sold and forecast per month" format={units} height={300} labels={[...MONTHS, ...NEXT_MONTHS.slice(0, months)].map(short)}
          series={[{ name: 'Actual sales', color: SERIES.actual, values: [...sales, ...blank(months)] }, { name: 'Forecast', color: SERIES.forecast, dashed: true, values: [...blank(11), last, ...forecast] }]}
          band={{ color: SERIES.forecast, low: [...blank(11), last, ...forecast.map((v, i) => v * (1 - SPREAD[i]))], high: [...blank(11), last, ...forecast.map((v, i) => v * (1 + SPREAD[i]))] }} />
      </Panel>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Panel title="Predicted and actual sales" description="How close earlier forecasts were, in units per month.">
          <LineChart label="Predicted and actual units per month" format={units} height={240} labels={MONTHS.map(short)} series={[{ name: 'Actual sales', color: SERIES.actual, values: sales }, { name: 'Predicted', color: SERIES.forecast, dashed: true, values: predicted }]} />
        </Panel>
        <Panel title="Seasonal pattern" description="Sales compared with an average month (100).">
          <Columns label="Seasonal index per calendar month, average month is 100" labels={months12} values={SEASON.map((s) => Math.round(s * 100))} base={100} height={272} />
        </Panel>
      </div>
      <h2 className="mb-4 mt-8 text-xl font-semibold">Forecast by product</h2>
      <DataTable caption="Forecast by product" rows={chosen} rowKey={(p) => p.id} columns={[
        { label: 'Product', cell: (p) => <ProductLine product={p} note={p.brand} /> },
        { label: 'Sold in November', right: true, cell: (p) => units(p.sales.at(-1)) },
        ...NEXT_MONTHS.slice(0, months).map((m, i) => ({ label: m, right: true, cell: (p) => <span className="font-semibold">{units(p.forecast[i])}</span> })),
        { label: 'Yearly trend', right: true, cell: (p) => <span className={p.growth >= 0 ? 'text-teal' : 'text-danger'}>{p.growth >= 0 ? '↑' : '↓'} {Math.abs(p.growth * 100).toFixed(0)}%</span> },
      ]} />
    </>
  );
}
