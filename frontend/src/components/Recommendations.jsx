/**
 * Smart Recommendations (Module 5).
 *   <Recommendations />                personal suggestions, or popular products for guests
 *   <Recommendations productId={21} /> similar and related products
 * This is an extra: if it cannot be loaded, nothing is shown.
 */
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { productApi, recommendationApi } from '../api/endpoints';
import { useAuth } from '../context/AuthContext';
import { ProductCard } from './ProductCard';

function Row({ title, description, products, action }) {
  if (!products.length) return null;
  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="display text-2xl">{title}</h2>
          {description && <p className="mt-1 text-sm text-muted">{description}</p>}
        </div>
        {action}
      </div>
      <ul className="stagger mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {products.map((p, i) => <li key={p.id} className="flex *:w-full" style={{ '--i': i }}><ProductCard product={p} reasons /></li>)}
      </ul>
    </div>
  );
}

const DESCRIPTION = {
  personal: 'Based on what you viewed, searched for and saved as preferences.',
  popular: 'A selection from every category. View a few products to get personal suggestions.',
};

export function Recommendations({ productId, className = '', manage = false }) {
  const { user, loading } = useAuth();
  const [data, setData] = useState(null);
  const requested = useRef(false); // each request is an agent task, so send it once

  useEffect(() => {
    if (loading || requested.current) return;
    requested.current = true;
    (productId ? productApi.similar(productId, 4) : recommendationApi.personal(8))
      .then((r) => setData(r.data))
      .catch(() => {});
  }, [loading, productId]);

  if (!data || (!data.results.length && !data.related.length)) return null;
  return (
    <section className={`space-y-12 ${className}`} aria-label="Recommendations">
      <Row
        title={data.title}
        description={productId ? null : user ? DESCRIPTION[data.strategy] : 'A selection from every category. Log in to get personal suggestions.'}
        products={data.results}
        action={manage && <Link to="/preferences" className="text-sm font-semibold text-teal hover:underline">Change preferences</Link>}
      />
      <Row title="Goes well with it" products={data.related} />
    </section>
  );
}
