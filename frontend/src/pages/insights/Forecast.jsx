/** Sales Forecasting (Module 9): demand forecast from the Sales Forecasting Agent. */
import { useState } from 'react';
import { Link } from 'react-router';
import { forecastApi } from '../../api/endpoints';
import { Columns, LineChart, SERIES } from '../../components/charts';
import { DataTable, Figures, Panel, ProductLine } from '../../components/panels';
import { Alert, EmptyState, PageHeader, Select } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useLoad } from '../../lib/useLoad';
import { Loading } from '../orders/CustomerOrders';

const NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const label = (m) => `${NAMES[Number(m.slice(5, 7)) - 1]} ${m.slice(2, 4)}`;
const longLabel = (m) => `${NAMES[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
const units = (v) => Math.round(v).toLocaleString('en-PK');
const SHOWN = 12; // months of history on the main chart

export default function Forecast() {
  const { user } = useAuth();
  const [productId, setProductId] = useState('');
  const [months, setMonths] = useState(3);
  const { data, error, loading } = useLoad(() => forecastApi.get({ productId, months }), [productId, months]);

  if (loading && !data) return <Loading />;
  if (error && !data) {
    return error.code === 'NOT_ENOUGH_HISTORY'
      ? <EmptyState title="Not enough sales yet">{error.message}</EmptyState>
      : <Alert tone="error">{error.message}</Alert>;
  }
  const { series, summary } = data;
  const n = data.months.length;
  const h = data.forecastMonths.length;
  const blank = (k) => Array(k).fill(null);
  const recent = series.actual.slice(-SHOWN);
  const last = recent.at(-1);
  const tested = data.months.map((m, i) => ({ m, actual: series.actual[i], predicted: series.backtest[i] })).filter((r) => r.predicted !== null);
  const change = summary.change;
  const period = h === 1 ? 'month' : `${h} months`;

  return (
    <>
      <PageHeader title="Sales forecast" description={`Expected demand, calculated by the Sales Forecasting Agent from ${n} months of orders${user?.role === 'admin' ? ' on the whole platform' : ' for your products'}.`} actions={
        <div className="flex flex-wrap gap-3">
          <label htmlFor="fc-product" className="sr-only">Product</label>
          <Select id="fc-product" className="w-64" value={productId} onChange={(e) => setProductId(e.target.value)}>
            <option value="">All products</option>{data.choices.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
          <label htmlFor="fc-period" className="sr-only">Forecast period</label>
          <Select id="fc-period" className="w-44" value={months} onChange={(e) => setMonths(Number(e.target.value))}>{[1, 3, 6].map((k) => <option key={k} value={k}>Next {k === 1 ? 'month' : `${k} months`}</option>)}</Select>
        </div>} />
      {data.degraded && <Alert tone="warning" className="mb-6">The AI service is unavailable. This is a simple three-month average without season or trend.</Alert>}
      <div className={loading ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
        <Figures items={[
          { label: `Expected sales, next ${period}`, value: `${units(summary.expected)} units` },
          { label: `Change to the ${period} before`, value: change === null ? '—' : `${change >= 0 ? '+' : '−'}${Math.abs(change * 100).toFixed(1)}%`, note: `${units(summary.previous)} units sold`, tone: change !== null && change >= 0 ? 'good' : 'bad' },
          { label: 'Strongest month', value: longLabel(summary.peakMonth), note: `${units(summary.peakUnits)} units` },
          { label: 'Forecast accuracy', value: summary.accuracy === null ? '—' : `${summary.accuracy.toFixed(1)}%`, note: summary.backtestMonths ? `Tested on the last ${summary.backtestMonths} months` : 'Not measured' },
        ]} />

        <Panel className="mt-6" title="Demand forecast" description="Units sold per month. The shaded area shows the likely range (80%); it widens further ahead.">
          <LineChart label="Units sold and forecast per month" format={units} height={300}
            labels={[...data.months.slice(-SHOWN), ...data.forecastMonths].map(label)}
            series={[
              { name: 'Actual sales', color: SERIES.actual, values: [...recent, ...blank(h)] },
              { name: 'Forecast', color: SERIES.forecast, dashed: true, values: [...blank(SHOWN - 1), last, ...series.forecast] },
            ]}
            band={{ color: SERIES.forecast, low: [...blank(SHOWN - 1), last, ...series.low], high: [...blank(SHOWN - 1), last, ...series.high] }} />
        </Panel>

        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <Panel title="Predicted and actual sales" description="Backtest: each month was predicted only from the months before it.">
            {tested.length ? (
              <LineChart label="Predicted and actual units per month" format={units} height={240} labels={tested.map((r) => label(r.m))}
                series={[{ name: 'Actual sales', color: SERIES.actual, values: tested.map((r) => r.actual) }, { name: 'Predicted', color: SERIES.forecast, dashed: true, values: tested.map((r) => Math.round(r.predicted)) }]} />
            ) : <p className="text-sm text-muted">Not available in basic mode.</p>}
          </Panel>
          <Panel title="Seasonal pattern" description="Sales compared with an average month (100), learned from all products.">
            <Columns label="Seasonal index per calendar month, average month is 100" labels={NAMES} values={data.seasonalIndex.map((s) => Math.round(s * 100))} base={100} height={272} />
          </Panel>
        </div>

        {data.insights.length > 0 && (
          <Panel className="mt-6" title="What the agent noticed">
            <ul className="list-disc space-y-1.5 pl-5 text-ink-soft">{data.insights.map((i) => <li key={i}>{i}</li>)}</ul>
            {data.taskId && user?.role === 'admin' && <Link to={`/admin/agents/tasks/${data.taskId}`} className="mt-4 inline-block text-sm font-semibold text-teal hover:underline">See the agent task #{data.taskId}</Link>}
          </Panel>
        )}

        <h2 className="mb-4 mt-8 text-xl font-semibold">Forecast by product</h2>
        <DataTable caption="Forecast by product" rows={data.products} rowKey={(p) => p.id} columns={[
          { label: 'Product', cell: (p) => <ProductLine product={p} note={p.brand} /> },
          { label: `Sold in ${longLabel(data.months[n - 1])}`, right: true, cell: (p) => units(p.lastMonth) },
          ...data.forecastMonths.map((m, i) => ({ label: longLabel(m), right: true, cell: (p) => <span className="font-semibold">{units(p.forecast[i])}</span> })),
          { label: 'Yearly trend', right: true, cell: (p) => <span className={p.trendPerYear >= 0 ? 'text-teal' : 'text-danger'}>{p.trendPerYear >= 0 ? '↑' : '↓'} {Math.abs(p.trendPerYear * 100).toFixed(0)}%</span> },
          { label: 'Accuracy', right: true, cell: (p) => (p.accuracy === null ? '—' : `${p.accuracy.toFixed(0)}%`) },
        ]} />
      </div>
    </>
  );
}
