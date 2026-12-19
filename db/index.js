/**
 * ============================================================================
 * UNIFIED DATABASE FACTORY
 * ============================================================================
 * Returns the active database adapter (Local JSON or AWS RDS MySQL) based on
 * the DB_DRIVER environment variable.
 * ============================================================================
 */

const dbConfig = require('../config/db');
const { JsonAdapter } = require('./jsonAdapter');
const { MysqlAdapter } = require('./mysqlAdapter');

let activeDb = null;

async function initDatabase(customJsonPath = '') {
  if (dbConfig.driver === 'mysql') {
    const adapter = new MysqlAdapter();
    await adapter.init();
    activeDb = adapter;
    return activeDb;
  }

  const adapter = new JsonAdapter(customJsonPath || dbConfig.jsonPath);
  await adapter.init();
  activeDb = adapter;
  return activeDb;
}

function getDb() {
  if (!activeDb) {
    throw new Error('Database has not been initialized yet.');
  }
  return activeDb;
}

module.exports = { initDatabase, getDb };
