/**
 * Maps what the agents understood back onto the words the user typed, so the
 * UI can mark them ("gaming laptops" -> Laptops, "under 200,000" -> budget).
 *
 * Display only: the actual understanding is done by the Query Understanding
 * Agent in the AI service. This function just locates the matching text.
 */
import { formatPKR } from './format';

const PRICE_RE =
  /\b(?:under|below|less than|within|max(?:imum)?|up ?to|not more than|cheaper than|lower than|budget(?: is| of)?|above|over|more than|at least|min(?:imum)?|starting(?: from| at)?|between|from|around|about|approx(?:imately)?|near|roughly)\s+(?:rs\.?|pkr)?\s*\d[\d,.]*\s*(?:k|lakhs?|lacs?|thousand)?(?:\s*(?:and|to|-)\s*(?:rs\.?|pkr)?\s*\d[\d,.]*\s*(?:k|lakhs?|lacs?|thousand)?)?|\b(?:rs\.?|pkr)\s*\d[\d,.]*\s*(?:k|lakhs?|lacs?)?/gi;

const SPEC_RE =
  /\b\d+(?:\.\d+)?\s*(?:gb|tb|mah|mp|hz|inch|inches|"|hours?|hrs?|days?)(?![a-z])(?:\s*(?:of\s*)?(?:ram|memory|storage|ssd|rom|battery|camera|screen|display))?/gi;

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function priceLabel(req) {
  if (!req) return null;
  const { min_price: min, max_price: max } = req;
  if (min != null && max != null) return `${formatPKR(min)} to ${formatPKR(max)}`;
  if (max != null) return `up to ${formatPKR(max)}`;
  if (min != null) return `from ${formatPKR(min)}`;
  return null;
}

function termLabel(rec, understood) {
  switch (rec.kind) {
    case 'category': {
      const line = (understood.interpretations || []).find((i) => i.startsWith('Category: '));
      return line ? line.replace('Category: ', '') : rec.canonical;
    }
    case 'brand':
      return `brand ${rec.canonical}`;
    case 'color':
      return `${rec.canonical} colour`;
    case 'general':
      return rec.canonical === 'budget' ? 'budget pick' : 'premium pick';
    default:
      return rec.canonical;
  }
}

/**
 * @param {string} query - text the user typed
 * @param {object} understood - search response `understood` object
 * @returns {Array<{ text: string, label?: string }>}
 */
export function annotateQuery(query, understood) {
  if (!query) return [];
  if (!understood) return [{ text: query }];
  const req = understood.requirements || null;
  const spans = [];
  const overlaps = (s, e) => spans.some((sp) => s < sp.end && e > sp.start);
  const add = (start, end, label) => {
    if (label && !overlaps(start, end)) spans.push({ start, end, label });
  };

  // 1. Budget phrase
  const pLabel = priceLabel(req);
  if (pLabel) {
    for (const m of query.matchAll(PRICE_RE)) {
      add(m.index, m.index + m[0].trimEnd().length, pLabel);
      break;
    }
  }

  // 2. Specifications with units
  const specs = req?.specs || [];
  for (const m of query.matchAll(SPEC_RE)) {
    const number = parseFloat(m[0]);
    const spec = specs.find((s) => s.source !== 'subtype' && String(s.label).includes(String(number)));
    if (spec) add(m.index, m.index + m[0].trimEnd().length, spec.label);
  }

  // 3. Recognized words (category, brand, colour, features)
  const lower = query.toLowerCase();
  for (const rec of understood.recognizedTerms || []) {
    const pattern = new RegExp(`\\b${escapeRegExp(rec.term).replace(/\s+/g, '[\\s-]+')}\\b`, 'i');
    const m = pattern.exec(lower);
    if (m) add(m.index, m.index + m[0].length, termLabel(rec, understood));
  }

  spans.sort((a, b) => a.start - b.start);
  const segments = [];
  let cursor = 0;
  for (const sp of spans) {
    if (sp.start > cursor) segments.push({ text: query.slice(cursor, sp.start) });
    segments.push({ text: query.slice(sp.start, sp.end), label: sp.label });
    cursor = sp.end;
  }
  if (cursor < query.length) segments.push({ text: query.slice(cursor) });
  return segments;
}
