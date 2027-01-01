/** Layout pieces shared by the seller, order and fraud screens. */
import { NavLink, Outlet, useLocation } from 'react-router';
import { ProductImage } from './ProductImage';
import { CountUp } from '../lib/motion';
import { ACCENTS } from '../lib/palette';

export function Panel({ title, description, action, children, className = '' }) {
  return (
    <section className={`min-w-0 rounded-lg border border-line bg-surface p-5 shadow-[0_1px_2px_rgb(26_34_51/0.05)] ${className}`}>
      {title && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div><h2 className="text-lg font-semibold">{title}</h2>{description && <p className="mt-1 text-sm text-muted">{description}</p>}</div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/** Headline figures in one bordered row. items: [{ label, value, note, tone }] */
export function Figures({ items }) {
  const tone = { good: 'text-teal', bad: 'text-danger' };
  return (
    <dl className="stagger grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line lg:grid-cols-4">
      {items.map((i, n) => (
        <div key={i.label} className="relative bg-surface px-5 py-4" style={{ '--i': n }}>
          <span className="absolute inset-x-0 top-0 h-1" style={{ background: ACCENTS[n % ACCENTS.length].solid }} aria-hidden="true" />
          <dt className="text-sm text-muted">{i.label}</dt>
          <dd className="display-narrow mt-1 text-2xl font-bold tabular-nums"><CountUp value={i.value} /></dd>
          {i.note && <dd className={`mt-0.5 text-sm ${tone[i.tone] || 'text-muted'}`}>{i.note}</dd>}
        </div>
      ))}
    </dl>
  );
}

/** columns: [{ label, right, cell(row) }] */
export function DataTable({ caption, columns, rows, rowKey }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-surface">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="border-b border-line text-muted">
          <tr>{columns.map((c) => <th key={c.label} scope="col" className={`px-4 py-3 font-semibold ${c.right ? 'text-right' : ''}`}>{c.hidden ? <span className="sr-only">{c.label}</span> : c.label}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((row) => (
            <tr key={rowKey(row)}>{columns.map((c) => <td key={c.label} className={`px-4 py-3 ${c.right ? 'text-right tabular-nums' : ''}`}>{c.cell(row)}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const TAG = {
  good: 'bg-teal-tint text-teal-dark', warn: 'bg-marker-tint text-marker-ink', bad: 'bg-danger-tint text-danger', plain: 'bg-ink/5 text-ink-soft',
};
export function Tag({ tone = 'plain', children }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${TAG[tone]}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />{children}
    </span>
  );
}

export function ProductLine({ product, note }) {
  return (
    <div className="flex items-center gap-3">
      <ProductImage src={product.imageUrl} category={product.category?.slug || product.category} className="h-11 w-11 shrink-0 rounded" />
      <div className="min-w-0"><p className="font-semibold leading-snug">{product.name}</p>{note && <p className="text-xs text-muted">{note}</p>}</div>
    </div>
  );
}

const TABS = [['/seller/analytics', 'Analytics'], ['/seller/orders', 'Orders'], ['/seller/forecast', 'Sales forecast'], ['/seller/inventory', 'Inventory'], ['/seller/pricing', 'Smart pricing']];

export function TabRow({ tabs, label }) {
  const { pathname } = useLocation();
  return (
    <nav aria-label={label} className="flex gap-6 overflow-x-auto border-b border-line">
      {tabs.map(([to, text, end]) => {
        const active = end ? pathname === to : pathname.startsWith(to);
        return <NavLink key={to} to={to} end={end} className={`-mb-px whitespace-nowrap border-b-[3px] py-3 text-sm font-semibold transition-colors ${active ? 'border-accent text-accent-dark' : 'border-transparent text-muted hover:border-line-strong hover:text-ink'}`}>{text}</NavLink>;
      })}
    </nav>
  );
}

/** Shown on the screens of Modules 10-12, which have an interface but no backend yet. */
export function PreviewNote() {
  return (
    <p data-preview-note className="bg-warn-tint px-4 py-2 text-center text-sm text-marker-ink">
      Design preview: this screen shows sample data and is not connected to the backend yet.
    </p>
  );
}

/** Seller centre tabs. Orders (Module 7) and Sales forecast (Module 9) are live; the other tabs are still design previews. */
const LIVE_TABS = ['/seller/orders', '/seller/forecast'];
export function SellerCentre() {
  const { pathname } = useLocation();
  return (
    <>
      {!LIVE_TABS.some((t) => pathname.startsWith(t)) && <PreviewNote />}
      <div className="mx-auto max-w-7xl px-4 pb-10 pt-4 sm:px-6">
        <TabRow tabs={TABS} label="Seller centre" />
        <div className="mt-8"><Outlet /></div>
      </div>
    </>
  );
}
/** Page container for the order and fraud screens. */
export function WidePage() {
  return <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6"><Outlet /></div>;
}
