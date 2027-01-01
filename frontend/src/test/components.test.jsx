import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { vi } from 'vitest';
import { ProductCard } from '../components/ProductCard';
import { pathFromSteps, WorkflowDiagram } from '../components/WorkflowDiagram';
import { AgentTimeline } from '../components/AgentTimeline';
import { keySpecs, formatPKR } from '../lib/format';
import { validatePassword, validatePhone } from '../lib/validation';

// ---------------------------------------------------------------- auth guard
const authState = { user: null, loading: false };
vi.mock('../context/AuthContext', () => ({ useAuth: () => authState }));
const { ProtectedRoute } = await import('../components/ProtectedRoute');

function renderGuarded(roles) {
  return render(
    <MemoryRouter initialEntries={['/secret']}>
      <Routes>
        <Route element={<ProtectedRoute roles={roles} />}>
          <Route path="/secret" element={<p>secret page</p>} />
        </Route>
        <Route path="/login" element={<p>login page</p>} />
        <Route path="/forbidden" element={<p>forbidden page</p>} />
      </Routes>
    </MemoryRouter>
  );
}

describe('ProtectedRoute (frontend role-based access)', () => {
  test('guests are sent to login', () => {
    authState.user = null;
    renderGuarded();
    expect(screen.getByText('login page')).toBeInTheDocument();
  });
  test('wrong role sees the forbidden page', () => {
    authState.user = { role: 'customer' };
    renderGuarded(['admin']);
    expect(screen.getByText('forbidden page')).toBeInTheDocument();
  });
  test('allowed role sees the page', () => {
    authState.user = { role: 'admin' };
    renderGuarded(['admin']);
    expect(screen.getByText('secret page')).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------- product card
const product = {
  id: 21, name: 'Acer Nitro V 15', brand: 'Acer', price: 189999, currency: 'PKR',
  category: { slug: 'laptops', name: 'Laptops' }, features: ['gaming'],
  specifications: { processor: 'Intel Core i5-13420H', gpu: 'NVIDIA RTX 4050', ram_gb: 16, storage_gb: 512 },
  stockQuantity: 18, isAvailable: true, imageUrl: '/images/categories/laptops.svg',
  relevance: { score: 100, matched: ['16GB RAM', 'gaming'], unmatched: ['black colour'] },
};

describe('ProductCard', () => {
  test('shows database values and why it matched', () => {
    render(<MemoryRouter><ProductCard product={product} rank={1} /></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Acer Nitro V 15' })).toHaveAttribute('href', '/products/21');
    expect(screen.getByRole('heading', { name: 'Acer Nitro V 15' })).toBeInTheDocument();
    expect(screen.getByText('Rs 189,999')).toBeInTheDocument();
    expect(screen.getByText('RTX 4050')).toBeInTheDocument();
    const reasons = screen.getByRole('list', { name: /how this product matches/i });
    expect(reasons).toHaveTextContent('Matches 16GB RAM');
    expect(reasons).toHaveTextContent('Does not match black colour');
    expect(screen.getByText('100% match')).toBeInTheDocument();
  });

  test('marks unavailable products', () => {
    render(<MemoryRouter><ProductCard product={{ ...product, isAvailable: false, stockQuantity: 0 }} /></MemoryRouter>);
    expect(screen.getByText('Out of stock')).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------- workflow path
const step = (agentKey, eventType, status = 'COMPLETED') => ({ agentKey, eventType, status, message: 'm' });

describe('Workflow path from execution steps', () => {
  test('natural query that needed relaxation twice', () => {
    const p = pathFromSteps([
      step(null, 'TASK_RECEIVED'), step('orchestrator', 'AGENT_COMPLETED'), step('orchestrator', 'ROUTED'),
      step('query_understanding', 'AGENT_COMPLETED'), step('product_search', 'AGENT_COMPLETED'),
      step('orchestrator', 'ROUTED'), step('query_relaxation', 'AGENT_COMPLETED'), step('product_search', 'AGENT_COMPLETED'),
      step('orchestrator', 'ROUTED'), step('query_relaxation', 'AGENT_COMPLETED'), step('product_search', 'AGENT_COMPLETED'),
      step('orchestrator', 'ROUTED'), step('result_aggregator', 'RESULT_COMBINED'), step(null, 'TASK_COMPLETED'),
    ]);
    expect(p).toMatchObject({ natural: true, keyword: false, relaxed: true, relaxRounds: 2, combined: true, failed: null });
  });

  test('keyword query that failed in search', () => {
    const p = pathFromSteps([
      step('orchestrator', 'AGENT_COMPLETED'), step('orchestrator', 'ROUTED'),
      step('product_search', 'AGENT_FAILED', 'FAILED'),
    ]);
    expect(p).toMatchObject({ natural: false, keyword: true, combined: false, failed: 'product_search' });
  });

  test('diagram renders an accessible image', () => {
    render(<WorkflowDiagram steps={[]} />);
    expect(screen.getByRole('img', { name: /product search workflow/i })).toBeInTheDocument();
  });
});

describe('AgentTimeline', () => {
  test('lists steps with agent names and expandable details', async () => {
    render(
      <AgentTimeline
        steps={[
          { id: 1, stepOrder: 1, agentKey: null, eventType: 'TASK_RECEIVED', status: 'COMPLETED', message: 'Task received', input: { q: 'x' }, durationMs: 0 },
          { id: 2, stepOrder: 2, agentKey: 'product_search', agentName: 'Product Search Agent', eventType: 'AGENT_FAILED', status: 'FAILED', message: 'database unavailable', output: { error: 'boom' }, durationMs: 4 },
        ]}
      />
    );
    expect(screen.getByText('Express API')).toBeInTheDocument();
    expect(screen.getByText('Product Search Agent')).toBeInTheDocument();
    expect(screen.getByText('database unavailable')).toBeInTheDocument();
    await userEvent.click(screen.getAllByText('Input and output')[1]);
    expect(screen.getByText(/"error": "boom"/)).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------- helpers
describe('Formatting and validation helpers', () => {
  test('formats prices and picks key specs', () => {
    expect(formatPKR(189999)).toBe('Rs 189,999');
    expect(keySpecs({ ram_gb: 16, storage_gb: 1024, color: 'black' })).toEqual(['16GB RAM', '1TB', 'black']);
  });
  test('password rules match the backend', () => {
    expect(validatePassword('short1')).toMatch(/8 characters/);
    expect(validatePassword('onlyletters')).toMatch(/letter and one number/);
    expect(validatePassword('Password123')).toBeNull();
    expect(validatePhone('+92 300 1234567')).toBeNull();
    expect(validatePhone('abc')).not.toBeNull();
  });
});

describe('Login redirect destination', () => {
  test('admins go to the Agent Monitor, others to the dashboard, unless they came from a page', async () => {
    const { homePathFor } = await import('../components/ProtectedRoute');
    expect(homePathFor({ role: 'admin' })).toBe('/admin/agents');
    expect(homePathFor({ role: 'customer' })).toBe('/dashboard');
    expect(homePathFor({ role: 'seller' }, '/profile')).toBe('/profile');
  });
});
