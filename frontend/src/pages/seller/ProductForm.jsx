/**
 * Add or edit one listing (Module 4). The specification fields follow the
 * chosen category. Images can be added once the draft has been saved.
 */
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { listingApi } from '../../api/endpoints';
import { Alert, Button, Field, PageHeader, Select, Spinner, StatusPill, TextArea, TextInput } from '../../components/ui';

const EMPTY = {
  name: '', category: '', brand: '', price: '', description: '', features: [], specifications: {}, stockQuantity: '0', isAvailable: true,
};
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

function toForm(p) {
  return {
    name: p.name, category: p.category.slug, brand: p.brand || '', price: String(p.price), description: p.description,
    features: p.features, specifications: p.specifications, stockQuantity: String(p.stockQuantity),
    isAvailable: p.isAvailable || p.stockQuantity === 0,
  };
}

/** Errors keyed by their full field name, e.g. "specifications.ram_gb". */
const errorMap = (err) => Object.fromEntries((err.details || []).map((d) => [d.field, d.message]));

function SpecField({ field, value, error, onChange }) {
  const label = field.unit ? `${field.label} (${field.unit})` : field.label;
  return (
    <Field label={label} error={error}>
      {(p) =>
        field.type === 'select' ? (
          <Select {...p} value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
            <option value="">Not specified</option>
            {field.options.map((o) => <option key={o} value={o}>{o}</option>)}
          </Select>
        ) : field.type === 'boolean' ? (
          <Select {...p} value={value === undefined || value === '' ? '' : String(value)} onChange={(e) => onChange(e.target.value === '' ? '' : e.target.value === 'true')}>
            <option value="">Not specified</option>
            <option value="true">Yes</option>
            <option value="false">No</option>
          </Select>
        ) : (
          <TextInput {...p} type={field.type === 'number' ? 'number' : 'text'} min="0" step="any" value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
        )
      }
    </Field>
  );
}

