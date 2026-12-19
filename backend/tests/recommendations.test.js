/**
 * Module 5 (Smart Recommendations) API tests with the AI service mocked.
 */
jest.mock('../src/orchestration/aiClient', () => {
  const actual = jest.requireActual('../src/orchestration/aiClient');
  return { ...actual, runWorkflow: jest.fn() };
});

const aiClient = require('../src/orchestration/aiClient');
const { app, request, db, registerAgent, adminAgent } = require('./helpers');

afterAll(async () => {
  await db.query('DELETE FROM user_interactions');
  await db.pool.end();
});
beforeEach(() => jest.resetAllMocks());

const completed = (output = {}) => ({
  status: 'COMPLETED', task_type: 'recommendations', primary_agent: 'recommendation',
  agents_involved: ['orchestrator', 'recommendation', 'result_aggregator'], duration_ms: 5, trace: [], error: null,
  output: { strategy: 'personal', title: 'Recommended for you', message: '1 recommendation(s) found.', total: 1, basedOn: null, results: [{ id: 5 }], related: [], ...output },
});
const down = () => aiClient.runWorkflow.mockRejectedValue(new aiClient.AiServiceUnavailableError('AI service is not reachable.'));
const sentInput = () => aiClient.runWorkflow.mock.calls.at(-1)[2];

describe('Personal recommendations', () => {
  test('guests get a task without any signals', async () => {
    aiClient.runWorkflow.mockResolvedValue(completed({ strategy: 'popular' }));
    const res = await request(app).get('/api/recommendations?limit=4');
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ degraded: false, strategy: 'popular', results: [{ id: 5 }] });
    expect(sentInput()).toEqual({
      mode: 'personal', limit: 4, signals: { interactions: [], searches: [], preferences: { categories: [], brands: [], max_price: null } },
    });
    const { rows } = await db.query('SELECT task_type, status, request_text FROM agent_tasks WHERE id = $1', [res.body.data.taskId]);
    expect(rows[0]).toEqual({ task_type: 'recommendations', status: 'COMPLETED', request_text: 'Personal recommendations' });
  });

  test('views, searches and saved preferences are sent to the agents', async () => {
    aiClient.runWorkflow.mockResolvedValue(completed());
    const { agent, user } = await registerAgent();
    expect((await agent.post('/api/products/21/view')).status).toBe(204);
    await agent.post('/api/products/21/view'); // a reload is not a second view
    await agent.post('/api/products/32/view');
    await db.query(
      `INSERT INTO agent_tasks (user_id, task_type, input) VALUES ($1, 'product_search', '{"query":"old phone"}'), ($1, 'product_search', '{"query":"gaming laptop"}'), ($1, 'product_search', '{"query":""}')`,
      [user.id]
    );
    expect((await agent.put('/api/recommendations/preferences').send({ categories: ['tablets'], brands: ['Apple'], maxPrice: 150000 })).status).toBe(200);

    await agent.get('/api/recommendations');
    const { signals } = sentInput();
    expect(signals.interactions.map((i) => [i.product_id, i.type])).toEqual([[32, 'view'], [21, 'view']]);
    expect(signals.interactions[0].age_days).toBeGreaterThanOrEqual(0);
    expect(signals.searches).toEqual(['gaming laptop', 'old phone']);
    expect(signals.preferences).toEqual({ categories: ['tablets'], brands: ['Apple'], max_price: 150000 });
  });

  test('clearing the history forgets views and searches but keeps preferences', async () => {
    aiClient.runWorkflow.mockResolvedValue(completed());
    const { agent, user } = await registerAgent();
    await agent.post('/api/products/21/view');
    await db.query(`INSERT INTO agent_tasks (user_id, task_type, input) VALUES ($1, 'product_search', '{"query":"laptop"}')`, [user.id]);
    await agent.put('/api/recommendations/preferences').send({ brands: ['Sony'] });
    expect((await agent.delete('/api/recommendations/history')).status).toBe(200);
    await agent.get('/api/recommendations');
    expect(sentInput().signals).toEqual({ interactions: [], searches: [], preferences: { categories: [], brands: ['Sony'], max_price: null } });
    expect((await agent.get('/api/recommendations/preferences')).body.data.recentlyViewed).toEqual([]);
  });

  test('when the AI service is down, basic popular products are returned', async () => {
    down();
    const res = await request(app).get('/api/recommendations?limit=5');
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ degraded: true, strategy: 'popular', total: 5 });
    expect(res.body.data.results.every((p) => p.isAvailable)).toBe(true);
  });
});

