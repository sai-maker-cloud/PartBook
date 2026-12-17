import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import mysql from 'mysql2/promise';
import { env } from '../../config/env.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function initMySQL() {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const sql = await fs.readFile(schemaPath, 'utf8');

  const connection = await mysql.createConnection({
    host: env.mysql.host,
    port: env.mysql.port,
    user: env.mysql.user,
    password: env.mysql.password,
    multipleStatements: true,
    ...(env.mysql.ssl
      ? { ssl: { minVersion: 'TLSv1.2', rejectUnauthorized: true } }
      : { allowPublicKeyRetrieval: true })
  });

  try {
    await connection.query(sql);
    console.log('MySQL schema initialized successfully.');
  } finally {
    await connection.end();
  }
}

initMySQL().catch((err) => {
  console.error('Failed to initialize MySQL schema:', err);
  process.exit(1);
});
