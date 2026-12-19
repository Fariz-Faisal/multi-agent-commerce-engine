import { annotateQuery } from '../lib/annotate';

// Shape of `understood` as returned by the search API for the proposal example.
const understood = {
  interpretations: ['Category: Laptops', 'Price: up to PKR 200,000', 'Specification: 16GB RAM', 'Features: gaming'],
  recognizedTerms: [
    { term: 'gaming', canonical: 'gaming', kind: 'feature' },
    { term: 'laptops', canonical: 'laptop', kind: 'category' },
  ],
  requirements: {
    category: 'laptops',
    max_price: 200000,
    min_price: null,
    specs: [{ key: 'ram_gb', op: '>=', value: 16, label: '16GB RAM' }],
  },
};

describe('annotateQuery', () => {
  test('marks every understood phrase of the proposal example', () => {
    const segments = annotateQuery('Show me gaming laptops under 200,000 with 16GB RAM', understood);
    const labelled = segments.filter((s) => s.label).map((s) => [s.text, s.label]);
    expect(labelled).toEqual([
      ['gaming', 'gaming'],
      ['laptops', 'Laptops'],
      ['under 200,000', 'up to Rs 200,000'],
      ['16GB RAM', '16GB RAM'],
    ]);
  });

  test('segments always rebuild the original text exactly', () => {
    const query = 'Show me gaming laptops under 200,000 with 16GB RAM';
    expect(annotateQuery(query, understood).map((s) => s.text).join('')).toBe(query);
  });

  test('price ranges use both bounds', () => {
    const segs = annotateQuery('phone between 50k and 1.5 lakh', {
      interpretations: [],
      recognizedTerms: [{ term: 'phone', canonical: 'smartphone', kind: 'category' }],
      requirements: { min_price: 50000, max_price: 150000, specs: [] },
    });
    expect(segs.find((s) => s.text.startsWith('between'))).toMatchObject({
      text: 'between 50k and 1.5 lakh',
      label: 'Rs 50,000 to Rs 150,000',
    });
  });

  test('keyword searches mark recognised words only', () => {
    const segs = annotateQuery('bluetooth earbuds', {
      interpretations: [],
      recognizedTerms: [
        { term: 'bluetooth', canonical: 'wireless', kind: 'feature' },
        { term: 'earbuds', canonical: 'earbuds', kind: 'category' },
      ],
      requirements: null,
    });
    expect(segs.filter((s) => s.label).map((s) => s.label)).toEqual(['wireless', 'earbuds']);
  });

  test('without understanding the query is returned unchanged', () => {
    expect(annotateQuery('xyzzy', null)).toEqual([{ text: 'xyzzy' }]);
    expect(annotateQuery('', understood)).toEqual([]);
  });
});
