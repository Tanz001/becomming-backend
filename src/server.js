import { createApp } from './app.js';
import { env } from './config/env.js';
import { pool } from './config/db.js';

async function start() {
  try {
    await pool.query('SELECT 1');
    console.log(`MySQL connected → ${env.DB_HOST}/${env.DB_NAME}`);
  } catch (err) {
    console.error('MySQL connection failed:', err.message);
    console.error('Check .env and run sql/001_init_schema.sql + seed files.');
    process.exit(1);
  }

  const app = createApp();
  app.listen(env.PORT, () => {
    console.log(`API listening on http://localhost:${env.PORT}`);
    console.log(`Health: http://localhost:${env.PORT}/health`);
  });
}

start();
