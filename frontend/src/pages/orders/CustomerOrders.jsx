/** Order Management (Module 7), customer screens. Interface only, see prototype/data.js. */
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { DataTable, Panel, ProductLine, Tag } from '../../components/panels';
import { Alert, Button, ButtonLink, EmptyState, Field, PageHeader, Select, TextInput } from '../../components/ui';
import { formatDateTime, formatPKR } from '../../lib/format';
import { ORDER_STEPS, orderTotals, PAYMENT } from '../../prototype/data';
import { useStore } from '../../prototype/store';

const TONE = { Placed: 'warn', Confirmed: 'plain', Shipped: 'plain', Delivered: 'good', Cancelled: 'bad' };
export const OrderTag = ({ status }) => <Tag tone={TONE[status]}>{status}</Tag>;

export function Totals({ items }) {
  const { subtotal, delivery, total } = orderTotals(items);
  return (
    <dl className="space-y-2 text-sm">
      <div className="flex justify-between"><dt className="text-muted">Products</dt><dd>{formatPKR(subtotal)}</dd></div>
      <div className="flex justify-between"><dt className="text-muted">Delivery</dt><dd>{formatPKR(delivery)}</dd></div>
      <div className="flex justify-between border-t border-line pt-3 text-lg font-bold"><dt>Total</dt><dd>{formatPKR(total)}</dd></div>
    </dl>
  );
}

export function ItemList({ items }) {
  return (
    <ul className="divide-y divide-line">
      {items.map(({ product, quantity }) => (
        <li key={product.id} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
          <ProductLine product={product} note={`${quantity} × ${formatPKR(product.price)}`} />
          <span className="whitespace-nowrap font-semibold">{formatPKR(product.price * quantity)}</span>
        </li>
      ))}
    </ul>
  );
}

