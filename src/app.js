const express = require('express');
const path = require('path');
const sessionRouter = require('./routes/sessions');

/**
 * Creates and configures Express application
 */
function createApp() {
  const app = express();

  // Parse JSON payloads
  app.use(express.json());

  // Serve static files from public/ folder (Interactive Web Chat UI)
  app.use(express.static(path.join(__dirname, '../public')));

  // Healthcheck / status
  app.get('/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // Mount API routes
  app.use('/', sessionRouter);

  // 404 Handler for undefined API routes
  app.use((req, res) => {
    res.status(404).json({
      error: 'NotFound',
      message: `Cannot ${req.method} ${req.originalUrl}`,
    });
  });

  // Global Error Handling Middleware
  app.use((err, req, res, next) => {
    console.error(`[Error] ${err.message}`, err.stack);

    const statusCode = err.status || (err.statusCode >= 400 && err.statusCode < 600 ? err.statusCode : 500);

    res.status(statusCode).json({
      error: err.name || 'InternalServerError',
      message: err.message || 'An unexpected error occurred.',
      ...(process.env.NODE_ENV === 'development' ? { stack: err.stack } : {}),
    });
  });

  return app;
}

module.exports = createApp;
