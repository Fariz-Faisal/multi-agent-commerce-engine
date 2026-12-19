/**
 * Product Management (Module 4): the seller's listings, with quick price and
 * stock changes. Administrators see every listing.
 */
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { listingApi } from '../../api/endpoints';
import { ProductImage } from '../../components/ProductImage';
import { Alert, Button, ButtonLink, EmptyState, PageHeader, Pagination, Select, Spinner, StatusPill, TextInput } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { formatPKR } from '../../lib/format';

const errorText = (err) => (err.details?.length ? err.details.map((d) => d.message).join(' ') : err.message);

function QuickEdit({ product, onSaved, onCancel }) {
  const [price, setPrice] = useState(String(product.price));
  const [stock, setStock] = useState(String(product.stockQuantity));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function save(e) {
    e.preventDefault();
    if (price === '' || stock === '') {
      setError('Enter a price and a stock quantity.');
      return;
    }
    setSaving(true);
    try {
      const res = await listingApi.updateInventory(product.id, { price: Number(price), stockQuantity: Number(stock) });
      onSaved(res.data.product, 'Price and stock saved.');
    } catch (err) {
      setError(errorText(err));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="flex flex-wrap items-end gap-3" aria-label={`Price and stock of ${product.name}`}>
      <label className="text-xs font-semibold text-muted">
        Price (Rs)
        <TextInput type="number" min="1" step="any" className="mt-1 h-9 w-32" value={price} onChange={(e) => setPrice(e.target.value)} autoFocus />
      </label>
      <label className="text-xs font-semibold text-muted">
        Stock
        <TextInput type="number" min="0" step="1" className="mt-1 h-9 w-24" value={stock} onChange={(e) => setStock(e.target.value)} />
      </label>
      <Button type="submit" size="sm" loading={saving}>Save</Button>
      <Button variant="ghost" size="sm" type="button" onClick={onCancel}>Cancel</Button>
      {error && <p role="alert" className="w-full text-sm text-danger">{error}</p>}
    </form>
  );
}

export default function SellerProducts() {
  const { user } = useAuth();
  const [filters, setFilters] = useState({ status: '', search: '', page: 1 });
  const [data, setData] = useState(null);
  const [notice, setNotice] = useState(null);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(null);

  const load = useCallback(
    () => listingApi.list({ ...filters, pageSize: 20 }).then((r) => setData(r.data)).catch((e) => setNotice({ tone: 'error', text: e.message })),
    [filters]
  );
  useEffect(() => {
    load();
  }, [load]);

  async function run(product, action, message) {
    setBusy(product.id);
    setNotice(null);
    try {
      await action();
      setNotice({ tone: 'success', text: message });
      await load();
    } catch (err) {
      setNotice({ tone: 'error', title: `${product.name} was not changed`, text: errorText(err) });
    } finally {
      setBusy(null);
    }
  }

  const isAdmin = user.role === 'admin';
  const filtered = filters.status || filters.search;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <PageHeader
        title={isAdmin ? 'Products' : 'My products'}
        description="Drafts are private. Published products appear in search, recommendations and the shopping assistant."
        actions={<ButtonLink to="/seller/products/new">Add a product</ButtonLink>}
      />

      {data && (
        <dl className="mb-6 flex flex-wrap gap-x-8 gap-y-2 rounded-lg border border-line bg-surface px-5 py-4 text-sm">
          <div className="flex gap-1.5"><dt className="text-muted">Published</dt><dd className="font-semibold text-teal">{data.counts.published}</dd></div>
          <div className="flex gap-1.5"><dt className="text-muted">Drafts</dt><dd className="font-semibold">{data.counts.draft}</dd></div>
          <div className="flex gap-1.5"><dt className="text-muted">Published but unavailable</dt><dd className={`font-semibold ${data.counts.unavailable ? 'text-danger' : ''}`}>{data.counts.unavailable}</dd></div>
        </dl>
      )}

      <form className="mb-4 flex flex-wrap gap-2" onSubmit={(e) => e.preventDefault()}>
        <label htmlFor="listing-search" className="sr-only">Search products</label>
        <TextInput id="listing-search" className="w-64" placeholder="Name or brand" value={filters.search} onChange={(e) => setFilters({ ...filters, search: e.target.value, page: 1 })} />
        <label htmlFor="listing-status" className="sr-only">Status</label>
        <Select id="listing-status" className="w-auto" value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value, page: 1 })}>
          <option value="">All products</option>
          <option value="published">Published</option>
          <option value="draft">Drafts</option>
        </Select>
      </form>

      {notice && <Alert tone={notice.tone} title={notice.title} className="mb-4">{notice.text}</Alert>}
      {!data && !notice && <div className="flex justify-center py-16 text-muted"><Spinner /></div>}

      {data?.products.length === 0 && (
        <EmptyState
          title={filtered ? 'No products match' : 'No products yet'}
          action={!filtered && <ButtonLink to="/seller/products/new">Add your first product</ButtonLink>}
        >
          {filtered ? 'Change the search text or status.' : 'Save a draft first, then publish it when the details are complete.'}
        </EmptyState>
      )}

      {data?.products.length > 0 && (
        <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
          {data.products.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-4 p-4">
              <ProductImage src={p.imageUrl} category={p.category.slug} className="h-16 w-16 shrink-0 rounded-md" />
              <div className="min-w-0 flex-1 basis-56">
                <div className="flex flex-wrap items-center gap-2">
                  <Link to={`/seller/products/${p.id}`} className="font-semibold hover:text-teal hover:underline">{p.name}</Link>
                  <StatusPill status={p.status} />
                </div>
                <p className="mt-0.5 text-sm text-muted">
                  {[p.brand, p.category.name, isAdmin && (p.sellerName || 'Demo catalogue')].filter(Boolean).join(' · ')}
                </p>
              </div>

              {editing === p.id ? (
                <QuickEdit
                  product={p}
                  onCancel={() => setEditing(null)}
                  onSaved={(saved, text) => {
                    setEditing(null);
                    setNotice({ tone: 'success', text });
                    load();
                  }}
                />
              ) : (
                <>
                  <div className="w-36 text-sm">
                    <p className="font-semibold">{formatPKR(p.price)}</p>
                    <p className={p.isAvailable ? 'text-teal' : 'text-danger'}>
                      {p.isAvailable ? `${p.stockQuantity} in stock` : p.stockQuantity ? `Paused (${p.stockQuantity})` : 'Out of stock'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="secondary" size="sm" onClick={() => setEditing(p.id)}>Price and stock</Button>
                    {p.status === 'draft' ? (
                      <Button size="sm" loading={busy === p.id} onClick={() => run(p, () => listingApi.publish(p.id), `${p.name} is now published.`)}>Publish</Button>
                    ) : (
                      <Button variant="secondary" size="sm" loading={busy === p.id} onClick={() => run(p, () => listingApi.unpublish(p.id), `${p.name} is a draft again.`)}>Unpublish</Button>
                    )}
                    <Button
                      variant="danger"
                      size="sm"
                      disabled={busy === p.id}
                      onClick={() => window.confirm(`Remove "${p.name}"? Customers will no longer see it.`) && run(p, () => listingApi.remove(p.id), `${p.name} was removed.`)}
                    >
                      Remove
                    </Button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {data && (
        <div className="mt-4">
          <Pagination page={data.pagination.page} totalPages={data.pagination.totalPages} onChange={(page) => setFilters({ ...filters, page })} />
        </div>
      )}
    </div>
  );
}
