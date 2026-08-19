const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const createApp = require('../src/app');
const { initDatabase, closeDatabase } = require('../src/db');
const openaiService = require('../src/services/openaiService');

describe('Full End-to-End Flow (with Mocked OpenAI responses)', () => {
  let server;
  let baseUrl;
  let originalGenerateChatCompletion;

  before(async () => {
    await initDatabase(':memory:');
    const app = createApp();
    server = http.createServer(app);
    await new Promise((resolve) => {
      server.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    // Save original method & mock OpenAI completion to simulate actual API responses
    originalGenerateChatCompletion = openaiService.generateChatCompletion;
  });

  after(async () => {
    openaiService.generateChatCompletion = originalGenerateChatCompletion;
    await new Promise((resolve) => server.close(resolve));
    await closeDatabase();
  });

  it('Complete Flow: create session -> send msg 1 -> send msg 2 with context -> get full session history & cost', async () => {
    // 1. Create Session
    const createRes = await fetch(`${baseUrl}/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        title: 'Interview Test Session',
        system_prompt: 'You are a test assistant.',
      }),
    });
    assert.equal(createRes.status, 201);
    const session = await createRes.json();
    const sessionId = session.id;
    assert.ok(sessionId);
    assert.equal(session.total_cost, 0);

    // 2. Send Message 1
    let sentMessagesToOpenAI = [];
    openaiService.generateChatCompletion = async (model, messages) => {
      sentMessagesToOpenAI = messages;
      return {
        content: 'Hello! I am ready to help.',
        usage: { prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 },
      };
    };

    const msg1Res = await fetch(`${baseUrl}/sessions/${sessionId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: 'Hello assistant' }),
    });
    assert.equal(msg1Res.status, 201);
    const msg1Data = await msg1Res.json();

    // Verify message 1 sent system prompt + user message
    assert.equal(sentMessagesToOpenAI.length, 2);
    assert.equal(sentMessagesToOpenAI[0].role, 'system');
    assert.equal(sentMessagesToOpenAI[1].content, 'Hello assistant');

    // Check pricing: 20 prompt ($0.15/1M) + 10 comp ($0.60/1M) = 0.000003 + 0.000006 = 0.000009
    assert.equal(msg1Data.usage.cost, 0.000009);
    assert.equal(msg1Data.session_totals.total_cost, 0.000009);
    assert.equal(msg1Data.session_totals.total_tokens, 30);

    // 3. Send Message 2 (Verify context retention)
    openaiService.generateChatCompletion = async (model, messages) => {
      sentMessagesToOpenAI = messages;
      return {
        content: 'I remember your first message was "Hello assistant".',
        usage: { prompt_tokens: 40, completion_tokens: 15, total_tokens: 55 },
      };
    };

    const msg2Res = await fetch(`${baseUrl}/sessions/${sessionId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: 'What was my previous message?' }),
    });
    assert.equal(msg2Res.status, 201);
    const msg2Data = await msg2Res.json();

    // Verify context was passed correctly: system + user1 + assistant1 + user2
    assert.equal(sentMessagesToOpenAI.length, 4);
    assert.equal(sentMessagesToOpenAI[0].role, 'system');
    assert.equal(sentMessagesToOpenAI[1].role, 'user');
    assert.equal(sentMessagesToOpenAI[1].content, 'Hello assistant');
    assert.equal(sentMessagesToOpenAI[2].role, 'assistant');
    assert.equal(sentMessagesToOpenAI[2].content, 'Hello! I am ready to help.');
    assert.equal(sentMessagesToOpenAI[3].role, 'user');
    assert.equal(sentMessagesToOpenAI[3].content, 'What was my previous message?');

    // Cost for msg 2: 40 * 0.15/1M + 15 * 0.60/1M = 0.000006 + 0.000009 = 0.000015
    assert.equal(msg2Data.usage.cost, 0.000015);
    // Accumulated total: 0.000009 + 0.000015 = 0.000024
    assert.equal(msg2Data.session_totals.total_cost, 0.000024);
    assert.equal(msg2Data.session_totals.total_tokens, 85);

    // 4. GET /sessions/:id -> check full history & accumulated stats
    const getRes = await fetch(`${baseUrl}/sessions/${sessionId}`);
    assert.equal(getRes.status, 200);
    const fullSession = await getRes.json();

    assert.equal(fullSession.id, sessionId);
    assert.equal(fullSession.messages_count, 4); // 2 user msgs + 2 assistant msgs
    assert.equal(fullSession.total_prompt_tokens, 60);
    assert.equal(fullSession.total_completion_tokens, 25);
    assert.equal(fullSession.total_tokens, 85);
    assert.equal(fullSession.total_cost, 0.000024);
    assert.equal(fullSession.messages[0].role, 'user');
    assert.equal(fullSession.messages[1].role, 'assistant');
    assert.equal(fullSession.messages[2].role, 'user');
    assert.equal(fullSession.messages[3].role, 'assistant');
  });
});
