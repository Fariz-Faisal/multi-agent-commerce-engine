/**
 * Search filters. Filters chosen here are strict: the agents never relax them.
 */
import { useEffect, useState } from 'react';
import { productApi } from '../api/endpoints';
import { Button, Select, TextInput } from './ui';

function CheckboxList({ legend, options, selected, onToggle, max = 10 }) {
  const [expanded, setExpanded] = useState(false);
  if (!options.length) return null;
  const visible = expanded ? options : options.slice(0, max);
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-semibold">{legend}</legend>
      <ul className="space-y-1.5">
        {visible.map((o) => (
          <li key={o.name}>
            <label className="flex cursor-pointer items-center gap-2.5 text-sm text-ink-soft hover:text-ink">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-line-strong accent-teal"
                checked={selected.includes(o.name)}
                onChange={() => onToggle(o.name)}
              />
              <span className="flex-1 first-letter:uppercase">{o.name}</span>
              <span className="text-xs text-muted">{o.count}</span>
            </label>
          </li>
        ))}
      </ul>
      {options.length > max && (
        <button type="button" className="mt-2 text-sm font-semibold text-teal hover:underline" onClick={() => setExpanded((e) => !e)}>
          {expanded ? 'Show fewer' : `Show all ${options.length}`}
        </button>
      )}
    </fieldset>
  );
}

export function FilterPanel({ filters, onChange, categories }) {
  const [facets, setFacets] = useState({ brands: [], features: [], priceRange: {} });
  const [minPrice, setMinPrice] = useState(filters.minPrice ?? '');
  const [maxPrice, setMaxPrice] = useState(filters.maxPrice ?? '');

  useEffect(() => {
    setMinPrice(filters.minPrice ?? '');
    setMaxPrice(filters.maxPrice ?? '');
  }, [filters.minPrice, filters.maxPrice]);

  useEffect(() => {
    let cancelled = false;
    productApi
      .facets(filters.category || undefined)
      .then((res) => !cancelled && setFacets(res.data))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [filters.category]);

  const toggle = (key, value) => {
    const list = filters[key] || [];
    onChange({ [key]: list.includes(value) ? list.filter((v) => v !== value) : [...list, value] });
  };

  const priceInvalid = minPrice !== '' && maxPrice !== '' && Number(minPrice) > Number(maxPrice);
  const activeCount =
    (filters.category ? 1 : 0) + (filters.minPrice ? 1 : 0) + (filters.maxPrice ? 1 : 0) +
    (filters.brands?.length || 0) + (filters.features?.length || 0) + (filters.inStock ? 1 : 0);

  return (
    <div className="space-y-7">
      <div>
        <label htmlFor="f-category" className="mb-2 block text-sm font-semibold">Category</label>
        <Select
          id="f-category"
          value={filters.category || ''}
          onChange={(e) => onChange({ category: e.target.value || undefined, brands: [], features: [] })}
        >
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c.slug} value={c.slug}>{c.name} ({c.productCount})</option>
          ))}
        </Select>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!priceInvalid) onChange({ minPrice: minPrice || undefined, maxPrice: maxPrice || undefined });
        }}
      >
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">Price (Rs)</legend>
          <div className="flex items-center gap-2">
            <TextInput
              aria-label="Minimum price"
              inputMode="numeric"
              type="number"
              min="0"
              placeholder={facets.priceRange.min ? String(Math.floor(facets.priceRange.min)) : 'Min'}
              value={minPrice}
              onChange={(e) => setMinPrice(e.target.value)}
              aria-invalid={priceInvalid || undefined}
            />
            <span className="text-muted" aria-hidden="true">to</span>
            <TextInput
              aria-label="Maximum price"
              inputMode="numeric"
              type="number"
              min="0"
              placeholder={facets.priceRange.max ? String(Math.ceil(facets.priceRange.max)) : 'Max'}
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              aria-invalid={priceInvalid || undefined}
            />
          </div>
          {priceInvalid && <p className="mt-1.5 text-sm text-danger">Minimum is higher than maximum.</p>}
          <Button type="submit" variant="secondary" size="sm" className="mt-2.5 w-full" disabled={priceInvalid}>
            Apply price
          </Button>
        </fieldset>
      </form>

      <CheckboxList legend="Brand" options={facets.brands} selected={filters.brands || []} onToggle={(v) => toggle('brands', v)} max={8} />
      <CheckboxList legend="Features" options={facets.features} selected={filters.features || []} onToggle={(v) => toggle('features', v)} max={8} />

      <label className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold">
        <input
          type="checkbox"
          className="h-4 w-4 accent-teal"
          checked={Boolean(filters.inStock)}
          onChange={(e) => onChange({ inStock: e.target.checked || undefined })}
        />
        In stock only
      </label>

      {activeCount > 0 && (
        <Button
          variant="ghost"
          size="sm"
          className="w-full"
          onClick={() => onChange({ category: undefined, minPrice: undefined, maxPrice: undefined, brands: [], features: [], inStock: undefined })}
        >
          Clear {activeCount} filter{activeCount > 1 ? 's' : ''}
        </Button>
      )}
    </div>
  );
}
