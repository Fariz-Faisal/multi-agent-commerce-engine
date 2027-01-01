/**
 * Module 2 (AI Agent Coordination) + Module 3 (Intelligent Product Search)
 * backend tests with the AI service MOCKED, so every lifecycle path
 * (success, agent failure, service down, rejected input) is tested exactly.
 * See agents.live.test.js for tests against the real AI service.
 */
jest.mock('../src/orchestration/aiClient', () => {
  const actual = jest.requireActual('../src/orchestration/aiClient');
  return { ...actual, runWorkflow: jest.fn(), getAgents: jest.fn(), getHealth: jest.fn() };
});

const aiClient = require('../src/orchestration/aiClient');
const { app, request, db, registerAgent, adminAgent } = require('./helpers');

afterAll(() => db.pool.end());
beforeEach(() => jest.resetAllMocks());

const iso = () => new Date().toISOString();
const step = (agent_key, event_type, message, status = 'COMPLETED') => ({
  agent_key, event_type, status, message, input: { q: 1 }, output: { ok: true },
  started_at: iso(), completed_at: iso(), duration_ms: 1.5,
});

function product(id, name, price) {
  return {
    id, name, slug: name.toLowerCase().replace(/\s+/g, '-'), brand: 'Acer', description: '',
    category: { slug: 'laptops', name: 'Laptops' }, price, currency: 'PKR', features: ['gaming'],
    specifications: { ram_gb: 16 }, stockQuantity: 5, isAvailable: true, imageUrl: '/images/categories/laptops.svg',
    relevance: { score: 100, textSimilarity: 0.3, requirementMatch: 100, matched: ['16GB RAM'], unmatched: [] },
  };
}

function completedWorkflow(overrides = {}) {
  return {
    status: 'COMPLETED',
    task_type: 'product_search',
    primary_agent: 'product_search',
    agents_involved: ['orchestrator', 'query_understanding', 'product_search', 'result_aggregator'],
    duration_ms: 12,
    output: {
      query: 'gaming laptop under 200000', queryType: 'natural', routingReason: "Detected cue 'under'.",
      understood: { interpretations: ['Category: Laptops', 'Price: up to PKR 200,000'], requirements: {} },
      expandedTerms: [], appliedFilters: { category: 'laptops' }, relaxations: [],
      message: '2 product(s) found.', suggestions: [], total: 2, limit: 24, offset: 0,
      results: [product(21, 'Acer Nitro V 15', 189999), product(29, 'Acer Aspire 7', 164999)],
    },
    trace: [
      step('orchestrator', 'AGENT_COMPLETED', 'Task validated; query classified as natural.'),
      step('orchestrator', 'ROUTED', 'NATURAL query -> routed to query_understanding.'),
      step('query_understanding', 'AGENT_COMPLETED', 'Extracted 2 requirement(s).'),
      step('product_search', 'AGENT_COMPLETED', 'Retrieved and ranked 2 product(s).'),
      step('orchestrator', 'ROUTED', 'Result review -> result_aggregator.'),
      step('result_aggregator', 'RESULT_COMBINED', 'Combined all agent outputs.'),
    ],
    error: null,
    ...overrides,
  };
}

async function taskRow(id) {
  const { rows } = await db.query(
    `SELECT t.*, a.agent_key AS primary_agent
       FROM agent_tasks t LEFT JOIN agents a ON a.id = t.primary_agent_id WHERE t.id = $1`,
    [id]
  );
  return rows[0];
}
async function stepRows(id) {
  const { rows } = await db.query(
    `SELECT s.*, a.agent_key
       FROM agent_task_steps s LEFT JOIN agents a ON a.id = s.agent_id
      WHERE s.task_id = $1 ORDER BY s.step_order`,
    [id]
  );
  return rows;
}

