/**
 * Colour per category, used on tiles, tags and product pictures.
 * ink: text/icon colour with 4.5:1 contrast on white and on its tint;
 * tint: soft background; solid: strong accent for bars and rings.
 */
export const CATEGORY_COLOR = {
  smartphones: { ink: '#0f6e66', tint: '#dcf3ef', solid: '#14b8a6' },
  laptops: { ink: '#1d4ed8', tint: '#e0eaff', solid: '#3b82f6' },
  headphones: { ink: '#b45309', tint: '#fdf0d5', solid: '#f59e0b' },
  smartwatches: { ink: '#be185d', tint: '#fde4f0', solid: '#ec4899' },
  tablets: { ink: '#4338ca', tint: '#e6e4ff', solid: '#6366f1' },
  cameras: { ink: '#be123c', tint: '#ffe4e8', solid: '#f43f5e' },
  televisions: { ink: '#0369a1', tint: '#dcf1fc', solid: '#0ea5e9' },
  gaming: { ink: '#6d28d9', tint: '#ede4ff', solid: '#8b5cf6' },
};
const FALLBACK = { ink: '#3b4558', tint: '#eceff3', solid: '#8a93a3' };

export const categoryColor = (slug) => CATEGORY_COLOR[slug] || FALLBACK;

/** Rotating accents for lists of equal items (stats, feature cards, chips). */
export const ACCENTS = [
  { ink: '#0f6e66', tint: '#dcf3ef', solid: '#14b8a6' },
  { ink: '#c2410c', tint: '#ffedd5', solid: '#f97316' },
  { ink: '#6d28d9', tint: '#ede4ff', solid: '#8b5cf6' },
  { ink: '#1d4ed8', tint: '#e0eaff', solid: '#3b82f6' },
  { ink: '#be185d', tint: '#fde4f0', solid: '#ec4899' },
  { ink: '#b45309', tint: '#fdf0d5', solid: '#f59e0b' },
];
