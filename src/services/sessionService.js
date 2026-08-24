const crypto = require('crypto');
const db = require('../db');
const openaiService = require('./openaiService');
const pricingService = require('./pricingService');

/**
 * Creates a new chat session.
 * 
 * @param {Object} params
 * @param {string} [params.model] - Model name, defaults to env DEFAULT_MODEL or 'gpt-4o-mini'
 * @param {string} [params.title] - Optional title
 * @param {string} [params.system_prompt] - Optional system prompt
 * @returns {Promise<Object>} The created session record
 */
async function createSession({ model, title, system_prompt } = {}) {
  const id = crypto.randomUUID();
  const selectedModel = model || process.env.DEFAULT_MODEL || 'gpt-4o-mini';
  const defaultTitle = title || `Session ${new Date().toISOString().slice(0, 19).replace('T', ' ')}`;
  const systemPrompt = system_prompt || null;

  await db.run(
    `INSERT INTO sessions (id, title, model, system_prompt, context_iteration, total_prompt_tokens, total_completion_tokens, total_tokens, total_cost)
     VALUES (?, ?, ?, ?, 1, 0, 0, 0, 0.0)`,
    [id, defaultTitle, selectedModel, systemPrompt]
  );

  return getSessionById(id);
}

/**
 * Retrieves all sessions sorted by latest update.
 * @returns {Promise<Array<Object>>}
 */
async function getAllSessions() {
  const sessions = await db.all(
    `SELECT id, title, model, system_prompt, context_iteration, total_prompt_tokens, total_completion_tokens, total_tokens, total_cost, created_at, updated_at
     FROM sessions
     ORDER BY updated_at DESC`
  );
  return sessions || [];
}

/**
 * Retrieves a session by ID with its summary statistics.
 * 
 * @param {string} sessionId
 * @returns {Promise<Object|null>}
 */
async function getSessionById(sessionId) {
  const session = await db.get(
    `SELECT id, title, model, system_prompt, context_iteration, total_prompt_tokens, total_completion_tokens, total_tokens, total_cost, created_at, updated_at
     FROM sessions WHERE id = ?`,
    [sessionId]
  );
  return session || null;
}

/**
 * Retrieves a session along with its active context message history and accumulated cost.
 * Messages from previous iterations (before reset) are excluded from the active history.
 * 
 * @param {string} sessionId
 * @returns {Promise<Object|null>}
 */
async function getSessionWithHistory(sessionId) {
  const session = await getSessionById(sessionId);
  if (!session) return null;

  const currentIteration = session.context_iteration || 1;

  const messages = await db.all(
    `SELECT id, session_id, context_iteration, model, role, content, prompt_tokens, completion_tokens, total_tokens, cost, created_at
     FROM messages
     WHERE session_id = ? AND context_iteration = ?
     ORDER BY created_at ASC`,
    [sessionId, currentIteration]
  );

  return {
    ...session,
    messages_count: messages.length,
    messages,
  };
}

/**
 * Resets a session's active context.
 * Session ID stays the same, context_iteration increments, and active counters reset to 0.
 * 
 * @param {string} sessionId
 * @returns {Promise<Object>} Updated session
 */
