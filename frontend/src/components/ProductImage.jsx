/**
 * Product picture: an uploaded photo fills the frame, a category illustration
 * sits small on a tinted background. Categories without an illustration use
 * the default one.
 */
const CATEGORY_TINT = {
  smartphones: '#E6EEF9',
  laptops: '#E7F0EE',
  headphones: '#F4ECE0',
  smartwatches: '#EDE8F6',
  tablets: '#E8EDF2',
  cameras: '#F3E9E7',
  televisions: '#E5EBF0',
  gaming: '#EAEFE3',
};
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
  return (
    <div
      className={`flex items-center justify-center overflow-hidden ${className}`}
      style={{ background: photo ? '#fff' : CATEGORY_TINT[category] || '#ECEFF3' }}
    >
      <img
        src={src || DEFAULT_ICON}
        alt={alt}
        loading="lazy"
        onError={showDefaultIcon}
        className={photo ? 'h-full w-full object-contain' : 'h-3/5 max-h-32 w-auto opacity-90'}
      />
    </div>
  );
}
