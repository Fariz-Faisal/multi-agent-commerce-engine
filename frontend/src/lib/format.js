/** Formatting helpers and shared display metadata. */

export function formatPKR(value) {
  if (value === null || value === undefined) return '';
  return `Rs ${Number(value).toLocaleString('en-PK', { maximumFractionDigits: 0 })}`;
}

export function formatDateTime(value) {
  if (!value) return '';
  return new Date(value).toLocaleString('en-GB', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  });
}

export function formatDate(value) {
  if (!value) return '';
  return new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function timeAgo(value) {
  if (!value) return '';
  const seconds = Math.round((Date.now() - new Date(value).getTime()) / 1000);
  if (seconds < 60) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return formatDate(value);
}

export function formatMs(ms) {
  if (ms === null || ms === undefined) return '–';
  if (ms < 1) return '<1 ms';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

export const ROLE_LABEL = { customer: 'Customer', seller: 'Seller', admin: 'Administrator' };

/** Display metadata for each agent (colour lane in the monitor). */
export const AGENTS = {
  orchestrator: { name: 'Orchestrator', color: 'var(--color-agent-orchestrator)', short: 'OR' },
  query_understanding: { name: 'Query Understanding', color: 'var(--color-agent-query)', short: 'QU' },
  product_search: { name: 'Product Search', color: 'var(--color-agent-search)', short: 'PS' },
  query_relaxation: { name: 'Query Relaxation', color: 'var(--color-agent-relax)', short: 'QR' },
  result_aggregator: { name: 'Result Aggregator', color: 'var(--color-agent-aggregator)', short: 'RA' },
  preference_analysis: { name: 'Preference Analysis', color: 'var(--color-agent-preference)', short: 'PA' },
  recommendation: { name: 'Recommendation', color: 'var(--color-agent-recommend)', short: 'RC' },
  dialogue_understanding: { name: 'Dialogue Understanding', color: 'var(--color-agent-dialogue)', short: 'DU' },
  product_knowledge: { name: 'Product Knowledge', color: 'var(--color-agent-knowledge)', short: 'PK' },
  shopping_assistant: { name: 'Shopping Assistant', color: 'var(--color-agent-assistant)', short: 'SA' },
  fraud_detection: { name: 'Fraud Detection', color: 'var(--color-agent-fraud)', short: 'FD' },
  sales_forecasting: { name: 'Sales Forecasting', color: 'var(--color-agent-forecast)', short: 'SF' },
};
export const SYSTEM_AGENT = { name: 'Express API', color: 'var(--color-agent-system)', short: 'API' };

export const TASK_TYPE_LABEL = {
  product_search: 'Intelligent Product Search',
  recommendations: 'Smart Recommendations',
  shopping_assistant: 'AI Shopping Assistant',
  fraud_check: 'Fraud Detection',
  sales_forecast: 'Sales Forecasting',
};

export function agentMeta(key) {
  return (key && AGENTS[key]) || SYSTEM_AGENT;
}

export const EVENT_LABEL = {
  TASK_RECEIVED: 'Task received',
  ROUTED: 'Routed',
  AGENT_STARTED: 'Agent started',
  AGENT_COMPLETED: 'Agent completed',
  AGENT_FAILED: 'Agent failed',
  RESULT_COMBINED: 'Results combined',
  TASK_COMPLETED: 'Task completed',
  TASK_FAILED: 'Task failed',
};

/** Pick a few specifications worth showing on a product card. */
const SPEC_FORMAT = {
  ram_gb: (v) => `${v}GB RAM`,
  storage_gb: (v) => (v >= 1024 ? `${v / 1024}TB` : `${v}GB`),
  battery_mah: (v) => `${v} mAh`,
  battery_hours: (v) => `${v} h battery`,
  battery_days: (v) => `${v} days battery`,
  screen_inches: (v) => `${v}"`,
  camera_mp: (v) => `${v} MP`,
  refresh_rate_hz: (v) => `${v} Hz`,
  gpu: (v) => v.replace('NVIDIA ', ''),
  processor: (v) => v,
  type: (v) => v,
  device_type: (v) => v,
  camera_type: (v) => v,
  resolution: (v) => v.toUpperCase(),
  panel: (v) => v.toUpperCase(),
  color: (v) => v,
};
const SPEC_ORDER = ['processor', 'gpu', 'ram_gb', 'storage_gb', 'screen_inches', 'refresh_rate_hz', 'battery_mah',
  'battery_hours', 'battery_days', 'camera_mp', 'type', 'device_type', 'camera_type', 'resolution', 'panel', 'color'];

export function keySpecs(specs = {}, max = 4) {
  return SPEC_ORDER.filter((k) => specs[k] !== undefined && specs[k] !== null && specs[k] !== '')
    .slice(0, max)
    .map((k) => SPEC_FORMAT[k](specs[k]));
}

/** Every specification as [label, value] rows for the product page. */
const SPEC_LABEL = {
  processor: ['Processor'], gpu: ['Graphics'], ram_gb: ['RAM', 'GB'], storage_gb: ['Storage', 'GB'], storage_type: ['Storage type'],
  screen_inches: ['Screen size', 'inches'], resolution: ['Resolution'], panel: ['Panel'], refresh_rate_hz: ['Refresh rate', 'Hz'],
  battery_mah: ['Battery', 'mAh'], battery_hours: ['Battery life', 'hours'], battery_days: ['Battery life', 'days'],
  camera_mp: ['Main camera', 'MP'], camera_type: ['Camera type'], video_resolution: ['Video resolution'], network: ['Network'],
  type: ['Type'], device_type: ['Device type'], platform: ['Platform'], connectivity: ['Connectivity'],
  noise_cancelling: ['Noise cancelling'], gps: ['Built-in GPS'], smart: ['Smart TV'], dpi: ['Sensitivity', 'DPI'],
  switch: ['Key switch'], material: ['Material'], weight_kg: ['Weight', 'kg'], color: ['Colour'],
};

export function specRows(specs = {}) {
  const known = Object.keys(SPEC_LABEL).filter((k) => k in specs);
  const other = Object.keys(specs).filter((k) => !(k in SPEC_LABEL));
  return [...known, ...other].map((key) => {
    const [label, unit] = SPEC_LABEL[key] || [key.replace(/_/g, ' ')];
    const value = specs[key];
    if (typeof value === 'boolean') return [label, value ? 'Yes' : 'No'];
    return [label, unit ? `${value} ${unit}` : String(value)];
  });
}