function FeatureInput({ value, suggestions, onChange, error }) {
  const [text, setText] = useState('');
  function add() {
    const feature = text.trim().toLowerCase();
    if (feature && !value.includes(feature)) onChange([...value, feature]);
    setText('');
  }
  return (
    <div>
      <Field label="Features" error={error} hint="Press Enter after each one, e.g. noise cancelling. Customers can filter by these.">
        {(p) => (
          <TextInput
            {...p}
            list="feature-options"
            maxLength={60}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onBlur={add}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                add();
              }
            }}
          />
        )}
      </Field>
      <datalist id="feature-options">{suggestions.map((f) => <option key={f} value={f} />)}</datalist>
      {value.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-2">
          {value.map((f) => (
            <li key={f} className="flex items-center gap-1 rounded bg-teal-tint py-0.5 pl-2 pr-1 text-sm text-teal-dark">
              {f}
              <button type="button" aria-label={`Remove ${f}`} className="rounded px-1 hover:bg-teal hover:text-white" onClick={() => onChange(value.filter((v) => v !== f))}>×</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Images({ product, onChange }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run(action) {
    setBusy(true);
    setError('');
    try {
      onChange((await action()).data.product);
    } catch (err) {
      setError(err.details?.[0]?.message || err.message);
    } finally {
      setBusy(false);
    }
  }

  async function upload(files) {
    for (const file of files) {
      if (file.size > MAX_IMAGE_BYTES) {
        setError(`${file.name} is larger than 4 MB.`);
        return;
      }
      await run(() => listingApi.addImage(product.id, file));
    }
  }

  return (
    <section className="rounded-lg border border-line bg-surface p-6" aria-labelledby="images-heading">
      <h2 id="images-heading" className="text-lg font-semibold">Images</h2>
      <p className="mt-1 text-sm text-muted">Up to 6 pictures, 4 MB each (JPG, PNG or WebP). The first one is the main image.</p>
      {error && <Alert tone="error" className="mt-3">{error}</Alert>}
      {product.images.length > 0 && (
        <ul className="mt-4 grid grid-cols-2 gap-3">
          {product.images.map((img, i) => (
            <li key={img.id} className="rounded-md border border-line p-2">
              <img src={img.url} alt={`${product.name}, picture ${i + 1}`} className="h-28 w-full object-contain" />
              <div className="mt-2 flex items-center justify-between text-xs font-semibold">
                {i === 0 ? <span className="text-muted">Main image</span> : (
                  <button type="button" disabled={busy} className="text-teal hover:underline" onClick={() => run(() => listingApi.makeMainImage(product.id, img.id))}>Make main</button>
                )}
                <button type="button" disabled={busy} className="text-danger hover:underline" onClick={() => run(() => listingApi.removeImage(product.id, img.id))}>Delete</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <label className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-md border border-line-strong px-3 py-1.5 text-sm font-semibold focus-within:border-teal hover:border-ink">
        {busy ? <Spinner className="h-4 w-4" /> : null} Add images
        <input
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          disabled={busy}
          onChange={(e) => {
            const files = [...e.target.files];
            e.target.value = '';
            upload(files);
          }}
        />
      </label>
    </section>
  );
}

export default function ProductForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [options, setOptions] = useState(null);
  const [product, setProduct] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(location.state?.message || null);
  const [saving, setSaving] = useState(null);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    listingApi.formOptions().then((r) => setOptions(r.data)).catch((e) => setLoadError(e.message));
  }, []);
  useEffect(() => {
    if (!id) return;
    listingApi
      .get(id)
      .then((r) => {
        setProduct(r.data.product);
        setForm(toForm(r.data.product));
        // The message belongs to this visit only, not to a later reload.
        if (location.state) navigate(location.pathname, { replace: true, state: null });
        // Arriving from a first save that could not be published: mark what is missing.
        if (location.state?.message?.tone === 'warning') setErrors(errorMap({ details: r.data.product.publishIssues }));
      })
      .catch((e) => setLoadError(e.message));
    // location.state matters only on arrival
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loadError) return <div className="mx-auto max-w-3xl px-4 py-10"><Alert tone="error">{loadError}</Alert></div>;
  if (!options || (id && !product)) return <div className="flex justify-center py-24 text-muted"><Spinner /></div>;

  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));
  const template = options.categories.find((c) => c.slug === form.category)?.specifications || [];
  const published = product?.status === 'published';

  function changeCategory(category) {
    // Keep only the values that also exist in the new category.
    const keys = new Set((options.categories.find((c) => c.slug === category)?.specifications || []).map((s) => s.key));
    setForm((f) => ({
      ...f, category, specifications: Object.fromEntries(Object.entries(f.specifications).filter(([k]) => keys.has(k))),
    }));
  }

  async function save(publish) {
    const missing = {};
    if (form.name.trim().length < 3) missing.name = 'Enter a product name (at least 3 characters).';
    if (!form.category) missing.category = 'Choose a category.';
    if (!(Number(form.price) > 0)) missing.price = 'Enter a price.';
    if (form.stockQuantity === '') missing.stockQuantity = 'Enter the stock quantity.';
    setErrors(missing);
    setMessage(null);
    if (Object.keys(missing).length) {
      setMessage({ tone: 'error', text: 'Some details need attention.' });
      return;
    }

    setSaving(publish ? 'publish' : 'save');
    const body = { ...form, price: Number(form.price), stockQuantity: Number(form.stockQuantity) };
    let saved = null;
    try {
      const res = id ? await listingApi.update(id, body) : await listingApi.create(body);
      saved = res.data.product;
      let text = res.message;
      if (publish) {
        const published = await listingApi.publish(saved.id);
        saved = published.data.product;
        text = published.message;
      }
      finish({ tone: 'success', text });
    } catch (err) {
      setErrors(errorMap(err));
      const text = saved ? 'The draft is saved, but it cannot be published yet. Complete the marked details.' : err.details?.length ? 'Some details need attention.' : err.message;
      finish({ tone: saved ? 'warning' : 'error', text });
    } finally {
      setSaving(null);
    }

    function finish(result) {
      setMessage(result);
      if (!saved) return;
      setProduct(saved);
      setForm(toForm(saved));
      if (!id) navigate(`/seller/products/${saved.id}`, { replace: true, state: { message: result } });
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <Link to="/seller/products" className="text-sm font-semibold text-teal hover:underline">Back to products</Link>
      <div className="mt-4">
        <PageHeader
          title={id ? product.name : 'Add a product'}
          description={id ? undefined : 'Save a draft at any time. It becomes visible to customers only when you publish it.'}
          actions={product && (
            <div className="flex items-center gap-3">
              <StatusPill status={product.status} />
              {published && <Link to={`/products/${product.id}`} className="text-sm font-semibold text-teal hover:underline">View as customer</Link>}
            </div>
          )}
        />
      </div>
      {message && <Alert tone={message.tone} className="mb-6">{message.text}</Alert>}

      <form
        noValidate
        className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]"
        onSubmit={(e) => {
          e.preventDefault();
          save(false);
        }}
      >
        <div className="space-y-6">
          <section className="space-y-5 rounded-lg border border-line bg-surface p-6">
            <h2 className="text-lg font-semibold">Details</h2>
            <Field label="Product name" error={errors.name}>
              {(p) => <TextInput {...p} maxLength={200} value={form.name} onChange={(e) => set('name')(e.target.value)} />}
            </Field>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Category" error={errors.category}>
                {(p) => (
                  <Select {...p} value={form.category} onChange={(e) => changeCategory(e.target.value)}>
                    <option value="">Choose a category</option>
                    {options.categories.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
                  </Select>
                )}
              </Field>
              <Field label="Brand" error={errors.brand}>
                {(p) => <TextInput {...p} list="brand-options" maxLength={80} value={form.brand} onChange={(e) => set('brand')(e.target.value)} />}
              </Field>
              <datalist id="brand-options">{options.brands.map((b) => <option key={b} value={b} />)}</datalist>
            </div>
            <Field label="Description" error={errors.description} hint="At least 20 characters before publishing.">
              {(p) => <TextArea {...p} rows={4} maxLength={5000} value={form.description} onChange={(e) => set('description')(e.target.value)} />}
            </Field>
            <FeatureInput value={form.features} suggestions={options.features} onChange={set('features')} error={errors.features} />
          </section>

          <section className="rounded-lg border border-line bg-surface p-6">
            <h2 className="text-lg font-semibold">Specifications</h2>
            <p className="mt-1 text-sm text-muted">
              {form.category ? 'Search and the assistant compare products using these values. Fill in at least two.' : 'Choose a category to see its fields.'}
            </p>
            {errors.specifications && <p className="mt-2 text-sm text-danger">{errors.specifications}</p>}
            <div className="mt-5 grid gap-5 sm:grid-cols-2">
              {template.map((field) => (
                <SpecField
                  key={field.key}
                  field={field}
                  value={form.specifications[field.key]}
                  error={errors[`specifications.${field.key}`]}
                  onChange={(value) => setForm((f) => ({ ...f, specifications: { ...f.specifications, [field.key]: value } }))}
                />
              ))}
            </div>
          </section>
        </div>

        <div className="space-y-6">
          <section className="space-y-5 rounded-lg border border-line bg-surface p-6">
            <h2 className="text-lg font-semibold">Price and stock</h2>
            <Field label="Price (Rs)" error={errors.price}>
              {(p) => <TextInput {...p} type="number" min="1" step="any" value={form.price} onChange={(e) => set('price')(e.target.value)} />}
            </Field>
            <Field label="Stock quantity" error={errors.stockQuantity}>
              {(p) => <TextInput {...p} type="number" min="0" step="1" value={form.stockQuantity} onChange={(e) => set('stockQuantity')(e.target.value)} />}
            </Field>
            <label className="flex items-start gap-2.5 text-sm">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-teal" checked={form.isAvailable} onChange={(e) => set('isAvailable')(e.target.checked)} />
              <span><span className="font-semibold">Available for sale</span><span className="block text-muted">With no stock it is always shown as out of stock.</span></span>
            </label>
          </section>

          {product ? <Images product={product} onChange={setProduct} /> : (
            <p className="rounded-lg border border-dashed border-line-strong p-5 text-sm text-muted">Save the draft first, then add images here.</p>
          )}

          <div className="flex flex-col gap-3">
            {!published && <Button type="button" loading={saving === 'publish'} disabled={Boolean(saving)} onClick={() => save(true)}>Save and publish</Button>}
            <Button type="submit" variant={published ? 'primary' : 'secondary'} loading={saving === 'save'} disabled={Boolean(saving)}>
              {published ? 'Save changes' : 'Save draft'}
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}
