const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const createApp = require('../src/app');
const { initDatabase, closeDatabase } = require('../src/db');
const http = require('http');

describe('API Endpoints (HTTP Integration Tests)', () => {
  let server;
  let baseUrl;

  before(async () => {
    await initDatabase(':memory:');
    const app = createApp();
    server = http.createServer(app);
    await new Promise((resolve) => {
      server.listen(0, () => {
        const port = server.address().port;
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await closeDatabase();
  });

  it('GET /health should return 200 OK', async () => {
    const res = await fetch(`${baseUrl}/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, 'ok');
  });

  it('POST /sessions should create a session', async () => {
    const res = await fetch(`${baseUrl}/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        title: 'API Integration Test Session',
      }),
    });

    assert.equal(res.status, 201);
    const session = await res.json();
    assert.ok(session.id);
    assert.equal(session.model, 'gpt-4o-mini');
    assert.equal(session.total_cost, 0);
  });

  it('GET /sessions/:id should return 404 for non-existent session', async () => {
    const res = await fetch(`${baseUrl}/sessions/non-existent-uuid`);
    assert.equal(res.status, 404);
    const body = await res.json();
    assert.equal(body.error, 'SessionNotFound');
  });

  it('POST /sessions/:id/messages should return 400 for empty content', async () => {
    const res = await fetch(`${baseUrl}/sessions/any-id/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: '' }),
    });

    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.error, 'ValidationError');
  });

  it('GET /pricing should return model rates', async () => {
    const res = await fetch(`${baseUrl}/pricing`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(body.rates['gpt-4o-mini']);
  });
});
