/**
 * Module 6 (AI Shopping Assistant) API tests with the AI service mocked.
 */
jest.mock('../src/orchestration/aiClient', () => {
  const actual = jest.requireActual('../src/orchestration/aiClient');
  return { ...actual, runWorkflow: jest.fn() };
});

const aiClient = require('../src/orchestration/aiClient');
const { app, request, db, registerAgent, adminAgent } = require('./helpers');

afterAll(() => db.pool.end());
beforeEach(() => {
  jest.resetAllMocks();
  answer();
});

const URL = '/api/assistant/messages';
const CONTEXT = { requirements: { category: 'laptops' }, shown: [21], focus: 21, offset: 0, asked: 'budget' };

function answer(output = {}) {
  aiClient.runWorkflow.mockResolvedValue({
    status: 'COMPLETED', task_type: 'shopping_assistant', primary_agent: 'shopping_assistant',
    agents_involved: ['dialogue_understanding', 'orchestrator', 'shopping_assistant'], duration_ms: 5, trace: [], error: null,
    output: {
      intent: 'find', reply: 'What is your budget?', products: [{ id: 21 }], comparison: null, quickReplies: ['Under 100,000'],
      context: CONTEXT, message: 'Answered.', total: 1, ...output,
    },
  });
}
const sentInput = () => aiClient.runWorkflow.mock.calls.at(-1)[2];

describe('Conversation', () => {
  test('the first message creates a conversation, the next one sends its memory back', async () => {
    const { agent } = await registerAgent();
    const first = await agent.post(URL).send({ message: '  a laptop ', productId: 21 });
    expect(first.status).toBe(201);
    const { conversationId, message } = first.body.data;
    expect(message).toMatchObject({ role: 'assistant', content: 'What is your budget?', products: [{ id: 21 }], quickReplies: ['Under 100,000'], degraded: false });
    expect(JSON.stringify(first.body)).not.toContain('requirements'); // the memory stays on the server
    expect(sentInput()).toMatchObject({ message: 'a laptop', context: {}, product_id: 21, signals: { interactions: [] } });

    await agent.post(URL).send({ message: 'under 100k', conversationId });
    expect(sentInput()).toMatchObject({ message: 'under 100k', context: CONTEXT, product_id: null });

    const { conversation } = (await agent.get(`/api/assistant/conversations/${conversationId}`)).body.data;
    expect(conversation.title).toBe('a laptop');
    expect(conversation.messages.map((m) => [m.role, m.content])).toEqual([
      ['user', 'a laptop'], ['assistant', 'What is your budget?'], ['user', 'under 100k'], ['assistant', 'What is your budget?'],
    ]);
    expect(conversation.messages[1].products).toEqual([{ id: 21 }]);
    const { rows } = await db.query(
      "SELECT t.task_type, t.request_text FROM chat_messages m JOIN agent_tasks t ON t.id = m.task_id WHERE m.conversation_id = $1 ORDER BY m.id LIMIT 1",
      [conversationId]
    );
    expect(rows[0]).toEqual({ task_type: 'shopping_assistant', request_text: 'a laptop' });
  });

  test('conversations are private to their owner', async () => {
    const { agent: owner } = await registerAgent();
    const { agent: other } = await registerAgent();
    const { conversationId } = (await owner.post(URL).send({ message: 'hi' })).body.data;
    const path = `/api/assistant/conversations/${conversationId}`;

    for (const visitor of [other, request(app)]) {
      expect((await visitor.get(path)).status).toBe(404);
      expect((await visitor.post(URL).send({ message: 'hi', conversationId })).status).toBe(404);
    }
    expect((await other.delete(path)).status).toBe(404);
    expect((await other.get('/api/assistant/conversations')).body.data.conversations).toEqual([]);
    expect((await owner.get('/api/assistant/conversations')).body.data.conversations).toMatchObject([{ id: conversationId, title: 'hi' }]);
    expect((await owner.delete(path)).status).toBe(200);
    expect((await owner.get(path)).status).toBe(404);
  });

  test('guests can chat and continue their conversation, but have no list', async () => {
    const { conversationId } = (await request(app).post(URL).send({ message: 'phone' })).body.data;
    expect((await request(app).post(URL).send({ message: 'under 50k', conversationId })).status).toBe(201);
    expect((await request(app).get(`/api/assistant/conversations/${conversationId}`)).body.data.conversation.messages).toHaveLength(4);
    expect((await request(app).get('/api/assistant/conversations')).status).toBe(401);
  });

  test.each([
    [{}], [{ message: '   ' }], [{ message: 'x'.repeat(501) }], [{ message: 'hi', conversationId: 'abc' }],
    [{ message: 'hi', productId: -1 }], [{ message: 'hi', context: { shown: [1] } }],
  ])('rejects invalid input %#', async (body) => {
    expect((await request(app).post(URL).send(body)).status).toBe(422);
    expect(aiClient.runWorkflow).not.toHaveBeenCalled();
  });
});

describe('When the agents are not available', () => {
  test('basic mode answers with a text search and keeps the memory', async () => {
    const { agent } = await registerAgent();
    const { conversationId } = (await agent.post(URL).send({ message: 'laptop' })).body.data;
    aiClient.runWorkflow.mockRejectedValue(new aiClient.AiServiceUnavailableError('AI service is not reachable.'));
    const res = await agent.post(URL).send({ message: 'samsung galaxy', conversationId });
    expect(res.status).toBe(201);
    expect(res.body.data.message).toMatchObject({ degraded: true, intent: 'basic' });
    expect(res.body.data.message.products.length).toBeGreaterThan(0);

    answer();
    await agent.post(URL).send({ message: 'under 100k', conversationId });
    expect(sentInput().context).toEqual(CONTEXT);
  });
});

test('administrators can run an assistant task from the monitor', async () => {
  const { agent } = await adminAgent();
  const res = await agent.post('/api/agents/tasks').send({ taskType: 'shopping_assistant', input: { message: 'what is OLED?' } });
  expect(res.status).toBe(201);
  expect(res.body.data.task.requestText).toBe('what is OLED?');
});