export function Cart() {
  const { cart, setQuantity } = useStore();
  if (!cart.length) return <><PageHeader title="Your cart" /><EmptyState title="Your cart is empty" action={<ButtonLink to="/search">Search products</ButtonLink>} /></>;
  return (
    <>
      <PageHeader title="Your cart" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <Panel>
          <ul className="divide-y divide-line">
            {cart.map(({ product, quantity }) => (
              <li key={product.id} className="flex flex-wrap items-center justify-between gap-4 py-4 first:pt-0 last:pb-0">
                <div className="min-w-60 flex-1"><ProductLine product={product} note={`${formatPKR(product.price)} each`} /></div>
                <div className="flex items-center rounded-md border border-line-strong">
                  <button type="button" className="h-9 w-9 hover:bg-ink/5" aria-label={`One less ${product.name}`} onClick={() => setQuantity(product.id, quantity - 1)}>−</button>
                  <span className="w-8 text-center font-semibold">{quantity}</span>
                  <button type="button" className="h-9 w-9 hover:bg-ink/5" aria-label={`One more ${product.name}`} onClick={() => setQuantity(product.id, quantity + 1)}>+</button>
                </div>
                <span className="w-24 text-right font-semibold">{formatPKR(product.price * quantity)}</span>
                <Button variant="ghost" size="sm" onClick={() => setQuantity(product.id, 0)}>Remove</Button>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Summary">
          <Totals items={cart} />
          <ButtonLink to="/checkout" className="mt-5 w-full">Go to checkout</ButtonLink>
        </Panel>
      </div>
    </>
  );
}

const CITIES = ['Islamabad', 'Rawalpindi', 'Lahore', 'Karachi', 'Faisalabad', 'Multan', 'Peshawar', 'Quetta'];

export function Checkout() {
  const { cart, placeOrder } = useStore();
  const navigate = useNavigate();
  const [address, setAddress] = useState({ name: 'Demo Customer', phone: '+92 300 1234567', street: 'House 12, Street 4, F-8/3', city: 'Islamabad' });
  const [payment, setPayment] = useState('card');
  const [tried, setTried] = useState(false);
  const missing = (key) => (tried && !address[key].trim() ? 'This field is required.' : undefined);
  const input = (key, label, props = {}) => (
    <Field label={label} error={missing(key)}>{(f) => <TextInput {...f} {...props} value={address[key]} onChange={(e) => setAddress({ ...address, [key]: e.target.value })} />}</Field>
  );
  if (!cart.length) return <EmptyState title="Your cart is empty" action={<ButtonLink to="/search">Search products</ButtonLink>} />;
  function submit(e) {
    e.preventDefault();
    setTried(true);
    if (Object.values(address).every((v) => v.trim())) navigate(`/orders/${placeOrder(address, payment)}/confirmation`, { replace: true });
  }
  return (
    <>
      <PageHeader title="Checkout" />
      <form onSubmit={submit} noValidate className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="space-y-6">
          <Panel title="Delivery address">
            <div className="grid gap-4 sm:grid-cols-2">
              {input('name', 'Full name')}{input('phone', 'Phone')}{input('street', 'Street address')}
              <Field label="City">{(f) => <Select {...f} value={address.city} onChange={(e) => setAddress({ ...address, city: e.target.value })}>{CITIES.map((c) => <option key={c}>{c}</option>)}</Select>}</Field>
            </div>
          </Panel>
          <Panel title="Payment" description="Payments are simulated for testing. No money is charged.">
            <fieldset className="space-y-3">
              <legend className="sr-only">Payment method</legend>
              {[['card', 'A test card ending in 4242 is used. The payment is recorded as paid.'], ['cod', 'The payment is recorded as pending until delivery.']].map(([key, text]) => (
                <label key={key} className={`flex cursor-pointer gap-3 rounded-md border p-4 ${payment === key ? 'border-teal bg-teal-tint' : 'border-line-strong'}`}>
                  <input type="radio" name="payment" className="mt-1 accent-teal" checked={payment === key} onChange={() => setPayment(key)} />
                  <span><span className="block font-semibold">{PAYMENT[key]}</span><span className="text-sm text-ink-soft">{text}</span></span>
                </label>
              ))}
            </fieldset>
          </Panel>
        </div>
        <Panel title="Your order">
          <ItemList items={cart} />
          <div className="mt-4 border-t border-line pt-4"><Totals items={cart} /></div>
          <Button type="submit" className="mt-5 w-full">Place order</Button>
        </Panel>
      </form>
    </>
  );
}

const paymentState = (o) => (o.status === 'Cancelled' ? (o.payment === 'card' ? 'Refunded' : 'Not charged') : o.payment === 'card' || o.status === 'Delivered' ? 'Paid' : 'Pending');

function Address({ order }) {
  const a = order.address;
  return <address className="text-sm not-italic leading-relaxed text-ink-soft">{a.name}<br />{a.street}<br />{a.city}<br />{a.phone}</address>;
}

export function OrderConfirmation() {
  const { number } = useParams();
  const order = useStore().orders.find((o) => o.number === number);
  if (!order) return <EmptyState title="Order not found" action={<ButtonLink to="/orders">Your orders</ButtonLink>} />;
  return (
    <div className="mx-auto max-w-3xl">
      <Alert tone="success" title="Your order has been placed">We recorded order {order.number}. You can follow it under Orders.</Alert>
      <Panel className="mt-6" title={`Order ${order.number}`} description={`Placed on ${formatDateTime(order.placedAt)}`} action={<Button variant="secondary" size="sm" onClick={() => window.print()}>Print summary</Button>}>
        <ItemList items={order.items} />
        <div className="mt-5 grid gap-8 border-t border-line pt-5 sm:grid-cols-3">
          <div><h3 className="mb-2 text-sm font-semibold">Delivery to</h3><Address order={order} /></div>
          <div><h3 className="mb-2 text-sm font-semibold">Payment</h3><p className="text-sm text-ink-soft">{PAYMENT[order.payment]}<br />{paymentState(order)} (simulated)</p></div>
          <Totals items={order.items} />
        </div>
      </Panel>
      <div className="mt-6 flex gap-3"><ButtonLink to={`/orders/${order.number}`}>Track order</ButtonLink><ButtonLink to="/search" variant="secondary">Continue shopping</ButtonLink></div>
    </div>
  );
}

export function Orders() {
  const { orders } = useStore();
  const [status, setStatus] = useState('');
  const rows = orders.filter((o) => !status || o.status === status);
  return (
    <>
      <PageHeader title="Your orders" actions={
        <><label htmlFor="order-status" className="sr-only">Status</label>
          <Select id="order-status" className="w-44" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All orders</option>{[...ORDER_STEPS, 'Cancelled'].map((s) => <option key={s}>{s}</option>)}
          </Select></>} />
      {rows.length === 0 ? <EmptyState title="No orders with this status" /> : (
        <DataTable caption="Your orders, newest first" rows={rows} rowKey={(o) => o.number} columns={[
          { label: 'Order', cell: (o) => <><Link to={`/orders/${o.number}`} className="font-semibold text-teal hover:underline">{o.number}</Link><p className="text-xs text-muted">{formatDateTime(o.placedAt)}</p></> },
          { label: 'Products', cell: (o) => <ProductLine product={o.items[0].product} note={o.items.length > 1 ? `and ${o.items.length - 1} more` : `Quantity ${o.items[0].quantity}`} /> },
          { label: 'Status', cell: (o) => <OrderTag status={o.status} /> },
          { label: 'Payment', cell: (o) => <span className="text-ink-soft">{PAYMENT[o.payment]}, {paymentState(o).toLowerCase()}</span> },
          { label: 'Total', right: true, cell: (o) => <span className="font-semibold">{formatPKR(orderTotals(o.items).total)}</span> },
        ]} />
      )}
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
          <span className={`mt-2 block text-sm ${i === current ? 'font-semibold' : 'text-muted'}`}>{step}</span>
        </li>
      ))}
    </ol>
  );
}

