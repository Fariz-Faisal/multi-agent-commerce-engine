/** Screens of Modules 4 to 6 with the API mocked. */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { vi } from 'vitest';
import { agentSequence, TaskPath } from '../components/TaskPath';
import { ApiError } from '../api/client';

const auth = { user: null, loading: false };
vi.mock('../context/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../api/endpoints', () => ({
  assistantApi: { send: vi.fn(), conversations: vi.fn(), conversation: vi.fn(), remove: vi.fn() },
  productApi: { detail: vi.fn(), similar: vi.fn(), recordView: vi.fn() },
  recommendationApi: { personal: vi.fn() },
}));
const { assistantApi, productApi, recommendationApi } = await import('../api/endpoints');
const { default: Assistant } = await import('../pages/Assistant');
const { Recommendations } = await import('../components/Recommendations');

const product = (id, name, extra = {}) => ({
  id, name, brand: 'Acme', price: 1000 * id, category: { slug: 'laptops', name: 'Laptops' }, features: [], specifications: { ram_gb: 16 },
  stockQuantity: 2, isAvailable: true, imageUrl: null, relevance: { score: null, matched: ['similar price'], unmatched: [] }, ...extra,
});
const reply = (message, conversationId = 'c1') => ({ data: { conversationId, message: { role: 'assistant', products: [], comparison: null, quickReplies: [], ...message } } });
const show = (element, url = '/') => render(<MemoryRouter initialEntries={[url]}>{element}</MemoryRouter>);

beforeEach(() => {
  vi.resetAllMocks();
  sessionStorage.clear();
  auth.user = null;
});

describe('Shopping assistant', () => {
  test('shows the answer with products and continues the same conversation', async () => {
    assistantApi.send.mockResolvedValueOnce(reply({ id: 2, content: 'What is your budget?', products: [product(1, 'Laptop One')], quickReplies: ['Under 100,000'] }));
    show(<Assistant />);
    await userEvent.type(screen.getByLabelText('Message'), 'a laptop{Enter}');
    expect(await screen.findByText('What is your budget?')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Laptop One/ })).toHaveAttribute('href', '/products/1');

    assistantApi.send.mockResolvedValueOnce(reply({ id: 4, content: 'Here they are.' }));
    await userEvent.click(screen.getByRole('button', { name: 'Under 100,000' }));
    expect(await screen.findByText('Here they are.')).toBeInTheDocument();
    expect(assistantApi.send).toHaveBeenLastCalledWith(expect.objectContaining({ message: 'Under 100,000', conversationId: 'c1' }));
  });

  test('shows a comparison as a table', async () => {
    assistantApi.send.mockResolvedValue(reply({
      id: 2, content: 'Compared.', comparison: { products: [{ id: 1, name: 'One' }, { id: 2, name: 'Two' }], rows: [{ label: 'RAM', values: ['8 GB', null], different: true }] },
    }));
    show(<Assistant />);
    await userEvent.click(screen.getByRole('button', { name: 'Compare iPhone 16 and Galaxy S25' }));
    const table = await screen.findByRole('table', { name: 'Product comparison' });
    expect(within(table).getByRole('row', { name: 'RAM 8 GB Not listed' })).toBeInTheDocument();
  });

  test('opened from a product page it sends the product with the first message', async () => {
    productApi.detail.mockResolvedValue({ data: { product: product(21, 'Acer Nitro') } });
    assistantApi.send.mockResolvedValue(reply({ id: 2, content: 'Yes.' }));
    show(<Assistant />, '/assistant?product=21');
    expect(await screen.findByRole('link', { name: 'Acer Nitro' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Is it in stock?' }));
    expect(assistantApi.send).toHaveBeenCalledWith(expect.objectContaining({ productId: 21 }));
  });

  test('a failed message goes back into the input', async () => {
    assistantApi.send.mockRejectedValue(new ApiError(502, 'ASSISTANT_FAILED', 'The assistant could not answer.'));
    show(<Assistant />);
    await userEvent.type(screen.getByLabelText('Message'), 'hello{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('could not answer');
    expect(screen.getByLabelText('Message')).toHaveValue('hello');
  });

  test('customers can reopen and delete their conversations', async () => {
    auth.user = { id: 'u1', role: 'customer' };
    assistantApi.conversations.mockResolvedValue({ data: { conversations: [{ id: 'c9', title: 'old chat', updatedAt: new Date().toISOString() }] } });
    assistantApi.conversation.mockResolvedValue({ data: { conversation: { id: 'c9', title: 'old chat', messages: [{ id: 1, role: 'user', content: 'earlier question' }] } } });
    assistantApi.remove.mockResolvedValue({});
    show(<Assistant />);
    await userEvent.click(await screen.findByRole('button', { name: /^old chat/ }));
    expect(await screen.findByText('earlier question')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Delete conversation: old chat' }));
    await waitFor(() => expect(screen.queryByText('earlier question')).not.toBeInTheDocument());
  });
});

describe('Recommendations', () => {
  test('product pages show similar and related products with reasons', async () => {
    productApi.similar.mockResolvedValue({ data: { title: 'Similar products', strategy: 'similar', results: [product(1, 'Laptop One')], related: [product(2, 'A Mouse')] } });
    show(<Recommendations productId={5} />);
    expect(await screen.findByRole('heading', { name: 'Similar products' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Goes well with it' })).toBeInTheDocument();
    expect(screen.getAllByText('similar price')).toHaveLength(2);
  });

  test('nothing is shown when they cannot be loaded', async () => {
    recommendationApi.personal.mockRejectedValue(new Error('down'));
    const { container } = show(<Recommendations />);
    await waitFor(() => expect(recommendationApi.personal).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});

test('other workflows show their agents in order', () => {
  const steps = [
    { agentKey: null, eventType: 'TASK_RECEIVED' }, { agentKey: 'dialogue_understanding', eventType: 'AGENT_COMPLETED' },
    { agentKey: 'orchestrator', eventType: 'ROUTED' }, { agentKey: 'product_knowledge', eventType: 'AGENT_FAILED' },
  ];
  expect(agentSequence(steps)).toHaveLength(3);
  render(<TaskPath taskType="shopping_assistant" steps={steps} />);
  expect(screen.getByRole('list', { name: /order they ran/i })).toHaveTextContent('Product Knowledge (failed)');
});
