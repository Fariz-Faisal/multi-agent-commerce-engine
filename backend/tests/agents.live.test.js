/**
 * LIVE integration tests: Express -> real Python AI service (LangGraph) -> PostgreSQL.
 * Nothing is mocked.
 *
 * Skipped unless AI_INTEGRATION=1. To run:
 *   1. start the AI service (python -m app) pointing at the SAME database as
 *      TEST_DATABASE_URL (set DATABASE_URL in ai-service/.env accordingly)
 *   2. AI_INTEGRATION=1 npm test -- agents.live
 *      (Windows PowerShell:  $env:AI_INTEGRATION=1; npm test -- agents.live)
 */
const { app, request, db, registerAgent, adminAgent } = require('./helpers');

const live = process.env.AI_INTEGRATION === '1' ? describe : describe.skip;

afterAll(() => db.pool.end());

live('Live: Express + LangGraph AI service + PostgreSQL', () => {
  test('proposal example: natural-language search through the real agents', async () => {
    const { agent } = await registerAgent();
    const res = await agent
      .post('/api/products/search/natural')
      .send({ query: 'Show me gaming laptops under 200,000 with 16GB RAM' });
    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(data.degraded).toBe(false);
    expect(data.queryType).toBe('natural');
    expect(data.understood.interpretations).toEqual(
      expect.arrayContaining(['Category: Laptops', 'Price: up to PKR 200,000', 'Specification: 16GB RAM'])
    );
    expect(data.results[0].name).toBe('Acer Nitro V 15');
    expect(data.results.every((p) => p.category.slug === 'laptops' && p.price <= 200000)).toBe(true);

    const { rows } = await db.query(
      'SELECT s.event_type, a.agent_key FROM agent_task_steps s LEFT JOIN agents a ON a.id = s.agent_id WHERE s.task_id = $1 ORDER BY s.step_order',
      [data.taskId]
    );
    expect(rows.map((r) => r.event_type)).toEqual([
      'TASK_RECEIVED', 'AGENT_COMPLETED', 'ROUTED', 'AGENT_COMPLETED', 'AGENT_COMPLETED', 'ROUTED', 'RESULT_COMBINED', 'TASK_COMPLETED',
    ]);
    expect(rows.map((r) => r.agent_key)).toEqual([
      null, 'orchestrator', 'orchestrator', 'query_understanding', 'product_search', 'orchestrator', 'result_aggregator', null,
    ]);
  });

  test('keyword search with related terms', async () => {
    const res = await request(app).get('/api/products/search').query({ q: 'mobile', limit: 5 });
    expect(res.status).toBe(200);
    expect(res.body.data.queryType).toBe('keyword');
    expect(res.body.data.results.every((p) => p.category.slug === 'smartphones')).toBe(true);
    expect(res.body.data.expandedTerms[0].related).toContain('smartphone');
  });

  test('relaxation loop is visible in the stored execution log', async () => {
    const { agent } = await adminAgent();
    const res = await agent
      .post('/api/agents/tasks')
      .send({ taskType: 'product_search', input: { query: 'apple laptop under 100000' } });
    expect(res.status).toBe(201);
    const { task } = res.body.data;
    expect(task.status).toBe('COMPLETED');
    expect(task.agentsInvolved).toContain('query_relaxation');
    expect(task.steps.filter((s) => s.agentKey === 'query_relaxation')).toHaveLength(2);
    expect(task.output.relaxations.map((r) => r.action)).toEqual(['drop_brand', 'widen_price']);
  });

  test('filters and pagination through the real service', async () => {
    const res = await request(app)
      .get('/api/products/search')
      .query({ q: 'headphones', features: 'noise cancelling', maxPrice: 60000, limit: 3, page: 1 });
    expect(res.status).toBe(200);
    const { results, total } = res.body.data;
    expect(results.length).toBeLessThanOrEqual(3);
    expect(total).toBeGreaterThan(0);
    expect(results.every((p) => p.features.includes('noise cancelling') && p.price <= 60000)).toBe(true);
  });

  test('admin status shows the live agents and the LangGraph diagram', async () => {
    const { agent } = await adminAgent();
    const res = await agent.get('/api/agents/status');
    expect(res.body.data.aiService.status).toBe('ok');
    expect(res.body.data.agents.every((a) => a.online)).toBe(true);
    expect(res.body.data.workflows[0].mermaid).toContain('query_relaxation');
  });
});
