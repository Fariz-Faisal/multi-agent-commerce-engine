/** Order Management (Module 7), customer screens and the administrators' payment records. */
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { cartApi, orderApi } from '../../api/endpoints';
import { DataTable, Figures, Panel, ProductLine, Tag } from '../../components/panels';
import { Alert, Button, ButtonLink, EmptyState, Field, PageHeader, Pagination, Select, Spinner, TextInput } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { formatDateTime, formatPKR } from '../../lib/format';
import { useLoad } from '../../lib/useLoad';

export const ORDER_STEPS = ['placed', 'confirmed', 'shipped', 'delivered'];
export const STATUS_LABEL = { on_hold: 'Being checked', placed: 'Placed', confirmed: 'Confirmed', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled' };
const TONE = { on_hold: 'warn', placed: 'warn', confirmed: 'plain', shipped: 'plain', delivered: 'good', cancelled: 'bad' };
export const PAYMENT = { card: 'Test card', cod: 'Cash on delivery' };
const PAYMENT_STATE = { paid: 'Paid', pending: 'Pending', refunded: 'Refunded', not_charged: 'Not charged', failed: 'Declined' };

export const OrderTag = ({ status, label }) => <Tag tone={TONE[status]}>{label || STATUS_LABEL[status]}</Tag>;
export const Loading = () => <div className="flex justify-center py-16"><Spinner className="h-8 w-8" /></div>;

export function Totals({ subtotal, deliveryFee, total }) {
  return (
    <dl className="space-y-2 text-sm">
      <div className="flex justify-between"><dt className="text-muted">Products</dt><dd>{formatPKR(subtotal)}</dd></div>
      <div className="flex justify-between"><dt className="text-muted">Delivery</dt><dd>{formatPKR(deliveryFee)}</dd></div>
      <div className="flex justify-between border-t border-line pt-3 text-lg font-bold"><dt>Total</dt><dd>{formatPKR(total)}</dd></div>
    </dl>
  );
}

/** items: [{ productId, name, imageUrl, category, unitPrice, quantity, lineTotal }] */
export function ItemList({ items }) {
  return (
    <ul className="divide-y divide-line">
      {items.map((i) => (
        <li key={i.productId} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
          <Link to={`/products/${i.productId}`} className="hover:underline"><ProductLine product={i} note={`${i.quantity} × ${formatPKR(i.unitPrice)}`} /></Link>
          <span className="whitespace-nowrap font-semibold">{formatPKR(i.lineTotal)}</span>
        </li>
      ))}
    </ul>
  );
}

// ------------------------------------------------------------------ cart
export function Cart() {
  const { data, error, loading, reload } = useLoad(() => cartApi.get(), []);
  const [busy, setBusy] = useState(null);
  const [problem, setProblem] = useState('');
  if (loading && !data) return <Loading />;
  if (error && !data) return <Alert tone="error">{error.message}</Alert>;
  const change = (id, action) => {
    setBusy(id);
    setProblem('');
    action().then(reload).catch((e) => setProblem(e.message)).finally(() => setBusy(null));
  };
  if (!data.items.length) return <><PageHeader title="Your cart" /><EmptyState title="Your cart is empty" action={<ButtonLink to="/search">Search products</ButtonLink>} /></>;
  const blocked = data.items.some((i) => !i.available || i.quantity > i.stockQuantity);
  return (
    <>
      <PageHeader title="Your cart" description="Prices and stock are checked again when you place the order." />
      {problem && <Alert tone="error" className="mb-6">{problem}</Alert>}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <Panel>
          <ul className="divide-y divide-line">
            {data.items.map((i) => (
              <li key={i.productId} className="flex flex-wrap items-center justify-between gap-4 py-4 first:pt-0 last:pb-0">
                <div className="min-w-60 flex-1">
                  <ProductLine product={i} note={!i.available ? 'No longer available' : i.quantity > i.stockQuantity ? `Only ${i.stockQuantity} left` : `${formatPKR(i.price)} each`} />
                </div>
                <div className="flex items-center rounded-md border border-line-strong">
                  <button type="button" className="h-9 w-9 hover:bg-ink/5 disabled:opacity-40" disabled={busy === i.productId || i.quantity <= 1} aria-label={`One less ${i.name}`} onClick={() => change(i.productId, () => cartApi.setQuantity(i.productId, i.quantity - 1))}>−</button>
                  <span className="w-8 text-center font-semibold" aria-live="polite">{i.quantity}</span>
                  <button type="button" className="h-9 w-9 hover:bg-ink/5 disabled:opacity-40" disabled={busy === i.productId || i.quantity >= Math.min(10, i.stockQuantity)} aria-label={`One more ${i.name}`} onClick={() => change(i.productId, () => cartApi.setQuantity(i.productId, i.quantity + 1))}>+</button>
                </div>
                <span className="w-28 text-right font-semibold">{formatPKR(i.price * i.quantity)}</span>
                <Button variant="ghost" size="sm" loading={busy === i.productId} onClick={() => change(i.productId, () => cartApi.remove(i.productId))}>Remove</Button>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Summary">
          <Totals {...data} />
          {blocked && <p className="mt-4 text-sm text-danger">Change the marked products before checkout.</p>}
          {blocked ? <Button className="mt-5 w-full" disabled>Go to checkout</Button> : <ButtonLink to="/checkout" className="mt-5 w-full">Go to checkout</ButtonLink>}
        </Panel>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ checkout
const CARD_CHOICES = [
  ['4242', 'Test card ending in 4242', 'Always approved. The payment is recorded as paid.'],
  ['0002', 'Test card ending in 0002', 'Always declined, to test a failed payment. No order is created.'],
];

export function Checkout() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { data, error, loading } = useLoad(() => cartApi.get(), []);
  const [address, setAddress] = useState({ name: user?.fullName || '', phone: user?.phone || '', street: '', city: 'Islamabad' });
  const [payment, setPayment] = useState('card');
  const [testCard, setTestCard] = useState('4242');
  const [fieldErrors, setFieldErrors] = useState({});
  const [problem, setProblem] = useState(null);
  const [sending, setSending] = useState(false);
  if (loading && !data) return <Loading />;
  if (error) return <Alert tone="error">{error.message}</Alert>;
  if (!data.items.length) return <EmptyState title="Your cart is empty" action={<ButtonLink to="/search">Search products</ButtonLink>} />;

  const input = (key, label, props = {}) => (
    <Field label={label} error={fieldErrors[key]}>{(f) => <TextInput {...f} {...props} value={address[key]} onChange={(e) => setAddress({ ...address, [key]: e.target.value })} />}</Field>
  );
  function submit(e) {
    e.preventDefault();
    setSending(true);
    setProblem(null);
    setFieldErrors({});
    orderApi.checkout({ address, payment, ...(payment === 'card' ? { testCard } : {}) })
      .then((r) => navigate(`/orders/${r.data.order.number}/confirmation`, { replace: true }))
      .catch((err) => {
        setFieldErrors(err.fieldErrors?.() || {});
        setProblem(err);
        setSending(false);
      });
  }
  const items = data.items.map((i) => ({ ...i, unitPrice: i.price, lineTotal: i.price * i.quantity }));
  return (
    <>
      <PageHeader title="Checkout" />
      {problem && (
        <Alert tone="error" title={problem.code === 'PAYMENT_DECLINED' ? 'Payment declined' : 'The order could not be placed'} className="mb-6">
          {problem.message}{problem.code === 'PAYMENT_DECLINED' && ' Choose the card ending in 4242 or cash on delivery.'}
        </Alert>
      )}
      <form onSubmit={submit} noValidate className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="space-y-6">
          <Panel title="Delivery address">
            <div className="grid gap-4 sm:grid-cols-2">
              {input('name', 'Full name', { autoComplete: 'name' })}
              {input('phone', 'Phone', { autoComplete: 'tel', placeholder: '+92 300 1234567' })}
              {input('street', 'Street address', { autoComplete: 'street-address', placeholder: 'House 12, Street 4, F-8/3' })}
              <Field label="City" error={fieldErrors.city}>{(f) => <Select {...f} value={address.city} onChange={(e) => setAddress({ ...address, city: e.target.value })}>{data.cities.map((c) => <option key={c}>{c}</option>)}</Select>}</Field>
            </div>
          </Panel>
          <Panel title="Payment" description="Payments are simulated for testing. No real card number is asked for and no money is charged.">
            <fieldset className="space-y-3">
              <legend className="sr-only">Payment method</legend>
              {[['card', 'Test card', 'Choose one of the two test cards below.'], ['cod', 'Cash on delivery', 'The payment is recorded as pending until delivery.']].map(([key, title, text]) => (
                <label key={key} className={`flex cursor-pointer gap-3 rounded-md border p-4 ${payment === key ? 'border-teal bg-teal-tint' : 'border-line-strong'}`}>
                  <input type="radio" name="payment" className="mt-1 accent-teal" checked={payment === key} onChange={() => setPayment(key)} />
                  <span><span className="block font-semibold">{title}</span><span className="text-sm text-ink-soft">{text}</span></span>
                </label>
              ))}
            </fieldset>
            {payment === 'card' && (
              <fieldset className="mt-4 space-y-2 border-l-2 border-teal pl-4">
                <legend className="mb-2 text-sm font-semibold">Test card</legend>
                {CARD_CHOICES.map(([last4, title, text]) => (
                  <label key={last4} className="flex cursor-pointer gap-3 text-sm">
                    <input type="radio" name="testCard" className="mt-1 accent-teal" checked={testCard === last4} onChange={() => setTestCard(last4)} />
                    <span><span className="font-semibold">{title}</span> <span className="text-ink-soft">{text}</span></span>
                  </label>
                ))}
              </fieldset>
            )}
          </Panel>
        </div>
        <Panel title="Your order">
          <ItemList items={items} />
          <div className="mt-4 border-t border-line pt-4"><Totals {...data} /></div>
          <Button type="submit" className="mt-5 w-full" loading={sending}>Place order</Button>
          <p className="mt-3 text-xs text-muted">Every order is checked by the Fraud Detection Agent before it reaches the seller.</p>
        </Panel>
      </form>
    </>
  );
}

// ------------------------------------------------------------------ orders
function Address({ order }) {
  const a = order.address;
  return <address className="text-sm not-italic leading-relaxed text-ink-soft">{a.name}<br />{a.street}<br />{a.city}<br />{a.phone}</address>;
}

const paymentText = (o) => `${PAYMENT[o.paymentMethod]}: ${(PAYMENT_STATE[o.paymentStatus] || o.paymentStatus || '').toLowerCase()}`;

export function OrderConfirmation() {
  const { number } = useParams();
  const { data, error, loading } = useLoad(() => orderApi.get(number), [number]);
  if (loading) return <Loading />;
  if (error) return <EmptyState title="Order not found" action={<ButtonLink to="/orders">Your orders</ButtonLink>} />;
  const { order } = data;
  return (
    <div className="mx-auto max-w-3xl">
      {order.underReview
        ? <Alert tone="warning" title="Your order was placed and is being checked">We check some orders before sending them to the seller. This usually takes a few hours; you can follow order {order.number} under Orders.</Alert>
        : <Alert tone="success" title="Your order has been placed">We recorded order {order.number}. You can follow it under Orders.</Alert>}
      <Panel className="mt-6" title={`Order ${order.number}`} description={`Placed on ${formatDateTime(order.placedAt)}`} action={<Button variant="secondary" size="sm" onClick={() => window.print()}>Print summary</Button>}>
        <ItemList items={order.items} />
        <div className="mt-5 grid gap-8 border-t border-line pt-5 sm:grid-cols-3">
          <div><h3 className="mb-2 text-sm font-semibold">Delivery to</h3><Address order={order} /></div>
          <div><h3 className="mb-2 text-sm font-semibold">Payment</h3><p className="text-sm text-ink-soft">{paymentText(order)} (simulated)</p></div>
          <Totals {...order} />
        </div>
      </Panel>
      <div className="mt-6 flex gap-3"><ButtonLink to={`/orders/${order.number}`}>Track order</ButtonLink><ButtonLink to="/search" variant="secondary">Continue shopping</ButtonLink></div>
    </div>
  );
}

export function Orders() {
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const { data, error, loading } = useLoad(() => orderApi.list({ status, page, pageSize: 20 }), [status, page]);
  return (
    <>
      <PageHeader title="Your orders" actions={
        <><label htmlFor="order-status" className="sr-only">Status</label>
          <Select id="order-status" className="w-44" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="">All orders</option>{Object.entries(STATUS_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select></>} />
      {error && <Alert tone="error">{error.message}</Alert>}
      {loading && !data ? <Loading /> : data && (data.orders.length === 0 ? <EmptyState title={status ? 'No orders with this status' : 'You have no orders yet'} action={<ButtonLink to="/search">Search products</ButtonLink>} /> : (
        <>
          <DataTable caption="Your orders, newest first" rows={data.orders} rowKey={(o) => o.number} columns={[
            { label: 'Order', cell: (o) => <><Link to={`/orders/${o.number}`} className="font-semibold text-teal hover:underline">{o.number}</Link><p className="text-xs text-muted">{formatDateTime(o.placedAt)}</p></> },
            { label: 'Products', cell: (o) => <ProductLine product={o.items[0]} note={o.items.length > 1 ? `and ${o.items.length - 1} more` : `Quantity ${o.items[0].quantity}`} /> },
            { label: 'Status', cell: (o) => <OrderTag status={o.status} /> },
            { label: 'Payment', cell: (o) => <span className="text-ink-soft">{paymentText(o)}</span> },
            { label: 'Total', right: true, cell: (o) => <span className="font-semibold">{formatPKR(o.total)}</span> },
          ]} />
          <div className="mt-4"><Pagination page={page} totalPages={Math.ceil(data.total / data.pageSize)} onChange={setPage} /></div>
        </>
      ))}
    </>
  );
}

function Progress({ status }) {
  const current = ORDER_STEPS.indexOf(status);
  return (
    <ol className="grid grid-cols-4">
      {ORDER_STEPS.map((step, i) => (
        <li key={step} aria-current={i === current ? 'step' : undefined} className="relative text-center">
          {i > 0 && <span className={`absolute right-1/2 top-3.5 h-0.5 w-full ${i <= current ? 'bg-teal' : 'bg-line'}`} aria-hidden="true" />}
          <span className={`relative mx-auto flex h-7 w-7 items-center justify-center rounded-full border-2 text-xs font-bold ${i <= current ? 'border-teal bg-teal text-white' : 'border-line-strong bg-surface text-muted'}`}>{i <= current ? '✓' : i + 1}</span>
          <span className={`mt-2 block text-sm ${i === current ? 'font-semibold' : 'text-muted'}`}>{STATUS_LABEL[step]}</span>
        </li>
      ))}
    </ol>
  );
}

export function Timeline({ history }) {
  return (
    <ol className="space-y-3 border-l-2 border-line pl-5">
      {history.map((h, i) => (
        <li key={i} className="relative">
          <span className="absolute -left-[1.6rem] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-surface bg-teal" aria-hidden="true" />
          <p className="text-sm"><span className="font-semibold">{STATUS_LABEL[h.status]}</span> <span className="text-muted">· {formatDateTime(h.at)}</span></p>
          {h.note && <p className="text-sm text-ink-soft">{h.note}</p>}
        </li>
      ))}
    </ol>
  );
}

export function OrderDetail() {
  const { number } = useParams();
  const { data, error, loading, reload } = useLoad(() => orderApi.get(number), [number]);
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState('Ordered by mistake');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  if (loading && !data) return <Loading />;
  if (error && !data) return <EmptyState title="Order not found" action={<ButtonLink to="/orders">Your orders</ButtonLink>} />;
  const { order, cancelReasons } = data;
  const canCancel = ['placed', 'confirmed', 'on_hold'].includes(order.status);
  const cancel = () => {
    setBusy(true);
    orderApi.cancel(order.number, reason).then(() => { setAsking(false); return reload(); }).catch((e) => setProblem(e.message)).finally(() => setBusy(false));
  };
  return (
    <>
      <Link to="/orders" className="text-sm font-semibold text-teal hover:underline">Back to orders</Link>
      <div className="mb-6 mt-3 flex flex-wrap items-center gap-4">
        <h1 className="display text-3xl">Order {order.number}</h1><OrderTag status={order.status} />
        {canCancel && !asking && <Button variant="danger" size="sm" className="ml-auto" onClick={() => setAsking(true)}>Cancel order</Button>}
      </div>
      {problem && <Alert tone="error" className="mb-6">{problem}</Alert>}
      {order.underReview && <Alert tone="warning" className="mb-6">We are checking this order before it is sent to the seller.</Alert>}
      {asking && canCancel && (
        <Panel title="Cancel this order?" description="You can cancel until the order is shipped. A card payment is refunded and the stock returns to the shop." className="mb-6">
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Reason" className="w-72">{(f) => <Select {...f} value={reason} onChange={(e) => setReason(e.target.value)}>{cancelReasons.map((r) => <option key={r}>{r}</option>)}</Select>}</Field>
            <Button variant="danger" loading={busy} onClick={cancel}>Cancel order</Button>
            <Button variant="ghost" onClick={() => setAsking(false)}>Keep order</Button>
          </div>
        </Panel>
      )}
      <Panel title="Delivery status" description={`Placed on ${formatDateTime(order.placedAt)}`}>
        {order.status === 'cancelled' ? <p className="text-ink-soft">This order was cancelled{order.cancelReason ? `: ${order.cancelReason}` : ''}.</p>
          : order.status === 'on_hold' ? <p className="text-ink-soft">The order is being checked. Delivery starts after the check.</p> : <Progress status={order.status} />}
      </Panel>
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="space-y-6">
          <Panel title="Products"><ItemList items={order.items} /></Panel>
          <Panel title="History"><Timeline history={order.history} /></Panel>
        </div>
        <div className="space-y-6">
          <Panel title="Payment"><p className="mb-4 text-sm text-ink-soft">{paymentText(order)} (simulated)</p><Totals {...order} /></Panel>
          <Panel title="Delivery address"><Address order={order} /></Panel>
        </div>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ administrators
const PAY_TONE = { paid: 'good', pending: 'warn', refunded: 'plain', not_charged: 'plain', failed: 'bad' };

export function Payments() {
  const [page, setPage] = useState(1);
  const { data, error, loading } = useLoad(() => orderApi.payments({ page, pageSize: 25 }), [page]);
  return (
    <>
      <PageHeader title="Payment records" description="Simulated payments created by orders. Declined test cards are kept, because Fraud Detection counts them." />
      {error && <Alert tone="error">{error.message}</Alert>}
      {loading && !data ? <Loading /> : data && (
        <>
          <Figures items={[
            { label: 'Paid', value: formatPKR(data.summary.paid) }, { label: 'Pending (cash on delivery)', value: formatPKR(data.summary.pending) },
            { label: 'Refunded', value: formatPKR(data.summary.refunded) }, { label: 'Declined attempts', value: String(data.summary.failed) },
          ]} />
          <div className="mt-6">
            <DataTable caption="Simulated payments, newest first" rows={data.payments} rowKey={(p) => p.reference} columns={[
              { label: 'Payment', cell: (p) => <span className="font-mono font-semibold">{p.reference}</span> },
              { label: 'Order', cell: (p) => p.orderNumber || <span className="text-muted">No order</span> }, { label: 'Customer', cell: (p) => p.customer },
              { label: 'Date', cell: (p) => formatDateTime(p.createdAt) }, { label: 'Method', cell: (p) => `${PAYMENT[p.method]}${p.cardLast4 ? ` ${p.cardLast4}` : ''}` },
              { label: 'Status', cell: (p) => <Tag tone={PAY_TONE[p.status]}>{PAYMENT_STATE[p.status]}</Tag> },
              { label: 'Amount', right: true, cell: (p) => <span className="font-semibold">{formatPKR(p.amount)}</span> },
            ]} />
          </div>
          <div className="mt-4"><Pagination page={page} totalPages={Math.ceil(data.total / data.pageSize)} onChange={setPage} /></div>
        </>
      )}
    </>
  );
}
