/**
 * ============================================================================
 * DATABASE DRIVER SWITCH (Local JSON <-> AWS RDS MySQL)
 * ============================================================================
 * Set DB_DRIVER=json (default) for instant zero-config local execution.
 * Set DB_DRIVER=mysql along with RDS_HOST, RDS_USER, RDS_PASSWORD, RDS_DATABASE
 * in your .env file to connect directly to Amazon RDS for MySQL.
 * ============================================================================
 */

const dbConfig = {
  driver: (process.env.DB_DRIVER || 'json').toLowerCase(),
  jsonPath: process.env.JSON_DB_PATH || '',
  mysql: {
    host: process.env.RDS_HOST || 'localhost',
    port: Number(process.env.RDS_PORT || 3306),
    user: process.env.RDS_USER || '',
    password: process.env.RDS_PASSWORD || '',
    database: process.env.RDS_DATABASE || 'capturemoments',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
  },
};

module.exports = dbConfig;
