/**
 * Search result card. Everything shown comes from the database row returned
 * by the search; the relevance block explains why the product ranked here.
 */
import { Link } from 'react-router';
import { formatPKR, keySpecs } from '../lib/format';
import { ProductImage } from './ProductImage';
import { categoryColor } from '../lib/palette';

function ScoreBar({ score }) {
  if (score === null || score === undefined) return null;
  return (
    <div className="flex items-center gap-2" title={`Relevance score ${score} out of 100`}>
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-line" aria-hidden="true">
        <div className="grow-x h-full rounded-full bg-teal" style={{ width: `${Math.max(4, score)}%`, animationDelay: '250ms' }} />
      </div>
      <span className="text-xs font-semibold text-ink-soft">{Math.round(score)}% match</span>
    </div>
  );
}

/**
 * @param reasons  recommendations: show why the product is suggested instead of a match score
 */
export function ProductCard({ product, rank, reasons = false }) {
  const { relevance = {} } = product;
  const specs = keySpecs(product.specifications);
  const matched = relevance.matched || [];
  const unmatched = relevance.unmatched || [];
  const col = categoryColor(product.category.slug);

  return (
    <article className="lift group relative flex h-full flex-col overflow-hidden rounded-xl border border-line bg-surface hover:border-line-strong">
      <div className="relative overflow-hidden">
        <ProductImage src={product.imageUrl} category={product.category.slug} className="lift-img h-40 sm:h-44" />
        {rank !== undefined && (
          <span className="absolute left-3 top-3 rounded bg-surface/90 px-1.5 py-0.5 text-xs font-semibold text-ink-soft" title="Position in ranking">
            #{rank}
          </span>
        )}
        <span className="absolute bottom-3 right-3 translate-y-2 rounded-full bg-white/95 px-3 py-1 text-xs font-semibold opacity-0 shadow-sm transition duration-300 group-hover:translate-y-0 group-hover:opacity-100" style={{ color: col.ink }} aria-hidden="true">
          View details →
        </span>
        {!product.isAvailable && (
          <span className="absolute right-3 top-3 rounded bg-ink px-2 py-0.5 text-xs font-semibold text-white">Out of stock</span>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4">
        <div>
          <p className="flex flex-wrap items-center gap-2 text-xs font-medium">
            <span className="text-ink-soft">{product.brand}</span>
            <span className="rounded-full px-2 py-0.5 font-semibold" style={{ background: col.tint, color: col.ink }}>{product.category.name}</span>
          </p>
          <h3 className="mt-1.5 text-[1.05rem] font-semibold leading-snug">
            <Link to={`/products/${product.id}`} className="transition-colors after:absolute after:inset-0 hover:text-teal">{product.name}</Link>
          </h3>
        </div>

        {specs.length > 0 && (
          <ul className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-ink-soft">
            {specs.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        )}

        {reasons && matched.length > 0 && (
          <p className="text-sm text-teal-dark first-letter:uppercase">{matched.join(', ')}</p>
        )}

        {!reasons && (matched.length > 0 || unmatched.length > 0) && (
          <ul className="flex flex-wrap gap-1.5" aria-label="How this product matches your search">
            {matched.map((m) => (
              <li key={`m-${m}`} className="rounded bg-teal-tint px-1.5 py-0.5 text-xs font-medium text-teal-dark">
                <span aria-hidden="true">✓ </span><span className="sr-only">Matches </span>{m}
              </li>
            ))}
            {unmatched.map((m) => (
              <li key={`u-${m}`} className="rounded bg-ink/5 px-1.5 py-0.5 text-xs font-medium text-muted line-through decoration-muted/60">
                <span className="sr-only">Does not match </span>{m}
              </li>
            ))}
          </ul>
        )}

        <div className="mt-auto flex items-end justify-between gap-3 pt-1">
          <div>
            <p className="display-narrow text-xl font-bold">{formatPKR(product.price)}</p>
            <p className={`text-xs font-medium ${product.isAvailable ? 'text-teal' : 'text-danger'}`}>
              {product.isAvailable ? `In stock (${product.stockQuantity})` : 'Currently unavailable'}
            </p>
          </div>
          {!reasons && <ScoreBar score={relevance.score} />}
        </div>
      </div>
    </article>
  );
}