// =====================================================================
describe('Search runs as a tracked agent task', () => {
  test('natural search: response, task COMPLETED, every step stored in order', async () => {
    aiClient.runWorkflow.mockResolvedValue(completedWorkflow());
    const { agent, user } = await registerAgent();

    const res = await agent.post('/api/products/search/natural').send({ query: 'gaming laptop under 200000' });
    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(data).toMatchObject({ degraded: false, queryType: 'natural', total: 2, page: 1, limit: 24, totalPages: 1 });
    expect(data.results).toHaveLength(2);
    expect(data.execution).toMatchObject({ status: 'COMPLETED', agentsInvolved: expect.arrayContaining(['product_search']) });
    expect(data.trace).toBeUndefined(); // customers never receive the internal trace

    // What the AI service was asked to do
    const [taskId, taskType, input] = aiClient.runWorkflow.mock.calls[0];
    expect(taskId).toBe(data.taskId);
    expect(taskType).toBe('product_search');
    expect(input).toMatchObject({ query: 'gaming laptop under 200000', mode: 'natural', limit: 24, offset: 0 });

    const task = await taskRow(data.taskId);
    expect(task).toMatchObject({ status: 'COMPLETED', user_id: user.id, task_type: 'product_search', primary_agent: 'product_search' });
    expect(task.output.total).toBe(2);
    expect(task.started_at).not.toBeNull();
    expect(task.completed_at).not.toBeNull();
    expect(task.duration_ms).toBeGreaterThanOrEqual(0);

    const steps = await stepRows(data.taskId);
    expect(steps.map((s) => s.event_type)).toEqual([
      'TASK_RECEIVED', 'AGENT_COMPLETED', 'ROUTED', 'AGENT_COMPLETED', 'AGENT_COMPLETED', 'ROUTED', 'RESULT_COMBINED', 'TASK_COMPLETED',
    ]);
    expect(steps.map((s) => s.step_order)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(steps[0].agent_key).toBeNull(); // received by Express
    expect(steps[3].agent_key).toBe('query_understanding');
    expect(steps[3].output).toEqual({ ok: true });
  });

  test('keyword GET search maps query-string filters to the task input', async () => {
    aiClient.runWorkflow.mockResolvedValue(completedWorkflow());
    const res = await request(app)
      .get('/api/products/search')
      .query({ q: 'laptop', category: 'laptops', minPrice: 100000, maxPrice: 200000, brands: 'Acer,HP', features: 'gaming', inStock: 'true', sort: 'price_asc', page: 2, limit: 10 });
    expect(res.status).toBe(200);
    const input = aiClient.runWorkflow.mock.calls[0][2];
    expect(input).toEqual({
      query: 'laptop', mode: 'keyword', sort: 'price_asc', limit: 10, offset: 10,
      filters: { category: 'laptops', min_price: 100000, max_price: 200000, brands: ['Acer', 'HP'], features: ['gaming'], in_stock_only: true },
    });
    expect(res.body.data.page).toBe(2);
  });

  test('guest searches are allowed and stored without a user', async () => {
    aiClient.runWorkflow.mockResolvedValue(completedWorkflow());
    const res = await request(app).post('/api/products/search/natural').send({ query: 'laptop' });
    expect(res.status).toBe(200);
    expect((await taskRow(res.body.data.taskId)).user_id).toBeNull();
  });

  test('an unknown agent key in the trace is still logged (stored as NULL, key kept in message)', async () => {
    const wf = completedWorkflow();
    wf.trace.splice(3, 0, step('future_agent', 'AGENT_COMPLETED', 'hello'));
    aiClient.runWorkflow.mockResolvedValue(wf);
    const res = await request(app).post('/api/products/search/natural').send({ query: 'laptop' });
    const steps = await stepRows(res.body.data.taskId);
    const logged = steps.find((s) => (s.message || '').startsWith('[future_agent]'));
    expect(logged.agent_key).toBeNull();
  });
});

describe('Failures are recorded honestly; search falls back to database search', () => {
  test('agent failure inside the workflow -> task FAILED with trace, fallback results returned', async () => {
    aiClient.runWorkflow.mockResolvedValue({
      ...completedWorkflow(),
      status: 'FAILED',
      output: null,
      agents_involved: ['orchestrator', 'product_search'],
      trace: [
        step('orchestrator', 'AGENT_COMPLETED', 'ok'),
        step('orchestrator', 'ROUTED', 'routed'),
        step('product_search', 'AGENT_FAILED', 'Product Search Agent failed: database unavailable', 'FAILED'),
      ],
      error: { agent: 'product_search', type: 'ConnectionError', message: 'database unavailable' },
    });
    const res = await request(app).post('/api/products/search/natural').send({ query: 'laptop' });
    expect(res.status).toBe(200);
    expect(res.body.data.degraded).toBe(true);
    expect(res.body.data.total).toBeGreaterThan(0); // real fallback results from PostgreSQL

    const task = await taskRow(res.body.data.taskId);
    expect(task.status).toBe('FAILED');
    expect(task.error_message).toMatch(/product_search.*database unavailable/);
    expect(task.error_details).toMatchObject({ reason: 'AGENT_FAILED', agent: 'product_search', fallbackUsed: true });
    const events = (await stepRows(task.id)).map((s) => s.event_type);
    expect(events).toEqual(['TASK_RECEIVED', 'AGENT_COMPLETED', 'ROUTED', 'AGENT_FAILED', 'TASK_FAILED']);
  });

  test('AI service unreachable -> task FAILED, basic PostgreSQL search answers (degraded)', async () => {
    aiClient.runWorkflow.mockRejectedValue(new aiClient.AiServiceUnavailableError('AI service is not reachable.'));
    const res = await request(app).get('/api/products/search').query({ q: 'samsung', category: 'smartphones' });
    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(data.degraded).toBe(true);
    expect(data.message).toMatch(/temporarily unavailable/);
    expect(data.results.length).toBeGreaterThan(0);
    expect(data.results.every((p) => p.category.slug === 'smartphones' && p.brand === 'Samsung')).toBe(true);

    const task = await taskRow(data.taskId);
    expect(task.status).toBe('FAILED');
    expect(task.error_details).toEqual({ reason: 'AI_SERVICE_UNAVAILABLE', fallbackUsed: true });
    expect((await stepRows(task.id)).map((s) => s.event_type)).toEqual(['TASK_RECEIVED', 'TASK_FAILED']);
  });

  test('fallback search respects price filters and sorting', async () => {
    aiClient.runWorkflow.mockRejectedValue(new aiClient.AiServiceUnavailableError('down'));
    const res = await request(app).get('/api/products/search').query({ q: 'laptop', maxPrice: 150000, sort: 'price_asc' });
    const prices = res.body.data.results.map((p) => p.price);
    expect(prices.length).toBeGreaterThan(0);
    expect(prices.every((p) => p <= 150000)).toBe(true);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
  });

  test('input rejected by the AI service -> 422 and task FAILED', async () => {
    aiClient.runWorkflow.mockRejectedValue(
      new aiClient.AiServiceRequestError(422, [{ field: 'limit', message: 'too big' }])
    );
    const res = await request(app).post('/api/products/search/natural').send({ query: 'laptop' });
    expect(res.status).toBe(422);
    expect(res.body.error.details[0].field).toBe('input.limit');
    const { rows } = await db.query("SELECT status FROM agent_tasks ORDER BY id DESC LIMIT 1");
    expect(rows[0].status).toBe('FAILED');
  });
});

describe('Search input validation (rejected before any task is created)', () => {
  const invalid = [
    ['empty search', { query: '' }],
    ['min > max', { query: 'x', filters: { minPrice: 5000, maxPrice: 100 } }],
    ['limit too large', { query: 'x', limit: 100 }],
    ['bad sort', { query: 'x', sort: 'random' }],
    ['unknown field', { query: 'x', hack: true }],
    ['too long', { query: 'x'.repeat(301) }],
    ['negative price', { query: 'x', filters: { minPrice: -5 } }],
  ];
  test.each(invalid)('%s -> 422', async (_name, body) => {
    const before = (await db.query('SELECT COUNT(*)::int AS n FROM agent_tasks')).rows[0].n;
    const res = await request(app).post('/api/products/search/natural').send(body);
    expect(res.status).toBe(422);
    const after = (await db.query('SELECT COUNT(*)::int AS n FROM agent_tasks')).rows[0].n;
    expect(after).toBe(before);
    expect(aiClient.runWorkflow).not.toHaveBeenCalled();
  });

  test('unknown category -> 422', async () => {
    const res = await request(app).get('/api/products/search').query({ q: 'x', category: 'spaceships' });
    expect(res.status).toBe(422);
  });

  test('keyword search with nothing to search -> 422', async () => {
    expect((await request(app).get('/api/products/search')).status).toBe(422);
  });
});

describe('Categories and facets', () => {
  test('categories with product counts', async () => {
    const res = await request(app).get('/api/products/categories');
    expect(res.status).toBe(200);
    const laptops = res.body.data.categories.find((c) => c.slug === 'laptops');
    expect(laptops.productCount).toBe(15);
  });

  test('facets for a category', async () => {
    const res = await request(app).get('/api/products/facets').query({ category: 'headphones' });
    expect(res.status).toBe(200);
    expect(res.body.data.brands.map((b) => b.name)).toContain('Sony');
    expect(res.body.data.features.map((f) => f.name)).toContain('wireless');
    expect(res.body.data.priceRange.min).toBe(3499);
  });
});

// =====================================================================
describe('Agent monitoring API (admin only)', () => {
  test('customers and sellers get 403, guests 401', async () => {
    const { agent: customer } = await registerAgent({ role: 'customer' });
    const { agent: seller } = await registerAgent({ role: 'seller' });
    for (const path of ['/api/agents/status', '/api/agents/tasks', '/api/agents/tasks/1']) {
      expect((await customer.get(path)).status).toBe(403);
      expect((await seller.get(path)).status).toBe(403);
      expect((await request(app).get(path)).status).toBe(401);
    }
    expect((await customer.post('/api/agents/tasks').send({ taskType: 'product_search', input: { query: 'x' } })).status).toBe(403);
  });

  test('admin submits a task and receives the full execution log', async () => {
    aiClient.runWorkflow.mockResolvedValue(completedWorkflow());
    const { agent } = await adminAgent();
    const res = await agent.post('/api/agents/tasks').send({ taskType: 'product_search', input: { query: 'gaming laptop' } });
    expect(res.status).toBe(201);
    const { task } = res.body.data;
    expect(task.status).toBe('COMPLETED');
    expect(task.steps).toHaveLength(8);
    expect(task.steps[3]).toMatchObject({ agentKey: 'query_understanding', agentName: 'Query Understanding Agent', eventType: 'AGENT_COMPLETED' });
    expect(task.userEmail).toMatch(/@test\.local$/);
  });

  test('task input is validated per task type', async () => {
    const { agent } = await adminAgent();
    expect((await agent.post('/api/agents/tasks').send({ taskType: 'inventory_optimization', input: {} })).status).toBe(400);
    expect((await agent.post('/api/agents/tasks').send({ taskType: 'product_search', input: { limit: 0 } })).status).toBe(422);
    expect((await agent.post('/api/agents/tasks').send({ taskType: 'Bad Type!' })).status).toBe(422);
  });

  test('direct tasks do not use the fallback: AI down -> 503 and FAILED task', async () => {
    aiClient.runWorkflow.mockRejectedValue(new aiClient.AiServiceUnavailableError('AI service is not reachable.'));
    const { agent } = await adminAgent();
    const res = await agent.post('/api/agents/tasks').send({ taskType: 'product_search', input: { query: 'x' } });
    expect(res.status).toBe(503);
    const { rows } = await db.query("SELECT status, error_details FROM agent_tasks ORDER BY id DESC LIMIT 1");
    expect(rows[0]).toMatchObject({ status: 'FAILED', error_details: { reason: 'AI_SERVICE_UNAVAILABLE', fallbackUsed: false } });
  });

  test('list tasks with status filter, pagination and summaries', async () => {
    const { agent } = await adminAgent();
    const res = await agent.get('/api/agents/tasks').query({ status: 'FAILED', pageSize: 3 });
    expect(res.status).toBe(200);
    expect(res.body.data.tasks.length).toBeLessThanOrEqual(3);
    expect(res.body.data.tasks.every((t) => t.status === 'FAILED')).toBe(true);
    expect(res.body.data.tasks[0].output).toBeUndefined();
    expect(res.body.data.pagination.total).toBeGreaterThan(0);
  });

  test('task detail, steps endpoint and 404', async () => {
    aiClient.runWorkflow.mockResolvedValue(completedWorkflow());
    const { agent } = await adminAgent();
    const created = await agent.post('/api/agents/tasks').send({ taskType: 'product_search', input: { query: 'laptop' } });
    const id = created.body.data.task.id;

    const detail = await agent.get(`/api/agents/tasks/${id}`);
    expect(detail.body.data.task.output.total).toBe(2);
    const steps = await agent.get(`/api/agents/tasks/${id}/steps`);
    expect(steps.body.data.steps.map((s) => s.eventType).at(-1)).toBe('TASK_COMPLETED');

    expect((await agent.get('/api/agents/tasks/99999999')).status).toBe(404);
    expect((await agent.get('/api/agents/tasks/abc')).status).toBe(422);
  });

  test('status endpoint when the AI service is online', async () => {
    aiClient.getHealth.mockResolvedValue({ status: 'ok', database: 'up', tfidf_vocabulary_size: 2539 });
    aiClient.getAgents.mockResolvedValue({
      agents: [{ key: 'orchestrator', technique: 'Rule-based routing' }, { key: 'product_search', technique: 'TF-IDF' }],
      workflows: [{ task_type: 'product_search', name: 'Intelligent Product Search', description: '', agents: [], primary_agent: 'product_search', mermaid: 'graph TD;' }],
    });
    const { agent } = await adminAgent();
    const res = await agent.get('/api/agents/status');
    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(data.aiService.status).toBe('ok');
    expect(data.agents.length).toBeGreaterThanOrEqual(5);
    expect(data.agents.find((a) => a.key === 'product_search')).toMatchObject({ online: true, technique: 'TF-IDF' });
    expect(data.workflows[0].mermaid).toBe('graph TD;');
    expect(data.taskStats.total).toBeGreaterThan(0);
    expect(data.taskTypes[0].taskType).toBe('product_search');
  });

  test('status endpoint when the AI service is down', async () => {
    aiClient.getHealth.mockRejectedValue(new aiClient.AiServiceUnavailableError('AI service is not reachable.'));
    aiClient.getAgents.mockRejectedValue(new aiClient.AiServiceUnavailableError('AI service is not reachable.'));
    const { agent } = await adminAgent();
    const data = (await agent.get('/api/agents/status')).body.data;
    expect(data.aiService.status).toBe('down');
    expect(data.agents.every((a) => a.online === false)).toBe(true);
  });
});

describe('User dashboard', () => {
  test('shows the user own recent searches and counts', async () => {
    aiClient.runWorkflow.mockResolvedValue(completedWorkflow());
    const { agent } = await registerAgent();
    await agent.post('/api/products/search/natural').send({ query: 'gaming laptop under 200000' });
    await agent.get('/api/products/search').query({ q: 'phone' });

    const res = await agent.get('/api/users/dashboard');
    expect(res.status).toBe(200);
    expect(res.body.data.activity.totalSearches).toBe(2);
    expect(res.body.data.recentSearches[0]).toMatchObject({ query: 'phone', mode: 'keyword', status: 'COMPLETED', totalResults: 2 });
    expect(res.body.data.recentSearches[0].trace).toBeUndefined();
  });

  test('requires login', async () => {
    expect((await request(app).get('/api/users/dashboard')).status).toBe(401);
  });
});