describe('Similar products', () => {
  test('sends the product to the agents', async () => {
    aiClient.runWorkflow.mockResolvedValue(completed({ strategy: 'similar' }));
    expect((await request(app).get('/api/products/21/similar?limit=4')).status).toBe(200);
    expect(sentInput()).toMatchObject({ mode: 'similar', product_id: 21, limit: 4 });
  });

  test('fallback uses the same category', async () => {
    down();
    const { body } = await request(app).get('/api/products/21/similar?limit=4');
    expect(body.data.degraded).toBe(true);
    expect(body.data.results.map((p) => p.category.slug)).toEqual(['laptops', 'laptops', 'laptops', 'laptops']);
    expect(body.data.results.map((p) => p.id)).not.toContain(21);
  });

  test('unknown products give 404 and create no task', async () => {
    expect((await request(app).get('/api/products/999999/similar')).status).toBe(404);
    expect((await request(app).post('/api/products/999999/view')).status).toBe(404);
    expect((await request(app).get('/api/products/99999999999/similar')).status).toBe(422);
    expect(aiClient.runWorkflow).not.toHaveBeenCalled();
  });
});

describe('Preferences', () => {
  test('require login', async () => {
    expect((await request(app).get('/api/recommendations/preferences')).status).toBe(401);
    expect((await request(app).put('/api/recommendations/preferences').send({})).status).toBe(401);
    expect((await request(app).delete('/api/recommendations/history')).status).toBe(401);
  });

  test('save, read back and validate', async () => {
    const { agent } = await registerAgent();
    const read = async () => (await agent.get('/api/recommendations/preferences')).body.data;
    expect((await read()).preferences).toEqual({ categories: [], brands: [], maxPrice: null });
    await agent.put('/api/recommendations/preferences').send({ categories: ['laptops', 'laptops'], brands: ['HP'], maxPrice: 200000 });
    await agent.post('/api/products/21/view');
    const data = await read();
    expect(data.preferences).toEqual({ categories: ['laptops'], brands: ['HP'], maxPrice: 200000 });
    expect(data.recentlyViewed.map((p) => p.id)).toEqual([21]);
    expect(data.availableBrands).toContain('HP');
    expect((await agent.put('/api/recommendations/preferences').send({ categories: ['spaceships'] })).status).toBe(422);
    expect((await agent.put('/api/recommendations/preferences').send({ maxPrice: -1 })).status).toBe(422);
  });

  test('guest views are accepted but not stored', async () => {
    const count = async () => (await db.query('SELECT COUNT(*)::int AS n FROM user_interactions')).rows[0].n;
    const before = await count();
    expect((await request(app).post('/api/products/21/view')).status).toBe(204);
    expect(await count()).toBe(before);
  });
});

test('administrators can run a recommendation task from the monitor', async () => {
  aiClient.runWorkflow.mockResolvedValue(completed());
  const { agent } = await adminAgent();
  expect((await agent.post('/api/agents/tasks').send({ taskType: 'recommendations', input: { mode: 'similar', product_id: 21 } })).status).toBe(201);
  expect((await agent.post('/api/agents/tasks').send({ taskType: 'recommendations', input: { mode: 'similar' } })).status).toBe(422);
});
