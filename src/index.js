require('dotenv').config();
const createApp = require('./app');
const { initDatabase } = require('./db');

const PORT = process.env.PORT || 3000;

async function startServer() {
  try {
    // 1. Initialize SQLite Database
    await initDatabase();
    console.log('✓ Database initialized and ready.');

    // 2. Start Express Web Server
    const app = createApp();
    app.listen(PORT, () => {
      console.log(`✓ Server running at http://localhost:${PORT}`);
      console.log(`  - Health: GET http://localhost:${PORT}/health`);
      console.log(`  - Sessions: POST/GET http://localhost:${PORT}/sessions`);
    });
  } catch (error) {
    console.error('Fatal error during server startup:', error);
    process.exit(1);
  }
}

startServer();
