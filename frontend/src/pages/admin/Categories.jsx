/** Product categories (Module 4) - administrators only. */
import { useCallback, useEffect, useState } from 'react';
import { adminApi, productApi } from '../../api/endpoints';
import { CategoryIcon } from '../../components/ProductImage';
import { Alert, Button, Field, PageHeader, Spinner, TextInput } from '../../components/ui';

function CategoryForm({ category, onSave, onCancel }) {
  const [form, setForm] = useState({ name: category?.name || '', description: category?.description || '' });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave(form);
      if (!category) setForm({ name: '', description: '' });
      setErrors({});
    } catch (err) {
      const fields = err.fieldErrors();
      setErrors(Object.keys(fields).length ? fields : { name: err.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-wrap items-start gap-4">
      <Field label="Name" error={errors.name} className="min-w-48 flex-1">
        {(p) => <TextInput {...p} maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />}
      </Field>
      <Field label="Description" error={errors.description} className="min-w-64 flex-[2]">
        {(p) => <TextInput {...p} maxLength={500} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />}
      </Field>
      <div className="flex gap-2 pt-[1.8rem]">
        <Button type="submit" loading={saving}>{category ? 'Save' : 'Add category'}</Button>
        {onCancel && <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>}
      </div>
    </form>
  );
}

export default function Categories() {
  const [categories, setCategories] = useState(null);
  const [editing, setEditing] = useState(null);
  const [notice, setNotice] = useState(null);

  const load = useCallback(
    () => productApi.categories().then((r) => setCategories(r.data.categories)).catch((e) => setNotice({ tone: 'error', text: e.message })),
    []
  );
  useEffect(() => {
    load();
  }, [load]);

  async function remove(category) {
    if (!window.confirm(`Delete the category "${category.name}"?`)) return;
    try {
      await adminApi.deleteCategory(category.id);
      setNotice({ tone: 'success', text: `${category.name} was deleted.` });
      load();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message });
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <PageHeader title="Categories" description="Sellers choose one of these for every product. A category can be deleted only while it has no products." />
      <section className="rounded-lg border border-line bg-surface p-5">
        <h2 className="mb-4 text-lg font-semibold">New category</h2>
        <CategoryForm
          onSave={async (form) => {
            await adminApi.createCategory(form);
            setNotice({ tone: 'success', text: `${form.name} was added.` });
            await load();
          }}
        />
      </section>
      {notice && <Alert tone={notice.tone} className="mt-6">{notice.text}</Alert>}
      {!categories && !notice && <div className="flex justify-center py-12 text-muted"><Spinner /></div>}
      {categories && (
        <ul className="mt-6 divide-y divide-line rounded-lg border border-line bg-surface">
          {categories.map((c) => (
            <li key={c.id} className="p-4">
              {editing === c.id ? (
                <CategoryForm
                  category={c}
                  onCancel={() => setEditing(null)}
                  onSave={async (form) => {
                    await adminApi.updateCategory(c.id, form);
                    setEditing(null);
                    setNotice({ tone: 'success', text: `${form.name} was saved.` });
                    await load();
                  }}
                />
              ) : (
                <div className="flex flex-wrap items-center gap-4">
                  <CategoryIcon slug={c.slug} className="h-9 w-9" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{c.name}</p>
                    <p className="text-sm text-muted">{c.description || 'No description'}</p>
                  </div>
                  <span className="text-sm text-muted">{c.productCount} published</span>
                  <Button variant="secondary" size="sm" onClick={() => setEditing(c.id)}>Edit</Button>
                  <Button variant="danger" size="sm" onClick={() => remove(c)}>Delete</Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
