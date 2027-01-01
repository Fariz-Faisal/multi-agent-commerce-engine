/**
 * Product picture: an uploaded photo fills the frame, a category illustration
 * sits small on a tinted background. Categories without an illustration use
 * the default one.
 */
import { categoryColor } from '../lib/palette';

const DEFAULT_ICON = '/images/categories/default.svg';

function showDefaultIcon(event) {
  const img = event.currentTarget;
  if (!img.src.endsWith(DEFAULT_ICON)) img.src = DEFAULT_ICON;
}

export function CategoryIcon({ slug, className = '' }) {
  return <img src={`/images/categories/${slug}.svg`} alt="" className={className} onError={showDefaultIcon} />;
}

export function ProductImage({ src, category, alt = '', className = '' }) {
  const photo = src && !src.startsWith('/images/categories/');
  // Illustrated product pictures carry their own background and fill the frame
  const illustrated = src?.startsWith('/images/products/');
  return (
    <div
      className={`flex items-center justify-center overflow-hidden ${className}`}
      style={{
        background: photo
          ? '#fff'
          : `radial-gradient(circle at 30% 20%, #ffffffb3 0, transparent 55%), ${categoryColor(category).tint}`,
      }}
    >
      <img
        src={src || DEFAULT_ICON}
        alt={alt}
        loading="lazy"
        onError={showDefaultIcon}
        className={illustrated ? 'h-full w-full object-cover' : photo ? 'h-full w-full object-contain' : 'h-3/5 max-h-32 w-auto opacity-90'}
      />
    </div>
  );
}
