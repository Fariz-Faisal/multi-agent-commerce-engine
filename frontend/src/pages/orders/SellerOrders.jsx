/** Order Management (Module 7), seller screen: orders for the seller's own products. */
import { useState } from 'react';
import { orderApi } from '../../api/endpoints';
import { DataTable, Figures, Tag } from '../../components/panels';
import { Alert, Button, EmptyState, PageHeader, Pagination, Select } from '../../components/ui';
import { formatDateTime, formatPKR } from '../../lib/format';
import { useLoad } from '../../lib/useLoad';
import { Loading, OrderTag, STATUS_LABEL } from './CustomerOrders';

const NEXT = { placed: ['confirmed', 'Confirm'], confirmed: ['shipped', 'Mark as shipped'], shipped: ['delivered', 'Mark as delivered'] };

export default function SellerOrders() {
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(null);
  const { data, error, loading, reload } = useLoad(() => orderApi.sellerList({ status: filter, page, pageSize: 25 }), [filter, page]);

  const count = (s) => data?.counts[s]?.total || 0;
  const advance = (o) => {
    const [status] = NEXT[o.status];
    setBusy(o.number);
    orderApi.advance(o.number, status)
      .then((r) => { setNotice({ tone: 'success', text: r.message }); return reload(); })
      .catch((e) => setNotice({ tone: 'error', text: e.message }))
      .finally(() => setBusy(null));
  };
  return (
    <>
      <PageHeader title="Orders" description="Confirm new orders and keep customers informed about the delivery." actions={
        <><label htmlFor="so-status" className="sr-only">Status</label>
          <Select id="so-status" className="w-48" value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1); }}>
            <option value="">All orders</option>{Object.entries(STATUS_LABEL).map(([k, l]) => <option key={k} value={k}>{k === 'on_hold' ? 'Held for fraud review' : l}</option>)}
          </Select></>} />
      {error && <Alert tone="error" className="mb-6">{error.message}</Alert>}
      {loading && !data ? <Loading /> : data && (
        <>
          <Figures items={[
            { label: 'New', value: String(count('placed')) }, { label: 'To ship', value: String(count('confirmed')) },
            { label: 'On the way', value: String(count('shipped')) }, { label: 'Held for fraud review', value: String(count('on_hold')) },
          ]} />
          {notice && <Alert tone={notice.tone} className="mt-6">{notice.text}</Alert>}
          <div className="mt-6">
            {data.orders.length === 0 ? <EmptyState title="No orders with this status" /> : (
              <DataTable caption="Orders for your products, newest first" rows={data.orders} rowKey={(o) => o.number} columns={[
                { label: 'Order', cell: (o) => <><span className="font-semibold">{o.number}</span><p className="text-xs text-muted">{formatDateTime(o.placedAt)}</p></> },
                { label: 'Customer', cell: (o) => <>{o.address.name}<p className="text-xs text-muted">{o.address.city}</p></> },
                { label: 'Products', cell: (o) => o.items.map((i) => <p key={i.productId}>{i.quantity} × {i.name}</p>) },
                { label: 'Total', right: true, cell: (o) => <span className="font-semibold">{formatPKR(o.total)}</span> },
                { label: 'Status', cell: (o) => <OrderTag status={o.status} label={o.status === 'on_hold' ? 'On hold' : undefined} /> },
                { label: 'Action', hidden: true, right: true, cell: (o) => (o.status === 'on_hold' ? <Tag tone="warn">Held for fraud review</Tag> : NEXT[o.status] && (
                  <Button size="sm" variant={o.status === 'placed' ? 'primary' : 'secondary'} className="whitespace-nowrap" loading={busy === o.number} onClick={() => advance(o)}>{NEXT[o.status][1]}</Button>)) },
              ]} />
            )}
          </div>
          <div className="mt-4"><Pagination page={page} totalPages={Math.ceil(data.total / data.pageSize)} onChange={setPage} /></div>
        </>
      )}
    </>
  );
}
