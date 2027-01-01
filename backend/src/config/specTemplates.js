/**
 * Specification fields per category (Module 4: Product Management).
 *
 * Sellers fill in these fields instead of free text, so every listing stores
 * the same machine-comparable keys that search, recommendations and the
 * assistant already understand (e.g. "ram_gb": 16).
 */
const COLORS = ['black', 'white', 'silver', 'gray', 'blue', 'green', 'red', 'pink', 'purple', 'gold', 'yellow', 'orange', 'brown'];

const number = (key, label, unit) => ({ key, label, type: 'number', unit });
const select = (key, label, options) => ({ key, label, type: 'select', options });
const text = (key, label) => ({ key, label, type: 'text' });
const yesNo = (key, label) => ({ key, label, type: 'boolean' });

const ram = number('ram_gb', 'RAM', 'GB');
const storage = number('storage_gb', 'Storage', 'GB');
const screen = number('screen_inches', 'Screen size', 'inches');
const camera = number('camera_mp', 'Main camera', 'MP');
const refresh = number('refresh_rate_hz', 'Refresh rate', 'Hz');
const batteryHours = number('battery_hours', 'Battery life', 'hours');
const color = select('color', 'Colour', COLORS);
const wireless = select('connectivity', 'Connectivity', ['wireless', 'wired']);

const SPEC_TEMPLATES = {
  smartphones: [ram, storage, number('battery_mah', 'Battery', 'mAh'), camera, screen, select('network', 'Network', ['4g', '5g']), color],
  laptops: [
    text('processor', 'Processor'), ram, storage, select('storage_type', 'Storage type', ['ssd', 'hdd', 'emmc']),
    text('gpu', 'Graphics'), screen, refresh, batteryHours, number('weight_kg', 'Weight', 'kg'), color,
  ],
  headphones: [select('type', 'Type', ['over-ear', 'on-ear', 'earbuds']), wireless, batteryHours, yesNo('noise_cancelling', 'Noise cancelling'), color],
  smartwatches: [number('battery_days', 'Battery life', 'days'), screen, yesNo('gps', 'Built-in GPS'), color],
  tablets: [ram, storage, screen, select('connectivity', 'Connectivity', ['wifi', 'wifi + cellular']), color],
  cameras: [
    select('camera_type', 'Camera type', ['mirrorless', 'dslr', 'action', 'compact', 'instant', '360']), camera,
    select('video_resolution', 'Video resolution', ['1080p', '4k', '5.3k', '8k']), color,
  ],
  televisions: [screen, select('resolution', 'Resolution', ['hd', 'full hd', '4k', '8k']), select('panel', 'Panel', ['led', 'qled', 'oled', 'mini led']), yesNo('smart', 'Smart TV')],
  gaming: [
    select('device_type', 'Device type', ['console', 'handheld', 'controller', 'mouse', 'keyboard', 'headset']),
    select('platform', 'Platform', ['playstation', 'xbox', 'nintendo', 'pc']), storage,
    select('resolution', 'Resolution', ['720p', '1080p', '1440p', '4k']), wireless, number('dpi', 'Sensitivity', 'DPI'), text('switch', 'Key switch'), color,
  ],
};

/** Used by categories an administrator adds later. */
const GENERIC_TEMPLATE = [color, text('material', 'Material'), number('weight_kg', 'Weight', 'kg'), wireless];

function specTemplate(categorySlug) {
  return SPEC_TEMPLATES[categorySlug] || GENERIC_TEMPLATE;
}

/**
 * Check and normalise the specifications of one listing.
 * @returns {{ specifications: object, issues: {field, message}[] }}
 */
function parseSpecifications(categorySlug, raw = {}) {
  const fields = Object.fromEntries(specTemplate(categorySlug).map((f) => [f.key, f]));
  const specifications = {};
  const issues = [];
  for (const [key, value] of Object.entries(raw)) {
    const path = `specifications.${key}`;
    const field = Object.hasOwn(fields, key) ? fields[key] : null;
    if (!field) {
      issues.push({ field: path, message: `'${key}' is not a specification of this category.` });
      continue;
    }
    if (value === null || value === undefined || value === '') continue; // left empty
    if (field.type === 'number') {
      const n = typeof value === 'number' ? value : Number(String(value).trim());
      if (!Number.isFinite(n) || n <= 0 || n > 1000000) issues.push({ field: path, message: `${field.label} must be a positive number.` });
      else specifications[key] = n;
    } else if (field.type === 'boolean') {
      if (typeof value !== 'boolean') issues.push({ field: path, message: `${field.label} must be yes or no.` });
      else specifications[key] = value;
    } else if (field.type === 'select') {
      const v = String(value).trim().toLowerCase();
      if (!field.options.includes(v)) issues.push({ field: path, message: `${field.label} must be one of: ${field.options.join(', ')}.` });
      else specifications[key] = v;
    } else {
      const v = String(value).trim();
      if (v.length > 80) issues.push({ field: path, message: `${field.label} is too long (80 characters at most).` });
      else if (v) specifications[key] = v;
    }
  }
  return { specifications, issues };
}

module.exports = { specTemplate, parseSpecifications };
