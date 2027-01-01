/** Shopping preferences and browsing history used for recommendations (Module 5). */
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { productApi, recommendationApi } from '../api/endpoints';
import { ProductImage } from '../components/ProductImage';
import { Alert, Button, Field, PageHeader, Spinner, TextInput } from '../components/ui';
import { formatPKR } from '../lib/format';

function Choices({ legend, options, selected, onChange }) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-semibold">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map(([value, label]) => {
          const on = selected.includes(value);
          return (
            <label key={value} className={`cursor-pointer rounded-full border px-3 py-1 text-sm focus-within:ring-2 focus-within:ring-teal/40 ${on ? 'border-teal bg-teal text-white' : 'border-line-strong text-ink-soft hover:border-ink'}`}>
              <input type="checkbox" className="sr-only" checked={on} onChange={() => onChange(on ? selected.filter((v) => v !== value) : [...selected, value])} />
              {label}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export default function Preferences() {
  const [categories, setCategories] = useState([]);
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [message, setMessage] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const res = await recommendationApi.preferences();
    setData(res.data);
    return res.data.preferences;
  }, []);

  useEffect(() => {
    productApi.categories().then((r) => setCategories(r.data.categories)).catch(() => {});
    load()
      .then((p) => setForm({ categories: p.categories, brands: p.brands, maxPrice: p.maxPrice ? String(p.maxPrice) : '' }))
      .catch((e) => setMessage({ tone: 'error', text: e.message }));
  }, [load]);

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await recommendationApi.savePreferences({ ...form, maxPrice: form.maxPrice ? Number(form.maxPrice) : null });
      setMessage({ tone: 'success', text: `${res.message} Your recommendations use them from now on.` });
    } catch (err) {
      setMessage({ tone: 'error', text: err.details?.[0]?.message || err.message });
    } finally {
      setSaving(false);
    }
  }

  async function clear() {
    if (!window.confirm('Forget the products you viewed and stop using your earlier searches?')) return;
    try {
      const res = await recommendationApi.clearHistory();
      await load();
      setMessage({ tone: 'success', text: res.message });
    } catch (err) {
      setMessage({ tone: 'error', text: err.message });
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <PageHeader title="Shopping preferences" description="Optional. These shape the products recommended to you, together with what you view and search for." />
      {message && <Alert tone={message.tone} className="mb-6">{message.text}</Alert>}
      {!form && !message && <div className="flex justify-center py-12 text-muted"><Spinner /></div>}
      {form && (
        <form onSubmit={save} className="space-y-7 rounded-lg border border-line bg-surface p-6">
          <Choices legend="Categories" options={categories.map((c) => [c.slug, c.name])} selected={form.categories} onChange={(v) => setForm({ ...form, categories: v })} />
          <Choices legend="Brands" options={data.availableBrands.map((b) => [b, b])} selected={form.brands} onChange={(v) => setForm({ ...form, brands: v })} />
          <Field label="Highest price (Rs)" hint="Products above this price are never recommended. Leave empty for no limit." className="max-w-xs">
            {(p) => <TextInput {...p} type="number" min="1" value={form.maxPrice} onChange={(e) => setForm({ ...form, maxPrice: e.target.value })} />}
          </Field>
          <Button type="submit" loading={saving}>Save preferences</Button>
        </form>
      )}
      {data && (
        <section className="mt-8 rounded-lg border border-line bg-surface p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">Recently viewed</h2>
            <Button variant="danger" size="sm" onClick={clear}>Clear browsing history</Button>
          </div>
          {data.recentlyViewed.length === 0 ? <p className="mt-3 text-muted">No viewed products.</p> : (
            <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {data.recentlyViewed.map((p) => (
                <li key={p.id} className="flex items-center gap-3">
                  <ProductImage src={p.imageUrl} category={p.category.slug} className="h-14 w-14 shrink-0 rounded-md" />
                  <div className="min-w-0">
                    <Link to={`/products/${p.id}`} className="block truncate font-semibold hover:text-teal hover:underline">{p.name}</Link>
                    <p className="text-sm text-muted">{formatPKR(p.price)}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
