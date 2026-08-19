const express = require('express');
const router = express.Router();
const sessionService = require('../services/sessionService');
const pricingService = require('../services/pricingService');

/**
 * POST /sessions
 * Create a new chat session.
 * Body: { model?: string, title?: string, system_prompt?: string }
 */
router.post('/sessions', async (req, res, next) => {
  try {
    const { model, title, system_prompt } = req.body || {};

    if (model && typeof model !== 'string') {
      return res.status(400).json({
        error: 'ValidationError',
        message: 'Field "model" must be a string.',
      });
    }

    if (title && typeof title !== 'string') {
      return res.status(400).json({
        error: 'ValidationError',
        message: 'Field "title" must be a string.',
      });
    }

    if (system_prompt && typeof system_prompt !== 'string') {
      return res.status(400).json({
        error: 'ValidationError',
        message: 'Field "system_prompt" must be a string.',
      });
    }

    const session = await sessionService.createSession({ model, title, system_prompt });
    res.status(201).json(session);
  } catch (error) {
    next(error);
  }
});

/**
 * GET /sessions/:id
 * Retrieve session details, full history, and accumulated total cost.
 */
router.get('/sessions/:id', async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!id || typeof id !== 'string' || id.trim() === '') {
      return res.status(400).json({
        error: 'ValidationError',
        message: 'Session ID is required.',
      });
    }

    const sessionWithHistory = await sessionService.getSessionWithHistory(id);

    if (!sessionWithHistory) {
      return res.status(404).json({
        error: 'SessionNotFound',
        message: `Session with ID '${id}' not found.`,
      });
    }

    res.json(sessionWithHistory);
  } catch (error) {
    next(error);
  }
});

/**
 * POST /sessions/:id/messages
 * Send a user message to the session, obtain model response, token usage, and costs.
 * Body: { content: string }
 */
router.post('/sessions/:id/messages', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { content } = req.body || {};

    if (!id || typeof id !== 'string' || id.trim() === '') {
      return res.status(400).json({
        error: 'ValidationError',
        message: 'Session ID is required in the URL path.',
      });
    }

    if (!content || typeof content !== 'string' || content.trim() === '') {
      return res.status(400).json({
        error: 'ValidationError',
        message: 'Field "content" is required and cannot be empty.',
      });
    }

    const result = await sessionService.sendMessage(id, content.trim());
    res.status(201).json(result);
  } catch (error) {
    next(error);
  }
});

/**
 * GET /pricing
 * Utility endpoint to inspect supported models and their current pricing rates.
 */
router.get('/pricing', (req, res) => {
  res.json({
    unit: 'USD per 1,000,000 tokens',
    rates: pricingService.MODEL_RATES_PER_1M,
  });
});

module.exports = router;
