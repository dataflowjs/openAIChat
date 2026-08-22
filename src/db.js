const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');

let db = null;

/**
 * Initializes SQLite database connection and runs table migrations.
 * @param {string} [dbFilePath] - Optional custom DB file path
 * @returns {Promise<sqlite3.Database>}
 */
function initDatabase(dbFilePath) {
  return new Promise((resolve, reject) => {
    const defaultPath = process.env.DATABASE_PATH || './data/chat_sessions.db';
    const finalPath = dbFilePath || defaultPath;

    // Ensure directory exists if not an in-memory DB
    if (finalPath !== ':memory:') {
      const dir = path.dirname(finalPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    }

    db = new sqlite3.Database(finalPath, (err) => {
      if (err) {
        return reject(new Error(`Failed to connect to SQLite database: ${err.message}`));
      }

      // Enable foreign keys
      db.run('PRAGMA foreign_keys = ON;', (pragmaErr) => {
        if (pragmaErr) return reject(pragmaErr);

        createTables()
          .then(() => resolve(db))
          .catch(reject);
      });
    });
  });
}

/**
 * Creates database tables for sessions and messages with support for context iterations (reset)
 */
function createTables() {
  return new Promise((resolve, reject) => {
    db.serialize(() => {
      // Sessions table
      db.run(`
        CREATE TABLE IF NOT EXISTS sessions (
          id TEXT PRIMARY KEY,
          title TEXT,
          model TEXT NOT NULL,
          system_prompt TEXT,
          context_iteration INTEGER DEFAULT 1,
          total_prompt_tokens INTEGER DEFAULT 0,
          total_completion_tokens INTEGER DEFAULT 0,
          total_tokens INTEGER DEFAULT 0,
          total_cost REAL DEFAULT 0.0,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `, (err) => {
        if (err) return reject(err);
      });

      // Messages table
      db.run(`
        CREATE TABLE IF NOT EXISTS messages (
          id TEXT PRIMARY KEY,
          session_id TEXT NOT NULL,
          context_iteration INTEGER DEFAULT 1,
          model TEXT,
          role TEXT NOT NULL,
          content TEXT NOT NULL,
          prompt_tokens INTEGER DEFAULT 0,
          completion_tokens INTEGER DEFAULT 0,
          total_tokens INTEGER DEFAULT 0,
          cost REAL DEFAULT 0.0,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
        )
      `, (err) => {
        if (err) return reject(err);
      });

      // Index on session_id, context_iteration and created_at for fast retrieval of active dialog history
      db.run(`
        CREATE INDEX IF NOT EXISTS idx_messages_session_iteration_created 
        ON messages(session_id, context_iteration, created_at ASC)
      `, (err) => {
        if (err) return reject(err);
        resolve();
      });
    });
  });
}

/**
 * Helper to run a SQL query (INSERT, UPDATE, DELETE)
 */
function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    if (!db) return reject(new Error('Database not initialized'));
    db.run(sql, params, function (err) {
      if (err) return reject(err);
      resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

/**
 * Helper to fetch a single row (SELECT)
 */
function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    if (!db) return reject(new Error('Database not initialized'));
    db.get(sql, params, (err, row) => {
      if (err) return reject(err);
      resolve(row);
    });
  });
}

/**
 * Helper to fetch all matching rows (SELECT)
 */
function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    if (!db) return reject(new Error('Database not initialized'));
    db.all(sql, params, (err, rows) => {
      if (err) return reject(err);
      resolve(rows);
    });
  });
}

/**
 * Closes the database connection
 */
function closeDatabase() {
  return new Promise((resolve, reject) => {
    if (!db) return resolve();
    db.close((err) => {
      if (err) return reject(err);
      db = null;
      resolve();
    });
  });
}

module.exports = {
  initDatabase,
  closeDatabase,
  run,
  get,
  all,
};
