/** Public product page: pictures, price, availability and full specifications. */
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { cartApi, productApi } from '../api/endpoints';
import { ProductImage } from '../components/ProductImage';
import { Alert, Button, ButtonLink, EmptyState, Spinner } from '../components/ui';
import { Recommendations } from '../components/Recommendations';
import { useAuth } from '../context/AuthContext';
import { formatPKR, specRows } from '../lib/format';

export default function ProductDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const [adding, setAdding] = useState(false);
  const [cartError, setCartError] = useState('');
  const navigate = useNavigate();
  const userId = user?.id;
  const [product, setProduct] = useState(null);
  const [error, setError] = useState(null);
  const [picture, setPicture] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setProduct(null);
    setError(null);
    setPicture(0);
    productApi
      .detail(id)
      .then((r) => !cancelled && setProduct(r.data.product))
      .catch((e) => !cancelled && setError(e));
    return () => {
      cancelled = true;
    };
  }, [id]);

  // Viewed products shape the customer's recommendations (guests are not tracked).
  const productId = product?.id;
  useEffect(() => {
    if (userId && productId) productApi.recordView(productId).catch(() => {});
  }, [userId, productId]);

  if (error) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        {error.status === 404 || error.status === 422 ? (
          <EmptyState title="Product not found" action={<ButtonLink to="/search">Search products</ButtonLink>}>
            It may have been removed by its seller.
          </EmptyState>
        ) : <Alert tone="error">{error.message}</Alert>}
      </div>
    );
  }
  if (!product) return <div className="flex justify-center py-24 text-muted" role="status"><Spinner /></div>;

  const specs = specRows(product.specifications);
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <nav aria-label="Breadcrumb" className="text-sm text-muted">
        <Link to="/search" className="hover:text-teal hover:underline">Search</Link>
        <span aria-hidden="true"> / </span>
        <Link to={`/search?category=${product.category.slug}`} className="hover:text-teal hover:underline">{product.category.name}</Link>
      </nav>

      <div className="mt-5 grid gap-10 lg:grid-cols-2">
        <div>
          <ProductImage
            src={product.images[picture] || product.imageUrl}
            category={product.category.slug}
            alt={product.images.length ? product.name : ''}
            className="h-72 rounded-lg border border-line sm:h-96"
          />
          {product.images.length > 1 && (
            <ul className="mt-3 flex flex-wrap gap-2">
              {product.images.map((src, i) => (
                <li key={src}>
                  <button
                    aria-label={`Show picture ${i + 1}`}
                    aria-pressed={i === picture}
                    onClick={() => setPicture(i)}
                    className={`block overflow-hidden rounded-md border-2 ${i === picture ? 'border-teal' : 'border-line hover:border-line-strong'}`}
                  >
                    <img src={src} alt="" className="h-16 w-16 object-contain" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <p className="text-sm font-medium text-ink-soft">{product.brand}</p>
          <h1 className="display mt-1 text-3xl sm:text-4xl">{product.name}</h1>
          <p className="display-narrow mt-4 text-3xl font-bold">{formatPKR(product.price)}</p>
          <p className={`mt-1 text-sm font-semibold ${product.isAvailable ? 'text-teal' : 'text-danger'}`}>
            {product.isAvailable ? `In stock (${product.stockQuantity})` : 'Currently unavailable'}
          </p>
          <p className="mt-5 max-w-prose whitespace-pre-line text-ink-soft">{product.description}</p>
          {product.features.length > 0 && (
            <ul className="mt-5 flex flex-wrap gap-2" aria-label="Features">
              {product.features.map((f) => <li key={f} className="rounded bg-teal-tint px-2 py-0.5 text-sm text-teal-dark">{f}</li>)}
            </ul>
          )}
          <div className="mt-6 flex flex-wrap gap-3">
            {user?.role === 'customer' && (
              <Button disabled={!product.isAvailable || product.stockQuantity < 1} loading={adding} onClick={() => {
                setAdding(true);
                setCartError('');
                cartApi.add(product.id).then(() => navigate('/cart')).catch((e) => { setCartError(e.message); setAdding(false); });
              }}>Add to cart</Button>
            )}
            {!user && product.isAvailable && <ButtonLink to="/login" variant="secondary">Log in to buy</ButtonLink>}
            <ButtonLink to={`/assistant?product=${product.id}`} variant="secondary">Ask the assistant about this product</ButtonLink>
          </div>
          {cartError && <Alert tone="error" className="mt-4">{cartError}</Alert>}
          {product.sellerName && <p className="mt-5 text-sm text-muted">Sold by {product.sellerName}</p>}
        </div>
      </div>

      {specs.length > 0 && (
        <section className="mt-12" aria-labelledby="specs-heading">
          <h2 id="specs-heading" className="text-xl font-semibold">Specifications</h2>
          <dl className="mt-4 grid gap-x-10 rounded-lg border border-line bg-surface px-5 sm:grid-cols-2">
            {specs.map(([label, value]) => (
              <div key={label} className="flex justify-between gap-4 border-b border-line py-2.5 text-sm">
                <dt className="text-muted">{label}</dt><dd className="text-right font-medium">{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <Recommendations key={product.id} productId={product.id} className="mt-14" />
    </div>
  );
}
