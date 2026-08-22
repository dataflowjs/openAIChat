const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const createApp = require('../src/app');
const { initDatabase, closeDatabase } = require('../src/db');
const openaiService = require('../src/services/openaiService');

describe('Full End-to-End Flow (with Mocked OpenAI responses, Reset & Model Selection)', () => {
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

    originalGenerateChatCompletion = openaiService.generateChatCompletion;
  });

  after(async () => {
    openaiService.generateChatCompletion = originalGenerateChatCompletion;
    await new Promise((resolve) => server.close(resolve));
    await closeDatabase();
  });

  it('Complete Flow: create -> message 1 (default) -> message 2 (override model gpt-4o) -> reset -> message 3 (fresh context & cost starting at 0)', async () => {
    // 1. Create Session
    const createRes = await fetch(`${baseUrl}/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        title: 'Interview Test Session',
        system_prompt: 'You are a helpful assistant.',
      }),
    });
    assert.equal(createRes.status, 201);
    const session = await createRes.json();
    const sessionId = session.id;
    assert.ok(sessionId);
    assert.equal(session.total_cost, 0);

    // 2. Send Message 1 with default model (gpt-4o-mini)
    let lastUsedModel = '';
    let sentMessagesToOpenAI = [];
    openaiService.generateChatCompletion = async (model, messages) => {
      lastUsedModel = model;
      sentMessagesToOpenAI = messages;
      return {
        content: 'Hello! I am gpt-4o-mini.',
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

    assert.equal(lastUsedModel, 'gpt-4o-mini');
    assert.equal(msg1Data.usage.model, 'gpt-4o-mini');
    // gpt-4o-mini cost: (20/1M)*0.15 + (10/1M)*0.60 = 0.000003 + 0.000006 = 0.000009
    assert.equal(msg1Data.usage.cost, 0.000009);
    assert.equal(msg1Data.session_totals.total_cost, 0.000009);

    // 3. Send Message 2 with Model Override (gpt-4o)
    openaiService.generateChatCompletion = async (model, messages) => {
      lastUsedModel = model;
      sentMessagesToOpenAI = messages;
      return {
        content: 'I am gpt-4o and I know you said "Hello assistant".',
        usage: { prompt_tokens: 40, completion_tokens: 20, total_tokens: 60 },
      };
    };

    const msg2Res = await fetch(`${baseUrl}/sessions/${sessionId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        content: 'Tell me something smart',
        model: 'gpt-4o',
      }),
    });
    assert.equal(msg2Res.status, 201);
    const msg2Data = await msg2Res.json();

    assert.equal(lastUsedModel, 'gpt-4o');
    assert.equal(msg2Data.usage.model, 'gpt-4o');
    // gpt-4o cost: (40/1M)*2.50 + (20/1M)*10.00 = 0.00010 + 0.00020 = 0.00030
    assert.equal(msg2Data.usage.cost, 0.0003);
    // Accumulated total: 0.000009 + 0.0003 = 0.000309
    assert.equal(msg2Data.session_totals.total_cost, 0.000309);

    // 4. Test validation error for unsupported model
    const invalidModelRes = await fetch(`${baseUrl}/sessions/${sessionId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        content: 'Will fail',
        model: 'unsupported-model-99',
      }),
    });
    assert.equal(invalidModelRes.status, 400);
    const invalidModelData = await invalidModelRes.json();
    assert.equal(invalidModelData.error, 'UnsupportedModelError');

    // 5. Reset the session
    const resetRes = await fetch(`${baseUrl}/sessions/${sessionId}/reset`, {
      method: 'POST',
    });
    assert.equal(resetRes.status, 200);
    const resetData = await resetRes.json();
    assert.equal(resetData.session.id, sessionId);
    assert.equal(resetData.session.total_cost, 0);
    assert.equal(resetData.session.total_tokens, 0);
    assert.equal(resetData.session.messages.length, 0);
    assert.equal(resetData.session.context_iteration, 2);

    // 6. Send Message 3 after reset (Verify completely fresh context)
    openaiService.generateChatCompletion = async (model, messages) => {
      sentMessagesToOpenAI = messages;
      return {
        content: 'Hello! Starting fresh.',
        usage: { prompt_tokens: 15, completion_tokens: 8, total_tokens: 23 },
      };
    };

    const msg3Res = await fetch(`${baseUrl}/sessions/${sessionId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: 'First message of new context' }),
    });
    assert.equal(msg3Res.status, 201);
    const msg3Data = await msg3Res.json();

    // Verify context sent to OpenAI contains ONLY system prompt + message 3 (NO previous context)
    assert.equal(sentMessagesToOpenAI.length, 2);
    assert.equal(sentMessagesToOpenAI[0].role, 'system');
    assert.equal(sentMessagesToOpenAI[1].role, 'user');
    assert.equal(sentMessagesToOpenAI[1].content, 'First message of new context');

    // Total cost should start from 0 after reset
    // msg3 cost: (15/1M)*0.15 + (8/1M)*0.60 = 0.00000225 + 0.0000048 = 0.00000705
    assert.equal(msg3Data.session_totals.total_cost, 0.00000705);
    assert.equal(msg3Data.session_totals.total_tokens, 23);

    // 7. GET /sessions/:id -> check active history only contains messages from iteration 2
    const getRes = await fetch(`${baseUrl}/sessions/${sessionId}`);
    assert.equal(getRes.status, 200);
    const sessionAfterReset = await getRes.json();

    assert.equal(sessionAfterReset.id, sessionId);
    assert.equal(sessionAfterReset.messages_count, 2); // 1 user + 1 assistant
    assert.equal(sessionAfterReset.total_cost, 0.00000705);
    assert.equal(sessionAfterReset.messages[0].content, 'First message of new context');
    assert.equal(sessionAfterReset.messages[1].content, 'Hello! Starting fresh.');
  });
});
