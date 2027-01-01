/** Order Management (Module 7), seller screen. Interface only. */
import { useState } from 'react';
import { DataTable, Figures, Tag } from '../../components/panels';
import { Alert, Button, PageHeader, Select } from '../../components/ui';
import { formatDateTime, formatPKR } from '../../lib/format';
import { ORDER_STEPS, orderTotals } from '../../prototype/data';
import { useStore } from '../../prototype/store';
import { OrderTag } from './CustomerOrders';

const ACTION = { Placed: 'Confirm', Confirmed: 'Mark as shipped', Shipped: 'Mark as delivered' };

export default function SellerOrders() {
  const { sellerOrders, setOrderStatus, cases } = useStore();
  const [filter, setFilter] = useState('');
  const [notice, setNotice] = useState('');
  const held = (o) => cases.some((c) => c.order.number === o.number && c.status === 'open');
  const count = (s) => sellerOrders.filter((o) => o.status === s).length;
  const rows = sellerOrders.filter((o) => !filter || o.status === filter);
  return (
    <>
      <PageHeader title="Orders" description="Confirm new orders and keep customers informed about the delivery." actions={
        <><label htmlFor="so-status" className="sr-only">Status</label><Select id="so-status" className="w-44" value={filter} onChange={(e) => setFilter(e.target.value)}><option value="">All orders</option>{ORDER_STEPS.map((s) => <option key={s}>{s}</option>)}</Select></>} />
      <Figures items={[{ label: 'New', value: count('Placed') }, { label: 'To ship', value: count('Confirmed') }, { label: 'On the way', value: count('Shipped') }, { label: 'Delivered this week', value: count('Delivered') }]} />
      {notice && <Alert tone="success" className="mt-6">{notice}</Alert>}
      <div className="mt-6">
        <DataTable caption="Orders for your products" rows={rows} rowKey={(o) => o.number} columns={[
          { label: 'Order', cell: (o) => <><span className="font-semibold">{o.number}</span><p className="text-xs text-muted">{formatDateTime(o.placedAt)}</p></> },
          { label: 'Customer', cell: (o) => <>{o.customer}<p className="text-xs text-muted">{o.address.city}</p></> },
          { label: 'Products', cell: (o) => o.items.map((i) => <p key={i.product.id}>{i.quantity} × {i.product.name}</p>) },
          { label: 'Total', right: true, cell: (o) => <span className="font-semibold">{formatPKR(orderTotals(o.items).total)}</span> },
          { label: 'Status', cell: (o) => <OrderTag status={o.status} /> },
          { label: 'Action', hidden: true, right: true, cell: (o) => (held(o) ? <Tag tone="warn">Held for fraud review</Tag> : ACTION[o.status] && (
            <Button size="sm" variant={o.status === 'Placed' ? 'primary' : 'secondary'} className="whitespace-nowrap" onClick={() => { const next = ORDER_STEPS[ORDER_STEPS.indexOf(o.status) + 1]; setOrderStatus(o.number, next); setNotice(`${o.number} is now ${next.toLowerCase()}.`); }}>{ACTION[o.status]}</Button>)) },
        ]} />
      </div>
    </>
  );
}
