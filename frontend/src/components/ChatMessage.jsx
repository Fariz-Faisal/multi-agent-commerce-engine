/** One message of the shopping assistant, with its products and comparison. */
import { Link } from 'react-router';
import { formatPKR, keySpecs } from '../lib/format';
import { ProductImage } from './ProductImage';

function ChatProduct({ product }) {
  return (
    <li>
      <Link to={`/products/${product.id}`} className="flex h-full gap-3 overflow-hidden rounded-lg border border-line bg-surface p-3 hover:border-teal">
        <ProductImage src={product.imageUrl} category={product.category.slug} className="h-16 w-16 shrink-0 rounded" />
        <span className="min-w-0">
          <span className="block text-sm font-semibold leading-snug">{product.name}</span>
          <span className="mt-0.5 block text-xs text-muted">{keySpecs(product.specifications, 3).join(', ')}</span>
          <span className="mt-1 block text-sm font-bold">
            {formatPKR(product.price)}
            {!product.isAvailable && <span className="ml-2 text-xs font-semibold text-danger">Out of stock</span>}
          </span>
        </span>
      </Link>
    </li>
  );
}

function Comparison({ comparison }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-surface">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Product comparison</caption>
        <thead className="border-b border-line">
          <tr>
            <th scope="col" className="px-3 py-2"><span className="sr-only">Detail</span></th>
            {comparison.products.map((p) => (
              <th key={p.id} scope="col" className="min-w-32 px-3 py-2 font-semibold">
                <Link to={`/products/${p.id}`} className="hover:text-teal hover:underline">{p.name}</Link>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {comparison.rows.map((row) => (
            <tr key={row.label}>
              <th scope="row" className="px-3 py-2 font-medium text-muted">{row.label}</th>
              {row.values.map((value, i) => (
                <td key={i} className={`px-3 py-2 ${row.different ? 'font-semibold' : 'text-ink-soft'}`}>{value ?? 'Not listed'}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ChatMessage({ message }) {
  if (message.role === 'user') {
    return (
      <div className="flex justify-end">
        <p className="max-w-[85%] whitespace-pre-line break-words rounded-lg bg-teal px-4 py-2.5 text-white">
          <span className="sr-only">You: </span>{message.content}
        </p>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <p className="max-w-[85%] whitespace-pre-line break-words rounded-lg border border-line bg-surface px-4 py-2.5">
        <span className="sr-only">Assistant: </span>{message.content}
      </p>
      {message.comparison ? <Comparison comparison={message.comparison} /> : message.products?.length > 0 && (
        <ul className="grid gap-3 sm:grid-cols-2">
          {message.products.map((p) => <ChatProduct key={p.id} product={p} />)}
        </ul>
      )}
    </div>
  );
}
