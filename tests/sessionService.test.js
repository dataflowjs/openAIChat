const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { initDatabase, closeDatabase, run, get } = require('../src/db');
const sessionService = require('../src/services/sessionService');

describe('Database and Session Service (Unit/Integration with memory DB)', () => {
  before(async () => {
    await initDatabase(':memory:');
  });

  after(async () => {
    await closeDatabase();
  });

  it('should create a new session successfully', async () => {
    const session = await sessionService.createSession({
      model: 'gpt-4o-mini',
      title: 'Test Session',
      system_prompt: 'You are a helpful assistant.',
    });

    assert.ok(session.id);
    assert.equal(session.title, 'Test Session');
    assert.equal(session.model, 'gpt-4o-mini');
    assert.equal(session.system_prompt, 'You are a helpful assistant.');
    assert.equal(session.total_tokens, 0);
    assert.equal(session.total_cost, 0);
  });

  it('should fetch session by ID and return full history', async () => {
    const session = await sessionService.createSession({
      model: 'gpt-4o-mini',
      title: 'History Test',
    });

    // Simulate inserting messages
    await run(
      `INSERT INTO messages (id, session_id, role, content, prompt_tokens, completion_tokens, total_tokens, cost)
       VALUES ('msg-1', ?, 'user', 'Hello', 0, 0, 0, 0.0)`,
      [session.id]
    );
    await run(
      `INSERT INTO messages (id, session_id, role, content, prompt_tokens, completion_tokens, total_tokens, cost)
       VALUES ('msg-2', ?, 'assistant', 'Hi there!', 10, 5, 15, 0.0000045)`,
      [session.id]
    );

    // Update session accumulated counters
    await run(
      `UPDATE sessions SET total_prompt_tokens = 10, total_completion_tokens = 5, total_tokens = 15, total_cost = 0.0000045 WHERE id = ?`,
      [session.id]
    );

    const historyData = await sessionService.getSessionWithHistory(session.id);

    assert.equal(historyData.id, session.id);
    assert.equal(historyData.messages.length, 2);
    assert.equal(historyData.messages[0].role, 'user');
    assert.equal(historyData.messages[0].content, 'Hello');
    assert.equal(historyData.messages[1].role, 'assistant');
    assert.equal(historyData.messages[1].content, 'Hi there!');
    assert.equal(historyData.total_tokens, 15);
    assert.equal(historyData.total_cost, 0.0000045);
  });
});