export function OrderDetail() {
  const { number } = useParams();
  const { orders, setOrderStatus } = useStore();
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState('Ordered by mistake');
  const order = orders.find((o) => o.number === number);
  if (!order) return <EmptyState title="Order not found" action={<ButtonLink to="/orders">Your orders</ButtonLink>} />;
  const canCancel = ['Placed', 'Confirmed'].includes(order.status);
  return (
    <>
      <Link to="/orders" className="text-sm font-semibold text-teal hover:underline">Back to orders</Link>
      <div className="mb-6 mt-3 flex flex-wrap items-center gap-4">
        <h1 className="display text-3xl">Order {order.number}</h1><OrderTag status={order.status} />
        {canCancel && !asking && <Button variant="danger" size="sm" className="ml-auto" onClick={() => setAsking(true)}>Cancel order</Button>}
      </div>
      {asking && canCancel && (
        <Panel title="Cancel this order?" description="You can cancel until the order is shipped. A simulated card payment is recorded as refunded." className="mb-6">
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Reason" className="w-72">{(f) => <Select {...f} value={reason} onChange={(e) => setReason(e.target.value)}>{['Ordered by mistake', 'Found a better price', 'Delivery takes too long', 'Other reason'].map((r) => <option key={r}>{r}</option>)}</Select>}</Field>
            <Button variant="danger" onClick={() => { setOrderStatus(order.number, 'Cancelled'); setAsking(false); }}>Cancel order</Button>
            <Button variant="ghost" onClick={() => setAsking(false)}>Keep order</Button>
          </div>
        </Panel>
      )}
      <Panel title="Delivery status" description={`Placed on ${formatDateTime(order.placedAt)}`}>
        {order.status === 'Cancelled' ? <p className="text-ink-soft">This order was cancelled.</p> : <Progress status={order.status} />}
      </Panel>
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <Panel title="Products"><ItemList items={order.items} /></Panel>
        <div className="space-y-6">
          <Panel title="Payment"><p className="mb-4 text-sm text-ink-soft">{PAYMENT[order.payment]}: {paymentState(order).toLowerCase()} (simulated)</p><Totals items={order.items} /></Panel>
          <Panel title="Delivery address"><Address order={order} /></Panel>
        </div>
      </div>
    </>
  );
}

/** Administrators: simulated payment records. */
export function Payments() {
  const { orders, sellerOrders } = useStore();
  const all = [...new Map([...sellerOrders, ...orders].map((o) => [o.number, o])).values()].sort((a, b) => b.placedAt.localeCompare(a.placedAt));
  const tone = { Paid: 'good', Pending: 'warn', Refunded: 'plain', 'Not charged': 'plain' };
  return (
    <>
      <PageHeader title="Payment records" description="Simulated payments created by test orders. No bank or payment service is connected." />
      <DataTable caption="Simulated payments, newest first" rows={all} rowKey={(o) => o.number} columns={[
        { label: 'Payment', cell: (o) => <span className="font-mono font-semibold">PAY-{o.number.slice(5)}</span> },
        { label: 'Order', cell: (o) => o.number }, { label: 'Customer', cell: (o) => o.customer },
        { label: 'Date', cell: (o) => formatDateTime(o.placedAt) }, { label: 'Method', cell: (o) => PAYMENT[o.payment] },
        { label: 'Status', cell: (o) => <Tag tone={tone[paymentState(o)]}>{paymentState(o)}</Tag> },
        { label: 'Amount', right: true, cell: (o) => <span className="font-semibold">{formatPKR(orderTotals(o.items).total)}</span> },
      ]} />
    </>
  );
}