async function resetSession(sessionId) {
  const session = await getSessionById(sessionId);
  if (!session) {
    const error = new Error(`Session with ID '${sessionId}' not found.`);
    error.status = 404;
    throw error;
  }

  const nextIteration = (session.context_iteration || 1) + 1;

  await db.run(
    `UPDATE sessions
     SET context_iteration = ?,
         total_prompt_tokens = 0,
         total_completion_tokens = 0,
         total_tokens = 0,
         total_cost = 0.0,
         updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [nextIteration, sessionId]
  );

  return getSessionWithHistory(sessionId);
}

/**
 * Sends a message in a session, gets OpenAI completion with active context history,
 * stores tokens & calculated cost according to the actual model used, and updates the session statistics.
 * 
 * @param {string} sessionId
 * @param {string} userContent
 * @param {string} [overrideModel] - Optional specific model to use for this message
 * @returns {Promise<{ message: Object, usage: Object, session_totals: Object }>}
 */
async function sendMessage(sessionId, userContent, overrideModel = null) {
  const session = await getSessionById(sessionId);
  if (!session) {
    const error = new Error(`Session with ID '${sessionId}' not found.`);
    error.status = 404;
    throw error;
  }

  const effectiveModel = overrideModel || session.model || process.env.DEFAULT_MODEL || 'gpt-4o-mini';
  const currentIteration = session.context_iteration || 1;

  // 1. Fetch previous message history for active context iteration only
  const history = await db.all(
    `SELECT role, content FROM messages WHERE session_id = ? AND context_iteration = ? ORDER BY created_at ASC`,
    [sessionId, currentIteration]
  );

  // 2. Build the OpenAI messages array
  const openaiMessages = [];

  // If system_prompt is defined for the session, add as first message
  if (session.system_prompt) {
    openaiMessages.push({
      role: 'system',
      content: session.system_prompt,
    });
  }

  // Append dialog history
  for (const msg of history) {
    openaiMessages.push({
      role: msg.role,
      content: msg.content,
    });
  }

  // Append current user message
  openaiMessages.push({
    role: 'user',
    content: userContent,
  });

  // 3. Call OpenAI Chat Completions API with the effective model
  const completion = await openaiService.generateChatCompletion(effectiveModel, openaiMessages);
  const assistantContent = completion.content;
  const usage = completion.usage;

  // 4. Calculate cost based on the specific model used and token counts
  const costBreakdown = pricingService.calculateCost(
    effectiveModel,
    usage.prompt_tokens,
    usage.completion_tokens
  );

  // 5. Store user message and assistant message in SQLite with iteration and model metadata
  const userMsgId = crypto.randomUUID();
  const assistantMsgId = crypto.randomUUID();

  // Save user message
  await db.run(
    `INSERT INTO messages (id, session_id, context_iteration, model, role, content, prompt_tokens, completion_tokens, total_tokens, cost)
     VALUES (?, ?, ?, ?, 'user', ?, 0, 0, 0, 0.0)`,
    [userMsgId, sessionId, currentIteration, effectiveModel, userContent]
  );

  // Save assistant message with usage and model-specific cost
  await db.run(
    `INSERT INTO messages (id, session_id, context_iteration, model, role, content, prompt_tokens, completion_tokens, total_tokens, cost)
     VALUES (?, ?, ?, ?, 'assistant', ?, ?, ?, ?, ?)`,
    [
      assistantMsgId,
      sessionId,
      currentIteration,
      effectiveModel,
      assistantContent,
      usage.prompt_tokens,
      usage.completion_tokens,
      usage.total_tokens,
      costBreakdown.totalCost,
    ]
  );

  // 6. Update session totals and updated_at timestamp
  await db.run(
    `UPDATE sessions
     SET total_prompt_tokens = total_prompt_tokens + ?,
         total_completion_tokens = total_completion_tokens + ?,
         total_tokens = total_tokens + ?,
         total_cost = total_cost + ?,
         updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [
      usage.prompt_tokens,
      usage.completion_tokens,
      usage.total_tokens,
      costBreakdown.totalCost,
      sessionId,
    ]
  );

  // 7. Get updated session details
  const updatedSession = await getSessionById(sessionId);

  return {
    message: {
      id: assistantMsgId,
      session_id: sessionId,
      context_iteration: currentIteration,
      model: effectiveModel,
      role: 'assistant',
      content: assistantContent,
      created_at: new Date().toISOString(),
    },
    usage: {
      model: effectiveModel,
      prompt_tokens: usage.prompt_tokens,
      completion_tokens: usage.completion_tokens,
      total_tokens: usage.total_tokens,
      cost: costBreakdown.totalCost,
      prompt_cost: costBreakdown.promptCost,
      completion_cost: costBreakdown.completionCost,
    },
    session_totals: {
      context_iteration: currentIteration,
      total_prompt_tokens: updatedSession.total_prompt_tokens,
      total_completion_tokens: updatedSession.total_completion_tokens,
      total_tokens: updatedSession.total_tokens,
      total_cost: updatedSession.total_cost,
    },
  };
}

module.exports = {
  createSession,
  getAllSessions,
  getSessionById,
  getSessionWithHistory,
  resetSession,
  sendMessage,
};
